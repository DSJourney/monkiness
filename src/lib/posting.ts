// Reading a job posting from its web page. The page is fetched by the app shell, which asks
// the user before it contacts a website for the first time. Here its markup is only read:
// a document made by DOMParser is inert, so its scripts never run and nothing in it loads.

import { invoke } from '@tauri-apps/api/core'
import { htmlToMarked } from './richtext'

export type Posting = {
  /** The description as lightly formatted text (see richtext.ts). */
  description: string
  /**
   * Where it was found: in the job data the page publishes for search engines, which is
   * the posting and nothing else, or in the text of the page, which may hold more.
   */
  source: 'data' | 'page'
}

/** Less text than this is a page that shows nothing without scripts or a sign-in. */
const MIN_LENGTH = 200

/** The markup of a web page, or null if the user did not allow its website. */
export async function fetchPage(url: string): Promise<string | null> {
  return (await invoke<{ html: string } | null>('page_fetch', { url }))?.html ?? null
}

/** The websites the user has allowed pages to be fetched from. */
export const approvedSites = () => invoke<string[]>('page_sites')

export const forgetSite = (site: string) => invoke<void>('page_forget', { site })

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

/** Finds a schema.org JobPosting in embedded data, however the page nests it. */
function jobPosting(node: unknown): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = jobPosting(item)
      if (found) return found
    }
    return null
  }
  if (!node || typeof node !== 'object') return null
  const record = node as Record<string, unknown>
  if ([record['@type']].flat().includes('JobPosting')) return record
  return jobPosting(record['@graph'])
}

/** The description field of a JobPosting: usually markup, sometimes escaped a second time. */
function described(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  let text = raw
  if (!/<[a-z]/i.test(text) && /&lt;[a-z]/i.test(text)) text = parse(text).body.textContent ?? ''
  return /<[a-z]/i.test(text) ? htmlToMarked(text) : text.trim()
}

/**
 * Reads the posting out of a page. First choice is the job data many career sites embed
 * for search engines. Failing that, the text of the main part of the page, without its
 * menus and forms. Null when neither holds enough to be a posting.
 */
export function readPosting(html: string): Posting | null {
  const page = parse(html)
  for (const script of page.querySelectorAll('script[type="application/ld+json"]')) {
    let data: unknown
    try {
      data = JSON.parse(script.textContent ?? '')
    } catch {
      continue // a page's broken data is not our problem
    }
    const description = described(jobPosting(data)?.description)
    if (description) return { description, source: 'data' }
  }

  const main = page.querySelector('main, article, [role="main"]') ?? page.body
  for (const chrome of main.querySelectorAll('nav, header, footer, aside, form')) chrome.remove()
  const description = htmlToMarked(main.innerHTML)
  return description.length < MIN_LENGTH ? null : { description, source: 'page' }
}
