import { useDeferredValue, useId, useMemo, useState } from 'react';
import ErrorBoundary from './ErrorBoundary';
import { renderMarkdown } from '../lib/renderMarkdown';

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

// The textarea and the hidden copy of its text must wrap identically.
const TEXT_BOX = 'field col-start-1 row-start-1 min-h-80 w-full min-w-0 py-3 pl-4 font-mono';

export default function MarkdownEditor({
  value,
  onChange,
  placeholder = 'Write your post content in markdown...',
}: MarkdownEditorProps) {
  const [showPreview, setShowPreview] = useState(true);
  const textareaId = useId();
  // Typing stays responsive in long posts: the preview catches up when idle.
  const deferredValue = useDeferredValue(value);
  // The same renderer as the published page, so the preview shows what readers get.
  const html = useMemo(
    () => (showPreview ? renderMarkdown(deferredValue) : ''),
    [showPreview, deferredValue]
  );

  return (
    <ErrorBoundary>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-title">Content</h3>
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            className="btn btn-outline px-3 py-1"
          >
            {showPreview ? 'Hide Preview' : 'Show Preview'}
          </button>
        </div>

        <div className={`grid grid-cols-1 gap-4 ${showPreview ? 'sm:grid-cols-2' : ''}`}>
          <div className="min-w-0">
            <label htmlFor={textareaId} className="mb-2 block text-xs font-medium text-ink-muted">
              Markdown
            </label>
            {/* The hidden copy sets the height, so the browser keeps the box as tall as
                its text and everything below it moves along, at any width or zoom. */}
            <div className="grid grid-cols-1">
              <div
                aria-hidden="true"
                className={`${TEXT_BOX} invisible whitespace-pre-wrap break-words pr-6`}
              >
                {`${value}\n `}
              </div>
              <textarea
                id={textareaId}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                className={`${TEXT_BOX} resize-none overflow-hidden pr-4`}
              />
            </div>
          </div>

          {showPreview && (
            <div className="min-w-0">
              <p className="mb-2 text-xs font-medium text-ink-muted">Preview</p>
              <div className="overflow-x-auto rounded border bg-surface px-4 py-3">
                {html ? (
                  <div
                    data-testid="preview"
                    className="prose prose-sm max-w-none break-words"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                ) : (
                  <p className="text-sm text-ink-muted">Preview will appear here...</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
