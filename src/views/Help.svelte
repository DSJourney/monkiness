<script lang="ts">
  // A small mark beside a term that explains it when pointed at or focused.
  let { text }: { text: string } = $props()
</script>

<button type="button" class="help" aria-label={text}>
  ?
  <span class="tip" aria-hidden="true">{text}</span>
</button>

<style>
  .help {
    position: relative;
    width: 16px;
    height: 16px;
    padding: 0;
    border-radius: 50%;
    font-size: 11px;
    line-height: 14px;
    color: var(--text-3);
    cursor: help;
  }

  .tip {
    position: absolute;
    top: calc(100% + 6px);
    left: -8px;
    z-index: 10;
    display: none;
    width: 280px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
    color: var(--text-1);
    font-size: 12px;
    line-height: 17px;
    text-align: left;
    white-space: normal;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.18);
  }

  .help:hover .tip,
  .help:focus-visible .tip {
    display: block;
  }
</style>
