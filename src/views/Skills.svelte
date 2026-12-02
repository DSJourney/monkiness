<script lang="ts">
  import { latestAnalysis, latestOfEach, saveAnalysis, type Analysis } from '../lib/analyses'
  import { listApplicationNames } from '../lib/applications'
  import type { FitResult } from '../lib/fit'
  import { askJson, llmStatus, type LlmStatus } from '../lib/llm'
  import { confirmSend } from '../lib/send.svelte'
  import {
    gapsOf,
    rankSkills,
    sameInputs,
    SKILLS_SCHEMA,
    skillsMessages,
    type Grouping,
    type Inputs,
    type SkillsResult,
  } from '../lib/skills'
  import { t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

  let model = $state<LlmStatus | null>(null)
  let loaded = $state(false)
  // The gaps as the fit checks stand now; the saved ranking keeps the ones it was made from.
  let current = $state<Inputs>({ gaps: [], checked: 0 })
  let names = $state(new Map<number, string>())
  let saved = $state<Analysis<SkillsResult> | null>(null)
  let running = $state<AbortController | null>(null)
  let seconds = $state(0)
  let error = $state('')

  const ranking = $derived(saved && rankSkills(saved.result))
  const stale = $derived(saved !== null && !sameInputs(saved.result, current))

  async function load() {
    model = await llmStatus()
    const [checks, applications] = await Promise.all([
      latestOfEach<FitResult>('fit_llm'),
      listApplicationNames(),
    ])
    names = new Map(applications.map(({ id, company, role }) => [id, `${company} · ${role}`]))
    current = gapsOf(
      checks.map(({ applicationId, result }) => ({
        applicationId,
        requirements: result.requirements,
      })),
    )
    saved = await latestAnalysis<SkillsResult>(null, 'skills')
    loaded = true
  }

  async function start() {
    error = ''
    const inputs = current
    const messages = skillsMessages(inputs.gaps, 'English')
    // A hosted model: the user sees exactly what will leave, and it goes only on a yes.
    if (!(await confirmSend(model!, messages))) return
    running = new AbortController()
    seconds = 0
    const clock = setInterval(() => (seconds += 1), 1000)
    try {
      const { answer, usage } = await askJson<Grouping>(
        'skills',
        messages,
        'skills',
        SKILLS_SCHEMA,
        running.signal,
      )
      const result: SkillsResult = { ...answer, ...inputs, usage }
      await saveAnalysis(null, 'skills', null, model!.model, result)
      saved = await latestAnalysis<SkillsResult>(null, 'skills')
    } catch (cause) {
      error = String(cause)
    } finally {
      clearInterval(clock)
      running = null
    }
  }

  const named = (applicationIds: number[]) =>
    applicationIds.flatMap((id) => names.get(id) ?? []).join(', ')

  load().catch((cause) => (error = String(cause)))
</script>

<div class="scroller">
  <div class="page">
    <header>
      <h1>{t('skills.title')}</h1>
      <p class="secondary">{t('skills.intro')}</p>
    </header>

    {#if loaded}
      <section>
        {#if running}
          <div class="actions">
            <span class="small">
              {t('analysis.waiting', { model: model?.model ?? '', seconds })}
            </span>
            <button onclick={() => running?.abort()}>{t('action.cancel')}</button>
          </div>
        {:else if !model}
          <p class="small">{t('skills.needsModel')}</p>
        {:else if !current.checked}
          <p class="small">{t('skills.needsChecks')}</p>
        {:else if !current.gaps.length}
          <p class="small">{t('skills.noGaps')}</p>
        {:else}
          {#if stale}
            <p class="small flag">{t('skills.stale')}</p>
          {/if}
          <div class="actions">
            <button class={saved && !stale ? 'quiet' : 'primary'} onclick={start}>
              {t(saved ? 'skills.rerun' : 'skills.run')}
            </button>
            <span class="small">
              {t('skills.source', { gaps: current.gaps.length, checked: current.checked })}
            </span>
          </div>
        {/if}
        <p class="small selectable" role="alert">{error}</p>
      </section>
    {/if}

    {#if saved && ranking}
      <ol class:stale>
        {#each ranking.ranked as skill (skill.name)}
          <li>
            <div class="skill">
              <h2>{skill.name}</h2>
              <span class="count">
                {t('skills.count', {
                  n: skill.applicationIds.length,
                  total: saved.result.checked,
                })}
              </span>
            </div>
            <p class="secondary">{named(skill.applicationIds)}</p>
            <details>
              <summary class="small">{t('skills.wording')}</summary>
              <ul class="selectable">
                {#each skill.gaps as gap (gap.ref)}
                  <li>
                    {gap.text}
                    <span class="small">
                      {t(`fit.kind.${gap.kind}`)}{names.has(gap.applicationId)
                        ? `, ${names.get(gap.applicationId)}`
                        : ''}
                    </span>
                  </li>
                {/each}
              </ul>
            </details>
          </li>
        {/each}
      </ol>

      <section>
        {#if ranking.leftOut.length}
          <details>
            <summary class="small">
              {t('skills.leftOut', { n: ranking.leftOut.length })}
            </summary>
            <ul class="selectable">
              {#each ranking.leftOut as gap (gap.ref)}
                <li>{gap.text}</li>
              {/each}
            </ul>
          </details>
        {/if}
        <AnalysisMeta analysis={saved} />
        <p class="small">{t('skills.caveat')}</p>
      </section>
    {/if}
  </div>
</div>

<style>
  .scroller {
    height: 100%;
    overflow: auto;
  }

  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    max-width: 640px;
    padding: var(--space-6) var(--space-8);
  }

  header,
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .flag {
    color: var(--caution);
  }

  ol {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: rank;
  }

  ol > li {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3) 0;
    border-top: 1px solid var(--hairline);
    counter-increment: rank;
  }

  /* Made from fit checks that have changed since: still readable, visibly not current. */
  ol.stale {
    color: var(--text-2);
  }

  .skill {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }

  h2 {
    flex: 1;
    font-size: 14px;
    font-weight: 500;
  }

  h2::before {
    content: counter(rank) '. ';
    color: var(--text-3);
    font-weight: 400;
  }

  .count {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  summary {
    cursor: default;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: var(--space-1) 0 0;
    padding-left: var(--space-5);
  }

  ul .small {
    margin-left: var(--space-1);
  }
</style>
