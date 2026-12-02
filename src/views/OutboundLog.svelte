<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { formatSeconds, t, type TextKey } from '../lib/text'

  type Entry = {
    at: number
    service: string
    purpose: string
    host: string
    bytes_sent: number
    outcome: string
  }

  let entries = $state<Entry[]>([])
  invoke<Entry[]>('outbound_log').then((log) => (entries = log))

  const KNOWN: Record<string, TextKey> = { fit: 'purpose.fit', skills: 'purpose.skills' }
  const size = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
</script>

<section>
  <h2>{t('log.heading')}</h2>
  {#if entries.length}
    <p class="secondary">{t('log.intro')}</p>
    <table>
      <thead>
        <tr>
          <th>{t('log.when')}</th>
          <th>{t('log.host')}</th>
          <th>{t('log.purpose')}</th>
          <th>{t('log.size')}</th>
          <th>{t('log.outcome')}</th>
        </tr>
      </thead>
      <tbody>
        {#each entries as entry, i (i)}
          <tr>
            <td>{formatSeconds(entry.at)}</td>
            <td>{entry.host}</td>
            <td>{KNOWN[entry.purpose] ? t(KNOWN[entry.purpose]) : entry.purpose}</td>
            <td>{size(entry.bytes_sent)}</td>
            <td class="outcome">{entry.outcome}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="secondary">{t('log.empty')}</p>
  {/if}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  table {
    border-collapse: collapse;
    font-size: 12px;
  }

  th,
  td {
    padding: var(--space-1) var(--space-3) var(--space-1) 0;
    text-align: left;
    white-space: nowrap;
    border-bottom: 1px solid var(--hairline);
  }

  th {
    font-weight: 400;
    color: var(--text-2);
  }

  .outcome {
    white-space: normal;
    color: var(--text-2);
  }
</style>
