/**
 * The editor's markdown commands. Each one is a pure function from the text and
 * the selection to one replacement, so the toolbar, the shortcuts and the tests
 * all share it.
 */
export interface Selection {
  value: string;
  start: number;
  end: number;
}

/** Replace `from`..`to` with `text`, then select `selectStart`..`selectEnd`. */
export interface TextEdit {
  from: number;
  to: number;
  text: string;
  selectStart: number;
  selectEnd: number;
}

export interface MarkdownCommand {
  id: string;
  label: string;
  /** Pressed with Ctrl, or Cmd on a Mac. `code` is a KeyboardEvent.code. */
  shortcut?: { code: string; key: string; shift?: boolean };
  run: (selection: Selection) => TextEdit;
}

/** Put markers around the selection, or take them away when they are already there. */
export const wrapSelection =
  (open: string, placeholder: string, close = open) =>
  ({ value, start, end }: Selection): TextEdit => {
    // Markdown ignores a marker that has a space on its inner side.
    while (start < end && /\s/.test(value[start])) start++;
    while (end > start && /\s/.test(value[end - 1])) end--;
    const selected = value.slice(start, end);

    if (value.slice(0, start).endsWith(open) && value.slice(end).startsWith(close)) {
      const from = start - open.length;
      return {
        from,
        to: end + close.length,
        text: selected,
        selectStart: from,
        selectEnd: from + selected.length,
      };
    }
    if (
      selected.length > open.length + close.length &&
      selected.startsWith(open) &&
      selected.endsWith(close)
    ) {
      const text = selected.slice(open.length, -close.length);
      return { from: start, to: end, text, selectStart: start, selectEnd: start + text.length };
    }
    const text = selected || placeholder;
    const selectStart = start + open.length;
    return {
      from: start,
      to: end,
      text: open + text + close,
      selectStart,
      selectEnd: selectStart + text.length,
    };
  };

const LIST_OR_HEADING = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] |#{1,6} )/;
const QUOTE = /^(\s*)> ?/;

/** Start every selected line with a prefix, or take it away when all lines have it. */
const prefixLines =
  (prefix: (index: number) => string, own: RegExp, replaces: RegExp) =>
  ({ value, start, end }: Selection): TextEdit => {
    const from = value.lastIndexOf('\n', start - 1) + 1;
    // A selection that ends right after a line break does not include the next line.
    const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
    const lineEnd = value.indexOf('\n', last);
    const to = lineEnd === -1 ? value.length : lineEnd;

    const lines = value.slice(from, to).split('\n');
    const filled = lines.filter((line) => line.trim());
    const remove = filled.length > 0 && filled.every((line) => own.test(line));
    let index = 0;
    const text = lines
      .map((line) => {
        if (!line.trim() && lines.length > 1) return line;
        if (remove) return line.replace(own, '$1');
        const indent = line.match(/^\s*/)![0];
        return indent + prefix(index++) + line.replace(replaces, '$1').slice(indent.length);
      })
      .join('\n');

    if (start !== end) {
      return { from, to, text, selectStart: from, selectEnd: from + text.length };
    }
    const caret = Math.max(from, start + text.length - (to - from));
    return { from, to, text, selectStart: caret, selectEnd: caret };
  };

const heading = (level: number) =>
  prefixLines(() => `${'#'.repeat(level)} `, new RegExp(`^(\\s*)#{${level}} `), LIST_OR_HEADING);

/** Replace the selection with a block that has blank lines around it. */
export function insertBlock(
  { value, start, end }: Selection,
  text: string,
  selectFrom: number,
  selectLength: number
): TextEdit {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = !before.trim() || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const selectStart = start + lead.length + selectFrom;
  return {
    from: start,
    to: end,
    text: lead + text + trail,
    selectStart,
    selectEnd: selectStart + selectLength,
  };
}

function link({ value, start, end }: Selection): TextEdit {
  const selected = value.slice(start, end);
  const isUrl = /^(https?:\/\/|mailto:)\S+$/.test(selected);
  const label = isUrl || !selected ? 'link text' : selected;
  const url = isUrl ? selected : 'https://';
  // Select the part that still has to be typed.
  const selectStart = isUrl || !selected ? start + 1 : start + label.length + 3;
  return {
    from: start,
    to: end,
    text: `[${label}](${url})`,
    selectStart,
    selectEnd: selectStart + (isUrl || !selected ? label : url).length,
  };
}

function image({ value, start, end }: Selection): TextEdit {
  const alt = value.slice(start, end) || 'describe the image';
  const selectStart = start + alt.length + 4;
  return {
    from: start,
    to: end,
    text: `![${alt}](https://)`,
    selectStart,
    selectEnd: selectStart + 'https://'.length,
  };
}

function codeBlock(selection: Selection): TextEdit {
  const code = selection.value.slice(selection.start, selection.end).replace(/^\n+|\n+$/g, '') || 'code';
  // The fence must be longer than any run of backticks inside it.
  const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return insertBlock(selection, `${fence}\n${code}\n${fence}`, fence.length + 1, code.length);
}

