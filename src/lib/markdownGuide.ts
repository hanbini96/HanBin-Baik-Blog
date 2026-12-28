import {
  COMMAND_GROUPS,
  insertBlock,
  wrapSelection,
  type MarkdownCommand,
} from './markdownCommands';

export interface GuideEntry {
  command: MarkdownCommand;
  /** Shown as typed and as rendered, so it must be real markdown for this blog. */
  example: string;
  note?: string;
}

const toolbar = (id: string, example: string, note?: string): GuideEntry => ({
  command: COMMAND_GROUPS.flat().find((c) => c.id === id)!,
  example,
  note,
});

const extra = (
  id: string,
  label: string,
  run: MarkdownCommand['run'],
  example: string,
  note?: string
): GuideEntry => ({ command: { id, label, run }, example, note });

/** Everything a post can use. renderMarkdown.ts decides what is allowed. */
export const GUIDE: { title: string; entries: GuideEntry[] }[] = [
  {
    title: 'Text',
    entries: [
      toolbar('bold', '**bold**'),
      toolbar('italic', '_italic_'),
      toolbar('strike', '~~crossed out~~'),
      toolbar('code', '`npm install`'),
      extra('mark', 'Highlight', wrapSelection('<mark>', 'highlighted', '</mark>'), '<mark>highlighted</mark>'),
      extra('kbd', 'Keyboard key', wrapSelection('<kbd>', 'Ctrl', '</kbd>'), 'Press <kbd>Ctrl</kbd>'),
      extra('sup', 'Superscript', wrapSelection('<sup>', '2', '</sup>'), 'x<sup>2</sup>'),
      extra('sub', 'Subscript', wrapSelection('<sub>', '2', '</sub>'), 'H<sub>2</sub>O'),
    ],
  },
  {
    title: 'Structure',
    entries: [
      toolbar('heading2', '## Heading', 'The post title is already the top heading, so start at ##.'),
      toolbar('heading3', '### Subheading'),
      toolbar('quote', '> A quote'),
      toolbar('divider', 'Above\n\n---\n\nBelow', 'Leave a blank line above, or the text becomes a heading.'),
      extra(
        'details',
        'Collapsible section',
        (selection) => {
          const body = selection.value.slice(selection.start, selection.end) || 'Hidden text';
          const open = '<details>\n<summary>';
          return insertBlock(
            selection,
            `${open}Click to expand</summary>\n\n${body}\n\n</details>`,
            open.length,
            'Click to expand'.length
          );
        },
        '<details>\n<summary>Click to expand</summary>\n\nHidden text\n\n</details>'
      ),
    ],
  },
  {
    title: 'Lists',
    entries: [
      toolbar('bullets', '- One\n- Two\n  - Nested', 'Two spaces in front nest an item.'),
      toolbar('numbers', '1. First\n2. Second'),
      toolbar('tasks', '- [x] Done\n- [ ] To do'),
    ],
  },
  {
    title: 'Links and media',
    entries: [
      toolbar('link', '[My blog](/blog/)'),
      toolbar('image', '![Site logo](/favicon.svg)', 'Needs the address of an image that is already online.'),
    ],
  },
  {
    title: 'Code and tables',
    entries: [
      toolbar('codeblock', '```js\nconst a = 1;\n```', 'The language after ``` is optional.'),
      toolbar('table', '| Left | Right |\n| :--- | ---: |\n| a | 1 |', 'Colons in the second row align a column.'),
    ],
  },
];
