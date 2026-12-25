// Structured data for each prerendered page. It tells search engines and AI assistants what the page is,
// who made it and when it changed. The company, the app and the website are in index.html.
// Only describe what a visitor can see on the page.
import { GUIDES } from '../src/features/guides/guides.js'

export const SITE = 'https://www.fypro.com.ng'
const ORGANIZATION = { '@id': `${SITE}/#organization` }

const crumbs = (...trail) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [['Home', '/'], ...trail].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })),
})

function article(guide) {
  const url = `${SITE}/guides/${guide.slug}`
  return {
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: guide.name,
    description: guide.summary,
    abstract: guide.answer,
    image: `${SITE}/og/${guide.slug}.png`,
    datePublished: guide.published,
    dateModified: guide.updated,
    author: ORGANIZATION,
    publisher: ORGANIZATION,
    mainEntityOfPage: url,
    isAccessibleForFree: true,
    inLanguage: 'en-NG',
    audience: { '@type': 'EducationalAudience', educationalRole: 'student' },
    ...(guide.sources && { citation: guide.sources.map(s => ({ '@type': 'CreativeWork', name: s.name, ...(s.url && { url: s.url }) })) }),
  }
}

/** @param {{ path: string, name: string, faq?: { q: string, a: string }[] }} page */
export function pageSchema({ path, name, faq = [] }) {
  const graph = []
  const guide = GUIDES.find(g => path === `/guides/${g.slug}`)
  if (guide) {
    graph.push(article(guide), crumbs(['Guides', '/guides'], [guide.name, path]))
  } else if (path === '/guides') {
    graph.push(crumbs([name, path]), {
      '@type': 'CollectionPage', '@id': SITE + path, url: SITE + path, name, publisher: ORGANIZATION,
      mainEntity: { '@type': 'ItemList', itemListElement: GUIDES.map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.name, url: `${SITE}/guides/${g.slug}` })) },
    })
  } else if (path !== '/') {
    graph.push(crumbs([name, path]))
  }
  if (path === '/about') graph.push({ '@type': 'AboutPage', url: SITE + path, name, about: ORGANIZATION })
  if (faq.length) {
    graph.push({ '@type': 'FAQPage', '@id': `${SITE}${path}#faq`, mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
  }
  return graph.length ? { '@context': 'https://schema.org', '@graph': graph } : null
}
