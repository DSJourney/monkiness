<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { getQuietDays, loadTracked, type Tracked } from '../lib/applications'
  import { toCsv } from '../lib/csv'
  import { todayIso } from '../lib/status'
  import { formatDate, formatPercent, t } from '../lib/text'
  import { agenda, STATUS_ORDER, toneOf, visibleRows, type SortKey, type View } from '../lib/tracker'
  import ApplicationPanel from './ApplicationPanel.svelte'
  import NewApplication from './NewApplication.svelte'

  // Columns marked `extra` give way when the side panel is open.
  const columns: { key: SortKey; extra?: boolean }[] = [
    { key: 'company' },
    { key: 'role' },
    { key: 'location', extra: true },
    { key: 'status' },
    { key: 'fit' },
    { key: 'appliedOn' },
    { key: 'lastActivityOn', extra: true },
    { key: 'channel', extra: true },
    { key: 'referral', extra: true },
  ]

  let rows = $state<Tracked[]>([])
  let loaded = $state(false)
  let view = $state<View>({
    search: '',
    status: 'all',
    sortKey: 'lastActivityOn',
    descending: true,
  })
  let selectedId = $state<number>()
  let adding = $state(false)
  let message = $state('')

  let planning = $state(false)
  let today = $state(todayIso())
  const filtered = $derived(visibleRows(rows, view))
  const shown = $derived(planning ? agenda(filtered) : filtered)
  const due = $derived(filtered.filter((row) => row.due_on && row.due_on <= today).length)
  const selected = $derived(rows.find((row) => row.id === selectedId))
  const panelOpen = $derived(adding || selected !== undefined)

  const attempt = (work: Promise<unknown>) => work.catch((error) => (message = String(error)))

  async function reload() {
    rows = await loadTracked(todayIso(), await getQuietDays())
    loaded = true
  }

  function sortBy(key: SortKey) {
    view.descending = view.sortKey === key ? !view.descending : false
    view.sortKey = key
  }

  function select(id: number) {
    adding = false
    selectedId = id
  }

  async function exportCsv() {
    const headers = [
      t('field.company'),
      t('field.role'),
      t('field.location'),
      t('field.workMode'),
      t('col.status'),
      t('col.fit'),
      t('field.appliedOn'),
      t('col.lastActivityOn'),
      t('field.channel'),
      t('field.referral'),
      t('field.coverLetter'),
      t('field.url'),
      t('field.salary'),
      t('field.notes'),
      t('plan.action'),
      t('plan.due'),
      t('prep.ask'),
    ]
    const cells = shown.map((row) => [
      row.company,
      row.role,
      row.location,
      row.work_mode && t(`workMode.${row.work_mode}`),
      t(`status.${row.summary.status}`),
      row.fit && formatPercent(row.fit.score),
      row.summary.appliedOn,
      row.summary.lastActivityOn,
      row.channel && t(`channel.${row.channel}`),
      row.referral,
      t(row.cover_letter ? 'csv.yes' : 'csv.no'),
      row.url,
      row.salary_note,
      row.notes,
      row.next_action,
      row.due_on,
      row.questions_to_ask,
    ])
    const path = await invoke<string | null>('save_text_file', {
      suggestedName: 'monkiness-applications.csv',
      contents: toCsv(headers, cells),
    })
    if (path) message = t('tracker.csvSaved', { path })
  }

  attempt(reload())
</script>

<svelte:window onfocus={() => (today = todayIso())} />

