import { expect, it } from 'vitest';
import {
  COMMAND_GROUPS,
  commandForKey,
  continueList,
  shortcutLabel,
  type Selection,
  type TextEdit,
} from '../src/lib/markdownCommands';

// The selection is written as ‹text›, and a caret as ¦. These stand in for square
// brackets and a bar, which markdown uses itself.
const parse = (text: string): Selection => {
  if (text.includes('¦')) {
    const at = text.indexOf('¦');
    return { value: text.replace('¦', ''), start: at, end: at };
  }
  const start = text.indexOf('‹');
  const end = text.indexOf('›') - 1;
  return { value: text.replace(/[‹›]/g, ''), start, end };
};
const show = ({ value }: Selection, e: TextEdit) => {
  const out = value.slice(0, e.from) + e.text + value.slice(e.to);
  return e.selectStart === e.selectEnd
    ? `${out.slice(0, e.selectStart)}¦${out.slice(e.selectStart)}`
    : `${out.slice(0, e.selectStart)}‹${out.slice(e.selectStart, e.selectEnd)}›${out.slice(e.selectEnd)}`;
};
const command = (id: string) => COMMAND_GROUPS.flat().find((c) => c.id === id)!;
const run = (id: string, text: string) => {
  const selection = parse(text);
  return show(selection, command(id).run(selection));
};

it.each([
  // Inline marks: add, add with a placeholder, remove, and skip outer spaces.
  ['bold', 'a ‹word› b', 'a **‹word›** b'],
  ['bold', 'a ¦', 'a **‹bold text›**'],
  ['bold', 'a **‹word›** b', 'a ‹word› b'],
  ['bold', 'a ‹**word**› b', 'a ‹word› b'],
  ['bold', 'a‹ word ›b', 'a **‹word›** b'],
  ['bold', '‹word›', '**‹word›**'],
  ['italic', '**‹word›**', '**_‹word›_**'],
  ['strike', '‹old›', '~~‹old›~~'],
  ['code', 'run ‹npm i›', 'run `‹npm i›`'],
  // Links and images select what still has to be typed.
  ['link', '¦', '[‹link text›](https://)'],
  ['link', 'see ‹docs›', 'see [docs](‹https://›)'],
  ['link', '‹https://a.dev/x›', '[‹link text›](https://a.dev/x)'],
  ['image', '‹a cat›', '![a cat](‹https://›)'],
  // Line prefixes: add, swap, remove, keep blank lines and indents.
  ['heading2', 'Ti¦tle', '## Ti¦tle'],
  ['heading2', '## Ti¦tle', 'Ti¦tle'],
  ['heading3', '## Ti¦tle', '### Ti¦tle'],
  ['bullets', '¦', '- ¦'],
  ['bullets', 'x\n‹a\n\nb›\ny', 'x\n‹- a\n\n- b›\ny'],
  ['bullets', '‹a\n›b', '‹- a›\nb'],
  ['bullets', '‹- a\n- b›', '‹a\nb›'],
  ['bullets', '- [ ] a¦', '- a¦'],
  ['numbers', '‹- a\n- b›', '‹1. a\n2. b›'],
  ['tasks', '‹- a\n  - b›', '‹- [ ] a\n  - [ ] b›'],
  ['quote', '‹- a\n- b›', '‹> - a\n> - b›'],
  ['quote', '> a¦', 'a¦'],
  // Blocks get blank lines around them, but no more than needed.
  ['codeblock', 'a\n‹x = 1›\nb', 'a\n\n```\n‹x = 1›\n```\n\nb'],
  ['codeblock', '‹```\nx\n```›', '````\n‹```\nx\n```›\n````\n\n'],
  ['table', 'a¦', 'a\n\n| ‹Column 1› | Column 2 |\n| --- | --- |\n| Text | Text |\n\n'],
  ['divider', 'a¦\n\nb', 'a\n\n---¦\n\nb'],
  ['divider', '‹keep›', 'keep\n\n---\n\n¦'],
])('%s: %j becomes %j', (id, before, after) => {
  expect(run(id, before)).toBe(after);
});

it.each([
  ['- a¦', '- a\n- ¦'],
  ['  * a¦', '  * a\n  * ¦'],
  ['9. a¦', '9. a\n10. ¦'],
  ['- [x] a¦', '- [x] a\n- [ ] ¦'],
  ['> a¦', '> a\n> ¦'],
  ['- a¦b', '- a\n- ¦b'],
  ['- a\n- ¦', '- a\n¦'],
])('Enter after %j gives %j', (before, after) => {
  const selection = parse(before);
  expect(show(selection, continueList(selection)!)).toBe(after);
});

it.each(['plain¦', '¦- a', '```\n- a¦', '- ‹a›', '-a¦'])('Enter after %j is ordinary', (text) => {
  expect(continueList(parse(text))).toBeNull();
});

it('matches shortcuts on any keyboard layout', () => {
  const press = (key: string, code: string, mods = {}) =>
    commandForKey({
      key, code, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...mods,
    })?.id;
  expect(press('b', 'KeyB')).toBe('bold');
  expect(press('b', 'KeyB', { ctrlKey: false, metaKey: true })).toBe('bold');
  expect(press('ㅠ', 'KeyB')).toBe('bold');
  expect(press('x', 'KeyB')).toBeUndefined();
  expect(press('*', 'Digit8', { shiftKey: true })).toBe('bullets');
  expect(press('8', 'Digit8')).toBeUndefined();
  expect(press('b', 'KeyB', { ctrlKey: false })).toBeUndefined();
  expect(press('b', 'KeyB', { altKey: true })).toBeUndefined();
});

it('labels shortcuts for the platform', () => {
  expect(shortcutLabel(command('bullets'), false)).toBe('Ctrl+Shift+8');
  expect(shortcutLabel(command('bullets'), true)).toBe('⇧⌘8');
  expect(shortcutLabel(command('table'), false)).toBe('');
});
