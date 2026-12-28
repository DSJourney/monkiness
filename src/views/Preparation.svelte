<script lang="ts">
  import { onMount } from 'svelte'
  import type { Tracked } from '../lib/applications'
  import { prepare } from '../lib/preparation'
  import { formatDate, t } from '../lib/text'
  import RichText from './RichText.svelte'

  let { application, description, onclose }: {
    application: Tracked
    description: string | null
    onclose: () => void
  } = $props()

  let dialog: HTMLDialogElement
  let sheet = $state<Awaited<ReturnType<typeof prepare>>>()
  let error = $state('')

  onMount(() => {
    dialog.showModal()
    prepare(application, description)
      .then((result) => (sheet = result))
      .catch((cause) => (error = String(cause)))
  })

  // A modal and its scroll container clip long printouts. Give paper a normal page flow.
  function printable(article: HTMLElement) {
    const copy = article.cloneNode(true) as HTMLElement
    copy.classList.add('paper')
    document.body.append(copy)
    return { destroy: () => copy.remove() }
  }
</script>

<dialog class="sheet" bind:this={dialog} onclose={onclose}>
  <header>
    <h2>{t('prep.title')}</h2>
    <button disabled={!sheet} onclick={() => window.print()}>{t('prep.print')}</button>
    <button onclick={() => dialog.close()}>{t('action.close')}</button>
  </header>
  <div class="scroll selectable">
    {#if error}<p role="alert">{error}</p>{/if}
    {#if sheet}
      <article use:printable>
        <h1>{application.role} · {application.company}</h1>
        <p>{[application.location, application.work_mode && t(`workMode.${application.work_mode}`),
          application.salary_note].filter(Boolean).join(' · ')}</p>
        {#if application.referral}<p>{t('field.referral')} · {application.referral}</p>{/if}
        {#if application.next_action || application.due_on}
          <p>{application.next_action || t('plan.follow')} {formatDate(application.due_on)}</p>
        {/if}

        {#if application.questions_to_ask || sheet.clarify.length || sheet.staleCheck}
          <h2>{t('prep.ask')}</h2>
          <p>{application.questions_to_ask}</p>
          {#if sheet.staleCheck}
            <p>{t(sheet.damaged ? 'want.damaged' : 'want.stale')}</p>
          {/if}
          {#each sheet.clarify as item, i (i)}
            <p>{t(`want.${item.verdict}`)} · {t('want.ask', { text: item.text })}</p>
          {/each}
        {/if}
        {#if application.notes}
          <h2>{t('field.notes')}</h2>
          <p>{application.notes}</p>
        {/if}
        {#if sheet.staleFit}
          <h2>{t('fit.title')}</h2>
          <p>{t('fit.stale')}</p>
        {/if}
        {#if sheet.examples.length}
          <h2>{t('prep.examples')}</h2>
          {#each sheet.examples as example (example.id)}
            <p>{example.text} · “{example.evidence}”</p>
          {/each}
        {/if}
        {#if sheet.gaps.length}
          <h2>{t('prep.gaps')}</h2>
          {#each sheet.gaps as gap (gap.id)}
            <p>{t(`fit.status.${gap.status}`)} · {gap.text}</p>
          {/each}
        {/if}
        {#if sheet.practice.length}
          <h2>{t('prep.practice')}</h2>
          {#each sheet.practice as question (question)}<p>{question}</p>{/each}
        {/if}
        {#if application.events.length}
          <h2>{t('events.title')}</h2>
          {#each application.events as event (event.id)}
            <p>{formatDate(event.occurred_on)} · {t(`event.${event.type}`)} {event.label}</p>
            {#if event.notes}<p>{event.notes}</p>{/if}
          {/each}
        {/if}
        {#if sheet.cv}
          <h2>{t('match.cv')} · {sheet.cv.title}</h2>
          <p>{sheet.cv.text}</p>
        {/if}
        {#if description}
          <h2>{t('jd.title')}</h2>
          <RichText text={description} />
        {/if}
        {#if !description && !sheet.cv && !application.notes && !application.events.length}
          <p class="small">{t('prep.hint')}</p>
        {/if}
      </article>
    {/if}
  </div>
</dialog>

<style>
  article {
    overflow-wrap: anywhere;
  }

  h2 {
    margin: var(--space-5) 0 var(--space-2);
    break-after: avoid;
    border-bottom: 1px solid var(--hairline);
  }

  p {
    white-space: pre-wrap;
    margin-bottom: var(--space-2);
  }

  :global(.paper) {
    display: none;
  }

  @media print {
    :global(body:has(> .paper)) {
      height: auto;
      overflow: visible;
      background: white;
      color: black;
    }

    :global(body:has(> .paper) > #app) {
      display: none;
    }

    :global(body > .paper) {
      display: block;
    }
  }
</style>