<div class="tracker">
  <header>
    <h1>{t('nav.tracker')}</h1>
    {#if rows.length}
      <span class="small">{t('tracker.count', { shown: shown.length, total: rows.length })}</span>
    {/if}
    <span class="message small selectable" role="status">{message}</span>
    <button class="quiet" disabled={!shown.length} onclick={() => attempt(exportCsv())}>
      {t('tracker.exportCsv')}
    </button>
    <button
      class="primary"
      onclick={() => {
        selectedId = undefined
        adding = true
      }}
    >
      {t('tracker.add')}
    </button>
  </header>

  {#if rows.length}
    <div class="filters">
      <button
        aria-pressed={planning}
        class:primary={planning}
        onclick={() => {
          today = todayIso()
          planning = !planning
        }}
      >{t('plan.today', { due })}</button>
      <input
        type="search"
        placeholder={t('tracker.search')}
        aria-label={t('tracker.search')}
        bind:value={view.search}
      />
      <select aria-label={t('col.status')} bind:value={view.status}>
        <option value="all">{t('tracker.allStatuses')}</option>
        {#each STATUS_ORDER as status (status)}
          <option value={status}>{t(`status.${status}`)}</option>
        {/each}
      </select>
    </div>
  {/if}

  <div class="body">
    <div class="list">
      {#if loaded && !rows.length}
        <div class="empty">
          <h2>{t('tracker.empty.title')}</h2>
          <p class="secondary">{t('tracker.empty.body')}</p>
        </div>
      {:else if loaded && !shown.length}
        <div class="empty">
          <p class="secondary">{t(planning ? 'plan.empty' : 'tracker.noMatch')}</p>
        </div>
      {:else if loaded && planning}
        {#each shown as row (row.id)}
          {@const date = row.due_on}
          <button class="quiet task" aria-pressed={row.id === selectedId} onclick={() => select(row.id)}>
            <span class:late={date && date < today}>
              {t(!date ? 'plan.undated' : date < today ? 'plan.overdue' : date === today ? 'plan.now' : 'plan.later')}
              <span class="small">{formatDate(date)}</span>
            </span>
            <span>
              {row.next_action || t('plan.follow')}
              <span class="small">{row.company} · {row.role}</span>
            </span>
          </button>
        {/each}
      {:else if loaded}
        <table class:compact={panelOpen}>
          <thead>
            <tr>
              {#each columns as { key, extra } (key)}
                <th
                  class:extra
                  aria-sort={view.sortKey !== key
                    ? undefined
                    : view.descending
                      ? 'descending'
                      : 'ascending'}
                >
                  <button class="quiet" onclick={() => sortBy(key)}>
                    {t(`col.${key}`)}
                    <span aria-hidden="true">
                      {view.sortKey !== key ? '' : view.descending ? '↓' : '↑'}
                    </span>
                  </button>
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each shown as row (row.id)}
              <!-- The company button gives keyboard users the same action as clicking the row. -->
              <tr aria-selected={row.id === selectedId} onclick={() => select(row.id)}>
                <td class="company">
                  <button class="quiet" onclick={() => select(row.id)}>{row.company}</button>
                </td>
                <td>{row.role}</td>
                <td class="extra secondary">{row.location}</td>
                <td>
                  <span class="status" data-tone={toneOf(row.summary.status)}>
                    {t(`status.${row.summary.status}`)}
                  </span>
                </td>
                <td
                  class="fit"
                  class:stale={row.fit?.stale}
                  title={row.fit?.stale ? t('fit.stale') : undefined}
                >
                  {row.fit ? formatPercent(row.fit.score) : ''}
                </td>
                <td class="secondary">{formatDate(row.summary.appliedOn)}</td>
                <td class="extra secondary">{formatDate(row.summary.lastActivityOn)}</td>
                <td class="extra secondary">{row.channel ? t(`channel.${row.channel}`) : ''}</td>
                <td class="extra secondary">{row.referral}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </div>

    {#if adding}
      <NewApplication
        oncreated={(id) => attempt(reload().then(() => select(id)))}
        oncancel={() => (adding = false)}
      />
    {:else if selected}
      {#key selected.id}
        <ApplicationPanel
          application={selected}
          onchange={() => attempt(reload())}
          onclose={() => (selectedId = undefined)}
        />
      {/key}
    {/if}
  </div>
</div>

<style>
  .tracker {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-6) var(--space-3);
  }

  .message {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
  }

  .filters {
    display: flex;
    gap: var(--space-2);
    padding: 0 var(--space-6) var(--space-3);
  }

  .filters input {
    width: 240px;
  }

  .body {
    flex: 1;
    display: flex;
    min-height: 0;
    border-top: 1px solid var(--hairline);
  }

  .list {
    flex: 1;
    min-width: 0;
    overflow: auto;
  }

  .task {
    width: 100%;
    height: auto;
    display: grid;
    grid-template-columns: 120px 1fr;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
    padding: var(--space-3) var(--space-6);
    border-bottom: 1px solid var(--hairline);
  }

  .task[aria-pressed='true'] {
    background: var(--surface-card);
  }

  .task .small {
    display: block;
  }

  .task .late {
    color: var(--negative);
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-8) var(--space-6);
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 0 var(--space-2);
    text-align: left;
    background: var(--surface-page);
    box-shadow: inset 0 -1px 0 var(--hairline);
  }

  th button {
    height: var(--row-height);
    padding: 0 var(--space-1);
    font-size: 12px;
    font-weight: 400;
  }

  th button:hover:not(:disabled) {
    background: transparent;
  }

  th[aria-sort] button {
    color: var(--text-1);
    font-weight: 500;
  }

  td {
    height: var(--row-height);
    padding: 0 var(--space-3);
    border-bottom: 1px solid var(--hairline);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 240px;
  }

  /* The header button and the company button each add 4px of their own padding. */
  th:first-child {
    padding-left: var(--space-4);
  }

  td:first-child {
    padding-left: var(--space-5);
  }

  .company button {
    height: auto;
    padding: 0 var(--space-1);
    margin-left: calc(-1 * var(--space-1));
    color: var(--text-1);
    font-weight: 500;
  }

  .company button:hover:not(:disabled) {
    background: transparent;
  }

  .fit {
    font-variant-numeric: tabular-nums;
  }

  /* Out of date: the documents have changed since the check. */
  .fit.stale {
    color: var(--text-3);
  }

  tbody tr:hover {
    background: color-mix(in srgb, var(--surface-raised) 50%, transparent);
  }

  tbody tr[aria-selected='true'] {
    background: var(--surface-raised);
  }

  table.compact .extra {
    display: none;
  }

  /* With the panel open the table is narrow: long names give way before the status does. */
  table.compact td {
    max-width: 168px;
  }
</style>
