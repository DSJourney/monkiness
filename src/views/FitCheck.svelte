<script lang="ts">
  import { latestAnalysis, saveAnalysis, type Analysis } from '../lib/analyses'
  import { getCvText } from '../lib/cv'
  import {
    coverage,
    FIT_SCHEMA,
    fingerprint,
    fitMessages,
    fitScore,
    verified,
    type FitResult,
  } from '../lib/fit'
  import {
    askJson,
    costOf,
    llmStatus,
    type LlmStatus,
    type Message,
    type Prices,
  } from '../lib/llm'
  import { getPrices } from '../lib/settings'
  import { formatCost, formatMoment, formatNumber, formatPercent, t } from '../lib/text'

  let {
    applicationId,
    title,
    company,
    cvId,
    description,
    stale,
    onchange,
  }: {
    applicationId: number
    title: string
    company: string
    cvId: number | null
    description: string | null
    /** The job description or the CV sent has changed since the saved check. */
    stale: boolean
    /** Called after a new check has been saved. */
    onchange: () => void
  } = $props()

  /** What one check sends, and the fingerprint of the documents in it. */
  type Request = { messages: Message[]; cv: string; inputs: string }

  let model = $state<LlmStatus | null>(null)
  let saved = $state<Analysis<FitResult> | null>(null)
  let prices = $state<Prices | null>(null) // only those entered for the model that answered
  let pending = $state<Request | null>(null) // shown for approval before a hosted request
  let running = $state<AbortController | null>(null)
  let seconds = $state(0)
  let error = $state('')
  let confirmDialog: HTMLDialogElement
  let detailDialog: HTMLDialogElement

  const score = $derived(saved && fitScore(saved.result.requirements))
  // Tokens are shown only when the provider counted them.
  const usage = $derived(saved?.result.usage?.input ? saved.result.usage : null)
  const cost = $derived(usage && prices && costOf(usage, prices))
  const must = $derived(saved && coverage(saved.result.requirements, 'must_have'))
  const nice = $derived(saved && coverage(saved.result.requirements, 'nice_to_have'))
  // What needs attention first: gaps, then partial matches, then the rest.
  const ordered = $derived(
    saved
      ? ['missing', 'partial', 'unclear', 'met'].flatMap((status) =>
          saved!.result.requirements.filter((requirement) => requirement.status === status),
        )
      : [],
  )

  async function load() {
    model = await llmStatus()
    await show()
  }

  async function show() {
    saved = await latestAnalysis<FitResult>(applicationId, 'fit_llm')
    prices = saved?.model ? await getPrices(saved.model) : null
  }

  async function start() {
    error = ''
    try {
      const cv = await getCvText(cvId!)
      const request = {
        messages: fitMessages({ title, company, description: description! }, cv, 'English'),
        cv,
        inputs: fingerprint(description!, cv),
      }
      if (model!.local) return run(request)
      // A hosted model: show exactly what will leave, and send only on a yes.
      pending = request
      confirmDialog.showModal()
    } catch (cause) {
      error = String(cause)
    }
  }

  async function approve() {
    const request = pending!
    confirmDialog.close()
    await run(request)
  }

  async function run({ messages, cv, inputs }: Request) {
    running = new AbortController()
    seconds = 0
    const clock = setInterval(() => (seconds += 1), 1000)
    try {
      const { answer, usage } = await askJson<FitResult>(
        'fit',
        messages,
        'fit_check',
        FIT_SCHEMA,
        running.signal,
      )
      const result: FitResult = { ...verified(answer, cv), inputs, usage }
      await saveAnalysis(applicationId, 'fit_llm', cvId, model!.model, result)
      await show()
      onchange()
    } catch (cause) {
      error = String(cause)
    } finally {
      clearInterval(clock)
      running = null
    }
  }

  load().catch((cause) => (error = String(cause)))
</script>

