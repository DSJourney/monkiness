<script lang="ts">
  import { latestOfEach } from '../lib/analyses'
  import { listApplicationNames } from '../lib/applications'
  import { confirmDelete } from '../lib/confirm.svelte'
  import { gapsFirst, type FitResult, type Requirement } from '../lib/fit'
  import {
    again,
    LEVELS,
    markMessages,
    MARKS_SCHEMA,
    marksOf,
    MAX_TOPICS,
    newInterview,
    questionMessages,
    QUESTIONS_SCHEMA,
    scoreOf,
    toMark,
    type Interview,
    type Level,
    type WrittenMarks,
    type WrittenQuestions,
  } from '../lib/interview'
  import {
    addInterview,
    deleteInterview,
    listInterviews,
    saveInterview,
    type StoredInterview,
  } from '../lib/interviews'
  import { askJson, llmStatus, type LlmStatus } from '../lib/llm'
  import { nav } from '../lib/nav.svelte'
  import { confirmSend } from '../lib/send.svelte'
  import { formatMoment, formatPercent, t } from '../lib/text'
  import InterviewQuestions from './InterviewQuestions.svelte'

  // Every mock interview in one place: a new one is set up at the top, the earlier ones
  // are listed below, and the one being sat or reviewed takes the whole view.

  let model = $state<LlmStatus | null>(null)
  let loaded = $state(false)
  // The applications that can be practised for: those whose fit check listed requirements.
  let checked = $state<{ id: number; company: string; role: string; requirements: Requirement[] }[]>(
    [],
  )
  // Asked for from the panel of an application, or chosen here.
  let applicationId = $state(nav.practise)
  let picked = $state<string[]>([])
  let level = $state<Level>('standard')
  let notes = $state('')
  let interviews = $state<StoredInterview[]>([])
  // The interview on screen; none while choosing what to practise.
  let current = $state<StoredInterview | null>(null)
  let running = $state<AbortController | null>(null)
  let seconds = $state(0)
  let error = $state('')

  const application = $derived(checked.find(({ id }) => id === applicationId))

  async function attempt(work: () => Promise<void>) {
    error = ''
    try {
      await work()
    } catch (cause) {
      error = String(cause)
    }
  }

  const reload = async () => {
    interviews = await listInterviews()
  }

  const load = () =>
    attempt(async () => {
      nav.practise = null
      model = await llmStatus()
      const [fits, applications] = await Promise.all([
        latestOfEach<FitResult>('fit_llm'),
        listApplicationNames(),
      ])
      checked = applications.flatMap((named) => {
        const fit = fits.find((found) => found.applicationId === named.id)
        return fit ? [{ ...named, requirements: gapsFirst(fit.result.requirements) }] : []
      })
      await reload()
      loaded = true
    })

  /** Runs one model request with a clock and a way to cancel it. */
  async function waiting<Result>(work: (signal: AbortSignal) => Promise<Result>): Promise<Result> {
    running = new AbortController()
    seconds = 0
    const clock = setInterval(() => (seconds += 1), 1000)
    try {
      return await work(running.signal)
    } finally {
      clearInterval(clock)
      running = null
    }
  }

  async function show(id: number | null) {
    await reload()
    current = interviews.find((interview) => interview.id === id) ?? null
  }

  const start = () =>
    attempt(async () => {
      const { id, role, requirements } = application!
      const topics = requirements.filter((requirement) => picked.includes(requirement.id))
      const wishes = notes.trim()
      const messages = questionMessages(role, topics, level, wishes, 'English')
      if (!(await confirmSend(model!, messages))) return
      const { answer, usage } = await waiting((signal) =>
        askJson<WrittenQuestions>('interview', messages, 'questions', QUESTIONS_SCHEMA, signal),
      )
      const interview: Interview = { ...newInterview(answer, topics, level), usage }
      if (wishes) interview.notes = wishes
      if (!interview.questions.length) {
        error = t('interview.noQuestions')
        return
      }
      picked = []
      await show(await addInterview(id, model!.model, interview))
    })

  const save = (interview: Interview) =>
    attempt(async () => {
      current!.content = interview
      await saveInterview(current!.id, $state.snapshot(interview))
    })

  /**
   * Has the model mark open answers: the one asked for, or, to finish the interview, every
   * one still without a mark. Closed questions need no model, so with nothing open to mark
   * nothing is sent.
   */
  const mark = (only?: string) =>
    attempt(async () => {
      const { id, content } = $state.snapshot(current!) as StoredInterview
      const questions = only
        ? content.questions.filter((question) => question.id === only)
        : toMark(content)
      const marked: Interview = { ...content, finished: !only }
      if (questions.length) {
        const messages = markMessages(content, questions, 'English')
        if (!(await confirmSend(model!, messages))) return
        const { answer, usage } = await waiting((signal) =>
          askJson<WrittenMarks>('marking', messages, 'marks', MARKS_SCHEMA, signal),
        )
        marked.marks = { ...content.marks, ...marksOf(answer, content, questions) }
        marked.usage = {
          input: (content.usage?.input ?? 0) + usage.input,
          output: (content.usage?.output ?? 0) + usage.output,
        }
      }
      await saveInterview(id, marked)
      await show(id)
    })

  const retry = () =>
    attempt(async () => {
      const { application_id, model: writer, content } = $state.snapshot(
        current!,
      ) as StoredInterview
      await show(await addInterview(application_id, writer, again(content)))
    })

  const remove = (interview: StoredInterview) =>
    attempt(async () => {
      const date = formatMoment(interview.created_at)
      if (!(await confirmDelete(t('confirm.interview', { date })))) return
      await deleteInterview(interview.id)
      await reload()
    })

  function apply(id: string) {
    applicationId = id ? Number(id) : null
    picked = []
  }

  const choose = (id: string, include: boolean) =>
    (picked = include ? [...picked, id] : picked.filter((other) => other !== id))

  /** The score of an interview, or why it has none. */
  function outcome({ content }: StoredInterview) {
    const score = scoreOf(content)
    if (score !== null) return formatPercent(score)
    return t(content.finished ? 'interview.noScore' : 'interview.unfinished')
  }

  load()
