// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { readPosting } from './posting'

const page = (data: unknown, body = '<main><p>Loading…</p></main>') =>
  `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>${body}</body></html>`

const posting = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Analytics Lead',
  description: '<p>You will lead <strong>analytics</strong>.</p><ul><li>SQL</li><li>Python</li></ul>',
}

test('the job data a page publishes is preferred, and keeps its formatting', () => {
  expect(readPosting(page(posting))).toEqual({
    description: 'You will lead **analytics**.\n\n- SQL\n- Python',
    source: 'data',
  })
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