<!-- Which model answered, when, and what the provider counted for it. -->
{#snippet details(check: Analysis<FitResult>)}
  <p class="small" title={usage ? t('fit.usageHint') : undefined}>
    {t('fit.meta', { model: check.model ?? '', date: formatMoment(check.created_at) })}
    {#if usage}
      · {t('fit.usage', { input: formatNumber(usage.input), output: formatNumber(usage.output) })}
    {/if}
    {#if cost}
      · {t('fit.cost', { cost: formatCost(cost) })}
    {/if}
  </p>
{/snippet}

<section>
  <h2>{t('fit.title')}</h2>

  {#if saved && must && nice}
    {#if score !== null}
      <p class="score" class:stale>{t('fit.score', { percent: formatPercent(score) })}</p>
    {/if}
    {#if stale}
      <p class="small flag">{t('fit.stale')}</p>
    {/if}
    <p>{t('fit.mustHaves', must)}</p>
    {#if nice.total}
      <p class="secondary">{t('fit.niceToHaves', nice)}</p>
    {/if}
    <p class="secondary selectable">{saved.result.summary}</p>
  {/if}

  {#if running}
    <div class="actions">
      <span class="small">{t('fit.waiting', { model: model?.model ?? '', seconds })}</span>
      <button onclick={() => running?.abort()}>{t('action.cancel')}</button>
    </div>
  {:else if !model}
    <p class="small">{t('fit.needsModel')}</p>
  {:else if !description || !cvId}
    <p class="small">{t('fit.needsBoth')}</p>
  {:else}
    <div class="actions">
      {#if saved}
        <button onclick={() => detailDialog.showModal()}>{t('fit.showAll')}</button>
      {/if}
      <button class={saved ? 'quiet' : ''} onclick={start}>
        {t(saved ? 'fit.rerun' : 'fit.run')}
      </button>
    </div>
  {/if}
  {#if saved}
    {@render details(saved)}
  {/if}
  <p class="small selectable" role="alert">{error}</p>
</section>

<dialog bind:this={confirmDialog} onclose={() => (pending = null)}>
  <header>
    <h2>{t('fit.confirmTitle', { host: model?.host ?? '' })}</h2>
    <button onclick={() => confirmDialog.close()}>{t('action.cancel')}</button>
    <button class="primary" onclick={approve}>{t('fit.send')}</button>
  </header>
  <p class="notice secondary">{t('fit.confirmBody')}</p>
  <div class="scroll selectable">
    <!-- The user's own documents first; the fixed instructions after them. -->
    {#each [...(pending?.messages ?? [])].reverse() as message, i (i)}
      <h3>{t(message.role === 'user' ? 'fit.yourDocuments' : 'fit.instructions')}</h3>
      <pre>{message.content}</pre>
    {/each}
  </div>
</dialog>

<dialog bind:this={detailDialog}>
  <header>
    <h2>{t('fit.title')}: {title} · {company}</h2>
    <button class="quiet" onclick={() => detailDialog.close()}>{t('action.close')}</button>
  </header>
  {#if saved && must && nice}
    <div class="scroll selectable">
      <p>{saved.result.summary}</p>
      <p class="secondary">
        {t('fit.mustHaves', must)}{nice.total ? `. ${t('fit.niceToHaves', nice)}` : ''}
      </p>

      {#if saved.result.warnings.length}
        <h3>{t('fit.warnings')}</h3>
        <ul>
          {#each saved.result.warnings as warning, i (i)}
            <li>{warning}</li>
          {/each}
        </ul>
      {/if}

      <h3>{t('fit.requirements')}</h3>
      {#each ordered as requirement (requirement.id)}
        <article>
          <p>
            <span class="status" data-fit={requirement.status}>
              {t(`fit.status.${requirement.status}`)}
            </span>
            <span class="small">{t(`fit.kind.${requirement.kind}`)}</span>
          </p>
          <p>{requirement.text}</p>
          {#if requirement.unverified}
            <p class="small flag">{t('fit.unverifiedQuote')}</p>
          {:else if requirement.evidence}
            <p class="quote">{requirement.evidence}</p>
          {/if}
          {#if requirement.note}
            <p class="secondary">{requirement.note}</p>
          {/if}
        </article>
      {/each}

      {#if saved.result.suggestions.length}
        <h3>{t('fit.suggestions')}</h3>
        {#each saved.result.suggestions as suggestion, i (i)}
          <article>
            <p>
              <span class="kind">{t(`fit.suggestion.${suggestion.kind}`)}</span>
              <span class="small">{suggestion.where}</span>
            </p>
            {#if suggestion.current}
              <p class="quote"><span class="small">{t('fit.now')}</span> {suggestion.current}</p>
            {/if}
            <p>
              {#if suggestion.kind !== 'ask'}<span class="small">{t('fit.proposed')}</span>{/if}
              {suggestion.proposed}
            </p>
            <p class="secondary">{suggestion.why}</p>
            {#if suggestion.unverified}
              <p class="small flag">{t('fit.unverifiedCurrent')}</p>
            {/if}
          </article>
        {/each}
      {/if}

      {@render details(saved)}
      <p class="small">{t('fit.caveat')}</p>
    </div>
  {/if}
</dialog>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .score {
    font-size: 16px;
    font-weight: 500;
  }

  .score.stale {
    color: var(--text-3);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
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

  .notice {
    padding: var(--space-3) var(--space-5) 0;
  }

  .scroll {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    overflow: auto;
    padding: var(--space-4) var(--space-5) var(--space-6);
  }

  pre {
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-page);
    font: 12px/18px ui-monospace, monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  h3 {
    margin: var(--space-3) 0 0;
    font-size: 14px;
    font-weight: 500;
  }

  ul {
    margin: 0;
    padding-left: var(--space-5);
  }

  article {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--hairline);
  }

  article p:first-child {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  .kind {
    font-weight: 500;
  }

  /* The words quoted from the CV, set apart from the model's own. */
  .quote {
    padding-left: var(--space-3);
    border-left: 2px solid var(--hairline);
    color: var(--text-2);
  }

  .flag {
    color: var(--caution);
  }

  .status[data-fit='met']::before {
    background: var(--positive);
  }

  .status[data-fit='partial']::before {
    background: var(--caution);
  }

  .status[data-fit='missing']::before {
    background: var(--negative);
  }

  .status[data-fit='unclear']::before {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--text-3);
  }
</style>