</script>

<div class="scroller">
  <div class="page" class:sitting={current !== null}>
    {#if current}
      <header>
        <div class="bar">
          <h1>{current.role} · {current.company}</h1>
          <button disabled={running !== null} onclick={() => attempt(() => show(null))}>
            {t('interview.all')}
          </button>
        </div>
        <p class="secondary">
          {formatMoment(current.created_at)} · {t(`interview.level.${current.content.level}`)}
        </p>
      </header>
      {#key current.id}
        <InterviewQuestions
          interview={current}
          locked={running !== null}
          hasModel={model !== null}
          onchange={save}
          onmark={mark}
          onfinish={() => mark()}
          onretry={retry}
        />
      {/key}
    {:else}
      <header>
        <h1>{t('interview.heading')}</h1>
        <p class="secondary">{t('interview.intro')}</p>
      </header>

      {#if loaded}
        <section class="new">
          <h2>{t('interview.new')}</h2>
          {#if !checked.length}
            <p class="small">{t('interview.noChecks')}</p>
          {:else if !model}
            <p class="small">{t('interview.needsModel')}</p>
          {:else}
            <label class="field">
              <span>{t('interview.application')}</span>
              <select
                value={application?.id ?? ''}
                disabled={running !== null}
                onchange={(e) => apply(e.currentTarget.value)}
              >
                <option value="">{t('interview.chooseApplication')}</option>
                {#each checked as option (option.id)}
                  <option value={option.id}>{option.company} · {option.role}</option>
                {/each}
              </select>
            </label>
            <p class="small">{t('interview.onlyChecked')}</p>

            {#if application}
              <div class="set">
                <span class="label">{t('interview.choose')}</span>
                <div class="choices">
                  {#each application.requirements as requirement (requirement.id)}
                    {@const chosen = picked.includes(requirement.id)}
                    <label>
                      <input
                        type="checkbox"
                        checked={chosen}
                        disabled={running !== null || (!chosen && picked.length >= MAX_TOPICS)}
                        onchange={(e) => choose(requirement.id, e.currentTarget.checked)}
                      />
                      <span class="grow">{requirement.text}</span>
                      <span class="status small" data-fit={requirement.status}>
                        {t(`fit.status.${requirement.status}`)}
                      </span>
                    </label>
                  {/each}
                </div>
                <p class="small">{t('interview.chooseHint', { max: MAX_TOPICS })}</p>
              </div>
              <label class="field">
                <span>{t('interview.notes')}</span>
                <textarea
                  rows="2"
                  maxlength="600"
                  placeholder={t('interview.notesExample')}
                  disabled={running !== null}
                  bind:value={notes}
                ></textarea>
              </label>
              <div class="start">
                <label class="field">
                  <span>{t('interview.level')}</span>
                  <select bind:value={level} disabled={running !== null}>
                    {#each LEVELS as option (option)}
                      <option value={option}>{t(`interview.level.${option}`)}</option>
                    {/each}
                  </select>
                </label>
                <button
                  class="primary"
                  disabled={!picked.length || running !== null}
                  onclick={start}
                >
                  {t('interview.start')}
                </button>
              </div>
            {/if}
          {/if}
        </section>

        {#if interviews.length}
          <section>
            <h2>{t('interview.past')}</h2>
            <ul>
              {#each interviews as interview (interview.id)}
                <li>
                  <div class="grow">
                    <p>{interview.company} · {interview.role}</p>
                    <p class="secondary">
                      {formatMoment(interview.created_at)} · {outcome(interview)} ·
                      {t(`interview.level.${interview.content.level}`)}
                    </p>
                    <p class="small">
                      {[...new Set(interview.content.questions.map(({ topic }) => topic))].join(
                        ' · ',
                      )}
                    </p>
                  </div>
                  <button disabled={running !== null} onclick={() => (current = interview)}>
                    {t(interview.content.finished ? 'interview.review' : 'interview.continue')}
                  </button>
                  <button
                    class="quiet danger"
                    disabled={running !== null}
                    onclick={() => remove(interview)}
                  >
                    {t('action.delete')}
                  </button>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/if}
    {/if}

    {#if running}
      <div class="waiting">
        <span class="small">{t('analysis.waiting', { model: model?.model ?? '', seconds })}</span>
        <button onclick={() => running?.abort()}>{t('action.cancel')}</button>
      </div>
    {/if}
    <p class="small selectable" role="alert">{error}</p>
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
    max-width: 720px;
    padding: var(--space-6) var(--space-8);
  }

  /* Wider while answering: long answers and their feedback want the room. */
  .page.sitting {
    gap: var(--space-3);
    max-width: 960px;
  }

  header,
  section,
  .set {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .bar,
  li,
  .waiting {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .bar h1,
  .grow {
    flex: 1;
    min-width: 0;
  }

  h2 {
    font-size: 16px;
  }

  .new {
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-panel);
    background: var(--surface-card);
  }

  .label {
    font-size: 12px;
    line-height: 16px;
    color: var(--text-2);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .choices label {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  .start {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    padding: var(--space-3) 0;
    border-top: 1px solid var(--hairline);
  }

  /* Kept in view: the answer being marked may be far up a long list of questions. */
  .waiting {
    position: sticky;
    bottom: 0;
    padding: var(--space-2) 0;
    background: var(--surface-page);
  }
</style>
