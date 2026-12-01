<script lang="ts">
  import { updateApplication } from '../lib/applications'
  import { getCvText, listCvs, type Cv } from '../lib/cv'
  import { getIgnoredTerms, setIgnoredTerms } from '../lib/settings'
  import { matchTerms, normalise, type Term } from '../lib/terms'
  import { t } from '../lib/text'

  let {
    applicationId,
    cvId,
    description,
    names,
    onchange,
  }: {
    applicationId: number
    cvId: number | null
    /** The saved job description, or null when there is none. */
    description: string | null
    /** The company and place: names the posting repeats that are not skills. */
    names: string
    onchange: () => void
  } = $props()

  let cvs = $state<Cv[]>([])
  let cvText = $state('')
  let ignored = $state(new Set<string>())
  let error = $state('')

  const leftOut = $derived(new Set([...ignored, ...names.split(/[\s,]+/).map(normalise)]))
  const terms = $derived(description && cvId ? matchTerms(description, cvText, leftOut) : [])
  const missing = $derived(terms.filter((term) => !term.found))
  const found = $derived(terms.filter((term) => term.found))

  async function attempt(work: () => Promise<void>) {
    try {
      await work()
      error = ''
    } catch (cause) {
      error = String(cause)
    }
  }

  const load = () =>
    attempt(async () => {
      cvs = await listCvs()
      ignored = await getIgnoredTerms()
      cvText = cvId ? await getCvText(cvId) : ''
    })

  const choose = (value: string) =>
    attempt(async () => {
      const id = value ? Number(value) : null
      await updateApplication(applicationId, 'cv_id', id)
      cvText = id ? await getCvText(id) : ''
      onchange()
    })

  const ignore = (term: Term) =>
    attempt(async () => {
      ignored = new Set([...ignored, term.key])
      await setIgnoredTerms(ignored)
    })

  load()
</script>

<section>
  <h2>{t('match.title')}</h2>

  {#if cvs.length}
    <label class="field">
      <span>{t('match.cv')}</span>
      <select value={cvId ?? ''} onchange={(e) => choose(e.currentTarget.value)}>
        <option value="">{t('field.unset')}</option>
        {#each cvs as cv (cv.id)}
          <option value={cv.id}>{cv.title}</option>
        {/each}
      </select>
    </label>
  {:else}
    <p class="small">{t('match.noCv')}</p>
  {/if}

  {#if cvId && !description}
    <p class="small">{t('match.noDescription')}</p>
  {:else if cvId && !terms.length}
    <p class="small">{t('match.none')}</p>
  {:else if terms.length}
    <p>{t('match.summary', { found: found.length, total: terms.length })}</p>

    {#if missing.length}
      <h3>{t('match.missing')}</h3>
      <ul>
        {#each missing as term (term.key)}
          <li class="missing">
            {term.text}
            <button
              class="quiet"
              aria-label={t('match.ignore', { term: term.text })}
              title={t('match.ignore', { term: term.text })}
              onclick={() => ignore(term)}>✕</button
            >
          </li>
        {/each}
      </ul>
    {/if}

    {#if found.length}
      <h3>{t('match.found')}</h3>
      <ul>
        {#each found as term (term.key)}
          <li>{term.text}</li>
        {/each}
      </ul>
    {/if}

    <p class="small">{t('match.caveat')}</p>
  {/if}
  <p class="small selectable" role="alert">{error}</p>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  h3 {
    margin: var(--space-2) 0 0;
    font-size: 12px;
    line-height: 16px;
    font-weight: 400;
    color: var(--text-2);
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: inline-flex;
    align-items: center;
    height: 24px;
    padding: 0 var(--space-2);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-small);
    font-size: 12px;
    color: var(--text-2);
  }

  /* What is missing is what the user came to see; what was found recedes. */
  li.missing {
    padding-right: 0;
    background: var(--surface-raised);
    color: var(--text-1);
  }

  li button {
    height: 22px;
    padding: 0 var(--space-2);
    font-size: 10px;
  }
</style>
