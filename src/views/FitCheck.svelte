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
  import { askJson, llmStatus, type LlmStatus, type Message } from '../lib/llm'
  import { confirmSend } from '../lib/send.svelte'
  import { formatPercent, t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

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

  let model = $state<LlmStatus | null>(null)
  let saved = $state<Analysis<FitResult> | null>(null)
  let running = $state<AbortController | null>(null)
  let seconds = $state(0)
  let error = $state('')
  let detailDialog: HTMLDialogElement

  const score = $derived(saved && fitScore(saved.result.requirements))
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
    saved = await latestAnalysis<FitResult>(applicationId, 'fit_llm')
  }

  async function start() {
    error = ''
    try {
      const cv = await getCvText(cvId!)
      const messages = fitMessages({ title, company, description: description! }, cv, 'English')
      // The fingerprint is of what is sent now, whatever is edited while waiting.
      const inputs = fingerprint(description!, cv)
      // A hosted model: the user sees exactly what will leave, and it goes only on a yes.
      if (await confirmSend(model!, messages)) await run(messages, cv, inputs)
    } catch (cause) {
      error = String(cause)
    }
  }

  async function run(messages: Message[], cv: string, inputs: string) {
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
      saved = await latestAnalysis<FitResult>(applicationId, 'fit_llm')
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
      <span class="small">{t('analysis.waiting', { model: model?.model ?? '', seconds })}</span>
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
    <AnalysisMeta analysis={saved} />
  {/if}
  <p class="small selectable" role="alert">{error}</p>
</section>

<dialog class="sheet" bind:this={detailDialog}>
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

      <AnalysisMeta analysis={saved} />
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
