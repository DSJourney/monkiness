// Connects the editing shortcuts (see editing.ts) to a text box.

import { shortcut } from './editing'
import { t } from './text'

const onMac = navigator.platform.startsWith('Mac')

/** The one-line reminder shown under an editor, with this platform's keys. */
export const shortcutHint = () => t(onMac ? 'edit.shortcuts.mac' : 'edit.shortcuts.other')

/** Svelte action: `<textarea use:formatting>` gets bold, italic and list shortcuts. */
export function formatting(area: HTMLTextAreaElement) {
  function onkeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    const old = area.value
    const edit = shortcut(
      // Control+B and Control+I already move the caret on a Mac, so only Command counts there.
      { key: event.key, meta: onMac ? event.metaKey : event.ctrlKey, shift: event.shiftKey },
      { value: old, start: area.selectionStart, end: area.selectionEnd },
    )
    if (!edit) return
    event.preventDefault()

    if (edit.value !== old) {
      // Replace only the part that changed, through the browser's own editing command,
      // so that Undo steps back through shortcuts like any other typing.
      const shorter = Math.min(old.length, edit.value.length)
      let head = 0
      while (head < shorter && old[head] === edit.value[head]) head++
      let tail = 0
      while (tail < shorter - head && old.at(-1 - tail) === edit.value.at(-1 - tail)) tail++
      const replacement = edit.value.slice(head, edit.value.length - tail)

      area.setSelectionRange(head, old.length - tail)
      const typed = replacement
        ? document.execCommand('insertText', false, replacement)
        : document.execCommand('delete')
      if (!typed || area.value !== edit.value) {
        area.value = edit.value
        area.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }
    area.setSelectionRange(edit.start, edit.end)
  }

  area.addEventListener('keydown', onkeydown)
  return { destroy: () => area.removeEventListener('keydown', onkeydown) }
}
