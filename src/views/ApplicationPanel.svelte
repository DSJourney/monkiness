<script lang="ts">
  import {
    CHANNELS,
    WORK_MODES,
    addEvent,
    completeAction,
    deleteApplication,
    deleteEvent,
    updateApplication,
    updateEvent,
    type AppEvent,
    type Tracked,
  } from '../lib/applications'
  import { confirmDelete } from '../lib/confirm.svelte'
  import { practise } from '../lib/nav.svelte'
  import { EVENT_TYPES, todayIso, type EventType } from '../lib/status'
  import { formatDate, t } from '../lib/text'
  import { toneOf } from '../lib/tracker'
  import CvMatch from './CvMatch.svelte'
  import FitCheck from './FitCheck.svelte'
  import Preparation from './Preparation.svelte'
  import Preferences from './Preferences.svelte'
  import JobDescription from './JobDescription.svelte'

  let {
    application,
    onchange,
    onclose,
  }: { application: Tracked; onchange: () => void; onclose: () => void } = $props()

  type TextControl = Event & { currentTarget: HTMLInputElement | HTMLTextAreaElement }
  type Choice = Event & { currentTarget: HTMLSelectElement }

  let preparing = $state(false)
  let comparing = $state(false)
  let error = $state('')
  let description = $state<string | null>(null)
  // Suggests the likely next event; choosing another in the list overrides it.
  let newType = $derived<EventType>(application.events.length ? 'response' : 'applied')
  let newDate = $state(todayIso())

  // Every edit is saved as soon as the field is left; there is no Save button.
  async function save(work: Promise<unknown>) {
    try {
      await work
      error = ''
      onchange()
    } catch (cause) {
      error = String(cause)
    }
  }

  type TextField = 'location' | 'url' | 'referral' | 'salary_note' | 'notes'
    | 'next_action' | 'due_on' | 'questions_to_ask'

  const saveText = (field: TextField) => (event: TextControl) =>
    save(updateApplication(application.id, field, event.currentTarget.value.trim() || null))

  // Company and role cannot be empty: an emptied field goes back to what it was.
  const saveRequired = (field: 'company' | 'role') => (event: TextControl) => {
    const value = event.currentTarget.value.trim()
    if (value) save(updateApplication(application.id, field, value))
    else event.currentTarget.value = application[field]
  }

  const saveChoice = (field: 'work_mode' | 'channel') => (event: Choice) =>
    save(updateApplication(application.id, field, event.currentTarget.value || null))

  const add = () => save(addEvent(application.id, newType, newDate || todayIso()))

  async function remove() {
    const name = `${application.role} · ${application.company}`
    if (!(await confirmDelete(t('confirm.application', { name })))) return
    await save(deleteApplication(application.id))
    onclose()
  }

  async function removeEvent(event: AppEvent) {
    const name = `${t(`event.${event.type}`)}, ${formatDate(event.occurred_on)}`
    if (await confirmDelete(t('confirm.event', { name }))) await save(deleteEvent(event.id))
  }
</script>

