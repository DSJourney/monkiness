<script lang="ts">
  import type { Snippet } from 'svelte'
  import Help from './Help.svelte'

  // One section of Settings: a row naming it and saying where it stands, which opens to
  // show the controls. `help` explains the idea behind the section, beside its name.
  let {
    title,
    help = '',
    state = '',
    open = false,
    children,
  }: { title: string; help?: string; state?: string; open?: boolean; children: Snippet } = $props()
</script>

<details {open}>
  <summary>
    <h2>{title}</h2>
    {#if help}
      <Help text={help} />
    {/if}
    <span class="small">{state}</span>
  </summary>
  <div class="body">{@render children()}</div>
</details>

<style>
  details {
    border: 1px solid var(--hairline);
    border-radius: var(--radius-panel);
    background: var(--surface-card);
  }

  summary {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    list-style: none;
    cursor: default;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  /* The disclosure mark, drawn here so it sits at the end of the row. */
  summary::after {
    content: '▸';
    color: var(--text-3);
  }

  details[open] > summary::after {
    content: '▾';
  }

  h2 {
    font-size: 14px;
    font-weight: 500;
  }

  .small {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-4);
    border-top: 1px solid var(--hairline);
  }
</style>
