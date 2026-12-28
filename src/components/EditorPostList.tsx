import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/useAuth';
import { getBasePath } from '../lib/useBasePath';
import { rebuildSite } from '../lib/siteRebuild';
import ErrorBoundary from './ErrorBoundary';

interface Post {
  id: string;
  title: string;
  slug: string;
  published: boolean;
  created_at: string;
  updated_at: string;
}

export default function EditorPostList() {
  const { session } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;

    const fetchPosts = async () => {
      try {
        const { data, error: fetchError } = await supabase
          .from('posts')
          .select('id, title, slug, published, created_at, updated_at')
          .eq('author_id', session.user?.id)
          .order('updated_at', { ascending: false });

        if (fetchError) throw fetchError;
        setPosts(data || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch posts');
      } finally {
        setLoading(false);
      }
    };

    fetchPosts();
  }, [session]);

  const handleDelete = async ({ id, published }: Post) => {
    if (!confirm('Are you sure you want to delete this post?')) return;

    setError(null);
    setNotice(null);

    try {
      const { error: deleteError } = await supabase
        .from('posts')
        .delete()
        .eq('id', id);

      if (deleteError) throw deleteError;

      setPosts((prev) => prev.filter((p) => p.id !== id));
      if (published) setNotice(`Post deleted. ${await rebuildSite()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete post');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-ink-muted">Loading posts...</div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="space-y-6">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-heading">My Posts</h2>
          <a
            href={getBasePath('/editor/new')}
            className="btn btn-primary"
          >
            + New Post
          </a>
        </div>

      {error && (
        <div className="alert border-danger text-danger">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="alert border-success text-success">
          {notice}
        </div>
      )}

      {posts.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-ink-muted mb-4">No posts yet</p>
          <a
            href={getBasePath('/editor/new')}
            className="btn btn-primary"
          >
            Create your first post
          </a>
        </div>
      ) : (
        <div className="grid gap-4">
          {posts.map((post) => (
            <div
              key={post.id}
              className="card p-6"
            >
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                <div className="flex-1 min-w-0">
                  <h3 className="text-title truncate">
                    {post.title}
                  </h3>
                  <p className="text-ink-muted text-sm mt-1">{post.slug}</p>
                  <div className="flex gap-2 mt-2 flex-wrap">
                    <span
                      className={`badge ${
                        post.published
                          ? 'border-success text-success'
                          : 'text-ink-muted'
                      }`}
                    >
                      {post.published ? 'Published' : 'Draft'}
                    </span>
                    <span className="badge text-ink-muted">
                      {new Date(post.updated_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <a
                    href={getBasePath(`/editor/edit/?id=${post.id}`)}
                    className="btn btn-primary"
                  >
                    Edit
                  </a>
                  <button
                    onClick={() => handleDelete(post)}
                    className="btn btn-danger"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </ErrorBoundary>
    );
  } 
