<script lang="ts">
  import { untrack } from 'svelte'
  import { latestAnalysis, saveAnalysis, type Analysis } from '../lib/analyses'
  import type { Application } from '../lib/applications'
  import { getCvText } from '../lib/cv'
  import {
    coverage,
    FIT_SCHEMA,
    fingerprints,
    fitMessages,
    fitScore,
    gapsFirst,
    readFit,
    verified,
    type FitResult,
    type WrittenFit,
  } from '../lib/fit'
  import { askJson, llmStatus, type LlmStatus } from '../lib/llm'
  import { modelRequest } from '../lib/request.svelte'
  import { confirmSend } from '../lib/send.svelte'
  import { formatPercent, t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

  let {
    application,
    description,
    stale,
    onchange,
  }: {
    /** The application, with the CV version recorded as sent with it. */
    application: Application
    description: string | null
    /** The posting or the CV sent has changed since the saved check. */
    stale: boolean
    /** Called after a new check has been saved. */
    onchange: () => void
  } = $props()

  let model = $state<LlmStatus | null>(null)
  let saved = $state<Analysis<FitResult> | null>(null)
  let error = $state('')
  let detailDialog: HTMLDialogElement
  const request = modelRequest()

  const { role, company, cv_id: cvId } = $derived(application)
  // Once the user has opened another application, the property above is about that one, and
  // a check still running here would be saved for it.
  const subject = untrack(() => ({ id: application.id, created_at: application.created_at }))

  const score = $derived(saved && fitScore(saved.result.requirements))
  const must = $derived(saved && coverage(saved.result.requirements, 'must_have'))
  const nice = $derived(saved && coverage(saved.result.requirements, 'nice_to_have'))
  const ordered = $derived(gapsFirst(saved?.result.requirements ?? []))

  async function load() {
    model = await llmStatus()
    saved = await latestAnalysis(subject.id, 'fit_llm', readFit)
  }

  async function start() {
    error = ''
    // What is sent, and what the result is kept with, is what is on screen now, whatever is
    // edited or opened while waiting.
    const [using, version] = [model!, cvId!]
    const posting = { title: role, company, description: description! }
    try {
      const cv = await getCvText(version)
      const messages = fitMessages(posting, cv, 'English')
      // A hosted model: the user sees exactly what will leave, and it goes only on a yes.
      if (!(await confirmSend(using, messages))) return
      await request.run(
        async (signal) => {
          const { answer, usage } = await askJson<WrittenFit>(
            using,
            'fit',
            messages,
            'fit_check',
            FIT_SCHEMA,
            signal,
          )
          const result: FitResult = {
            ...verified(answer, cv),
            ...fingerprints({ role: posting.title, ...posting, cv }),
            usage,
          }
          await saveAnalysis('fit_llm', [subject], version, using.model, result)
        },
        { outlivesView: true },
      )
      saved = await latestAnalysis(subject.id, 'fit_llm', readFit)
      onchange()
    } catch (cause) {
      error = String(cause)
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

  {#if request.running}
    <div class="actions">
      <span class="small">{t('analysis.waiting', { model: model?.model ?? '', seconds: request.seconds })}</span>
      <button onclick={() => request.cancel()}>{t('action.cancel')}</button>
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
    <h2>{t('fit.title')}: {role} · {company}</h2>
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
</style>
