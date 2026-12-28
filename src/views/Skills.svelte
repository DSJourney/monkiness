<script lang="ts">
  import { latestAnalysis, latestOfEach, saveAnalysis, type Analysis, type Subject } from '../lib/analyses'
  import { listApplicationNames } from '../lib/applications'
  import { getCvText, listCvs, type Cv } from '../lib/cv'
  import { readFit } from '../lib/fit'
  import { askJson, llmStatus, type LlmStatus } from '../lib/llm'
  import { modelRequest } from '../lib/request.svelte'
  import { confirmSend } from '../lib/send.svelte'
  import { getSkillsCv, getSkillsExcluded, setSkillsCv, setSkillsExcluded } from '../lib/settings'
  import {
    confirmed,
    inputsOf,
    rankSkills,
    sameInputs,
    SKILLS_SCHEMA,
    skillsMessages,
    speaksFor,
    type Check,
    type Grouping,
    type RankedSkill,
    type SkillsResult,
  } from '../lib/skills'
  import { t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

  let model = $state<LlmStatus | null>(null)
  let loaded = $state(false)
  // Every application's latest fit check, and the applications the user has left out.
  let checks = $state<Check[]>([])
  let excluded = $state(new Set<number>())
  // The résumé versions, and the one the applications are compared with.
  let cvs = $state<Cv[]>([])
  let cv = $state<{ id: number; text: string } | null>(null)
  let names = $state(new Map<number, string>())
  let subjects = $state<Subject[]>([])
  let saved = $state<Analysis<SkillsResult> | null>(null)
  let error = $state('')
  const request = modelRequest()

  // The requirements of the chosen applications as their fit checks stand now; the saved
  // ranking keeps those it was made from.
  const chosen = $derived(checks.filter((check) => !excluded.has(check.applicationId)))
  const current = $derived(inputsOf(chosen, cv))
  // A fit check that cannot speak for this résumé leaves its requirements to the model.
  const other = (check: Check) => cv !== null && !speaksFor(check, cv)
  const judged = $derived(chosen.filter(other).length)
  const ranking = $derived(saved && rankSkills(saved.result))
  const stale = $derived(saved !== null && !sameInputs(saved.result, current))

  async function load() {
    model = await llmStatus()
    const [fits, applications, left, versions, remembered] = await Promise.all([
      latestOfEach('fit_llm', readFit),
      listApplicationNames(),
      getSkillsExcluded(),
      listCvs(),
      getSkillsCv(),
    ])
    names = new Map(applications.map(({ id, company, role }) => [id, `${company} · ${role}`]))
    subjects = applications.map(({ id, created_at }) => ({ id, created_at }))
    checks = fits.map(({ applicationId, cvId, result }) => ({
      applicationId,
      cvId,
      cv: result.cv,
      requirements: result.requirements,
    }))
    excluded = left
    cvs = versions
    // The résumé chosen last time; failing that, the one most fit checks were made with.
    const made = (id: number) => fits.filter((fit) => fit.cvId === id).length
    const id =
      versions.find((version) => version.id === remembered)?.id ??
      [...versions].sort((a, b) => made(b.id) - made(a.id))[0]?.id
    if (id !== undefined) cv = { id, text: await getCvText(id) }
    await show()
    loaded = true
  }

  async function show() {
    // A ranking kept by an earlier build knew only the unmet requirements: made again, not shown.
    saved = await latestAnalysis(null, 'skills', (value) => {
      const result = value as SkillsResult | null
      return Array.isArray(result?.asked) && Array.isArray(result.skills) ? result : null
    })
  }

  /** Takes one application in or out of the comparison, and remembers the choice. */
  async function choose(applicationId: number, include: boolean) {
    // Built from the applications that have a fit check, so stale ids are not remembered.
    const left = checks
      .map((check) => check.applicationId)
      .filter((id) => (id === applicationId ? !include : excluded.has(id)))
    excluded = new Set(left)
    try {
      await setSkillsExcluded(left)
    } catch (cause) {
      error = String(cause)
    }
  }

  /** Compares with another résumé, and remembers the choice. */
  async function pick(id: number) {
    try {
      cv = { id, text: await getCvText(id) }
      await setSkillsCv(id)
    } catch (cause) {
      error = String(cause)
    }
  }

  async function start() {
    error = ''
    const inputs = current
    const using = model!
    const about = subjects.filter(({ id }) => chosen.some((check) => check.applicationId === id))
    const resume = cv?.text ?? ''
    const messages = skillsMessages(inputs.asked, resume, 'English')
    try {
      // A hosted model: the user sees exactly what will leave, and it goes only on a yes.
      if (!(await confirmSend(using, messages))) return
      await request.run(
        async (signal) => {
          const { answer, usage } = await askJson<Grouping>(
            using,
            'skills',
            messages,
            'skills',
            SKILLS_SCHEMA,
            signal,
          )
          // A verdict on the résumé is kept only if its quote is really there.
          const result: SkillsResult = {
            ...confirmed(answer, inputs.asked, resume),
            ...inputs,
            usage,
          }
          await saveAnalysis('skills', about, null, using.model, result)
        },
        { outlivesView: true },
      )
      await show()
    } catch (cause) {
      error = String(cause)
    }
  }

  const named = (applicationIds: number[]) =>
    applicationIds.flatMap((id) => names.get(id) ?? []).join(', ')

  load().catch((cause) => (error = String(cause)))
</script>

<!-- A ranked list. To develop: counted by the applications lacking the skill. Covered: by
     those asking for it. -->
{#snippet list(skills: RankedSkill[], checked: number, developing: boolean)}
  <ol>
    {#each skills as skill (skill.name)}
      {@const ids = developing ? skill.lackingIds : skill.applicationIds}
      {@const alsoCovered = skill.applicationIds.length - skill.lackingIds.length}
      <li>
        <div class="skill">
          <h3>{skill.name}</h3>
          <span class="count">{t('skills.count', { n: ids.length, total: checked })}</span>
        </div>
        <p class="secondary">{named(ids)}</p>
        {#if developing && alsoCovered}
          <p class="small">{t('skills.alsoCovered', { n: alsoCovered })}</p>
        {/if}
        <details>
          <summary class="small">{t('skills.wording')}</summary>
          <ul class="selectable">
            {#each skill.asked as item (item.ref)}
              <li>
                {item.text}
                <span class="small">
                  {t(`fit.kind.${item.kind}`)}{names.has(item.applicationId)
                    ? `, ${names.get(item.applicationId)}`
                    : ''}{developing ? `, ${t(item.met ? 'skills.met' : 'skills.unmet')}` : ''}
                </span>
              </li>
            {/each}
          </ul>
        </details>
      </li>
    {/each}
  </ol>
{/snippet}

<div class="scroller">
  <div class="page">
    <header>
      <h1>{t('skills.title')}</h1>
      <p class="secondary">{t('skills.intro')}</p>
    </header>

    {#if loaded && !checks.length}
      <p class="small">{t('skills.needsChecks')}</p>
    {:else if loaded}
      <!-- First, what goes into the comparison: one résumé and a set of applications. The
           button that runs it sits beside the heading. -->
      <section class="compare">
        <div class="bar">
          <h2>{t('skills.compare')}</h2>
          {#if request.running}
            <span class="small">
              {t('analysis.waiting', { model: model?.model ?? '', seconds: request.seconds })}
            </span>
            <button onclick={() => request.cancel()}>{t('action.cancel')}</button>
          {:else if model && current.asked.length}
            <button class={saved && !stale ? '' : 'primary'} onclick={start}>
              {t(saved ? 'skills.rerun' : 'skills.run')}
            </button>
          {/if}
        </div>
        {#if cvs.length}
          <label class="field">
            <span>{t('skills.cv')}</span>
            <select
              value={cv?.id}
              disabled={request.running}
              onchange={(e) => pick(Number(e.currentTarget.value))}
            >
              {#each cvs as version (version.id)}
                <option value={version.id}>{version.title}</option>
              {/each}
            </select>
          </label>
        {/if}
        <div class="set">
          <span class="label">{t('skills.applications')}</span>
          <div class="choices">
            {#each checks as check (check.applicationId)}
              <label>
                <input
                  type="checkbox"
                  checked={!excluded.has(check.applicationId)}
                  disabled={request.running}
                  onchange={(e) => choose(check.applicationId, e.currentTarget.checked)}
                />
                {names.get(check.applicationId)}
                {#if other(check)}
                  <span class="small">{t('skills.otherCv')}</span>
                {/if}
              </label>
            {/each}
          </div>
          <p class="small">{t('skills.source', { n: current.checked, total: checks.length })}</p>
        </div>
        {#if judged && model}
          <p class="small">{t('skills.judged', { n: judged })}</p>
        {/if}
        {#if !model}
          <p class="small">{t('skills.needsModel')}</p>
        {:else if !current.checked}
          <p class="small">{t('skills.noneChosen')}</p>
        {:else if !current.asked.length}
          <p class="small">{t('skills.noGaps')}</p>
        {:else if stale}
          <p class="small flag">{t('skills.stale')}</p>
        {/if}
      </section>
    {/if}
    <p class="small selectable" role="alert">{error}</p>

    {#if saved && ranking}
      <!-- The two lists fold away. A dot and a rule in the fit check's colours tell them
           apart: missing, and met. -->
      <details class="group develop" class:stale open>
        <summary>
          <h2 class="status" data-tone="negative">{t('skills.develop')}</h2>
          <span class="small">{ranking.develop.length}</span>
        </summary>
        {#if ranking.develop.length}
          {@render list(ranking.develop, saved.result.checked, true)}
        {:else}
          <p class="small">{t('skills.noneToDevelop')}</p>
        {/if}
      </details>

      {#if ranking.covered.length}
        <details class="group covered" class:stale open>
          <summary>
            <h2 class="status" data-tone="positive">{t('skills.covered')}</h2>
            <span class="small">{ranking.covered.length}</span>
          </summary>
          <p class="small">{t('skills.coveredHint')}</p>
          {@render list(ranking.covered, saved.result.checked, false)}
        </details>
      {/if}

      <section>
        {#if ranking.leftOut.length}
          <details>
            <summary class="small">
              {t('skills.leftOut', { n: ranking.leftOut.length })}
            </summary>
            <ul class="selectable">
              {#each ranking.leftOut as item (item.ref)}
                <li>{item.text}</li>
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

  .compare {
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-panel);
    background: var(--surface-card);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .bar h2 {
    flex: 1;
  }

  /* Labelled as a form field is, without a field's rules for the controls inside it. */
  .set {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .label {
    font-size: 12px;
    line-height: 16px;
    color: var(--text-2);
  }

  /* A long list scrolls inside the box, so the button and the results stay in reach. */
  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    max-height: 208px;
    overflow: auto;
  }

  .choices label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .group > summary {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding-bottom: var(--space-2);
    list-style: none;
  }

  .group > summary::-webkit-details-marker {
    display: none;
  }

  /* The disclosure mark, drawn here so it sits after the heading and its count. */
  .group > summary::after {
    content: '▸';
    color: var(--text-3);
  }

  .group[open] > summary::after {
    content: '▾';
  }

  .group > :not(summary) {
    margin-left: 3px;
    padding-left: var(--space-4);
    border-left: 2px solid var(--hairline);
  }

  .develop > :not(summary) {
    border-left-color: color-mix(in srgb, var(--negative) 55%, transparent);
  }

  .covered > :not(summary) {
    border-left-color: color-mix(in srgb, var(--positive) 55%, transparent);
  }

  /* Made from fit checks that have changed since: still readable, visibly not current. */
  .group.stale {
    color: var(--text-2);
  }

  .skill {
    display: flex;
    align-items: baseline;
    gap: var(--space-3);
  }

  h2 {
    font-size: 16px;
  }

  h3 {
    flex: 1;
    margin: 0;
    font-size: 14px;
    font-weight: 500;
  }

  h3::before {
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
