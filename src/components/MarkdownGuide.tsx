import { useMemo, useState } from 'react';
import { GUIDE } from '../lib/markdownGuide';
import { shortcutLabel, type MarkdownCommand } from '../lib/markdownCommands';
import { renderMarkdown } from '../lib/renderMarkdown';

interface MarkdownGuideProps {
  id: string;
  mac: boolean;
  onInsert: (command: MarkdownCommand) => void;
  onClose: () => void;
}

const EXAMPLES = GUIDE.flatMap(({ entries }) => entries);

/** Every markdown option with its syntax and result; choosing one inserts it. */
export default function MarkdownGuide({ id, mac, onInsert, onClose }: MarkdownGuideProps) {
  const [query, setQuery] = useState('');
  const html = useMemo(
    () => new Map(EXAMPLES.map((e) => [e.command.id, renderMarkdown(e.example)])),
    []
  );

  const words = query.trim().toLowerCase();
  const groups = GUIDE.map(({ title, entries }) => ({
    title,
    entries: entries.filter(({ command, example }) =>
      `${title} ${command.label} ${example}`.toLowerCase().includes(words)
    ),
  })).filter(({ entries }) => entries.length > 0);

  return (
    // A sheet at the bottom on phones, and a panel in the right margin on wide screens.
    <aside
      id={id}
      aria-label="Markdown guide"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed inset-x-0 bottom-0 z-20 flex max-h-[60vh] flex-col rounded-t-lg border bg-surface-raised shadow-lg sm:inset-x-auto sm:bottom-4 sm:right-2 sm:max-h-[75vh] sm:w-60 sm:rounded-lg"
    >
      <div className="space-y-2 border-b p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Markdown guide</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close markdown guide"
            className="-m-1 inline-flex h-8 w-8 items-center justify-center rounded text-lg text-ink-muted hover:bg-surface-sunken"
          >
            ×
          </button>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search, e.g. table"
          aria-label="Search markdown options"
          className="field w-full py-1"
        />
      </div>

      <div className="overflow-y-auto overscroll-contain p-3">
        {groups.length === 0 && <p className="text-sm text-ink-muted">No matching option.</p>}
        {groups.map(({ title, entries }) => (
          <section key={title} className="mb-4 last:mb-0">
            <h4 className="mb-1 text-xs font-medium text-ink-muted">{title}</h4>
            <ul className="space-y-2">
              {entries.map(({ command, example, note }) => (
                <li
                  key={command.id}
                  className="relative rounded border p-2 focus-within:border-primary hover:border-primary"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    {/* The button covers the whole card. */}
                    <button
                      type="button"
                      aria-label={`Insert ${command.label}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onInsert(command)}
                      className="text-left text-sm font-medium after:absolute after:inset-0"
                    >
                      {command.label}
                    </button>
                    <span className="shrink-0 text-xs text-ink-muted">
                      {shortcutLabel(command, mac)}
                    </span>
                  </div>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-xs text-ink-muted [font-variant-ligatures:none]">
                    {example}
                  </pre>
                  {/* Only a picture of the result: its links must not be followed. */}
                  <div
                    {...{ inert: '' }}
                    data-example={command.id}
                    className="prose prose-sm mt-1 max-w-none break-words border-t pt-1 [&>*]:!my-1 [&_img]:!my-0 [&_img]:h-6"
                    dangerouslySetInnerHTML={{ __html: html.get(command.id)! }}
                  />
                  {note && <p className="mt-1 text-xs text-ink-muted">{note}</p>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}
