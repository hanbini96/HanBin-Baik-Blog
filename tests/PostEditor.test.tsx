// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EditorPostList from '../src/components/EditorPostList';
import PostEditor from '../src/components/PostEditor';

type Row = Record<string, any>;

// In-memory `posts` table with the same unique slug rule as the real one.
const db = vi.hoisted(() => ({
  rows: [] as Row[],
  nextId: 1,
  emitAuth: (_session: unknown) => {},
}));

vi.mock('../src/lib/supabase', () => {
  const session = () => ({ user: { id: 'me', email: 'me@example.com' } });

  const query = () => {
    let op: 'select' | 'insert' | 'update' = 'select';
    let values: Row = {};
    const filters: [string, unknown][] = [];

    const run = () => {
      const matches = db.rows.filter((r) => filters.every(([k, v]) => r[k] === v));
      const id = op === 'update' ? matches[0]?.id : undefined;
      if (op !== 'select' && db.rows.some((r) => r.slug === values.slug && r.id !== id)) {
        return { data: null, error: { code: '23505', message: 'duplicate key value' } };
      }
      if (op === 'insert') {
        const row = { id: `post-${db.nextId++}`, ...values };
        db.rows.push(row);
        return { data: [row], error: null };
      }
      if (op === 'update') matches.forEach((r) => Object.assign(r, values));
      return { data: matches.map((r) => ({ ...r })), error: null };
    };

    const q: any = {
      select: () => q,
      order: () => q,
      insert: ([v]: Row[]) => ((op = 'insert'), (values = v), q),
      update: (v: Row) => ((op = 'update'), (values = v), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      single: async () => {
        const { data, error } = run();
        if (error) return { data: null, error };
        return data?.length === 1
          ? { data: data[0], error: null }
          : { data: null, error: new Error('Post not found') };
      },
      then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };

  return {
    supabase: {
      from: query,
      auth: {
        getSession: async () => ({ data: { session: session() } }),
        onAuthStateChange: (cb: any) => {
          db.emitAuth = () => cb('TOKEN_REFRESHED', session());
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
    },
  };
});

const title = () => screen.getByPlaceholderText('Post title') as HTMLInputElement;
const slug = () => screen.getByPlaceholderText('post-slug') as HTMLInputElement;
const content = () => screen.getByPlaceholderText(/in markdown/) as HTMLTextAreaElement;
const set = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const type = (el: HTMLInputElement, text: string) => {
  for (const char of text) set(el, el.value + char);
};
const saveDraft = async () => {
  fireEvent.click(screen.getByText('Save as Draft'));
  await screen.findByText('Save as Draft');
};

const draft = (over: Row = {}): Row => ({
  id: 'draft-1',
  author_id: 'me',
  title: 'My draft',
  slug: 'my-draft',
  content: 'Draft body',
  published: false,
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
});

beforeEach(() => {
  db.rows = [];
  window.history.replaceState(null, '', '/editor/new/');
});
afterEach(cleanup);

const renderNew = async () => {
  render(<PostEditor mode="new" />);
  await act(async () => {}); // let the session load
};

it('builds the slug from the whole title as it is typed', async () => {
  await renderNew();
  type(title(), 'Hello world');
  expect(slug().value).toBe('hello-world');
});

it('keeps a slug that was typed by hand', async () => {
  await renderNew();
  type(title(), 'Hello');
  set(slug(), 'custom');
  type(title(), ' world');
  expect(slug().value).toBe('custom');
});

it('saves a new post twice without inserting it again', async () => {
  await renderNew();
  type(title(), 'Hello world');
  set(content(), 'First');
  await saveDraft();
  await screen.findByText('Post saved successfully!');

  set(content(), 'Second');
  await saveDraft();
  await waitFor(() => expect(db.rows[0].content).toBe('Second'));

  expect(db.rows).toHaveLength(1);
  expect(screen.queryByText(/Failed|already uses/)).toBeNull();
  expect(window.location.pathname + window.location.search).toBe(
    `/editor/edit/?id=${db.rows[0].id}`
  );
});

it('explains a slug that another post already uses', async () => {
  db.rows = [draft({ slug: 'taken' })];
  await renderNew();
  type(title(), 'Taken');
  set(content(), 'Body');
  await saveDraft();
  await screen.findByText(/Another post already uses this slug/);
  expect(db.rows).toHaveLength(1);
});

it('opens a draft from the link in the post list', async () => {
  db.rows = [draft()];
  render(<EditorPostList />);
  const href = (await screen.findByText('Edit')).getAttribute('href')!;
  expect(href).toBe('/editor/edit/?id=draft-1');
  cleanup();

  window.history.replaceState(null, '', href);
  render(<PostEditor mode="edit" />);
  expect(((await screen.findByPlaceholderText('Post title')) as HTMLInputElement).value).toBe('My draft');
  expect(content().value).toBe('Draft body');
});

it('keeps the slug of an existing post when its title changes', async () => {
  db.rows = [draft()];
  window.history.replaceState(null, '', '/editor/edit/?id=draft-1');
  render(<PostEditor mode="edit" />);
  await screen.findByPlaceholderText('Post title');
  set(title(), 'Renamed');
  expect(slug().value).toBe('my-draft');
});

it('keeps unsaved edits when the login token refreshes', async () => {
  db.rows = [draft()];
  window.history.replaceState(null, '', '/editor/edit/?id=draft-1');
  render(<PostEditor mode="edit" />);
  await screen.findByPlaceholderText('Post title');
  set(content(), 'Unsaved work');
  await act(async () => db.emitAuth(null));
  expect(content().value).toBe('Unsaved work');
});

it('shows no form when the post cannot be loaded', async () => {
  window.history.replaceState(null, '', '/editor/edit/?id=missing');
  render(<PostEditor mode="edit" />);
  await screen.findByText('Post not found');
  expect(screen.queryByText('Save as Draft')).toBeNull();
});
