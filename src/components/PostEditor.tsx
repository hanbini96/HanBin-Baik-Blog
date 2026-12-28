import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/useAuth';
import { getBasePath } from '../lib/useBasePath';
import { generateSlug } from '../lib/slug';
import MarkdownEditor from './MarkdownEditor';
import ErrorBoundary from './ErrorBoundary';

interface PostEditorProps {
  /** 'edit' loads the post named by `?id=` in the page URL. */
  mode: 'new' | 'edit';
}

interface Post {
  id: string;
  title: string;
  slug: string;
  content: string;
  published: boolean;
  published_at: string | null;
}

const EMPTY_POST: Post = {
  id: '',
  title: '',
  slug: '',
  content: '',
  published: false,
  published_at: null,
};

export default function PostEditor({ mode }: PostEditorProps) {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const [post, setPost] = useState<Post>(EMPTY_POST);
  // What the database holds, to tell whether there are unsaved changes.
  const [saved, setSaved] = useState<Post>(EMPTY_POST);
  const [loading, setLoading] = useState(mode === 'edit');
  const [loadFailed, setLoadFailed] = useState(false);
  // The slug follows the title until it is typed by hand or loaded with a post.
  const [slugLocked, setSlugLocked] = useState(mode === 'edit');
  const [saving, setSaving] = useState<'draft' | 'publish' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const dirty =
    post.title !== saved.title || post.slug !== saved.slug || post.content !== saved.content;

  // The browser asks before a reload, a closed tab or a link throws away edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // Older Safari and Chrome only ask when this is set.
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = (changes: Partial<Post>) => {
    setSuccess(null);
    setPost((prev) => ({ ...prev, ...changes }));
  };

  // Keyed on the user id, not the session: Supabase issues a new session object
  // on every token refresh, and reloading then would discard unsaved edits.
  useEffect(() => {
    if (mode !== 'edit' || !userId) return;

    const fetchPost = async () => {
      try {
        const postId = new URLSearchParams(window.location.search).get('id');
        if (!postId) {
          setError('No post selected. Go back and choose a post to edit.');
          setLoadFailed(true);
          return;
        }

        const { data, error: fetchError } = await supabase
          .from('posts')
          .select('*')
          .eq('id', postId)
          .eq('author_id', userId)
          .single();

        if (fetchError) throw fetchError;
        setPost(data);
        setSaved(data);
      } catch (err) {
        const { code, message } = err as { code?: string; message?: string };
        setError(code === 'PGRST116' ? 'Post not found' : message || 'Failed to load post');
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    };

    fetchPost();
  }, [mode, userId]);

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const title = e.target.value;
    edit(slugLocked ? { title } : { title, slug: generateSlug(title) });
  };

  const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const slug = e.target.value;
    // Clearing the field hands the slug back to the title.
    setSlugLocked(slug !== '');
    edit({ slug });
  };

  // A slug with a slash or space makes the site build fail, so clean up what was
  // typed. A slug that is already saved stays as it is, because it is a live URL.
  const cleanSlug = () => (post.slug === saved.slug ? post.slug : generateSlug(post.slug));

  const handleSave = async (publish: boolean) => {
    const slug = cleanSlug();
    const missing = [
      !post.title.trim() && 'a title',
      !slug && 'a slug (letters a-z and numbers)',
      !post.content.trim() && 'some content',
    ].filter(Boolean);

    setSuccess(null);
    if (!session) {
      setError('You are signed out. Sign in again to save.');
      return;
    }
    if (missing.length > 0) {
      setError(`Before saving, add ${missing.join(', ')}.`);
      return;
    }

    setSaving(publish ? 'publish' : 'draft');
    setError(null);

    const values = {
      title: post.title,
      slug,
      content: post.content,
      published: publish,
      // Updating a published post keeps its original date.
      published_at: publish
        ? (saved.published && saved.published_at) || new Date().toISOString()
        : null,
    };

    try {
      let id = post.id;
      if (id) {
        // Reading the row back catches an update that matched nothing, which
        // Supabase does not report as an error.
        const { error: updateError } = await supabase
          .from('posts')
          .update({ ...values, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('id')
          .single();

        if (updateError) throw updateError;
      } else {
        const { data: created, error: createError } = await supabase
          .from('posts')
          .insert([{ ...values, author_id: userId }])
          .select('id')
          .single();

        if (createError) throw createError;

        // Later saves, and a page reload, must edit this row rather than add another.
        id = created.id;
        window.history.replaceState(null, '', getBasePath(`/editor/edit/?id=${id}`));
      }

      // Only what was sent is saved: text typed during the request stays unsaved.
      setSaved({ ...values, id });
      setPost((prev) => ({
        ...prev,
        id,
        slug: prev.slug === post.slug ? slug : prev.slug,
        published: values.published,
        published_at: values.published_at,
      }));
      setSlugLocked(true);

      if (publish) {
        setSuccess(
          `${saved.published ? 'Post updated.' : 'Post published.'} Your site shows it after its next scheduled rebuild, which can take a few hours.`
        );
      } else {
        setSuccess(
          saved.published
            ? 'Post unpublished and kept as a draft. Its page goes away after the next site rebuild.'
            : 'Draft saved.'
        );
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        // Postgres' unique violation; slug is the only unique field we send.
        setError('Another post already uses this slug. Choose a different one.');
      } else if (code === 'PGRST116') {
        setError(
          'Nothing was saved. This post may have been deleted, or your account cannot edit it. Copy your text before leaving.'
        );
      } else {
        // Supabase errors are plain objects in some versions, not Error instances.
        setError((err as { message?: string })?.message || 'Failed to save post');
      }
    } finally {
      setSaving(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-ink-muted">Loading post...</div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="space-y-6">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-heading">
            {mode === 'edit' || post.id ? 'Edit Post' : 'Create New Post'}
          </h2>
          <a
            href={getBasePath('/editor')}
            className="btn btn-outline"
          >
            ← Back
          </a>
        </div>

      {loadFailed && (
        <div role="alert" className="alert border-danger text-danger">
          {error}
        </div>
      )}

      {!loadFailed && (
      <div className="card p-4 space-y-6 sm:p-6">
        {/* Title */}
        <div>
          <label htmlFor="post-title" className="block text-sm font-medium mb-2">
            Title *
          </label>
          <input
            id="post-title"
            type="text"
            value={post.title}
            onChange={handleTitleChange}
            placeholder="Post title"
            className="field w-full"
          />
        </div>

        {/* Slug */}
        <div>
          <label htmlFor="post-slug" className="block text-sm font-medium mb-2">
            Slug *
          </label>
          <input
            id="post-slug"
            type="text"
            value={post.slug}
            onChange={handleSlugChange}
            onBlur={() => setPost((prev) => ({ ...prev, slug: cleanSlug() }))}
            placeholder="post-slug"
            className="field w-full"
          />
          <p className="text-xs text-ink-muted mt-1">
            URL-friendly identifier for your post
          </p>
        </div>

        {/* Markdown Editor */}
        <MarkdownEditor
          value={post.content}
          onChange={(content) => edit({ content })}
        />

        {/* Next to the buttons, because the top of a long post is out of view. */}
        <div className="space-y-4 border-t pt-6">
          {error && (
            <div role="alert" className="alert border-danger text-danger">
              {error}
            </div>
          )}
          {success && (
            <div role="status" className="alert border-success text-success">
              {success}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving !== null}
              className="btn btn-outline px-6"
            >
              {saving === 'draft' ? 'Saving...' : saved.published ? 'Unpublish' : 'Save as Draft'}
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving !== null}
              className="btn btn-primary px-6"
            >
              {saving === 'publish' ? 'Saving...' : saved.published ? 'Update Post' : 'Publish'}
            </button>
            {dirty && <span className="text-sm text-ink-muted">Unsaved changes</span>}
          </div>
        </div>
      </div>
      )}
    </div>
  </ErrorBoundary>
    );
  } 
