<script lang="ts">
  import { confirmDelete } from '../lib/confirm.svelte'
  import { configureLlm, forgetLlm, llmStatus, type LlmStatus } from '../lib/llm'
  import { getPrices, setPrices } from '../lib/settings'
  import { t } from '../lib/text'
  import Fold from './Fold.svelte'
  import Help from './Help.svelte'

  const PRESETS = {
    mistral: { address: 'https://api.mistral.ai/v1', model: 'mistral-medium-latest' },
    local: { address: 'http://localhost:11434/v1', model: '' },
    other: { address: '', model: '' },
  }
  type Provider = keyof typeof PRESETS

  let status = $state<LlmStatus | null>(null)
  let provider = $state<Provider>('mistral')
  let address = $state(PRESETS.mistral.address)
  let model = $state(PRESETS.mistral.model)
  let key = $state('')
  // What the provider charges per million tokens, for the model in use; empty until entered.
  let priceInput = $state<number | null>(null)
  let priceOutput = $state<number | null>(null)
  let message = $state('')
  let busy = $state(false)
  // Opens by itself only when there is something to do: no model has been set up.
  let open = $state(false)

  async function attempt(work: () => Promise<void>) {
    busy = true
    message = ''
    try {
      await work()
    } catch (cause) {
      message = String(cause)
    } finally {
      busy = false
    }
  }

  async function load() {
    status = await llmStatus()
    if (!status) return
    address = status.base_url
    model = status.model
    const known = (['mistral', 'local'] as const).find((name) => PRESETS[name].address === address)
    provider = known ?? 'other'
    const prices = await getPrices(status.model)
    priceInput = prices?.input ?? null
    priceOutput = prices?.output ?? null
  }

  const savePrices = () =>
    attempt(async () => {
      await setPrices({ model: status!.model, input: priceInput ?? 0, output: priceOutput ?? 0 })
    })

  function choose() {
    key = '' // entered for the provider chosen before
    address = PRESETS[provider].address
    model = PRESETS[provider].model
  }

  const save = () =>
    attempt(async () => {
      // The app shell asks for confirmation in a native dialog before anything is stored.
      await configureLlm(address, model, key || null)
      // Allowed or not, the form goes back to the model in use, and a key typed for another
      // address must not stay behind in it.
      key = ''
      await load()
    })

  const remove = () =>
    attempt(async () => {
      if (!(await confirmDelete(t('confirm.llm')))) return
      await forgetLlm()
      status = null
    })

  attempt(load).then(() => (open = !status))
</script>

<Fold
  title={t('llm.heading')}
  state={status ? `${status.model} · ${status.host}` : t('llm.none')}
  {open}
>
  <div class="part">
    <p class="secondary">{t('llm.intro')}</p>
    {#if status}
      <p>
        {t(status.local ? 'llm.local' : 'llm.hosted', { model: status.model, host: status.host })}
      </p>
    {/if}
  </div>

  <div class="part">
    <h3>{t('llm.connection')}</h3>
    <div class="grid">
      <div class="field">
        <span class="caption">
          <label for="llm-provider">{t('llm.provider')}</label>
          <Help text={t('help.provider')} />
        </span>
        <select id="llm-provider" bind:value={provider} onchange={choose}>
          {#each ['mistral', 'local', 'other'] as const as option (option)}
            <option value={option}>{t(`llm.provider.${option}`)}</option>
          {/each}
        </select>
      </div>
      <div class="field">
        <span class="caption">
          <label for="llm-model">{t('llm.model')}</label>
          <Help text={t('help.model')} />
        </span>
        <input id="llm-model" bind:value={model} autocapitalize="off" spellcheck="false" />
      </div>
      <div class="field wide">
        <span class="caption">
          <label for="llm-address">{t('llm.address')}</label>
          <Help text={t('help.address')} />
        </span>
        <input
          id="llm-address"
          bind:value={address}
          onchange={() => (key = '')}
          autocapitalize="off"
          spellcheck="false"
        />
      </div>
      {#if provider !== 'local'}
        <div class="field wide">
          <span class="caption">
            <label for="llm-key">{t('llm.key')}</label>
            <Help text={t('help.key')} />
          </span>
          <input
            id="llm-key"
            type="password"
            bind:value={key}
            placeholder={status?.key_saved ? t('llm.keySaved') : ''}
            autocomplete="off"
          />
          <span>{t('llm.keyHint')}</span>
        </div>
      {/if}
    </div>
    <div class="actions">
      <button class="primary" disabled={busy || !address.trim() || !model.trim()} onclick={save}>
        {t('llm.save')}
      </button>
      {#if status}
        <button class="quiet danger" disabled={busy} onclick={remove}>{t('llm.remove')}</button>
      {/if}
    </div>
    <p class="small">{t('llm.saveHint')}</p>
    {#if provider !== 'local'}
      <p class="small">{t('llm.dataHint')}</p>
    {/if}
  </div>

  {#if status && !status.local}
    <div class="part">
      <h3 class="caption">{t('llm.cost')} <Help text={t('help.tokens')} /></h3>
      <p class="secondary">{t('llm.priceHint', { model: status.model })}</p>
      <div class="grid">
        <label class="field">
          <span>{t('llm.priceInput')}</span>
          <input type="number" min="0" step="any" bind:value={priceInput} onchange={savePrices} />
        </label>
        <label class="field">
          <span>{t('llm.priceOutput')}</span>
          <input type="number" min="0" step="any" bind:value={priceOutput} onchange={savePrices} />
        </label>
      </div>
    </div>
  {/if}
  {#if message}
    <p class="secondary selectable" role="status">{message}</p>
  {/if}
</Fold>

<style>
  .part {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 500;
  }

  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }

  .wide {
    grid-column: 1 / -1;
  }

  .actions {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
</style>
