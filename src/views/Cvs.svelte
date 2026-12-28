<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { onDestroy } from 'svelte'
  import { confirmDelete } from '../lib/confirm.svelte'
  import { addCv, deleteCv, getCvText, importCv, listCvs, updateCv, type Cv } from '../lib/cv'
  import { formatting, shortcutHint } from '../lib/formatting'
  import { beforeLeaving } from '../lib/nav.svelte'
  import { todayIso } from '../lib/status'
  import { formatDate, formatMoment, t } from '../lib/text'
  import { tidyText } from '../lib/tidy'
  import RichText from './RichText.svelte'

  let cvs = $state<Cv[]>([])
  let loaded = $state(false)
  let selectedId = $state<number>()
  let text = $state('') // as saved
  let draft = $state('') // as being edited
  let editing = $state(false)
  let busy = $state(false)
  let message = $state('')
  let picker: HTMLInputElement

  const selected = $derived(cvs.find((cv) => cv.id === selectedId))
  const unsaved = $derived(editing && draft !== text)

  async function attempt(work: () => Promise<void>) {
    busy = true
    message = ''
    try {
      await work()
    } catch (cause) {
      message = String(cause)
    } finally {
      busy = false
    }
  }

  async function reload() {
    cvs = await listCvs()
    loaded = true
  }

  /** Whether nothing would be lost by turning to something else; says so when it would. */
  function nothingUnsaved() {
    if (unsaved) message = t('cv.unsaved')
    return !unsaved
  }

  onDestroy(beforeLeaving(nothingUnsaved))

  /** Shows a version, or none. Refused while there are unsaved edits, so none are lost. */
  async function select(id: number | undefined) {
    if (!nothingUnsaved()) return
    selectedId = id
    text = id === undefined ? '' : await getCvText(id)
    draft = text
    editing = id !== undefined && !text // an empty version opens ready to paste into
  }

  const importFile = () =>
    attempt(async () => {
      const file = picker.files?.[0]
      picker.value = ''
      if (!file) return
      message = t('cv.reading')
      const id = await importCv(file)
      message = ''
      await reload()
      await select(id)
    })

  const startBlank = () =>
    attempt(async () => {
      if (!nothingUnsaved()) return
      const id = await addCv(t('cv.untitled', { date: formatDate(todayIso()) }), '')
      await reload()
      await select(id)
    })

  const rename = (cv: Cv, title: string) =>
    attempt(async () => {
      if (title.trim()) await updateCv(cv.id, 'title', title.trim())
      await reload()
    })

  const save = (cv: Cv) =>
    attempt(async () => {
      await updateCv(cv.id, 'text', draft)
      text = draft
      editing = false
    })

  const saveAsNew = (cv: Cv) =>
    attempt(async () => {
      const id = await addCv(t('cv.copyName', { name: cv.title }), draft)
      draft = text // the original keeps its text
      await reload()
      await select(id)
    })

  function discard() {
    draft = text
    editing = false
  }

  const saveOriginal = (cv: Cv) =>
    attempt(async () => {
      const path = await invoke<string | null>('save_document_file', { id: cv.id })
      if (path) message = t('cv.savedTo', { path })
    })

  const remove = (cv: Cv) =>
    attempt(async () => {
      if (!(await confirmDelete(t('confirm.cv', { name: cv.title })))) return
      await deleteCv(cv.id)
      await select(undefined)
      await reload()
    })

  attempt(reload)
</script>

