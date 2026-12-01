// Every piece of interface text lives here, so another language is one more dictionary.

const en = {
  'app.name': 'Monkiness',
  'app.development': 'Development build',
  'app.developmentHint': 'Uses its own data, separate from yours',

  'nav.tracker': 'Applications',
  'nav.cvs': 'CV',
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
  'cv.untitled': 'CV {date}',
  'cv.empty.title': 'No CV yet',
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

  'match.title': 'CV match',
  'match.cv': 'CV sent',
  'match.noCv': 'Add a CV in the CV view to compare it with this posting',
  'match.noDescription': 'Paste the job description to compare it with this CV',
  'match.none': 'No terms stood out in this posting',
  'match.summary': '{found} of {total} terms from the posting appear in this CV',
  'match.missing': 'Not in this CV',
  'match.found': 'In this CV',
  'match.ignore': 'Ignore {term} in every match',
  'match.caveat': 'A word-for-word check. It cannot tell when two different words mean the same thing',

  'action.add': 'Add',
  'action.cancel': 'Cancel',
  'action.close': 'Close',
  'action.delete': 'Delete',
  'action.deleteApplication': 'Delete application',

  'confirm.title': 'Are you sure you want to delete this?',
  'confirm.application': '{name} and its whole history will be removed.',
  'confirm.event': 'The event "{name}" will be removed.',
  'confirm.cv': 'The CV version "{name}" will be removed.',
  'confirm.permanent': 'This cannot be undone.',

  'settings.appearance': 'Appearance',
  'theme.system': 'Match the system',
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'settings.ignoredTerms': 'Terms ignored in CV matches: {n}',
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
