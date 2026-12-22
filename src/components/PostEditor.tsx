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
}

export default function PostEditor({ mode }: PostEditorProps) {
  const { session } = useAuth();
  const userId = session?.user?.id;
  const [post, setPost] = useState<Post>({
    id: '',
    title: '',
    slug: '',
    content: '',
    published: false,
  });
  const [loading, setLoading] = useState(mode === 'edit');
  const [loadFailed, setLoadFailed] = useState(false);
  // The slug follows the title until it is typed by hand or loaded with a post.
  const [slugLocked, setSlugLocked] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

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
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load post');
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    };

    fetchPost();
  }, [mode, userId]);

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const title = e.target.value;
    setPost((prev) => ({
      ...prev,
      title,
      slug: slugLocked ? prev.slug : generateSlug(title),
    }));
  };

  const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const slug = e.target.value;
    // Clearing the field hands the slug back to the title.
    setSlugLocked(slug !== '');
    setPost((prev) => ({ ...prev, slug }));
  };

  const handleSave = async (publish: boolean = false) => {
    if (!session || !post.title || !post.slug || !post.content) {
      setError('Please fill in all required fields');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      if (post.id) {
        // Update existing post
        const { error: updateError } = await supabase
          .from('posts')
          .update({
            title: post.title,
            slug: post.slug,
            content: post.content,
            published: publish,
            published_at: publish ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', post.id);

        if (updateError) throw updateError;
      } else {
        // Create new post
        const { data: created, error: createError } = await supabase
          .from('posts')
          .insert([
            {
              title: post.title,
              slug: post.slug,
              content: post.content,
              published: publish,
              published_at: publish ? new Date().toISOString() : null,
              author_id: userId,
            },
          ])
          .select('id')
          .single();

        if (createError) throw createError;

        // Later saves, and a page reload, must edit this row rather than add another.
        setPost((prev) => ({ ...prev, id: created.id }));
        window.history.replaceState(null, '', getBasePath(`/editor/edit/?id=${created.id}`));
      }

      setSuccess(true);
      if (publish) {
        setTimeout(() => {
          window.location.href = getBasePath('/editor');
        }, 1500);
      }
    } catch (err) {
      // 23505 is Postgres' unique violation; slug is the only unique field we send.
      if ((err as { code?: string })?.code === '23505') {
        setError('Another post already uses this slug. Choose a different one.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to save post');
      }
    } finally {
      setSaving(false);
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

      {error && (
        <div className="alert border-danger text-danger">
          {error}
        </div>
      )}

      {success && (
        <div className="alert border-success text-success">
          Post saved successfully!
        </div>
      )}

      {!loadFailed && (
      <div className="card p-6 space-y-6">
        {/* Title */}
        <div>
          <label className="block text-sm font-medium mb-2">
            Title *
          </label>
          <input
            type="text"
            value={post.title}
            onChange={handleTitleChange}
            placeholder="Post title"
            className="field w-full"
          />
        </div>

        {/* Slug */}
        <div>
          <label className="block text-sm font-medium mb-2">
            Slug *
          </label>
          <input
            type="text"
            value={post.slug}
            onChange={handleSlugChange}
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
          onChange={(content) => setPost((prev) => ({ ...prev, content }))}
        />

        {/* Buttons */}
        <div className="flex gap-4 pt-6 border-t">
          <button
            onClick={() => handleSave(false)}
            disabled={saving}
            className="btn btn-outline px-6"
          >
            {saving ? 'Saving...' : 'Save as Draft'}
          </button>
          <button
            onClick={() => handleSave(true)}
            disabled={saving}
            className="btn btn-primary px-6"
          >
            {saving ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>
      )}
    </div>
  </ErrorBoundary>
    );
  } 
