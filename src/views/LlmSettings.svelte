<script lang="ts">
  import { confirmDelete } from '../lib/confirm.svelte'
  import { configureLlm, forgetLlm, llmStatus, type LlmStatus } from '../lib/llm'
  import { getPrices, setPrices } from '../lib/settings'
  import { t } from '../lib/text'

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
    address = PRESETS[provider].address
    model = PRESETS[provider].model
  }

  const save = () =>
    attempt(async () => {
      // The app shell asks for confirmation in a native dialog before anything is stored.
      if (await configureLlm(address, model, key || null)) key = ''
      await load()
    })

  const remove = () =>
    attempt(async () => {
      if (!(await confirmDelete(t('confirm.llm')))) return
      await forgetLlm()
      status = null
    })

  attempt(load)
</script>

<section>
  <h2>{t('llm.heading')}</h2>
  <p class="secondary">{t('llm.intro')}</p>

  {#if status}
    <p>{t(status.local ? 'llm.local' : 'llm.hosted', { model: status.model, host: status.host })}</p>
  {/if}

  <div class="grid">
    <label class="field">
      <span>{t('llm.provider')}</span>
      <select bind:value={provider} onchange={choose}>
        {#each ['mistral', 'local', 'other'] as const as option (option)}
          <option value={option}>{t(`llm.provider.${option}`)}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{t('llm.model')}</span>
      <input bind:value={model} autocapitalize="off" spellcheck="false" />
    </label>
    <label class="field wide">
      <span>{t('llm.address')}</span>
      <input bind:value={address} autocapitalize="off" spellcheck="false" />
    </label>
    {#if provider !== 'local'}
      <label class="field wide">
        <span>{t('llm.key')}</span>
        <input
          type="password"
          bind:value={key}
          placeholder={status?.key_saved ? t('llm.keySaved') : ''}
          autocomplete="off"
        />
        <span>{t('llm.keyHint')}</span>
      </label>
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
  {#if provider !== 'local'}
    <p class="small">{t('llm.dataHint')}</p>
  {/if}

  {#if status && !status.local}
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
    <p class="small">{t('llm.priceHint', { model: status.model })}</p>
  {/if}
  <p class="secondary selectable" role="status">{message}</p>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    margin-top: var(--space-2);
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
