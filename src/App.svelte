<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import logo from '../src-tauri/app-icon.svg'
  import { nav, VIEWS } from './lib/nav.svelte'
  import { t } from './lib/text'
  import ConfirmDialog from './views/ConfirmDialog.svelte'
  import Cvs from './views/Cvs.svelte'
  import Interviews from './views/Interviews.svelte'
  import SendDialog from './views/SendDialog.svelte'
  import Settings from './views/Settings.svelte'
  import Skills from './views/Skills.svelte'
  import Tracker from './views/Tracker.svelte'

  const views = {
    tracker: Tracker,
    cvs: Cvs,
    skills: Skills,
    interviews: Interviews,
    settings: Settings,
  }
  const View = $derived(views[nav.view])

  let development = $state(false)
  invoke<{ development: boolean }>('app_info').then((info) => (development = info.development))
</script>

<div class="shell">
  <nav>
    <div class="brand">
      <img src={logo} alt="" width="24" height="24" />
      {t('app.name')}
    </div>
    {#each VIEWS as view (view)}
      <button
        class="quiet"
        aria-current={nav.view === view ? 'page' : undefined}
        onclick={() => (nav.view = view)}
      >
        {t(`nav.${view}`)}
      </button>
    {/each}
    {#if development}
      <p class="development">
        {t('app.development')}
        <span>{t('app.developmentHint')}</span>
      </p>
    {/if}
  </nav>

  <main>
    <View />
  </main>
</div>

<ConfirmDialog />
<SendDialog />

<style>
  .shell {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    height: 100%;
  }

  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-4) var(--space-3);
    background: var(--surface-sunken);
    border-right: 1px solid var(--hairline);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-2) var(--space-5);
    font-size: 16px;
    font-weight: 500;
  }

  .brand img {
    border-radius: var(--radius-small);
  }

  nav button {
    padding: 0 var(--space-2);
    text-align: left;
    font-weight: 400;
  }

  nav button[aria-current] {
    background: var(--surface-raised);
    border-color: var(--hairline);
    color: var(--text-1);
    font-weight: 500;
  }

  /* Unmissable on purpose: this window does not hold the user's real data. */
  .development {
    margin-top: auto;
    padding: var(--space-2) var(--space-3);
    border: 1px solid color-mix(in srgb, var(--caution) 40%, transparent);
    border-radius: var(--radius-control);
    background: color-mix(in srgb, var(--caution) 12%, transparent);
    color: var(--caution);
    font-size: 12px;
    line-height: 16px;
    font-weight: 500;
  }

  .development span {
    display: block;
    font-weight: 400;
  }

  main {
    min-width: 0;
    min-height: 0;
  }
</style>
