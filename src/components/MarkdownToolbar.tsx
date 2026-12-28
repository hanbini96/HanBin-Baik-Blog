import { useEffect, useState } from 'react';
import { COMMAND_GROUPS, shortcutLabel, type MarkdownCommand } from '../lib/markdownCommands';

interface MarkdownToolbarProps {
  onCommand: (command: MarkdownCommand) => void;
}

// Stroke paths on a 24px grid.
const ICONS: Record<string, string> = {
  strike: 'M4 12h16M16 7a4 3 0 0 0-4-2c-3 0-5 1.5-5 3.5 0 1.5 1 2.5 3 3.5M8 17a4 3 0 0 0 4 2c3 0 5-1.5 5-3.5 0-1.5-.5-2.5-2-3.5',
  code: 'm8 7-5 5 5 5M16 7l5 5-5 5',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 6 6l1-1',
  image: 'M4 5h16v14H4zM4 16l5-5 5 5 2-2 4 4M15 9h.01',
  bullets: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  numbers: 'M10 6h10M10 12h10M10 18h10M4 4l1.5-.5V9M3.5 15h3l-3 4h3',
  tasks: 'M12 6h8M12 17h8M3 6l2 2 4-4M4 14h5v5H4z',
  quote: 'M5 5v14M10 8h10M10 12h10M10 16h6',
  codeblock: 'M4 4h16v16H4zM10 9l-3 3 3 3M14 9l3 3-3 3',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M12 5v14',
  divider: 'M4 12h16M8 6h8M8 18h8',
};
const LETTERS: Record<string, [text: string, className: string]> = {
  heading2: ['H2', 'text-sm font-semibold'],
  heading3: ['H3', 'text-xs font-semibold'],
  bold: ['B', 'text-base font-bold'],
  italic: ['I', 'text-base font-serif italic'],
};

export default function MarkdownToolbar({ onCommand }: MarkdownToolbarProps) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);

  return (
    <div
      role="group"
      aria-label="Markdown formatting"
      className="flex overflow-x-auto rounded border bg-surface p-1 sm:flex-wrap"
    >
      {COMMAND_GROUPS.map((group) => (
        <div
          key={group[0].id}
          className="flex shrink-0 border-r px-1 first:pl-0 last:border-r-0 last:pr-0"
        >
          {group.map((command) => {
            const keys = shortcutLabel(command, mac);
            const letter = LETTERS[command.id];
            return (
              <button
                key={command.id}
                type="button"
                title={keys ? `${command.label} (${keys})` : command.label}
                aria-label={command.label}
                // Keeps the text focused, so a phone's keyboard stays open.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onCommand(command)}
                className="inline-flex h-10 w-10 items-center justify-center rounded text-ink hover:bg-surface-sunken sm:h-8 sm:w-8"
              >
                {letter ? (
                  <span aria-hidden="true" className={letter[1]}>
                    {letter[0]}
                  </span>
                ) : (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-[18px] w-[18px]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={ICONS[command.id]} />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