<aside>
  <header>
    <div class="title">
      <input
        class="company"
        aria-label={t('field.company')}
        value={application.company}
        onchange={saveRequired('company')}
      />
      <input
        class="role"
        aria-label={t('field.role')}
        value={application.role}
        onchange={saveRequired('role')}
      />
    </div>
    <button class="quiet" aria-label={t('action.close')} onclick={onclose}>✕</button>
  </header>

  <p class="status" data-tone={toneOf(application.summary.status)}>
    {t(`status.${application.summary.status}`)}
  </p>

  <section>
    <label class="field">
      <span>{t('plan.action')}</span>
      <input value={application.next_action} onchange={saveText('next_action')} />
    </label>
    <div class="add">
      <label class="field inline">
        {t('plan.due')}
        <input type="date" value={application.due_on ?? ''} onchange={saveText('due_on')} />
      </label>
      {#if application.next_action || application.due_on}
        <button onclick={() => save(completeAction(application.id))}>{t('plan.done')}</button>
      {/if}
    </div>
  </section>

  <div class="add">
    <button onclick={() => (preparing = true)}>{t('prep.title')}</button>
    <button onclick={() => (comparing = true)}>{t('want.title')}</button>
  </div>
  {#if preparing}
    <Preparation {application} {description} onclose={() => (preparing = false)} />
  {/if}
  {#if comparing}
    <Preferences {application} {description} onclose={() => (comparing = false)} />
  {/if}

  <section>
    <h2>{t('events.title')}</h2>
    <form
      class="add"
      onsubmit={(event) => {
        event.preventDefault()
        add()
      }}
    >
      <select aria-label={t('events.type')} bind:value={newType}>
        {#each EVENT_TYPES as type (type)}
          <option value={type}>{t(`event.${type}`)}</option>
        {/each}
      </select>
      <input type="date" aria-label={t('events.date')} bind:value={newDate} />
      <button>{t('action.add')}</button>
    </form>

    {#if !application.events.length}
      <p class="small">{t('events.empty')}</p>
    {/if}
    {#each application.events as event (event.id)}
      <details>
        <summary>
          <span class="when">{formatDate(event.occurred_on)}</span>
          <span>{t(`event.${event.type}`)}</span>
          <span class="secondary label">{event.label}</span>
        </summary>
        <div class="grid">
          <label class="field">
            <span>{t('events.date')}</span>
            <input
              type="date"
              value={event.occurred_on}
              onchange={(e) =>
                e.currentTarget.value &&
                save(updateEvent(event.id, 'occurred_on', e.currentTarget.value))}
            />
          </label>
          <label class="field">
            <span>{t('events.type')}</span>
            <select
              value={event.type}
              onchange={(e) => save(updateEvent(event.id, 'type', e.currentTarget.value))}
            >
              {#each EVENT_TYPES as type (type)}
                <option value={type}>{t(`event.${type}`)}</option>
              {/each}
            </select>
          </label>
          <label class="field wide">
            <span>{t('events.label')}</span>
            <input
              value={event.label}
              placeholder={t('events.labelHint')}
              onchange={(e) =>
                save(updateEvent(event.id, 'label', e.currentTarget.value.trim() || null))}
            />
          </label>
          <label class="field wide">
            <span>{t('events.notes')}</span>
            <textarea
              value={event.notes}
              onchange={(e) =>
                save(updateEvent(event.id, 'notes', e.currentTarget.value.trim() || null))}
            ></textarea>
          </label>
          <button class="quiet danger" onclick={() => removeEvent(event)}>
            {t('action.delete')}
          </button>
        </div>
      </details>
    {/each}
  </section>

  <section class="grid">
    <label class="field">
      <span>{t('field.location')}</span>
      <input value={application.location} onchange={saveText('location')} />
    </label>
    <label class="field">
      <span>{t('field.workMode')}</span>
      <select value={application.work_mode ?? ''} onchange={saveChoice('work_mode')}>
        <option value="">{t('field.unset')}</option>
        {#each WORK_MODES as mode (mode)}
          <option value={mode}>{t(`workMode.${mode}`)}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{t('field.channel')}</span>
      <select value={application.channel ?? ''} onchange={saveChoice('channel')}>
        <option value="">{t('field.unset')}</option>
        {#each CHANNELS as channel (channel)}
          <option value={channel}>{t(`channel.${channel}`)}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span>{t('field.referral')}</span>
      <input
        value={application.referral}
        placeholder={t('field.referralHint')}
        onchange={saveText('referral')}
      />
    </label>
    <label class="field">
      <span>{t('field.salary')}</span>
      <input value={application.salary_note} onchange={saveText('salary_note')} />
    </label>
    <label class="field inline">
      <input
        type="checkbox"
        checked={application.cover_letter === 1}
        onchange={(e) =>
          save(updateApplication(application.id, 'cover_letter', e.currentTarget.checked))}
      />
      {t('field.coverLetter')}
    </label>
    <label class="field wide">
      <span>{t('field.url')}</span>
      <input type="url" value={application.url} onchange={saveText('url')} />
    </label>
    <label class="field wide">
      <span>{t('field.notes')}</span>
      <textarea value={application.notes} onchange={saveText('notes')}></textarea>
    </label>
    <label class="field wide">
      <span>{t('prep.ask')}</span>
      <textarea value={application.questions_to_ask} onchange={saveText('questions_to_ask')}></textarea>
    </label>
  </section>

  <JobDescription
    applicationId={application.id}
    title={`${application.role} · ${application.company}`}
    url={application.url}
    onloaded={(text) => (description = text)}
    {onchange}
  />

  <CvMatch
    applicationId={application.id}
    cvId={application.cv_id}
    {description}
    names={`${application.company} ${application.location ?? ''}`}
    {onchange}
  />

  {#key application.cv_id}
    <FitCheck
      {application}
      {description}
      stale={application.fit?.stale ?? false}
      {onchange}
    />
  {/key}

  <section>
    <h2>{t('interview.title')}</h2>
    {#if application.fit !== null}
      <p class="secondary">{t('interview.panelIntro')}</p>
      <div><button onclick={() => practise(application.id)}>{t('interview.open')}</button></div>
    {:else}
      <p class="small">{t('interview.needsCheck')}</p>
    {/if}
  </section>

  <footer>
    <button class="quiet danger" onclick={remove}>{t('action.deleteApplication')}</button>
  </footer>
  <p class="small selectable" role="alert">{error}</p>
</aside>

<style>
  aside {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    width: 400px;
    flex: none;
    padding: var(--space-5);
    overflow: auto;
    background: var(--surface-card);
    border-left: 1px solid var(--hairline);
  }

  header {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  /* Company and role read as a heading and become fields when clicked. */
  .title input {
    width: 100%;
    padding: 2px var(--space-2);
    margin-left: calc(-1 * var(--space-2));
    border: 1px solid transparent;
    border-radius: var(--radius-small);
    background: transparent;
  }

  .title input:hover,
  .title input:focus {
    border-color: var(--hairline);
    background: var(--surface-page);
  }

  .company {
    font-size: 18px;
    line-height: 24px;
    font-weight: 500;
  }

  .role {
    color: var(--text-2);
  }

  header button {
    padding: 0 var(--space-2);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    align-items: end;
  }

  .wide {
    grid-column: 1 / -1;
  }

  .add {
    display: flex;
    gap: var(--space-2);
  }

  .add select {
    flex: 1;
    min-width: 0;
  }

  .add input {
    height: var(--control-height);
    padding: 0 var(--space-2);
    border: 1px solid var(--hairline);
    border-radius: var(--radius-control);
    background: var(--surface-raised);
  }

  details {
    border-bottom: 1px solid var(--hairline);
  }

  summary {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: var(--row-height);
    font-size: 13px;
    list-style: none;
    border-radius: var(--radius-small);
  }

  summary::-webkit-details-marker {
    display: none;
  }

  .when {
    width: 88px;
    flex: none;
    color: var(--text-2);
  }

  .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  details .grid {
    padding: var(--space-2) 0 var(--space-4);
  }

  details .grid button {
    justify-self: start;
    padding: 0 var(--space-2);
  }

  footer {
    display: flex;
    gap: var(--space-2);
  }

  footer button.quiet {
    padding: 0 var(--space-2);
  }
</style>
