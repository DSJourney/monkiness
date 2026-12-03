<script lang="ts">
  import { approvedSites, forgetSite } from '../lib/posting'
  import { t } from '../lib/text'
  import Fold from './Fold.svelte'

  // The websites the user has allowed the app to fetch pages from.
  let sites = $state<string[]>([])
  let error = $state('')

  const load = async () => (sites = await approvedSites())

  // Taking permission away needs no confirmation: the app simply asks again next time.
  const remove = (site: string) =>
    forgetSite(site)
      .then(load)
      .catch((cause) => (error = String(cause)))

  load().catch((cause) => (error = String(cause)))
</script>

<Fold
  title={t('sites.heading')}
  help={t('help.sites')}
  state={t(sites.length ? 'sites.state' : 'sites.none', { n: sites.length })}
>
  <p class="secondary">{t('sites.intro')}</p>
  {#if sites.length}
    <ul>
      {#each sites as site (site)}
        <li>
          <span class="selectable">{site}</span>
          <button class="quiet" onclick={() => remove(site)}>{t('sites.remove')}</button>
        </li>
      {/each}
    </ul>
  {/if}
  {#if error}
    <p class="small selectable" role="alert">{error}</p>
  {/if}
</Fold>

<style>
  ul {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-1) 0;
    border-top: 1px solid var(--hairline);
  }

  li span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
