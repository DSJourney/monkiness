<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import {
    getJobDescription,
    saveFetchedDescription,
    saveJobDescription,
    type JobDescription,
  } from '../lib/documents'
  import type { Analysis } from '../lib/analyses'
  import { formatting, shortcutHint } from '../lib/formatting'
  import { llmStatus, type LlmStatus, type Usage } from '../lib/llm'
  import { fetchPage, readPosting, siteOf, trimWithModel } from '../lib/posting'
  import { modelRequest, whileWaiting } from '../lib/request.svelte'
  import { htmlToMarked } from '../lib/richtext'
  import { formatMoment, t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'
  import RichText from './RichText.svelte'

  let {
    applicationId,
    title,
    url,
    onloaded,
    onchange,
  }: {
    applicationId: number
    title: string
    /** The link of the posting, which the description can be fetched from. */
    url: string | null
    /** Told the saved text whenever it is read or changed; null when there is none. */
    onloaded: (text: string | null) => void
    /** Called after the text has been saved. */
    onchange: () => void
  } = $props()

  type Area = { currentTarget: HTMLTextAreaElement }

  let saved = $state<JobDescription | null>(null)
  let draft = $state('')
  let editing = $state(false)
  let error = $state('')
  let fetching = $state(false)
  // Said beside a fetched text that needs a look before it is trusted.
  let note = $state('')
  let dialog: HTMLDialogElement
  let model = $state<LlmStatus | null>(null)
  // The text of a whole fetched page, kept while it is being trimmed so that a cut made by
  // the model can be taken back; and that model request, for the line that says its cost.
  let wholePage = $state('')
  let asked = $state<Analysis<{ usage?: Usage }> | null>(null)

  const site = $derived(siteOf(url))
  const request = modelRequest()

  // Once the user has opened another application, the property is about that one, and a page
  // still being fetched here would be saved for it.
  const ownId = untrack(() => applicationId)
  let left = false
  onDestroy(() => (left = true))

  async function attempt(work: () => Promise<void>) {
    try {
      await work()
      error = ''
    } catch (cause) {
      error = String(cause)
    }
  }

  const load = () =>
    attempt(async () => {
      saved = await getJobDescription(ownId)
      onloaded(saved?.text ?? null)
    })

  const save = () =>
    attempt(async () => {
      await saveJobDescription(ownId, title, draft.trim())
      await load()
      onchange()
    })

  /**
   * Fetches the posting from its link. The app shell asks before it contacts a website for
   * the first time. What comes back is saved, unless the user has written a description or
   * changed the link in the meantime; text taken from the whole page, which may hold more
   * than the posting, is opened for the user to trim.
   */
  async function fetchFromLink() {
    fetching = true
    error = ''
    const [link, name] = [url!, title]
    try {
      const page = await fetchPage(link)
      if (!page) return // the user did not allow the website
      const posting = readPosting(page.html)
      if (!posting) {
        error = t('jd.fetchEmpty')
        return
      }
      // Text being typed is not saved yet, but it is just as much the user's.
      const typing = !left && draft.trim() !== ''
      const { description } = posting
      if (typing || !(await saveFetchedDescription(ownId, name, description, link, page.url))) {
        error = t('jd.fetchLate')
        return
      }
      onchange()
      if (left) return
      await load()
      if (posting.source === 'page') {
        note = t('jd.fetchedPage')
        wholePage = posting.description
        asked = null
        model = await llmStatus()
        open(true)
      }
    } catch (cause) {
      error = String(cause)
    } finally {
      fetching = false
    }
  }

  /** Has the model point out the posting in the page text, and cuts the text there. */
  async function trim() {
    fetching = true
    error = ''
    try {
      const read = await request.run((signal) => trimWithModel(model!, wholePage, signal))
      if (!read) return
      draft = read.posting.description
      note = t('jd.trimmed')
      asked = {
        model: model!.model,
        created_at: new Date().toISOString(),
        result: { usage: read.usage },
      }
    } catch (cause) {
      if (editing) error = String(cause)
    } finally {
      fetching = false
    }
  }

  /** Puts clipboard content into the box, keeping a web page's headings, lists and bold. */
  function paste(event: ClipboardEvent & Area) {
    const html = event.clipboardData?.getData('text/html')
    if (!html) return // plain text: the normal paste is right
    event.preventDefault()
    const area = event.currentTarget
    let text = htmlToMarked(html)
    if (text.includes('\n')) {
      // Several lines pasted into the middle of one: give them lines of their own.
      const before = area.value.slice(0, area.selectionStart)
      const after = area.value.slice(area.selectionEnd)
      if (before && !before.endsWith('\n')) text = `\n\n${text}`
      if (after && !after.startsWith('\n')) text = `${text}\n\n`
    }
    area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end')
    draft = area.value
  }

  function open(edit: boolean) {
    draft = saved?.text ?? ''
    editing = edit
    if (!dialog.open) dialog.showModal()
  }

  // Leaving edit mode by any route, Escape included, saves what was typed.
  async function finish() {
    if (!editing) return
    editing = false
    request.cancel()
    note = ''
    wholePage = ''
    await save()
    if (!saved) dialog.close()
  }

  load()
</script>

<section>
  <h2>{t('jd.title')}</h2>
  {#if saved}
    <div class="preview selectable"><RichText text={saved.text} /></div>
    <div class="actions">
      <button onclick={() => open(false)}>{t('jd.showAll')}</button>
      <button class="quiet" onclick={() => open(true)}>{t('jd.edit')}</button>
      <span class="small">{t('jd.saved', { date: formatMoment(saved.captured_at) })}</span>
    </div>
  {:else}
    <textarea
      use:formatting
      aria-label={t('jd.title')}
      placeholder={t('jd.pasteHere')}
      bind:value={draft}
      onpaste={(event) => {
        paste(event)
        // Wait for a plain-text paste to land in the box before saving it.
        setTimeout(save)
      }}
      onchange={save}
    ></textarea>
    <div class="actions">
      {#if site}
        <button disabled={fetching} onclick={() => whileWaiting(fetchFromLink)}>
          {t(fetching ? 'jd.fetching' : 'jd.fetch')}
        </button>
        <span class="small">{t('jd.fetchHint', { site })}</span>
      {:else}
        <span class="small">{t('jd.fetchNeedsLink')}</span>
      {/if}
    </div>
  {/if}
  <p class="small selectable" role="alert">{error}</p>
</section>

<dialog bind:this={dialog} onclose={finish}>
  <header>
    <h2>{title}</h2>
    {#if editing}
      <button class="primary" onclick={finish}>{t('jd.done')}</button>
    {:else}
      <button onclick={() => open(true)}>{t('jd.edit')}</button>
      <button class="quiet" onclick={() => dialog.close()}>{t('action.close')}</button>
    {/if}
  </header>
  {#if editing}
    {#if note}
      <div class="note">
        <p class="small flag">{note}</p>
        {#if wholePage && model && !asked}
          {#if request.running}
            <button onclick={() => request.cancel()}>{t('action.cancel')}</button>
          {/if}
          <button disabled={fetching} onclick={trim}>{t('jd.trim')}</button>
        {:else if wholePage && asked}
          <button class="quiet" onclick={() => (draft = wholePage)}>{t('jd.wholePage')}</button>
        {/if}
      </div>
      <div class="under">
        {#if asked}
          <AnalysisMeta analysis={asked} />
        {/if}
        <p class="small selectable" role="alert">{error}</p>
      </div>
    {/if}
    <!-- Not while the model reads it: its cut replaces the text. -->
    <textarea
      use:formatting
      aria-label={t('jd.title')}
      bind:value={draft}
      readonly={request.running}
      onpaste={paste}
    ></textarea>
    <p class="small">{t('jd.formatHint')}<br />{shortcutHint()}</p>
  {:else if saved}
    <div class="reader selectable"><RichText text={saved.text} /></div>
  {/if}
</dialog>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-card);
    resize: vertical;
  }

  section textarea {
    min-height: 72px;
  }

  /* The first lines only, fading out; "Show all" opens the rest. */
  .preview {
    max-height: 180px;
    overflow: hidden;
    font-size: 13px;
    mask-image: linear-gradient(to bottom, black 120px, transparent);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* The date of a saved description sits at the far end of its row. */
  .actions button + button + .small {
    margin-left: auto;
  }

  .flag {
    color: var(--caution);
  }

  .note {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-5) 0;
  }

  .note p {
    flex: 1;
  }

  .under {
    padding: var(--space-1) var(--space-5) 0;
  }

  .note button {
    flex: none;
  }

  dialog {
    width: min(760px, calc(100vw - 96px));
    height: min(820px, calc(100vh - 96px));
    padding: 0;
    border: 1px solid var(--hairline);
    border-radius: var(--radius-panel);
    background: var(--surface-card);
    color: var(--text-1);
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.45);
  }

  dialog header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-4) var(--space-5);
    border-bottom: 1px solid var(--hairline);
  }

  dialog h2 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 16px;
  }

  .reader {
    flex: 1;
    overflow: auto;
    padding: var(--space-5) var(--space-6) var(--space-8);
    line-height: 22px;
  }

  dialog textarea {
    flex: 1;
    margin: var(--space-4) var(--space-5) 0;
    width: auto;
    resize: none;
    line-height: 22px;
  }

  dialog > .small {
    padding: var(--space-2) var(--space-5) var(--space-4);
  }
</style>