<div class="page">
  <header>
    <h1>{t('nav.cvs')}</h1>
    <span class="message small selectable" role="status">{message}</span>
    <button class="quiet" disabled={busy} onclick={startBlank}>{t('cv.blank')}</button>
    <button class="primary" disabled={busy} onclick={() => picker.click()}>
      {t('cv.import')}
    </button>
    <input
      bind:this={picker}
      type="file"
      accept=".pdf,.md,.txt,application/pdf,text/markdown,text/plain"
      hidden
      onchange={importFile}
    />
  </header>

  <div class="body">
    <div class="list">
      {#if loaded && !cvs.length}
        <div class="empty">
          <h2>{t('cv.empty.title')}</h2>
          <p class="secondary">{t('cv.empty.body')}</p>
        </div>
      {:else if loaded}
        <table>
          <thead>
            <tr>
              <th>{t('cv.col.name')}</th>
              <th>{t('cv.col.added')}</th>
              <th>{t('cv.col.used')}</th>
            </tr>
          </thead>
          <tbody>
            {#each cvs as cv (cv.id)}
              <tr aria-selected={cv.id === selectedId} onclick={() => attempt(() => select(cv.id))}>
                <td class="name">
                  <button class="quiet" onclick={() => attempt(() => select(cv.id))}>
                    {cv.title}
                  </button>
                </td>
                <td class="secondary">{formatMoment(cv.captured_at)}</td>
                <td class="secondary">{cv.used_by || ''}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>

    {#if selected}
      {#key selected.id}
        <aside>
          <div class="top">
            <label class="field">
              <span>{t('cv.name')}</span>
              <input
                value={selected.title}
                onchange={(e) => rename(selected, e.currentTarget.value)}
              />
            </label>
            <button
              class="quiet"
              aria-label={t('action.close')}
              onclick={() => attempt(() => select(undefined))}>✕</button
            >
          </div>

          {#if editing}
            <textarea use:formatting aria-label={t('cv.text')} bind:value={draft}></textarea>
            <p class="small">
              {selected.used_by ? t('cv.sentHint') : t('cv.tidyHint')}<br />{shortcutHint()}
            </p>
            <footer>
              {#if !selected.used_by}
                <button class="primary" disabled={busy || !unsaved} onclick={() => save(selected)}>
                  {t('cv.save')}
                </button>
              {/if}
              <button
                class:primary={selected.used_by > 0}
                disabled={busy || !unsaved}
                onclick={() => saveAsNew(selected)}
              >
                {t('cv.saveAsNew')}
              </button>
              <button onclick={() => (draft = tidyText(draft))}>{t('cv.tidy')}</button>
              <button class="quiet" onclick={discard}>{t('cv.discard')}</button>
            </footer>
          {:else}
            <div class="reader selectable"><RichText {text} /></div>
            <footer>
              <button onclick={() => (editing = true)}>{t('cv.edit')}</button>
              {#if selected.has_file}
                <button disabled={busy} onclick={() => saveOriginal(selected)}>
                  {t('cv.saveOriginal')}
                </button>
              {/if}
              {#if selected.used_by}
                <span class="small">{t('cv.inUse')}</span>
              {:else}
                <button class="quiet danger" disabled={busy} onclick={() => remove(selected)}>
                  {t('cv.delete')}
                </button>
              {/if}
            </footer>
          {/if}
        </aside>
      {/key}
    {/if}
  </div>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-6) var(--space-3);
  }

  .message {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
  }

  .body {
    flex: 1;
    display: flex;
    min-height: 0;
    border-top: 1px solid var(--hairline);
  }

  .list {
    flex: 1;
    min-width: 0;
    overflow: auto;
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    max-width: 520px;
    padding: var(--space-8) var(--space-6);
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }

  th {
    height: var(--row-height);
    padding: 0 var(--space-3);
    text-align: left;
    font-size: 12px;
    font-weight: 400;
    color: var(--text-2);
    box-shadow: inset 0 -1px 0 var(--hairline);
  }

  td {
    height: var(--row-height);
    padding: 0 var(--space-3);
    border-bottom: 1px solid var(--hairline);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 280px;
  }

  th:first-child,
  td:first-child {
    padding-left: var(--space-5);
  }

  .name button {
    height: auto;
    padding: 0 var(--space-1);
    margin-left: calc(-1 * var(--space-1));
    color: var(--text-1);
    font-weight: 500;
  }

  .name button:hover:not(:disabled) {
    background: transparent;
  }

  tbody tr:hover {
    background: color-mix(in srgb, var(--surface-raised) 50%, transparent);
  }

  tbody tr[aria-selected='true'] {
    background: var(--surface-raised);
  }

  aside {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: min(600px, 60%);
    flex: none;
    padding: var(--space-5);
    background: var(--surface-card);
    border-left: 1px solid var(--hairline);
  }

  .top {
    display: flex;
    align-items: flex-end;
    gap: var(--space-2);
  }

  .top .field {
    flex: 1;
  }

  .top button {
    padding: 0 var(--space-2);
  }

  .reader,
  textarea {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font-size: 13px;
  }

  .reader {
    padding: var(--space-2) 0;
  }

  textarea {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-page);
    resize: none;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
</style>
