// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import IntakeForm from '../src/components/IntakeForm';
import { BUDGETS, PROJECT_GOALS, PROJECT_TYPES, SOURCES, TIMELINES, TOOLS } from '../src/lib/inquiryOptions';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/supabase', () => ({ supabase: { functions: { invoke } } }));

const type = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
const sentBody = () => invoke.mock.calls[0][1].body;

function fillRequired() {
  fireEvent.click(screen.getByRole('radio', { name: 'Something else, or not sure yet' }));
  type(/happening now/, 'We copy orders by hand every day.');
  type(/good result/, 'Orders arrive in one list.');
  type(/^Name/, 'Dana');
  type(/^Email/, 'dana@example.com');
  fireEvent.click(screen.getByRole('checkbox', { name: /contact me/ }));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn(); // not in jsdom
  invoke.mockReset().mockResolvedValue({ data: { ok: true, confirmation: true }, error: null });
});
afterEach(cleanup);

it('sends without any technical, budget or source answers', async () => {
  render(<IntakeForm />);
  expect(screen.queryByRole('checkbox', { name: 'HubSpot' })).toBeNull();
  fillRequired();
  send();

  const heading = await screen.findByRole('heading', { name: /I have your request/ });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect(sentBody()).toMatchObject({
    project_type: 'other',
    tools: [],
    outcome: 'Orders arrive in one list.',
    budget: 'not_sure',
    timeline: 'flexible',
    source: 'other',
    consent: true,
  });
});

it('includes tools and requirements only while the visitor says they have them', async () => {
  render(<IntakeForm />);
  fillRequired();
  fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'HubSpot' }));
  type(/Another tool/, 'Postgres');
  type(/Technical requirements/, 'Hosted in the EU');
  invoke.mockResolvedValue({ data: null, error: {} });
  send();
  await screen.findByRole('alert');
  expect(sentBody().tools).toEqual(['HubSpot', 'Postgres']);
  expect(sentBody().outcome).toBe('Orders arrive in one list.\n\nTechnical requirements:\nHosted in the EU');

  invoke.mockClear();
  fireEvent.click(screen.getByRole('radio', { name: /^No/ }));
  send();
  await waitFor(() => expect(invoke).toHaveBeenCalled());
  expect(sentBody().tools).toEqual([]);
  expect(sentBody().outcome).toBe('Orders arrive in one list.');
});

it('explains missing answers, moves focus to the summary and links to each question', async () => {
  render(<IntakeForm />);
  send();
  const summary = screen.getByRole('group', { name: '6 answers need another look' });
  await waitFor(() => expect(document.activeElement).toBe(summary));
  expect(invoke).not.toHaveBeenCalled();

  const email = screen.getByRole('textbox', { name: /^Email/ });
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(email.getAttribute('aria-describedby')!)?.textContent).toMatch(/Enter an email address/);

  fireEvent.click(screen.getByRole('link', { name: /Enter an email address/ }));
  expect(document.activeElement).toBe(email);
  type(/^Email/, 'dana@example.com');
  expect(email.getAttribute('aria-invalid')).toBeNull();
});

it('keeps the longest accepted answers within the server limit', async () => {
  render(<IntakeForm />);
  fillRequired();
  fireEvent.click(screen.getByRole('radio', { name: /^Yes/ }));
  type(/good result/, 'a'.repeat(2501));
  type(/Technical requirements/, 'b'.repeat(1400));
  send();
  expect(screen.getByRole('link', { name: /Shorten this to 2,500/ })).toBeTruthy();
  expect(invoke).not.toHaveBeenCalled();

  type(/good result/, 'a'.repeat(2500));
  send();
  await waitFor(() => expect(invoke).toHaveBeenCalled());
  expect(sentBody().outcome.length).toBeLessThanOrEqual(4000);
});

it('shows fields rejected by the server beside their questions', async () => {
  invoke.mockResolvedValue({
    data: null,
    error: { context: { status: 400, json: async () => ({ error: 'invalid_fields', fields: ['links'] }) } },
  });
  render(<IntakeForm />);
  fillRequired();
  send();
  expect(await screen.findByRole('link', { name: /Links/ })).toBeTruthy();
});

it('offers only values the Edge Function and database accept, and no product names as goals', () => {
  const edge = readFileSync('supabase/functions/submit-inquiry/index.ts', 'utf8');
  const migration = readFileSync('supabase/migrations/20261116000000_inquiries.sql', 'utf8');
  for (const { value } of [...PROJECT_GOALS, ...PROJECT_TYPES, ...BUDGETS, ...TIMELINES, ...SOURCES]) {
    expect(edge).toContain(`'${value}'`);
    expect(migration).toContain(`'${value}'`);
  }
  const goals = JSON.stringify(PROJECT_GOALS);
  for (const tool of [...TOOLS, 'n8n', 'Zapier', 'Apps Script', 'CRM']) expect(goals).not.toContain(tool);
});
