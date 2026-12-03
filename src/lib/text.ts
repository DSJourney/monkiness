// Every piece of interface text lives here, so another language is one more dictionary.

const en = {
  'app.name': 'Monkiness',
  'app.development': 'Development build',
  'app.developmentHint': 'Uses its own data, separate from yours',

  'nav.tracker': 'Applications',
  'nav.cvs': 'Résumé',
  'nav.skills': 'Skills',
  'nav.settings': 'Settings',

  'tracker.count': '{shown} of {total}',
  'tracker.search': 'Search',
  'tracker.allStatuses': 'All statuses',
  'tracker.add': 'Add application',
  'tracker.exportCsv': 'Export CSV',
  'tracker.csvSaved': 'Saved to {path}',
  'csv.yes': 'yes',
  'csv.no': 'no',
  'tracker.empty.title': 'No applications yet',
  'tracker.empty.body': 'Add a role you have applied for, or one you want to keep an eye on',
  'tracker.noMatch': 'Nothing matches this search',

  'col.company': 'Company',
  'col.role': 'Role',
  'col.location': 'Location',
  'col.appliedOn': 'Applied',
  'col.status': 'Status',
  'col.fit': 'Fit',
  'col.lastActivityOn': 'Last activity',
  'col.channel': 'Applied via',
  'col.referral': 'Referral',

  'new.title': 'New application',
  'new.appliedHint': 'Leave the date empty to save the role for later',

  'field.company': 'Company',
  'field.role': 'Role',
  'field.appliedOn': 'Applied on',
  'field.location': 'Location',
  'field.workMode': 'Work mode',
  'field.url': 'Link',
  'field.channel': 'Applied via',
  'field.referral': 'Referral',
  'field.referralHint': 'Who helped from inside',
  'field.coverLetter': 'Cover letter sent',
  'field.salary': 'Salary',
  'field.notes': 'Notes',
  'field.unset': 'Not set',

  'workMode.onsite': 'On site',
  'workMode.hybrid': 'Hybrid',
  'workMode.remote': 'Remote',

  'channel.linkedin': 'LinkedIn',
  'channel.company_site': 'Company site',
  'channel.referral': 'Referral',
  'channel.recruiter': 'Recruiter',
  'channel.other': 'Other',

  'status.saved': 'Saved',
  'status.applied': 'Applied',
  'status.screen': 'Screening',
  'status.assessment': 'Assessment',
  'status.interview': 'Interview',
  'status.offer': 'Offer',
  'status.accepted': 'Accepted',
  'status.rejected': 'Rejected',
  'status.withdrawn': 'Withdrawn',
  'status.no_reply': 'No reply',
  'status.went_quiet': 'Went quiet',

  'event.applied': 'Applied',
  'event.response': 'Response',
  'event.screen': 'Screening call',
  'event.assessment': 'Assessment',
  'event.interview': 'Interview',
  'event.offer': 'Offer',
  'event.accepted': 'Accepted the offer',
  'event.rejected': 'Rejected',
  'event.withdrawn': 'Withdrew',

  'events.title': 'History',
  'events.empty': 'Nothing has happened yet',
  'events.date': 'Date',
  'events.type': 'What happened',
  'events.label': 'Label',
  'events.labelHint': 'Round 2, hiring manager',
  'events.notes': 'Notes',

  'jd.title': 'Job description',
  'jd.pasteHere': 'Paste the posting here',
  'jd.showAll': 'Show all',
  'jd.edit': 'Edit',
  'jd.done': 'Done',
  'jd.saved': 'Saved {date}',
  'jd.formatHint': 'Formatting: # heading, - list item, **bold**, *italic*',
  'edit.shortcuts.mac': 'Shortcuts: ⌘B bold, ⌘I italic, Tab and ⇧Tab to indent a list item',
  'edit.shortcuts.other': 'Shortcuts: Ctrl+B bold, Ctrl+I italic, Tab and Shift+Tab to indent a list item',

  'cv.import': 'Import file',
  'cv.blank': 'New from text',
  'cv.reading': 'Reading the file',
  'cv.untitled': 'Résumé {date}',
  'cv.empty.title': 'No résumé yet',
  'cv.empty.body':
    'Import a PDF, Markdown or text file, or paste the text. Every version is kept, so each application can record the one you sent',
  'cv.col.name': 'Name',
  'cv.col.added': 'Added',
  'cv.col.used': 'Times sent',
  'cv.name': 'Name',
  'cv.text': 'Text',
  'cv.edit': 'Edit text',
  'cv.save': 'Save',
  'cv.saveAsNew': 'Save as new version',
  'cv.discard': 'Discard changes',
  'cv.tidy': 'Tidy up',
  'cv.tidyHint':
    'Tidy up marks headings and lists and rejoins broken lines. It never changes a word. This text is what every comparison reads',
  'cv.sentHint': 'This version was sent with an application, so changes are saved as a new version',
  'cv.unsaved': 'Save or discard your changes first',
  'cv.copyName': '{name}, edited',
  'cv.saveOriginal': 'Save original file',
  'cv.savedTo': 'Saved to {path}',
  'cv.delete': 'Delete version',
  'cv.inUse': 'Recorded as sent, so it cannot be deleted',

  'match.title': 'Résumé match',
  'match.cv': 'Résumé sent',
  'match.noCv': 'Add a résumé in the Résumé view to compare it with this posting',
  'match.noDescription': 'Paste the job description to compare it with this résumé',
  'match.none': 'No terms stood out in this posting',
  'match.summary': '{found} of {total} terms from the posting appear in this résumé',
  'match.missing': 'Not in this résumé',
  'match.found': 'In this résumé',
  'match.ignore': 'Ignore {term} in every match',
  'match.caveat': 'A word-for-word check. It cannot tell when two different words mean the same thing',

  'fit.title': 'Fit check',
  'fit.needsModel': 'Set up a language model in Settings to run a fit check',
  'fit.needsBoth': 'A fit check needs the job description and a résumé sent',
  'fit.run': 'Run fit check',
  'fit.rerun': 'Run again',
  'send.title': 'Send this to {host}?',
  'send.body':
    'Everything below leaves your computer and is handled under the provider\u2019s own terms.',
  'send.send': 'Send',
  'send.content': 'What is sent',
  'send.instructions': 'The instructions sent with it',
  'analysis.waiting': 'Waiting for {model}, {seconds}s',
  'fit.score': 'Fit: {percent}',
  'fit.stale':
    'The job description or the résumé sent has changed since this check. Run it again to update the score',
  'fit.mustHaves': 'Must-haves covered: {score} of {total}',
  'fit.niceToHaves': 'Nice-to-haves covered: {score} of {total}',
  'analysis.meta': '{model}, {date}',
  'analysis.usage': '{input} tokens read, {output} written',
  'analysis.cost': 'about {cost}',
  'analysis.usageHint':
    'Tokens are the units the provider bills by: what it read (what you sent and the instructions) and what it wrote. The cost is an estimate from the prices in Settings',
  'fit.showAll': 'Show all',
  'fit.requirements': 'Requirements',
  'fit.suggestions': 'Suggested changes to your résumé',
  'fit.warnings': 'Warnings',
  'fit.status.met': 'Met',
  'fit.status.partial': 'Partly met',
  'fit.status.missing': 'Missing',
  'fit.status.unclear': 'Unclear',
  'fit.kind.must_have': 'Must have',
  'fit.kind.nice_to_have': 'Nice to have',
  'fit.kind.responsibility': 'Responsibility',
  'fit.suggestion.reword': 'Reword',
  'fit.suggestion.reorder': 'Reorder',
  'fit.suggestion.quantify': 'Add numbers',
  'fit.suggestion.cut': 'Cut',
  'fit.suggestion.ask': 'A question for you',
  'fit.now': 'Now',
  'fit.proposed': 'Proposed',
  'fit.unverifiedQuote': 'The model quoted text that is not in your résumé, so this was not counted as met',
  'fit.unverifiedCurrent': 'The text this refers to could not be found in your résumé',
  'fit.caveat':
    'Written by a language model. Check it against the posting and your résumé. Scores from different models cannot be compared',

  'skills.title': 'Skills',
  'skills.intro':
    'What the postings you applied to keep asking for, compared with one résumé: first what it does not clearly show, then what it already covers. It is built from your fit checks: a language model sorts their requirements into skills, and the app counts the applications behind each',
  'skills.needsModel': 'Set up a language model in Settings to work this out',
  'skills.needsChecks':
    'Run a fit check on at least one application first. The ranking is built from the gaps those checks find',
  'skills.noGaps': 'Your fit checks list no requirements to sort',
  'skills.compare': 'What to compare',
  'skills.cv': 'Résumé',
  'skills.applications': 'Applications',
  'skills.otherCv': 'fit check made with another résumé',
  'skills.judged':
    'Fit checks made with another résumé: {n}. The résumé chosen here is sent along, so that the model can judge their requirements against it',
  'skills.source': '{n} of {total} chosen. Only applications with a fit check are listed',
  'skills.noneChosen': 'Choose at least one application to compare',
  'skills.run': 'Work out skills',
  'skills.rerun': 'Update',
  'skills.stale':
    'Your fit checks, the résumé or the applications chosen here have changed since the ranking below was made. Update it to match',
  'skills.develop': 'To develop',
  'skills.noneToDevelop': 'Nothing here: your résumé covers every skill that was found',
  'skills.covered': 'Already covered',
  'skills.coveredHint':
    'Your résumé shows these wherever they are asked for. The ones asked for most are the ones worth keeping sharp',
  'skills.count': '{n} of {total} applications',
  'skills.alsoCovered': 'Asked for and covered in {n} more',
  'skills.met': 'covered',
  'skills.unmet': 'not covered',
  'skills.wording': 'In the words of the postings',
  'skills.leftOut': 'Not counted as skills: {n}',
  'skills.caveat':
    'Sorted into skills by a language model, counted by the app. It only knows the applications that have had a fit check, and it inherits their mistakes',

  'llm.heading': 'Language model',
  'llm.intro':
    'Optional. It is used only when you run a fit check or another analysis yourself; nothing is sent until you do',
  'llm.provider': 'Provider',
  'llm.provider.mistral': 'Mistral',
  'llm.provider.local': 'On this computer (Ollama)',
  'llm.provider.other': 'Other',
  'llm.address': 'Address',
  'llm.model': 'Model',
  'llm.key': 'API key',
  'llm.keySaved': 'Saved. Leave empty to keep it',
  'llm.keyHint': 'Kept in the system keychain, never in the database or an export',
  'llm.save': 'Save',
  'llm.remove': 'Remove',
  'llm.hosted': 'Using {model} at {host}. What you analyse leaves this computer',
  'llm.local': 'Using {model} on this computer. Nothing you analyse leaves it',
  'llm.priceInput': 'Price per million tokens read (US$)',
  'llm.priceOutput': 'Price per million tokens written (US$)',
  'llm.priceHint':
    'Optional. Copy both from the pricing page of your provider for {model}. They are only used to estimate what each check cost',
  'llm.dataHint':
    'Check the data-use setting in your provider account. Some plans use what you send to train models unless you opt out',

  'log.heading': 'Outbound activity',
  'log.intro': 'Every request this app has sent, newest first',
  'log.empty': 'Nothing has been sent from this computer',
  'log.when': 'When',
  'log.host': 'To',
  'log.purpose': 'For',
  'log.size': 'Sent',
  'log.outcome': 'Result',
  'purpose.fit': 'Fit check',
  'purpose.skills': 'Skills',

  'action.add': 'Add',
  'action.cancel': 'Cancel',
  'action.close': 'Close',
  'action.delete': 'Delete',
  'action.deleteApplication': 'Delete application',

  'confirm.title': 'Are you sure you want to delete this?',
  'confirm.application': '{name} and its whole history will be removed.',
  'confirm.event': 'The event "{name}" will be removed.',
  'confirm.cv': 'The résumé version "{name}" will be removed.',
  'confirm.llm': 'The language model setting and its saved key will be removed.',
  'confirm.permanent': 'This cannot be undone.',

  'settings.appearance': 'Appearance',
  'theme.system': 'Match the system',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'settings.ignoredTerms': 'Terms ignored in résumé matches: {n}',
  'settings.clearIgnored': 'Stop ignoring them',
  'settings.quietDays': 'Days of silence before an application counts as quiet',

  'data.heading': 'Your data',
  'data.location': 'Everything is stored in one file on this computer',
  'data.export': 'Export…',
  'data.import': 'Import…',
  'data.exported': 'Exported to {path}',
  'data.imported': 'Import complete. The previous data was backed up to {backup}',
} as const

export type TextKey = keyof typeof en

export function t(key: TextKey, values: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder,
  )
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** Formats an ISO date (YYYY-MM-DD) for display; an empty string when there is none. */
export const formatDate = (iso: string | null) =>
  iso ? dateFormat.format(new Date(`${iso}T00:00:00`)) : ''

/** Formats a stored UTC timestamp as a date in the user's own time zone. */
export const formatMoment = (timestamp: string) => dateFormat.format(new Date(timestamp))

const momentFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** Formats a time given in seconds since 1970 as a local date and time. */
export const formatSeconds = (seconds: number) => momentFormat.format(new Date(seconds * 1000))

/** Formats a share between 0 and 1 as a whole percentage. */
export const formatPercent = (share: number) => `${Math.round(share * 100)}%`

const numberFormat = new Intl.NumberFormat()

/** Formats a whole number with the local thousands separator. */
export const formatNumber = (value: number) => numberFormat.format(value)

const costFormat = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 2,
})

/** Formats a cost in US dollars to two significant digits, so fractions of a cent still show. */
export const formatCost = (dollars: number) => costFormat.format(dollars)
