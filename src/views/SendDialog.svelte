<script lang="ts">
  import { sending } from '../lib/send.svelte'
  import { t } from '../lib/text'

  let dialog: HTMLDialogElement

  $effect(() => {
    if (sending.request && !dialog.open) dialog.showModal()
    if (!sending.request && dialog.open) dialog.close()
  })
</script>

<!-- Escape and Cancel both mean no. -->
<dialog class="sheet" bind:this={dialog} onclose={() => sending.request?.settle(false)}>
  <header>
    <h2>{t('send.title', { host: sending.request?.host ?? '' })}</h2>
    <button onclick={() => sending.request?.settle(false)}>{t('action.cancel')}</button>
    <button class="primary" onclick={() => sending.request?.settle(true)}>{t('send.send')}</button>
  </header>
  <p class="notice secondary">{t('send.body')}</p>
  <div class="scroll selectable">
    <!-- The user's own content first; the fixed instructions after it. -->
    {#each [...(sending.request?.messages ?? [])].reverse() as message, i (i)}
      <h3>{t(message.role === 'user' ? 'send.content' : 'send.instructions')}</h3>
      <pre>{message.content}</pre>
    {/each}
  </div>
</dialog>

<style>
  .notice {
    padding: var(--space-3) var(--space-5) 0;
  }

  h3 {
    margin: var(--space-3) 0 0;
    font-size: 14px;
    font-weight: 500;
  }

  pre {
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-page);
    font: 12px/18px ui-monospace, monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