function table(selection: Selection): TextEdit {
  // Insert after the selection rather than over it.
  const at = { ...selection, start: selection.end };
  return insertBlock(at, '| Column 1 | Column 2 |\n| --- | --- |\n| Text | Text |', 2, 'Column 1'.length);
}

function divider(selection: Selection): TextEdit {
  const edit = insertBlock({ ...selection, start: selection.end }, '---', 0, 0);
  const caret = edit.from + edit.text.length;
  return { ...edit, selectStart: caret, selectEnd: caret };
}

/** In toolbar order; each inner list is one group of buttons. */
export const COMMAND_GROUPS: MarkdownCommand[][] = [
  [
    { id: 'heading2', label: 'Heading', run: heading(2) },
    { id: 'heading3', label: 'Subheading', run: heading(3) },
  ],
  [
    { id: 'bold', label: 'Bold', shortcut: { code: 'KeyB', key: 'B' }, run: wrapSelection('**', 'bold text') },
    { id: 'italic', label: 'Italic', shortcut: { code: 'KeyI', key: 'I' }, run: wrapSelection('_', 'italic text') },
    { id: 'strike', label: 'Strikethrough', run: wrapSelection('~~', 'crossed out') },
    { id: 'code', label: 'Inline code', shortcut: { code: 'KeyE', key: 'E' }, run: wrapSelection('`', 'code') },
  ],
  [
    { id: 'link', label: 'Link', shortcut: { code: 'KeyK', key: 'K' }, run: link },
    { id: 'image', label: 'Image', run: image },
  ],
  [
    {
      id: 'bullets',
      label: 'Bullet list',
      shortcut: { code: 'Digit8', key: '8', shift: true },
      run: prefixLines(() => '- ', /^(\s*)[-*+] (?!\[[ xX]\] )/, LIST_OR_HEADING),
    },
    {
      id: 'numbers',
      label: 'Numbered list',
      shortcut: { code: 'Digit7', key: '7', shift: true },
      run: prefixLines((i) => `${i + 1}. `, /^(\s*)\d+[.)] /, LIST_OR_HEADING),
    },
    {
      id: 'tasks',
      label: 'Task list',
      run: prefixLines(() => '- [ ] ', /^(\s*)[-*+] \[[ xX]\] /, LIST_OR_HEADING),
    },
    {
      id: 'quote',
      label: 'Quote',
      shortcut: { code: 'Digit9', key: '9', shift: true },
      run: prefixLines(() => '> ', QUOTE, QUOTE),
    },
  ],
  [
    { id: 'codeblock', label: 'Code block', run: codeBlock },
    { id: 'table', label: 'Table', run: table },
    { id: 'divider', label: 'Divider', run: divider },
  ],
];

const COMMANDS = COMMAND_GROUPS.flat();

type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'
>;

export function commandForKey(e: KeyPress): MarkdownCommand | undefined {
  // AltGr reports Ctrl+Alt on Windows and types characters, so Alt never matches.
  if (e.altKey || e.ctrlKey === e.metaKey) return undefined;
  return COMMANDS.find(({ shortcut }) => {
    if (!shortcut || Boolean(shortcut.shift) !== e.shiftKey) return false;
    // Letters go by the typed key, so they also work on non-QWERTY layouts, or by
    // position when the layout has no Latin letters (Korean, for example).
    return /^[a-z]$/i.test(e.key)
      ? e.key.toLowerCase() === shortcut.key.toLowerCase()
      : e.code === shortcut.code;
  });
}

export function shortcutLabel({ shortcut }: MarkdownCommand, mac: boolean): string {
  if (!shortcut) return '';
  return mac
    ? `${shortcut.shift ? '⇧' : ''}⌘${shortcut.key}`
    : `Ctrl+${shortcut.shift ? 'Shift+' : ''}${shortcut.key}`;
}

/** Enter inside a list or quote starts the next item; on an empty item it ends the list. */
export function continueList({ value, start, end }: Selection): TextEdit | null {
  if (start !== end) return null;
  const before = value.slice(0, start);
  const lineStart = before.lastIndexOf('\n') + 1;
  const line = before.slice(lineStart);
  const match = line.match(/^(\s*)(?:([-*+])( \[[ xX]\])?|(\d+)([.)])|(>)) /);
  if (!match) return null;
  // Text inside a code fence is not a list.
  if ((before.match(/^\s*```/gm) ?? []).length % 2 === 1) return null;

  const rest = value.slice(start).split('\n', 1)[0];
  if (line.length === match[0].length && !rest.trim()) {
    return { from: lineStart, to: start, text: '', selectStart: lineStart, selectEnd: lineStart };
  }
  const [, indent, bullet, task, number, delimiter] = match;
  const marker = bullet
    ? `${bullet}${task ? ' [ ]' : ''}`
    : number
      ? `${Number(number) + 1}${delimiter}`
      : '>';
  const text = `\n${indent}${marker} `;
  const caret = start + text.length;
  return { from: start, to: start, text, selectStart: caret, selectEnd: caret };
}
