<script lang="ts">
  import type { Analysis } from '../lib/analyses'
  import { createApplication } from '../lib/applications'
  import { llmStatus, type LlmStatus, type Usage } from '../lib/llm'
  import { fetchPage, readPosting, siteOf, trimWithModel, type Posting } from '../lib/posting'
  import { modelRequest } from '../lib/request.svelte'
  import { todayIso } from '../lib/status'
  import { formatNumber, t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

  let { oncreated, oncancel }: { oncreated: (id: number) => void; oncancel: () => void } = $props()

  let link = $state('')
  let company = $state('')
  let role = $state('')
  let location = $state('')
  let appliedOn = $state(todayIso())
  let error = $state('')
  // What a fetch of the link brought back; its description is saved with the application.
  let posting = $state<Posting | null>(null)
  // The link that was fetched, and the page it led to.
  let fetched = $state({ link: '', url: '' })
  let busy = $state(false)
  let model = $state<LlmStatus | null>(null)
  // The model request made to read a page without job data, for the line that says its cost.
  let asked = $state<Analysis<{ usage?: Usage }> | null>(null)

  const site = $derived(siteOf(link))
  const request = modelRequest()

  /** Fills the fields with what was read, leaving alone whatever it does not say. */
  function fill(read: Posting) {
    posting = read
    role = read.title || role
    company = read.company || company
    location = read.location || location
  }

  /** Once the link is another one, what was read from the old page goes, but not what was typed. */
  function forgetPosting() {
    if (!posting || link.trim() === fetched.link) return
    if (role === posting.title) role = ''
    if (company === posting.company) company = ''
    if (location === posting.location) location = ''
    posting = null
    asked = null
  }

  async function attempt(work: () => Promise<void>) {
    busy = true
    error = ''
    try {
      await work()
    } catch (cause) {
      error = String(cause)
    } finally {
      busy = false
    }
  }

  /** Fetches the page behind the link. The app shell asks before contacting a new website. */
  const fetchLink = () =>
    attempt(async () => {
      asked = null
      const from = link.trim()
      const page = await fetchPage(from)
      if (!page) return // the user did not allow the website
      const read = readPosting(page.html)
      if (read) {
        fetched = { link: from, url: page.url }
        fill(read)
      } else error = t('jd.fetchEmpty')
    })

  /** Has the model find the posting in a page that came without job data. */
  const readWithModel = () =>
    attempt(async () => {
      const read = await request.run((signal) =>
        trimWithModel(model!, posting!.description, signal),
      )
      if (!read) return
      fill(read.posting)
      asked = {
        model: model!.model,
        created_at: new Date().toISOString(),
        result: { usage: read.usage },
      }
    })

  function submit(event: SubmitEvent) {
    event.preventDefault()
    attempt(async () => {
      const id = await createApplication({
        company: company.trim(),
        role: role.trim(),
        location: location.trim() || null,
        url: link.trim() || null,
        appliedOn: appliedOn || null,
        description: posting && { text: posting.description, sourceUrl: fetched.url },
      })
      oncreated(id)
    })
  }

  llmStatus()
    .then((status) => (model = status))
    .catch((cause) => (error = String(cause)))
</script>

<aside>
  <form onsubmit={submit}>
    <h2>{t('new.title')}</h2>
    <div class="field">
      <label for="new-link">{t('new.link')}</label>
      <div class="row">
        <!-- svelte-ignore a11y_autofocus -->
        <input
          id="new-link"
          type="url"
          bind:value={link}
          oninput={forgetPosting}
          readonly={busy}
          placeholder="https://"
          autofocus
        />
        <button type="button" disabled={!site || busy} onclick={fetchLink}>
          {t('new.fetch')}
        </button>
      </div>
      <span>{t('new.linkHint')}</span>
    </div>
    {#if posting}
      <div class="found">
        <p class="small">
          {t(
            posting.source === 'data'
              ? 'new.fetchedData'
              : asked
                ? 'new.trimmed'
                : 'new.fetchedPage',
            { n: formatNumber(posting.description.length) },
          )}
        </p>
        {#if posting.source === 'page' && model && !asked}
          <button type="button" disabled={busy} onclick={readWithModel}>
            {t('new.readWithModel')}
          </button>
        {/if}
        {#if request.running}
          <button type="button" onclick={() => request.cancel()}>{t('action.cancel')}</button>
        {/if}
        {#if asked}
          <AnalysisMeta analysis={asked} />
        {/if}
      </div>
    {/if}
    <label class="field">
      <span>{t('field.company')}</span>
      <input bind:value={company} required />
    </label>
    <label class="field">
      <span>{t('field.role')}</span>
      <input bind:value={role} required />
    </label>
    <label class="field">
      <span>{t('field.location')}</span>
      <input bind:value={location} />
    </label>
    <label class="field">
      <span>{t('field.appliedOn')}</span>
      <input type="date" bind:value={appliedOn} />
      <span>{t('new.appliedHint')}</span>
    </label>
    <div class="actions">
      <button class="primary" disabled={busy || !company.trim() || !role.trim()}>
        {t('action.add')}
      </button>
      <button type="button" class="quiet" onclick={oncancel}>{t('action.cancel')}</button>
    </div>
    <p class="small selectable" role="alert">{error}</p>
  </form>
</aside>

<style>
  aside {
    width: 400px;
    flex: none;
    padding: var(--space-5);
    overflow: auto;
    background: var(--surface-card);
    border-left: 1px solid var(--hairline);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .field label {
    font-size: 12px;
    line-height: 16px;
    color: var(--text-2);
  }

  .row,
  .actions {
    display: flex;
    gap: var(--space-2);
  }

  .row input {
    flex: 1;
    min-width: 0;
  }

  .found {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }
</style>
