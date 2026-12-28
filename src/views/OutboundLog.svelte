<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { formatSeconds, t, type TextKey } from '../lib/text'
  import Fold from './Fold.svelte'

  type Entry = {
    at: number
    service: string
    purpose: string
    host: string
    bytes_sent: number
    outcome: string
  }

  // The app shell hands over no more than this many.
  const LATEST = 200

  let entries = $state<Entry[]>([])
  invoke<Entry[]>('outbound_log').then((log) => (entries = log))

  const KNOWN: Record<string, TextKey> = {
    preferences: 'purpose.preferences',
    fit: 'purpose.fit',
    skills: 'purpose.skills',
    posting: 'purpose.posting',
    extract: 'purpose.extract',
    interview: 'purpose.interview',
    marking: 'purpose.marking',
  }
  const size = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
</script>

<Fold
  title={t('log.heading')}
  help={t('help.log')}
  state={t(
    entries.length === LATEST ? 'log.stateLatest' : entries.length ? 'log.state' : 'log.none',
    { n: entries.length },
  )}
>
  <p class="secondary">{t(entries.length ? 'log.intro' : 'log.empty')}</p>
  {#if entries.length}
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
  {/if}
</Fold>

<style>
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
