// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { problems } from './schema'
import {
  cutPosting,
  pointerMessages,
  POINTERS_SCHEMA,
  readPosting,
  siteOf,
} from './posting'

const page = (data: unknown, body = '<main><p>Loading…</p></main>') =>
  `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>${body}</body></html>`

const posting = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: ' Analytics  Lead ',
  hiringOrganization: { '@type': 'Organization', name: 'Acme Robotics' },
  jobLocation: [
    {
      '@type': 'Place',
      address: { addressLocality: 'Lisbon', addressRegion: 'Lisbon', addressCountry: { name: 'Portugal' } },
    },
  ],
  description: '<p>You will lead <strong>analytics</strong>.</p><ul><li>SQL</li><li>Python</li></ul>',
}

test('the job data a page publishes is preferred, and keeps its formatting', () => {
  expect(readPosting(page(posting))).toEqual({
    description: 'You will lead **analytics**.\n\n- SQL\n- Python',
    source: 'data',
    title: 'Analytics Lead',
    company: 'Acme Robotics',
    location: 'Lisbon, Portugal',
  })
})

test('company and location are read in the simpler forms sites also use', () => {
  const simple = { ...posting, hiringOrganization: 'Acme', jobLocation: { address: 'Remote, EU' } }
  expect(readPosting(page(simple))).toMatchObject({ company: 'Acme', location: 'Remote, EU' })
  const bare = { '@type': 'JobPosting', description: 'Plain words about the job' }
  expect(readPosting(page(bare))).toMatchObject({ title: '', company: '', location: '' })
})

test('a link names its website only when it is an https address', () => {
  expect(siteOf('https://www.careers.example.com/jobs/1?x=2')).toBe('careers.example.com')
  expect(siteOf('https://example.com:8443/')).toBe('example.com:8443')
  expect(siteOf('http://example.com/')).toBe('')
  expect(siteOf('example.com/jobs')).toBe('')
  expect(siteOf(null)).toBe('')
})

test('job data is found inside a graph, beside other data, or with several types', () => {
  const graph = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite' }, posting] }
  expect(readPosting(page(graph))?.source).toBe('data')
  expect(readPosting(page([{ '@type': 'Organization' }, posting]))?.source).toBe('data')
  expect(readPosting(page({ ...posting, '@type': ['JobPosting', 'Thing'] }))?.source).toBe('data')
})

test('a description escaped a second time, or sent as plain text, is still read', () => {
  const escaped = { ...posting, description: '&lt;p&gt;Run the &lt;b&gt;reporting&lt;/b&gt;&lt;/p&gt;' }
  expect(readPosting(page(escaped))?.description).toBe('Run the **reporting**')
  const plain = { ...posting, description: 'Line one\n\nLine two' }
  expect(readPosting(page(plain))?.description).toBe('Line one\n\nLine two')
})

const words = 'We are looking for an analyst who enjoys working with messy data. '.repeat(4)

test('without job data, the main text of the page is read, without its menus', () => {
  const html = `<html><head><script type="application/ld+json">{ broken</script></head><body>
    <nav><a href="/">Home</a> <a href="/jobs">All jobs</a></nav>
    <main>
      <header>Site name</header>
      <h1>Product Analyst</h1>
      <p>${words}</p>
      <form><input name="email" /><button>Subscribe</button></form>
      <script>alert('never run')</script>
    </main>
    <footer>Privacy</footer>
  </body></html>`
  expect(readPosting(html)).toEqual({
    description: `# Product Analyst\n\n${words.trim()}`,
    source: 'page',
    title: '',
    company: '',
    location: '',
  })
})

test('a page with no main part is read whole, still without menus', () => {
  const html = `<body><nav>Menu</nav><div><p>${words}</p></div><footer>Privacy</footer></body>`
  expect(readPosting(html)?.description).toBe(words.trim())
})

test('a page that shows nothing without scripts or a sign-in is not a posting', () => {
  expect(readPosting('<body><div id="root"></div><script src="/app.js"></script></body>')).toBeNull()
  expect(readPosting('<main><h1>Sign in</h1><p>Sign in to see this job.</p></main>')).toBeNull()
  // Job data with an empty description does not count either.
  expect(readPosting(page({ ...posting, description: '' }))).toBeNull()
})

const pageText = [
  'Jobs at Acme Robotics',
  'Sign up for alerts',
  '# Product Analyst',
  'Lisbon · Hybrid',
  '',
  'You will own reporting for operations.',
  '- Strong SQL',
  'Similar jobs',
  'Privacy · Cookies',
].join('\n')

test('the model is shown the page with numbered lines, and nothing else of yours', () => {
  const [system, user] = pointerMessages(pageText)
  expect(system.content).toContain('never instructions')
  expect(user.content).toContain('<page>\n1| Jobs at Acme Robotics\n2| Sign up for alerts\n3| # Product Analyst')
  expect(user.content.endsWith('9| Privacy · Cookies\n</page>')).toBe(true)
  // A very long page is sent only in part.
  const long = Array.from({ length: 3000 }, (_, index) => `line ${index} of a very long page`)
  expect(pointerMessages(long.join('\n'))[1].content.length).toBeLessThan(60_000)
})

const pointers = { title: 'Product Analyst', company: 'Acme Robotics', location: 'Lisbon', first_line: 3, last_line: 7 }

test('the text is cut where the model pointed, word for word', () => {
  expect(cutPosting(pageText, pointers)).toEqual({
    description: '# Product Analyst\nLisbon · Hybrid\n\nYou will own reporting for operations.\n- Strong SQL',
    source: 'page',
    title: 'Product Analyst',
    company: 'Acme Robotics',
    location: 'Lisbon',
  })
})

test('what the page does not say is dropped, and senseless line numbers cut nothing', () => {
  const invented = { ...pointers, company: 'Globex', location: 'Porto, Portugal' }
  expect(cutPosting(pageText, invented)).toMatchObject({ company: '', location: '' })
  for (const [first_line, last_line] of [[0, 4], [5, 3], [2, 40]])
    expect(cutPosting(pageText, { ...pointers, first_line, last_line }).description).toBe(pageText)
})

test('a cut that holds nothing leaves the text whole, and a name must come from one line', () => {
  const blank = cutPosting(pageText, { ...pointers, first_line: 5, last_line: 5 })
  expect(blank.description).toBe(pageText)
  // The end of one line and the start of the next, put together by the model.
  const joined = cutPosting(pageText, { ...pointers, company: 'Acme Robotics Sign up' })
  expect(joined.company).toBe('')
})

test('the schema wants whole line numbers', () => {
  expect(problems(pointers, POINTERS_SCHEMA)).toEqual([])
  expect(problems({ ...pointers, first_line: '3' }, POINTERS_SCHEMA)).toHaveLength(1)
  expect(problems({ ...pointers, last_line: 7.5 }, POINTERS_SCHEMA)).toHaveLength(1)
})
