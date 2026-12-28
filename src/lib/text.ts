// Every piece of interface text lives here, so another language is one more dictionary.

const en = {
  'app.name': 'Monkiness',
  'app.development': 'Development build',
  'app.developmentHint': 'Uses its own data, separate from yours',

  'nav.tracker': 'Applications',
  'nav.cvs': 'Résumé',
  'nav.skills': 'Skills',
  'nav.interviews': 'Mock interviews',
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

  'plan.today': 'Today ({due} due)',
  'plan.action': 'Next action',
  'plan.due': 'Due date',
  'plan.done': 'Mark done',
  'plan.follow': 'Follow up',
  'plan.overdue': 'Overdue',
  'plan.now': 'Today',
  'plan.later': 'Upcoming',
  'plan.undated': 'No date',
  'plan.empty': 'No matching follow-ups. Open an application to set a next action or a due date.',
  'want.title': 'Does this job fit me?',
  'want.intro':
    'Save preferences for all applications. A comparison sends the saved job description and the ticked preferences to your model. Importance stays here. Each new comparison replaces the last one for this job.',
  'want.include': 'Include in comparison',
  'want.text': 'Preference',
  'want.example': 'For example, at most one day a week on site',
  'want.importance': 'Importance',
  'want.essential': 'Essential',
  'want.important': 'Important',
  'want.preferred': 'Preferred',
  'want.add': 'Add preference',
  'want.save': 'Save preferences',
  'want.discard': 'Discard edits',
  'want.run': 'Compare with posting',
  'want.needsModel': 'Set up a language model in Settings to compare preferences.',
  'want.needsPosting': 'Save a job description before comparing.',
  'want.counts': '{meets} met · {conflicts} in conflict · {unknown} unknown',
  'want.stale': 'The posting or your selected preferences have changed since this comparison.',
  'want.caution':
    'Check the interpretation yourself. A quote confirms the words appear in the posting. Missing, ambiguous or unverified answers count as unknown.',
  'want.meets': 'Meets',
  'want.conflict': 'Conflict',
  'want.unknown': 'Unknown',
  'want.ask': 'Could you tell me how “{text}” would work here?',
  'want.remove': 'Delete comparison',
  'want.delete': 'This removes the saved comparison for this application. Your preferences stay.',
  'want.damaged': 'The saved preferences could not be read.',
  'prep.title': 'Interview prep',
  'prep.print': 'Print',
  'prep.hint': 'Add notes, a résumé or a job description to fill out this sheet.',
  'prep.examples': 'Examples from the résumé',
  'prep.gaps': 'Gaps to prepare for',
  'prep.practice': 'Revisit these practice questions',
  'prep.ask': 'Questions to ask',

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
  'new.link': 'Link to the posting',
  'new.fetch': 'Fetch',
  'new.linkHint':
    'Optional. Fetch reads the page into the fields below. You are asked before the app contacts a website for the first time',
  'new.fetchedData':
    'Filled in from the job data on the page. Its description, {n} characters, is saved with the application',
  'new.fetchedPage':
    'The page publishes no job data, so its whole text was read: {n} characters, saved as the description for you to trim',
  'new.trimmed':
    'The language model found where the posting starts and ends: {n} characters, saved as the description. Check the fields below',
  'new.readWithModel': 'Find the posting with the language model',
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
  'jd.fetch': 'Fetch from the link',
  'jd.fetching': 'Fetching…',
  'jd.fetchHint':
    'Reads the posting from {site}. You are asked before the app contacts a website for the first time',
  'jd.fetchNeedsLink': 'Or fill in the link of the posting above, to fetch it from its page',
  'jd.fetchLate':
    'The link or the description changed while the page was being fetched, so what was fetched was not saved',
  'jd.fetchEmpty':
    'The page held no posting the app could read. Some sites draw their pages with scripts or ask visitors to sign in. Open the posting in your browser, copy it, and paste it here',
  'jd.trim': 'Trim with the language model',
  'jd.trimmed':
    'Cut where the language model found the posting to start and end. Not a word is changed. Check both ends, then choose Done',
  'jd.wholePage': 'Whole page again',
  'jd.fetchedPage':
    'Read from the whole page, so it may include menus or other postings. Remove what does not belong, then choose Done',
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
    'Everything below leaves your computer and is handled under the provider\u2019s own terms. If the answer comes back in a form the app cannot read, the same text goes to the same model again, with a note on what was wrong: at most three requests in all.',
  'send.send': 'Send',
  'send.content': 'What is sent',
  'send.instructions': 'The instructions sent with it',
  'analysis.waiting': 'Waiting for {model}, {seconds}s',
  'fit.score': 'Fit: {percent}',
  'fit.stale':
    'The posting, its role or company, or the résumé sent has changed since this check. Run it again to update the score',
  'fit.mustHaves': 'Must-haves covered: {score} of {total}',
  'fit.niceToHaves': 'Nice-to-haves covered: {score} of {total}',
  'analysis.gone':
    'An application this was about has been deleted or replaced in the meantime, so the result was not saved',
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

  'interview.title': 'Mock interview',
  'interview.heading': 'Mock interviews',
  'interview.intro':
    'Practise the requirements of a posting with questions written for them, and come back to the interviews you have done. Closed questions are scored by the app; a language model comments on open answers',
  'interview.panelIntro': 'Practise the requirements of this posting with questions written for them',
  'interview.needsCheck': 'Run a fit check first. It lists the requirements you can practise',
  'interview.noChecks':
    'Run a fit check on an application first. It lists the requirements you can practise',
  'interview.new': 'New mock interview',
  'interview.application': 'Application',
  'interview.chooseApplication': 'Choose an application',
  'interview.onlyChecked':
    'Only applications with a fit check are listed: the questions are written for the requirements it found',
  'interview.notes': 'Your notes for the interviewer (optional)',
  'interview.notesExample':
    'For example: dwell on window functions. Or: the interviewer is a manager without a technical background',
  'interview.notesGiven': 'Your notes for the interviewer: {notes}',
  'interview.needsModel': 'Set up a language model in Settings to write questions and mark open answers',
  'interview.open': 'Practise',
  'interview.all': 'All interviews',
  'interview.choose': 'What do you want to be asked about?',
  'interview.chooseHint':
    'Up to {max} requirements, two questions each. Your gaps come first. Only the role, the difficulty, the requirements you tick and your notes are used to write the questions, not your résumé',
  'interview.level': 'Difficulty',
  'interview.level.easy': 'Warm-up',
  'interview.level.standard': 'As in an interview',
  'interview.level.hard': 'Demanding',
  'interview.start': 'Write the questions',
  'interview.noQuestions': 'The model wrote no question the app could use. Try again',
  'interview.past': 'Earlier interviews',
  'interview.unfinished': 'Not finished',
  'interview.noScore': 'No score: every question was discarded',
  'interview.continue': 'Continue',
  'interview.review': 'Review',
  'interview.sitHint':
    'Answer in your own words, as you would say it aloud. An open answer can be marked straight away, improved and marked again, or left to be marked with the rest when you finish. Everything is saved as you go, and you can leave questions blank',
  'interview.selectAll': 'Select all that apply',
  'interview.markOne': 'Mark this answer',
  'interview.markAgain': 'Mark again',
  'interview.changed': 'Changed since it was marked. What is below is about the earlier version',
  'interview.changedMeanwhile':
    'This interview changed while it was being marked, so the marks were not saved. Mark it again',
  'interview.someUnmarked':
    'The model did not mark every answer clearly. The marks it did give are saved. Finish again to mark the rest',
  'interview.tries': 'marked {n} times',
  'interview.answerHere': 'Type or dictate your answer',
  'interview.dictation':
    'Dictation is the one built into your Mac, not part of this app. Keyboard settings in macOS show whether what you say is processed on the device or sent to Apple',
  'interview.answered': '{n} of {total} answered',
  'interview.finish': 'Finish and mark',
  'interview.score': 'Score: {percent}',
  'interview.points': 'Points: {percent}',
  'interview.retry': 'Try these questions again',
  'interview.right': 'Right answer',
  'interview.wrong': 'Your answer',
  'interview.blank': 'Not answered',
  'interview.covered': 'Covered',
  'interview.notCovered': 'Not covered',
  'interview.why': 'Why:',
  'interview.strong': 'A strong answer:',
  'interview.discard': 'Discard question',
  'interview.restore': 'Count it again',
  'interview.discarded': 'Discarded, not in the score',
  'interview.caveat':
    'Questions, answer keys and feedback are written by a language model and can be wrong: discard what does not hold up. A point in an open answer counts only where the model could quote your words for it. The score is for practice, not a prediction',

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
  'skills.otherCv': 'fit check made with another résumé, or before this one was edited',
  'skills.judged':
    'Fit checks that do not speak for the résumé chosen here: {n}. That résumé is sent along, so that the model can judge their requirements against it',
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
  'skills.wording': 'The requirements behind it',
  'skills.leftOut': 'Not counted as skills: {n}',
  'skills.caveat':
    'Sorted into skills by a language model, counted by the app. It only knows the applications that have had a fit check, and it inherits their mistakes',

  'llm.heading': 'Language model',
  'llm.none': 'Not set up',
  'llm.intro':
    'Optional. A language model reads a job description beside your résumé for the fit check and the skills view. It is used only when you start one of those yourself; nothing is sent until you do',
  'llm.connection': 'Connection',
  'llm.saveHint': 'Saving asks you to confirm, in a system dialog, the host your data will go to',
  'llm.cost': 'Cost estimate',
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
  'llm.local':
    'Using {model} through a server on this computer. The app sends what you analyse there and nowhere else',
  'llm.priceInput': 'Per million tokens read (US$)',
  'llm.priceOutput': 'Per million tokens written (US$)',
  'llm.priceHint':
    'Optional. Copy both prices from the pricing page of your provider for {model}. They are only used to show, after each analysis, about what it cost. The bill of your provider is what counts',
  'llm.dataHint':
    'Check the data-use setting in your provider account. Some plans use what you send to train models unless you opt out',

  'log.heading': 'Outbound activity',
  'log.state': '{n} requests',
  'log.stateLatest': 'Latest {n} requests',
  'log.none': 'Nothing sent',
  'log.intro': 'What this app has sent, newest first. Only the latest 200 requests are shown',
  'log.empty': 'Nothing has been sent from this computer',
  'log.when': 'When',
  'log.host': 'To',
  'log.purpose': 'For',
  'log.size': 'Sent',
  'log.outcome': 'Result',
  'purpose.preferences': 'Job preferences',
  'purpose.fit': 'Fit check',
  'purpose.skills': 'Skills',
  'purpose.posting': 'Job posting',
  'purpose.extract': 'Finding a posting',
  'purpose.interview': 'Interview questions',
  'purpose.marking': 'Interview marking',

  'sites.heading': 'Websites',
  'sites.state': '{n} allowed',
  'sites.none': 'None allowed',
  'sites.intro':
    'The websites you have allowed the app to fetch job postings from. It asks before the first page from each',
  'sites.remove': 'Remove',

  'action.add': 'Add',
  'action.cancel': 'Cancel',
  'action.close': 'Close',
  'action.delete': 'Delete',
  'action.deleteApplication': 'Delete application',

  'confirm.title': 'Are you sure you want to delete this?',
  'confirm.application': '{name} and its whole history will be removed.',
  'confirm.event': 'The event "{name}" will be removed.',
  'confirm.cv': 'The résumé version "{name}" will be removed.',
  'confirm.interview': 'The mock interview of {date}, with your answers, will be removed.',
  'confirm.llm': 'The language model setting and its saved key will be removed.',
  'confirm.permanent': 'This cannot be undone.',

  'settings.intro':
    'Everything here stays on this computer. The two sections that can reach the network, the language model and websites, do so only for hosts you have allowed',
  'settings.general': 'General',
  'settings.quietState': 'quiet after {n} days',
  'settings.appearance': 'Appearance',
  'theme.system': 'Match the system',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'settings.match': 'Résumé match',
  'settings.ignoredState': '{n} terms ignored',
  'settings.ignoredTerms':
    'Terms you asked the offline résumé match to leave out, because they are not real requirements',
  'settings.clearIgnored': 'Stop ignoring them',
  'settings.quietDays': 'Days without news before an application counts as quiet',

  'help.quiet':
    'When nothing has happened on an application for this many days, its status becomes "No reply" or "Went quiet", so you can see which ones to chase or close',
  'help.provider':
    'Who runs the model. A hosted provider such as Mistral receives what you analyse and bills you for it. "On this computer" is a model you run yourself, for example with Ollama: slower and free. The app then sends nothing out, but a server such as Ollama can itself be set to use a model in the cloud',
  'help.model':
    'The name of the model exactly as the provider writes it, for example mistral-medium-latest. Larger models judge better and cost more',
  'help.address':
    'Where requests are sent: the root of an API that speaks the OpenAI chat format. It is filled in for the listed providers, and must start with https:// unless the model runs on this computer',
  'help.key':
    'A secret that identifies your account to the provider, so that it can bill what you use. You create it in the console of the provider. It is kept in the system keychain and sent only to the address above',
  'help.tokens':
    'Models measure text in tokens, each about three quarters of a word. Providers charge one price for tokens read, which is what you send, and a higher one for tokens written, which is the answer',
  'help.log':
    'A record the app keeps of every network request it makes: when, to which host, what for and how much was sent. It is written outside the database, so nothing in the interface can change it',
  'help.sites':
    'Fetching a posting means asking its website for the page. The site sees the address of the page and your IP address, as it would if you opened it in a browser. No cookies or sign-in are used',
  'help.data':
    'Export writes one file holding everything: applications, events, job descriptions, résumés and settings. The API key is not in it. Import replaces what is here with such a file, after keeping a backup',

  'data.heading': 'Your data',
  'data.state': 'One file on this computer',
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
