// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import InquiryInbox from '../src/components/InquiryInbox';
import { replyMailto } from '../src/lib/inquiryReplies';

const inquiry = vi.hoisted(() => ({
  id: '1', name: 'Dana', email: 'dana@example.com', company: null, project_type: 'apps_script', tools: [],
  problem: 'Copying orders by hand', outcome: 'One list', budget: 'not_sure', timeline: 'flexible', links: null,
  source: 'other', status: 'new', notes: null, replied_at: null, created_at: '2026-12-01T00:00:00Z',
}));
vi.mock('../src/lib/useAuth', () => {
  const auth = { session: { user: {} } };
  return { useAuth: () => auth };
});
vi.mock('../src/lib/supabase', () => {
  const query = { select: () => query, order: () => query, limit: async () => ({ data: [inquiry], error: null }) };
  return { supabase: { rpc: async () => ({ data: true, error: null }), from: () => query } };
});

const LINK = 'https://calendar.app.google/abc?x=1&y=2';
const bodyOf = (mailto: string) => new URL(mailto).searchParams.get('body');

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it('puts the booking link in the good fit reply only', () => {
  expect(bodyOf(replyMailto(inquiry, 'good_fit', LINK))).toContain(`\n${LINK}\n`);
  expect(bodyOf(replyMailto(inquiry, 'need_info', LINK))).not.toContain(LINK);
  expect(bodyOf(replyMailto(inquiry, 'not_fit', LINK))).not.toContain(LINK);
});

it('asks for times when there is no usable link', () => {
  for (const link of ['', 'calendar.app.google/abc', 'javascript:alert(1)']) {
    const body = bodyOf(replyMailto(inquiry, 'good_fit', link));
    expect(body).toContain('Reply with a couple of times');
    if (link) expect(body).not.toContain(link);
  }
});

it('remembers the link in this browser, warns about a bad one, and still shows older inquiries', async () => {
  const open = async () => {
    render(<InquiryInbox />);
    fireEvent.click(await screen.findByRole('button', { name: /Dana/ }));
    return screen.getByRole('textbox', { name: 'Booking link' }) as HTMLInputElement;
  };
  let field = await open();
  expect(screen.getByRole('button', { name: /Google Apps Script/ })).toBeTruthy();
  fireEvent.change(field, { target: { value: 'not a link' } });
  expect(field.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(field, { target: { value: LINK } });
  expect(field.getAttribute('aria-invalid')).toBeNull();

  cleanup();
  field = await open();
  expect(field.value).toBe(LINK);
});
