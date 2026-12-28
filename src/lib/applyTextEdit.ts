import type { TextEdit } from './markdownCommands';

/** Apply an edit to a textarea as if it had been typed. */
export function applyTextEdit(el: HTMLTextAreaElement, edit: TextEdit) {
  el.focus({ preventScroll: true });
  el.setSelectionRange(edit.from, edit.to);
  // execCommand is deprecated, but it is the only way to change a field and keep
  // the browser's own undo (Ctrl+Z) working.
  const done = edit.text
    ? document.execCommand?.('insertText', false, edit.text)
    : edit.from === edit.to || document.execCommand?.('delete');
  if (!done) {
    el.setRangeText(edit.text, edit.from, edit.to, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.setSelectionRange(edit.selectStart, edit.selectEnd);
}
