<script lang="ts">
  import { createApplication } from '../lib/applications'
  import { todayIso } from '../lib/status'
  import { t } from '../lib/text'

  let { oncreated, oncancel }: { oncreated: (id: number) => void; oncancel: () => void } = $props()

  let company = $state('')
  let role = $state('')
  let appliedOn = $state(todayIso())
  let error = $state('')

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    try {
      oncreated(await createApplication(company.trim(), role.trim(), appliedOn || null))
    } catch (cause) {
      error = String(cause)
    }
  }
</script>

<aside>
  <form onsubmit={submit}>
    <h2>{t('new.title')}</h2>
    <label class="field">
      <span>{t('field.company')}</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={company} required autofocus />
    </label>
    <label class="field">
      <span>{t('field.role')}</span>
      <input bind:value={role} required />
    </label>
    <label class="field">
      <span>{t('field.appliedOn')}</span>
      <input type="date" bind:value={appliedOn} />
      <span>{t('new.appliedHint')}</span>
    </label>
    <div class="actions">
      <button class="primary" disabled={!company.trim() || !role.trim()}>{t('action.add')}</button>
      <button type="button" class="quiet" onclick={oncancel}>{t('action.cancel')}</button>
    </div>
    <p class="small selectable" role="alert">{error}</p>
  </form>
</aside>

<style>
  aside {
    width: 400px;
    flex: none;
    padding: var(--space-5);
    overflow: auto;
    background: var(--surface-card);
    border-left: 1px solid var(--hairline);
  }

  form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
  }
</style>
