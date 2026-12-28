<script lang="ts">
  import { latestOfEach, type Subject } from '../lib/analyses'
  import { listApplicationNames } from '../lib/applications'
  import { confirmDelete } from '../lib/confirm.svelte'
  import { gapsFirst, readFit, type Requirement } from '../lib/fit'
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
    saveMarked,
    type StoredInterview,
  } from '../lib/interviews'
  import { askJson, llmStatus, type LlmStatus } from '../lib/llm'
  import { nav } from '../lib/nav.svelte'
  import { modelRequest } from '../lib/request.svelte'
  import { confirmSend } from '../lib/send.svelte'
  import { formatMoment, formatPercent, t } from '../lib/text'
  import InterviewQuestions from './InterviewQuestions.svelte'

  // Every mock interview in one place: a new one is set up at the top, the earlier ones
  // are listed below, and the one being sat or reviewed takes the whole view.

  let model = $state<LlmStatus | null>(null)
  let loaded = $state(false)
  // The applications that can be practised for: those whose fit check listed requirements.
  let checked = $state<
    (Subject & { company: string; role: string; requirements: Requirement[] })[]
  >([])
  // Asked for from the panel of an application, or chosen here.
  let applicationId = $state(nav.practise)
  let picked = $state<string[]>([])
  let level = $state<Level>('standard')
  let notes = $state('')
  let interviews = $state<StoredInterview[]>([])
  // The interview on screen; none while choosing what to practise.
  let current = $state<StoredInterview | null>(null)
  let error = $state('')
  const request = modelRequest()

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
        latestOfEach('fit_llm', readFit),
        listApplicationNames(),
      ])
      checked = applications.flatMap((named) => {
        const fit = fits.find((found) => found.applicationId === named.id)
        return fit ? [{ ...named, requirements: gapsFirst(fit.result.requirements) }] : []
      })
      await reload()
      loaded = true
    })

  async function show(id: number | null) {
    await reload()
    current = interviews.find((interview) => interview.id === id) ?? null
  }

  const start = () =>
    attempt(async () => {
      const { id, created_at, role, requirements } = application!
      const [using, difficulty] = [model!, level]
      const topics = requirements.filter((requirement) => picked.includes(requirement.id))
      const wishes = notes.trim()
      const messages = questionMessages(role, topics, difficulty, wishes, 'English')
      if (!(await confirmSend(using, messages))) return
      const added = await request.run(
        async (signal) => {
          const { answer, usage } = await askJson<WrittenQuestions>(
            using,
            'interview',
            messages,
            'questions',
            QUESTIONS_SCHEMA,
            signal,
          )
          const interview: Interview = { ...newInterview(answer, topics, difficulty), usage }
          if (wishes) interview.notes = wishes
          return interview.questions.length
            ? addInterview({ id, created_at }, using.model, interview)
            : null
        },
        // Waiting in the list of earlier interviews when the user comes back.
        { outlivesView: true },
      )
      if (added === null) {
        error = t('interview.noQuestions')
        return
      }
      picked = []
      await show(added)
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
      const using = model
      let unclear = false
      const questions = only
        ? content.questions.filter((question) => question.id === only)
        : toMark(content)
      const marked: Interview = { ...content, finished: !only }
      if (questions.length) {
        const messages = markMessages(content, questions, 'English')
        if (!(await confirmSend(using!, messages))) return
        const { answer, usage } = await request.run((signal) =>
          askJson<WrittenMarks>(using!, 'marking', messages, 'marks', MARKS_SCHEMA, signal),
        )
        const marks = marksOf(answer, content, questions)
        marked.marks = { ...content.marks, ...marks }
        // An interview is finished only once every open answer has its mark.
        unclear = questions.some((question) => !marks[question.id])
        if (unclear) marked.finished = false
        marked.usage = {
          input: (content.usage?.input ?? 0) + usage.input,
          output: (content.usage?.output ?? 0) + usage.output,
        }
      }
      await saveMarked(id, marked, content)
      await show(id)
      if (unclear) error = t('interview.someUnmarked')
    })

  const retry = () =>
    attempt(async () => {
      const { model: writer, content, ...of } = $state.snapshot(current!) as StoredInterview
      const subject = { id: of.application_id, created_at: of.application_created_at }
      await show(await addInterview(subject, writer, again(content)))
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
          <button disabled={request.running} onclick={() => attempt(() => show(null))}>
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
          locked={request.running}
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
                disabled={request.running}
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
                        disabled={request.running || (!chosen && picked.length >= MAX_TOPICS)}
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
                  disabled={request.running}
                  bind:value={notes}
                ></textarea>
              </label>
              <div class="start">
                <label class="field">
                  <span>{t('interview.level')}</span>
                  <select bind:value={level} disabled={request.running}>
                    {#each LEVELS as option (option)}
                      <option value={option}>{t(`interview.level.${option}`)}</option>
                    {/each}
                  </select>
                </label>
                <button
                  class="primary"
                  disabled={!picked.length || request.running}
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
                  <button disabled={request.running} onclick={() => (current = interview)}>
                    {t(interview.content.finished ? 'interview.review' : 'interview.continue')}
                  </button>
                  <button
                    class="quiet danger"
                    disabled={request.running}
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

    {#if request.running}
      <div class="waiting">
        <span class="small">{t('analysis.waiting', { model: model?.model ?? '', seconds: request.seconds })}</span>
        <button onclick={() => request.cancel()}>{t('action.cancel')}</button>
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
