<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { t } from './lib/text'

  type AppInfo = { data_path: string; schema_version: number }

  let info = $state<AppInfo>()
  let message = $state('')
  let busy = $state(false)

  async function loadInfo() {
    info = await invoke<AppInfo>('app_info')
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
      await loadInfo()
      message = t('data.imported', { backup })
    })

  run(loadInfo)
</script>

<main>
  <h1>{t('app.name')}</h1>

  <section>
    <h2>{t('data.heading')}</h2>
    <p>{t('data.location')}</p>
    <p><code>{info?.data_path}</code></p>
    <button onclick={exportData} disabled={busy}>{t('data.export')}</button>
    <button onclick={importData} disabled={busy}>{t('data.import')}</button>
    <p role="status">{message}</p>
  </section>
</main>
