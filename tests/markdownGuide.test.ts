import { expect, it } from 'vitest';
import { COMMAND_GROUPS } from '../src/lib/markdownCommands';
import { GUIDE } from '../src/lib/markdownGuide';
import { renderMarkdown } from '../src/lib/renderMarkdown';

const entries = GUIDE.flatMap((group) => group.entries);

// The element each option must produce on the published page.
const ELEMENT: Record<string, string> = {
  bold: '<strong>', italic: '<em>', strike: '<del>', code: '<code>', mark: '<mark>',
  kbd: '<kbd>', sup: '<sup>', sub: '<sub>', heading2: '<h2', heading3: '<h3',
  quote: '<blockquote>', divider: '<hr', details: '<summary>', bullets: '<ul>',
  numbers: '<ol>', tasks: 'type="checkbox"', link: '<a href', image: '<img src',
  codeblock: '<pre><code', table: '<table>',
};

it('lists every toolbar command once', () => {
  const ids = entries.map((e) => e.command.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toEqual(expect.arrayContaining(COMMAND_GROUPS.flat().map((c) => c.id)));
});

it.each(entries.map((e) => [e.command.id, e] as const))(
  '%s works on the published page, as shown and as inserted',
  (id, { command, example }) => {
    expect(ELEMENT[id]).toBeDefined();
    expect(renderMarkdown(example)).toContain(ELEMENT[id]);

    // Insert at the end of a paragraph, the way the panel does it.
    const value = 'Text ';
    const edit = command.run({ value, start: value.length, end: value.length });
    const text = value.slice(0, edit.from) + edit.text + value.slice(edit.to);
    expect(renderMarkdown(text)).toContain(ELEMENT[id]);
  }
);
