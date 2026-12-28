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
  rebuilds: 0,
  rebuildWorks: true,
}));

vi.mock('../src/lib/supabase', () => {
  const session = () => ({ user: { id: 'me', email: 'me@example.com' } });

  const query = () => {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let values: Row = {};
    const filters: [string, unknown][] = [];

    const run = () => {
      const matches = db.rows.filter((r) => filters.every(([k, v]) => r[k] === v));
      const id = op === 'update' ? matches[0]?.id : undefined;
      if (op === 'delete') db.rows = db.rows.filter((r) => !matches.includes(r));
      if ((op === 'insert' || op === 'update') && db.rows.some((r) => r.slug === values.slug && r.id !== id)) {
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
      delete: () => ((op = 'delete'), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      single: async () => {
        const { data, error } = run();
        if (error) return { data: null, error };
        return data?.length === 1
          ? { data: data[0], error: null }
          : { data: null, error: { code: 'PGRST116', message: 'Cannot coerce the result' } };
      },
      then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };

  return {
    supabase: {
      from: query,
      functions: {
        invoke: async () => {
          db.rebuilds++;
          return db.rebuildWorks
            ? { data: { ok: true }, error: null }
            : { data: null, error: new Error('refused') };
        },
      },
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
  db.rebuilds = 0;
  db.rebuildWorks = true;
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
  await screen.findByText('Draft saved.');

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

const openPost = async (over: Row = {}) => {
  db.rows = [draft(over)];
  window.history.replaceState(null, '', '/editor/edit/?id=draft-1');
  render(<PostEditor mode="edit" />);
  await screen.findByPlaceholderText('Post title');
};
const leavingAsks = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

it('updates a published post without unpublishing it or changing its date', async () => {
  await openPost({ published: true, published_at: '2026-01-05T00:00:00Z' });
  expect(screen.queryByText('Save as Draft')).toBeNull();
  set(content(), 'Typo fixed');
  fireEvent.click(screen.getByText('Update Post'));
  await screen.findByText(/^Post updated\./);
  expect(db.rows[0]).toMatchObject({
    content: 'Typo fixed',
    published: true,
    published_at: '2026-01-05T00:00:00Z',
  });
});

it('publishes a draft, then offers to unpublish it', async () => {
  await openPost();
  fireEvent.click(screen.getByText('Publish'));
  await screen.findByText(/^Post published\./);
  expect(db.rows[0].published).toBe(true);
  expect(db.rows[0].published_at).toBeTruthy();

  fireEvent.click(screen.getByText('Unpublish'));
  await screen.findByText(/^Post unpublished/);
  expect(db.rows[0]).toMatchObject({ published: false, published_at: null });
});

it('reports an update that saved nothing', async () => {
  await openPost();
  db.rows = [];
  set(content(), 'Lost?');
  await saveDraft();
  await screen.findByText(/^Nothing was saved/);
  expect(leavingAsks()).toBe(true);
});

it('asks before leaving only while there are unsaved changes', async () => {
  await openPost();
  expect(leavingAsks()).toBe(false);
  set(content(), 'New text');
  expect(leavingAsks()).toBe(true);
  await saveDraft();
  await screen.findByText('Draft saved.');
  expect(leavingAsks()).toBe(false);

  set(content(), 'More');
  expect(screen.queryByText('Draft saved.')).toBeNull();
});

it('cleans up a typed slug that would break the site build', async () => {
  await renderNew();
  type(title(), 'Post');
  set(content(), 'Body');
  set(slug(), 'Café Notes/1');
  await saveDraft();
  await screen.findByText('Draft saved.');
  expect(db.rows[0].slug).toBe('cafe-notes1');
  expect(slug().value).toBe('cafe-notes1');
});

it('leaves the slug of a saved post alone', async () => {
  await openPost({ slug: 'Old_Style' });
  fireEvent.blur(slug());
  set(content(), 'Changed');
  await saveDraft();
  await screen.findByText('Draft saved.');
  expect(db.rows[0].slug).toBe('Old_Style');
});

it('says which fields are missing', async () => {
  await renderNew();
  set(title(), '안녕하세요');
  set(content(), 'Body');
  await saveDraft();
  await screen.findByText('Before saving, add a slug (letters a-z and numbers).');
});

it('previews posts with the renderer of the published page', async () => {
  await openPost({ content: '<details><summary>More</summary>Text</details><script>x</script>' });
  const preview = await screen.findByTestId('preview');
  expect(preview.querySelector('details summary')?.textContent).toBe('More');
  expect(preview.querySelector('script')).toBeNull();
});

it('formats the selection from the toolbar and with a shortcut', async () => {
  await openPost({ content: 'one two' });
  content().setSelectionRange(4, 7);
  fireEvent.click(screen.getByLabelText('Bold'));
  expect(content().value).toBe('one **two**');
  expect((await screen.findByTestId('preview')).querySelector('strong')?.textContent).toBe('two');

  content().setSelectionRange(0, 3);
  fireEvent.keyDown(content(), { key: 'i', code: 'KeyI', ctrlKey: true });
  expect(content().value).toBe('_one_ **two**');
  expect(leavingAsks()).toBe(true);
});

it('continues a list on Enter, but not while a character is being composed', async () => {
  await openPost({ content: '- 한' });
  content().setSelectionRange(3, 3);
  fireEvent.keyDown(content(), { key: 'Enter', isComposing: true });
  expect(content().value).toBe('- 한');
  fireEvent.keyDown(content(), { key: 'Enter' });
  expect(content().value).toBe('- 한\n- ');
});

it('finds an option in the guide and inserts it', async () => {
  await openPost({ content: 'one' });
  content().setSelectionRange(0, 3);
  fireEvent.click(screen.getByText('Guide'));
  set(screen.getByLabelText('Search markdown options'), 'highl');
  expect(screen.queryByLabelText('Insert Table')).toBeNull();
  fireEvent.click(screen.getByLabelText('Insert Highlight'));
  expect(content().value).toBe('<mark>one</mark>');

  fireEvent.keyDown(screen.getByLabelText('Search markdown options'), { key: 'Escape' });
  expect(screen.queryByLabelText('Markdown guide')).toBeNull();
  expect(document.activeElement).toBe(screen.getByText('Guide'));
});

it('rebuilds the site when a published post changes, but not for drafts', async () => {
  await openPost();
  set(content(), 'Draft text');
  await saveDraft();
  await screen.findByText('Draft saved.');
  expect(db.rebuilds).toBe(0);

  fireEvent.click(screen.getByText('Publish'));
  await screen.findByText(/^Post published\. Your site is rebuilding/);
  expect(db.rebuilds).toBe(1);
  fireEvent.click(screen.getByText('Unpublish'));
  await screen.findByText(/^Post unpublished .* Your site is rebuilding/);
  expect(db.rebuilds).toBe(2);
});

it('still saves the post when the rebuild cannot start', async () => {
  db.rebuildWorks = false;
  await openPost();
  fireEvent.click(screen.getByText('Publish'));
  await screen.findByText(/^Post published\. A rebuild could not be started/);
  expect(db.rows[0].published).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('rebuilds the site when a published post is deleted', async () => {
  vi.stubGlobal('confirm', () => true);
  db.rows = [draft({ published: true }), draft({ id: 'draft-2', slug: 'other', title: 'Other' })];
  render(<EditorPostList />);
  fireEvent.click((await screen.findAllByText('Delete'))[1]);
  await waitFor(() => expect(db.rows).toHaveLength(1));
  expect(db.rebuilds).toBe(0);
  fireEvent.click(await screen.findByText('Delete'));
  await screen.findByText(/^Post deleted\. Your site is rebuilding/);
  expect(db.rebuilds).toBe(1);
  vi.unstubAllGlobals();
});
