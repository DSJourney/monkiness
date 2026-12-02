<script lang="ts">
  import type { Analysis } from '../lib/analyses'
  import { costOf, type Prices, type Usage } from '../lib/llm'
  import { getPrices } from '../lib/settings'
  import { formatCost, formatMoment, formatNumber, t } from '../lib/text'

  // Which model answered, when, and what the provider counted for it.
  let { analysis }: { analysis: Analysis<{ usage?: Usage }> } = $props()

  let prices = $state<Prices | null>(null) // only those entered for the model that answered

  // Tokens are shown only when the provider counted them.
  const usage = $derived(analysis.result.usage?.input ? analysis.result.usage : null)
  const cost = $derived(usage && prices && costOf(usage, prices))

  $effect(() => {
    const model = analysis.model
    prices = null
    if (model) getPrices(model).then((found) => (prices = found))
  })
</script>

<p class="small" title={usage ? t('analysis.usageHint') : undefined}>
  {t('analysis.meta', { model: analysis.model ?? '', date: formatMoment(analysis.created_at) })}
  {#if usage}
    · {t('analysis.usage', {
      input: formatNumber(usage.input),
      output: formatNumber(usage.output),
    })}
  {/if}
  {#if cost}
    · {t('analysis.cost', { cost: formatCost(cost) })}
  {/if}
</p>
