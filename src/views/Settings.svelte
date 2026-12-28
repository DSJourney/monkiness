<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { onDestroy } from 'svelte'
  import { getQuietDays, setQuietDays } from '../lib/applications'
  import { beforeLeaving } from '../lib/nav.svelte'
  import { isWaiting } from '../lib/request.svelte'
  import {
    getIgnoredTerms,
    getTheme,
    setIgnoredTerms,
    setTheme,
    THEMES,
    type Theme,
  } from '../lib/settings'
  import { t } from '../lib/text'
  import Fold from './Fold.svelte'
  import Help from './Help.svelte'
  import LlmSettings from './LlmSettings.svelte'
  import OutboundLog from './OutboundLog.svelte'
  import Websites from './Websites.svelte'

  let dataPath = $state('')
  let quietDays = $state<number>()
  let theme = $state<Theme>('system')
  let ignoredTerms = $state(0)
  let message = $state('')
  let busy = $state(false)
  let importing = false

  async function load() {
    dataPath = (await invoke<{ data_path: string }>('app_info')).data_path
    quietDays = await getQuietDays()
    theme = await getTheme()
    ignoredTerms = (await getIgnoredTerms()).size
  }

  async function run(action: () => Promise<void>) {
    busy = true
    message = ''
    try {
      await action()
    } catch (error) {
      message = String(error)
    } finally {
      busy = false
    }
  }

  const exportData = () =>
    run(async () => {
      const path = await invoke<string | null>('export_data')
      if (path) message = t('data.exported', { path })
    })

  // No other view may show, or start work on, data that is about to be replaced.
  onDestroy(
    beforeLeaving(() => {
      if (importing) message = t('data.importing')
      return !importing
    }),
  )

  const importData = () =>
    run(async () => {
      importing = true
      const backup = await invoke<string | null>('import_data').finally(() => (importing = false))
      if (!backup) return
      await load()
      message = t('data.imported', { backup })
    })

  const saveQuietDays = (event: Event) =>
    run(async () => {
      const days = Math.round(Number((event.currentTarget as HTMLInputElement).value))
      if (days >= 1) await setQuietDays(days)
      quietDays = await getQuietDays()
    })

  run(load)
</script>

<!-- Each section is a row that says where it stands and opens to show its controls. -->
<div class="scroller">
  <div class="page">
    <header>
      <h1>{t('nav.settings')}</h1>
      <p class="secondary">{t('settings.intro')}</p>
    </header>

    <Fold
      title={t('settings.general')}
      state={`${t(`theme.${theme}`)} · ${t('settings.quietState', { n: quietDays ?? '' })}`}
    >
      <label class="field">
        <span>{t('settings.appearance')}</span>
        <select bind:value={theme} onchange={() => run(() => setTheme(theme))}>
          {#each THEMES as option (option)}
            <option value={option}>{t(`theme.${option}`)}</option>
          {/each}
        </select>
      </label>
      <div class="field">
        <span class="caption">
          <label for="quiet-days">{t('settings.quietDays')}</label>
          <Help text={t('help.quiet')} />
        </span>
        <input
          id="quiet-days"
          type="number"
          min="1"
          max="365"
          value={quietDays}
          onchange={saveQuietDays}
        />
      </div>
    </Fold>

    <LlmSettings />

    <Websites />

    <OutboundLog />

    {#if ignoredTerms}
      <Fold title={t('settings.match')} state={t('settings.ignoredState', { n: ignoredTerms })}>
        <p class="secondary">{t('settings.ignoredTerms')}</p>
        <div class="actions">
          <button onclick={() => run(() => setIgnoredTerms(new Set()).then(load))}>
            {t('settings.clearIgnored')}
          </button>
        </div>
      </Fold>
    {/if}

    <Fold title={t('data.heading')} help={t('help.data')} state={t('data.state')}>
      <p class="secondary">{t('data.location')}</p>
      <p class="path selectable">{dataPath}</p>
      <div class="actions">
        <button onclick={exportData} disabled={busy}>{t('data.export')}</button>
        <button onclick={importData} disabled={busy || isWaiting()}>{t('data.import')}</button>
      </div>
      {#if isWaiting()}
        <p class="small">{t('data.waiting')}</p>
      {/if}
    </Fold>

    <p class="secondary selectable" role="status">{message}</p>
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
    gap: var(--space-3);
    max-width: 640px;
    padding: var(--space-6) var(--space-8);
  }

  header {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }

  .field input {
    width: 96px;
  }

  .field select {
    width: 200px;
  }

  .path {
    font-family: ui-monospace, monospace;
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    gap: var(--space-2);
  }
</style>
