<script lang="ts">
  import {
    isAnswered,
    markOf,
    pointsFor,
    scoreOf,
    textOf,
    toMark,
    type Interview,
    type Question,
  } from '../lib/interview'
  import type { StoredInterview } from '../lib/interviews'
  import { formatPercent, t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

  // One practice interview: first a form to answer, then, once finished, a review of it.
  let {
    interview,
    locked,
    hasModel,
    onchange,
    onmark,
    onfinish,
    onretry,
  }: {
    interview: StoredInterview
    /** While the model is marking, when a change would not be part of what was sent. */
    locked: boolean
    /** Open answers can be marked only with a language model set up. */
    hasModel: boolean
    onchange: (content: Interview) => void
    /** Asks for one open answer to be marked now, by the id of its question. */
    onmark: (id: string) => void
    onfinish: () => void
    onretry: () => void
  } = $props()

  const content = $derived(interview.content)
  const done = $derived(content.finished)
  const score = $derived(scoreOf(content))
  const answered = $derived(content.questions.filter(({ id }) => isAnswered(content, id)).length)

  // Saved at every change: an interview can be left at any point and continued later.
  const answer = (id: string, values: string[]) =>
    onchange({ ...content, answers: { ...content.answers, [id]: values } })

  function tick(id: string, option: string, on: boolean) {
    const ticked = content.answers[id] ?? []
    answer(id, on ? [...ticked, option] : ticked.filter((other) => other !== option))
  }

  const discard = (id: string, out: boolean) =>
    onchange({
      ...content,
      discarded: out
        ? [...content.discarded, id]
        : content.discarded.filter((other) => other !== id),
    })

  /** The points of a question, saying so when an answer took more than one marking. */
  function standing(question: Question) {
    const points = t('interview.points', { percent: formatPercent(pointsFor(question, content)) })
    const tries = content.marks[question.id]?.tries ?? 0
    return tries > 1 ? `${points} · ${t('interview.tries', { n: tries })}` : points
  }
</script>

{#if done}
  <div class="result">
    <p class="score">
      {score === null
        ? t('interview.noScore')
        : t('interview.score', { percent: formatPercent(score) })}
    </p>
    <button onclick={onretry} disabled={content.discarded.length === content.questions.length}>
      {t('interview.retry')}
    </button>
  </div>
{:else}
  <div>
    <p class="secondary">{t('interview.sitHint')}</p>
    <p class="small">{t('interview.dictation')}</p>
  </div>
{/if}
{#if content.notes}
  <p class="small selectable">{t('interview.notesGiven', { notes: content.notes })}</p>
{/if}

{#each content.questions as question, index (question.id)}
  {@const out = content.discarded.includes(question.id)}
  {@const ticked = content.answers[question.id] ?? []}
  <article class:out>
    <p class="small">{index + 1}. {question.topic}</p>
    <p class="question selectable" id="question-{question.id}">{question.question}</p>

    {#if question.format !== 'open'}
      {@const several = question.format === 'multiple'}
      {#if several}
        <p class="small">{t('interview.selectAll')}</p>
      {/if}
      <div
        class="options"
        role={several ? 'group' : 'radiogroup'}
        aria-labelledby="question-{question.id}"
      >
        {#each question.options as option (option)}
          <label>
            <input
              type={several ? 'checkbox' : 'radio'}
              name="{interview.id}-{question.id}"
              checked={ticked.includes(option)}
              disabled={done || locked}
              onchange={(e) =>
                several
                  ? tick(question.id, option, e.currentTarget.checked)
                  : answer(question.id, [option])}
            />
            <span>{option}</span>
            {#if done && question.right.includes(option)}
              <span class="status small" data-tone="positive">{t('interview.right')}</span>
            {:else if done && ticked.includes(option)}
              <span class="status small" data-tone="negative">{t('interview.wrong')}</span>
            {/if}
          </label>
        {/each}
      </div>
    {:else}
      {@const given = textOf(content, question.id)}
      {@const current = markOf(content, question.id)}
      <!-- While answering, the last mark stays in view to rewrite by, even once out of date. -->
      {@const mark = done ? current : content.marks[question.id]}
      {#if done}
        <p class="given selectable">{given.trim() || t('interview.blank')}</p>
      {:else}
        <textarea
          aria-labelledby="question-{question.id}"
          rows="6"
          placeholder={t('interview.answerHere')}
          value={given}
          disabled={locked}
          oninput={(e) => answer(question.id, [e.currentTarget.value])}
        ></textarea>
        <div class="foot">
          <span class="small" class:changed={mark && !current}>
            {#if current}
              {standing(question)}
            {:else if mark}
              {t('interview.changed')}
            {:else if !hasModel}
              {t('interview.needsModel')}
            {/if}
          </span>
          <button
            disabled={locked || !hasModel || !given.trim() || current !== null}
            onclick={() => onmark(question.id)}
          >
            {t(mark ? 'interview.markAgain' : 'interview.markOne')}
          </button>
        </div>
      {/if}
      {#if done || mark}
        <ul>
          {#each question.criteria as criterion, i (i)}
            <li>
              <span class="status" data-tone={mark?.quotes[i] ? 'positive' : 'negative'}>
                {t(mark?.quotes[i] ? 'interview.covered' : 'interview.notCovered')}
              </span>
              <div class="selectable">
                <p>{criterion}</p>
                {#if mark?.quotes[i]}
                  <p class="quote">{mark.quotes[i]}</p>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
        {#if mark}
          <p class="selectable">{mark.feedback}</p>
        {/if}
      {/if}
    {/if}

    {#if done}
      <p class="secondary selectable">
        {t(question.format === 'open' ? 'interview.strong' : 'interview.why')}
        {question.explanation}
      </p>
      <div class="foot">
        <span class="small">{out ? t('interview.discarded') : standing(question)}</span>
        <button class="quiet" onclick={() => discard(question.id, !out)}>
          {t(out ? 'interview.restore' : 'interview.discard')}
        </button>
      </div>
    {/if}
  </article>
{/each}

{#if !done}
  <div class="result">
    <span class="small">
      {t('interview.answered', { n: answered, total: content.questions.length })}
    </span>
    <button
      class="primary"
      disabled={locked || !answered || (!hasModel && toMark(content).length > 0)}
      onclick={onfinish}
    >
      {t('interview.finish')}
    </button>
  </div>
{/if}
<AnalysisMeta
  analysis={{
    model: interview.model,
    created_at: interview.created_at,
    result: { usage: content.usage },
  }}
/>
<p class="small">{t('interview.caveat')}</p>

<style>
  .result,
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .score {
    font-size: 16px;
    font-weight: 500;
  }

  article {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--hairline);
  }

  article.out > :not(.foot) {
    opacity: 0.5;
  }

  .question {
    font-weight: 500;
  }

  .options {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .options label {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-page);
    line-height: 20px;
    resize: vertical;
    /* Grows with the answer where the webview can, so a long one is read without scrolling. */
    field-sizing: content;
    min-height: 136px;
  }

  .changed {
    color: var(--caution);
  }

  .given {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    background: var(--surface-page);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 112px 1fr;
    align-items: baseline;
    gap: var(--space-2);
  }

  /* The user's own words, set apart from the criterion they meet. */
  .quote {
    padding-left: var(--space-3);
    border-left: 2px solid var(--hairline);
    color: var(--text-2);
  }
</style>
