<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { getQuietDays, setQuietDays } from '../lib/applications'
  import {
    getIgnoredTerms,
    getTheme,
    setIgnoredTerms,
    setTheme,
    THEMES,
    type Theme,
  } from '../lib/settings'
  import { t } from '../lib/text'
  import LlmSettings from './LlmSettings.svelte'
  import OutboundLog from './OutboundLog.svelte'

  let dataPath = $state('')
  let quietDays = $state<number>()
  let theme = $state<Theme>('system')
  let ignoredTerms = $state(0)
  let message = $state('')
  let busy = $state(false)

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

  const importData = () =>
    run(async () => {
      const backup = await invoke<string | null>('import_data')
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

<div class="scroller">
  <div class="page">
    <h1>{t('nav.settings')}</h1>

  <section>
    <label class="field">
      <span>{t('settings.appearance')}</span>
      <select bind:value={theme} onchange={() => run(() => setTheme(theme))}>
        {#each THEMES as option (option)}
          <option value={option}>{t(`theme.${option}`)}</option>
        {/each}
      </select>
    </label>
  </section>

  <section>
    <label class="field">
      <span>{t('settings.quietDays')}</span>
      <input type="number" min="1" max="365" value={quietDays} onchange={saveQuietDays} />
    </label>
  </section>

  <LlmSettings />

  <OutboundLog />

  {#if ignoredTerms}
    <section>
      <p>{t('settings.ignoredTerms', { n: ignoredTerms })}</p>
      <div class="actions">
        <button onclick={() => run(() => setIgnoredTerms(new Set()).then(load))}>
          {t('settings.clearIgnored')}
        </button>
      </div>
    </section>
  {/if}

  <section>
    <h2>{t('data.heading')}</h2>
    <p class="secondary">{t('data.location')}</p>
    <p class="path selectable">{dataPath}</p>
    <div class="actions">
      <button onclick={exportData} disabled={busy}>{t('data.export')}</button>
      <button onclick={importData} disabled={busy}>{t('data.import')}</button>
    </div>
    <p class="secondary selectable" role="status">{message}</p>
  </section>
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
    gap: var(--space-8);
    max-width: 640px;
    padding: var(--space-6) var(--space-8);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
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
    margin-top: var(--space-2);
  }
</style>
