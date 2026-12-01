<script lang="ts">
  import { confirmation } from '../lib/confirm.svelte'
  import { t } from '../lib/text'

  let dialog: HTMLDialogElement

  $effect(() => {
    if (confirmation.request && !dialog.open) dialog.showModal()
    if (!confirmation.request && dialog.open) dialog.close()
  })
</script>

<!-- Escape and Cancel both mean no. Cancel has the focus, so Return never deletes by accident. -->
<dialog bind:this={dialog} onclose={() => confirmation.request?.settle(false)}>
  <h2>{t('confirm.title')}</h2>
  <p class="secondary">{confirmation.request?.detail} {t('confirm.permanent')}</p>
  <div class="actions">
    <!-- svelte-ignore a11y_autofocus -->
    <button autofocus onclick={() => confirmation.request?.settle(false)}>
      {t('action.cancel')}
    </button>
    <button class="danger" onclick={() => confirmation.request?.settle(true)}>
      {t('action.delete')}
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: 400px;
    padding: var(--space-5);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-panel);
    background: var(--surface-card);
    color: var(--text-1);
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.45);
  }

  h2 {
    font-size: 16px;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
</style>
