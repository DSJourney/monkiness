<script lang="ts">
  import { parseMarked, type Span } from '../lib/richtext'

  let { text }: { text: string } = $props()
  const blocks = $derived(parseMarked(text))
</script>

<!-- Built from text nodes only: nothing in the text can become markup. -->
{#snippet run(spans: Span[])}
  {#each spans as span, i (i)}<span class:bold={span.bold} class:italic={span.italic}
      >{span.text}</span
    >{/each}
{/snippet}

<div class="rich">
  {#each blocks as block, i (i)}
    {#if block.kind === 'heading'}
      <h3>{@render run(block.spans)}</h3>
    {:else if block.kind === 'list'}
      <svelte:element this={block.ordered ? 'ol' : 'ul'}>
        {#each block.items as item, j (j)}
          <li class="level-{item.level}">{@render run(item.spans)}</li>
        {/each}
      </svelte:element>
    {:else}
      <p>
        {#each block.lines as line, j (j)}{#if j}<br />{/if}{@render run(line)}{/each}
      </p>
    {/if}
  {/each}
</div>

<style>
  .rich {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    overflow-wrap: anywhere;
  }

  h3 {
    margin: var(--space-2) 0 0;
    font-size: inherit;
    font-weight: 500;
  }

  .rich > :first-child {
    margin-top: 0;
  }

  p,
  ul,
  ol {
    margin: 0;
    color: var(--text-2);
  }

  ul,
  ol {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-left: var(--space-5);
  }

  .level-1 {
    margin-left: var(--space-5);
  }

  .level-2 {
    margin-left: calc(2 * var(--space-5));
  }

  .level-3 {
    margin-left: calc(3 * var(--space-5));
  }

  .bold {
    font-weight: 500;
    color: var(--text-1);
  }

  .italic {
    font-style: italic;
  }
</style>
