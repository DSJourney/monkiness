<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { Subject } from '../lib/analyses'
  import { confirmDelete } from '../lib/confirm.svelte'
  import { askJson, llmStatus, type LlmStatus } from '../lib/llm'
  import {
    chosen,
    compare,
    comparison,
    IMPORTANCE,
    inputsOf,
    PREFERENCE_SCHEMA,
    preferenceMessages,
    preferences,
    saveComparison,
    savePreferences,
    type Comparison,
    type Preference,
    type Reply,
  } from '../lib/preferences'
  import { modelRequest } from '../lib/request.svelte'
  import { confirmSend } from '../lib/send.svelte'
  import { t } from '../lib/text'
  import AnalysisMeta from './AnalysisMeta.svelte'

  let { application, description, onclose }: {
    application: Subject
    description: string | null
    onclose: () => void
  } = $props()

  const subject = untrack(() => ({ id: application.id, created_at: application.created_at }))
  const request = modelRequest()
  let dialog: HTMLDialogElement
  let model = $state<LlmStatus | null>(null)
  let list = $state<Preference[]>([])
  let original = $state('')
  let saved = $state<Comparison | null>(null)
  let error = $state('')
  let saving = $state(false)

  const dirty = $derived(!!original && JSON.stringify(list) !== original)
  const wants = $derived(chosen(list))
  const stale = $derived(saved && saved.result.inputs !== inputsOf(description ?? '', wants))
  const checks = $derived(saved?.result.checks ?? [])

  async function attempt(work: () => Promise<void>) {
    error = ''
    try {
      await work()
    } catch (cause) {
      error = String(cause)
    }
  }

  onMount(() => {
    dialog.showModal()
    attempt(async () => {
      const [stored, last, using] = await Promise.all([
        preferences(), comparison(subject.id), llmStatus(),
      ])
      list = stored
      original = JSON.stringify(stored)
      saved = last
      model = using
    })
  })

  async function save() {
    saving = true
    try {
      const clean = list.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.text)
      await savePreferences(clean)
      list = clean
      original = JSON.stringify(clean)
    } finally {
      saving = false
    }
  }

  async function start() {
    if (!model || !description || dirty || !wants.length) return
    const [using, posting, selected] = [model, description, wants]
    const messages = preferenceMessages(posting, selected)
    if (!(await confirmSend(using, messages))) return
    const { answer, usage } = await request.run((signal) =>
      askJson<Reply>(using, 'preferences', messages, 'preferences', PREFERENCE_SCHEMA, signal),
    )
    const check = {
      model: using.model,
      created_at: new Date().toISOString(),
      result: { checks: compare(posting, selected, answer), inputs: inputsOf(posting, selected), usage },
    }
    await saveComparison(subject, check)
    saved = check
  }

  async function clear() {
    if (!(await confirmDelete(t('want.delete')))) return
    await saveComparison(subject, null)
    saved = null
  }
</script>

<dialog
  class="sheet"
  bind:this={dialog}
  onclose={onclose}
  oncancel={(e) => { if (dirty || saving) e.preventDefault() }}
>
  <header>
    <h2>{t('want.title')}</h2>
    <button disabled={saving} onclick={() => dialog.close()}>
      {t(dirty ? 'want.discard' : 'action.close')}
    </button>
  </header>
  <div class="scroll selectable">
    <p class="secondary">{t('want.intro')}</p>
    {#if original}
      <fieldset disabled={saving || request.running}>
        {#each list as item, i (i)}
          <div class="row">
            <input type="checkbox" aria-label={t('want.include')} bind:checked={item.included} />
            <label class="field">
              <input aria-label={t('want.text')} placeholder={t('want.example')} bind:value={item.text} />
            </label>
            <select aria-label={t('want.importance')} bind:value={item.importance}>
              {#each IMPORTANCE as level (level)}
                <option value={level}>{t(`want.${level}`)}</option>
              {/each}
            </select>
            <button class="quiet" aria-label={t('action.delete')} onclick={() => list.splice(i, 1)}>✕</button>
          </div>
        {/each}
        <div class="row">
          <button onclick={() => list.push({ text: '', importance: 'important', included: true })}>
            {t('want.add')}
          </button>
          <button disabled={!dirty} onclick={() => attempt(save)}>{t('want.save')}</button>
        </div>
      </fieldset>
      {#if request.running}
        <div class="row">
          <span class="small">{t('analysis.waiting', { model: model?.model ?? '', seconds: request.seconds })}</span>
          <button onclick={() => request.cancel()}>{t('action.cancel')}</button>
        </div>
      {:else if !model}
        <p class="small">{t('want.needsModel')}</p>
      {:else if !description}
        <p class="small">{t('want.needsPosting')}</p>
      {:else}
        <div>
          <button class="primary" disabled={saving || dirty || !wants.length} onclick={() => attempt(start)}>
            {t('want.run')}
          </button>
        </div>
      {/if}
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    {#if saved}
      <h2>{t('want.counts', {
        meets: checks.filter((c) => c.verdict === 'meets').length,
        conflicts: checks.filter((c) => c.verdict === 'conflict').length,
        unknown: checks.filter((c) => c.verdict === 'unknown').length,
      })}</h2>
      <AnalysisMeta analysis={saved} />
      {#if stale}<p class="flag">{t('want.stale')}</p>{/if}
      <p class="small">{t('want.caution')}</p>
      {#each checks as item, i (i)}
        <section>
          <p class:flag={item.verdict === 'conflict'}>
            {t(`want.${item.verdict}`)} · {t(`want.${item.importance}`)}
          </p>
          <strong>{item.text}</strong>
          {#if item.quote}<p class="secondary">“{item.quote}”</p>{/if}
          {#if item.verdict !== 'meets'}<p>{t('want.ask', { text: item.text })}</p>{/if}
        </section>
      {/each}
      <div>
        <button class="quiet danger" disabled={request.running} onclick={() => attempt(clear)}>
          {t('want.remove')}
        </button>
      </div>
    {/if}
  </div>
</dialog>

<style>
  fieldset {
    padding: 0;
    border: 0;
    min-width: 0;
  }

  .row {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    margin-bottom: var(--space-2);
  }

  .field {
    flex: 1;
    min-width: 0;
  }

  section {
    border-top: 1px solid var(--hairline);
    padding-top: var(--space-3);
    overflow-wrap: anywhere;
  }

  .flag {
    color: var(--caution);
  }
</style>
