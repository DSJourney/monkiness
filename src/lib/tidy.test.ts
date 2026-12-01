import { expect, test } from 'vitest'
import { parseMarked } from './richtext'
import { tidyText, wordsOf } from './tidy'

// The shape of text a PDF reader returns for a typical CV: all-caps section titles,
// lines broken by the page width, and bullet glyphs. The content is invented.
const EXTRACTED = `ALEX EXAMPLE
Senior Data Analyst
EXPERIENCE
Northwind Labs – Lisbon (2022 – 2026)
• Built dashboards for commercial teams and presented them to
senior stakeholders
• Ran experiments with product managers
EDUCATION
Exchange Program (Statistics & Economics) – Example University –
Springfield (2011)
CERTIFICATIONS
PMP (Project Management Professional) – PMI – Project Management Institute
(April 2020) (link)
Office tools: Proficient (example dashboard and slide
deck)
COMPUTING SKILLS
Python: Advanced
SQL: Advanced (PostgreSQL)`

const TIDY = `# ALEX EXAMPLE
Senior Data Analyst

# EXPERIENCE
Northwind Labs – Lisbon (2022 – 2026)
- Built dashboards for commercial teams and presented them to senior stakeholders
- Ran experiments with product managers

# EDUCATION
Exchange Program (Statistics & Economics) – Example University – Springfield (2011)

# CERTIFICATIONS
PMP (Project Management Professional) – PMI – Project Management Institute (April 2020) (link)
Office tools: Proficient (example dashboard and slide deck)

# COMPUTING SKILLS
Python: Advanced
SQL: Advanced (PostgreSQL)`

test('marks section titles, turns bullets into list items and rejoins broken lines', () => {
  expect(tidyText(EXTRACTED)).toBe(TIDY)
})

test('never changes, adds or drops a word', () => {
  expect(wordsOf(tidyText(EXTRACTED))).toEqual(wordsOf(EXTRACTED))
})

test('running it again changes nothing', () => {
  expect(tidyText(TIDY)).toBe(TIDY)
})

test('the result displays as headings, paragraphs and lists', () => {
  const kinds = parseMarked(tidyText(EXTRACTED)).map((block) => block.kind)
  expect(kinds.filter((kind) => kind === 'heading')).toHaveLength(5)
  expect(kinds).toContain('list')
})

test('separate entries that merely sit on consecutive lines stay separate', () => {
  const entries = 'Python: Advanced\ndbt: Intermediate\npandas and numpy\nGit & GitHub\nSlack, Jira'
  expect(tidyText(entries)).toBe(entries)
})

test('a short capitalised sentence or an acronym in a sentence is not a heading', () => {
  expect(tidyText('I use SQL daily.\nOK.')).toBe('I use SQL daily.\nOK.')
})

test('an indented list item keeps its level', () => {
  expect(tidyText('- Data\n  - SQL\n  • Python')).toBe('- Data\n  - SQL\n  - Python')
})

test('collapses runs of blank lines and stray spaces', () => {
  expect(tidyText('One   line\n\n\n\nAnother  ')).toBe('One line\n\nAnother')
})
