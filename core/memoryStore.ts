import {
  checkProduct, checkReview, findMentions, findSignals, firstStatus, NotFoundError, PAGE_SIZE, REPORTS_TO_RECHECK, summarise,
} from './rules.ts'
import type { NewProduct, Product, Review, ReviewSort, Store } from './types.ts'

export interface Data {
  products: (NewProduct & { id: number })[]
  reviews: Review[]
}

const ORDER: Record<ReviewSort, (a: Review, b: Review) => number> = {
  new: () => 0,
  helpful: (a, b) => b.helpful - a.helpful,
  high: (a, b) => b.rating - a.rating,
  low: (a, b) => a.rating - b.rating,
}
const newestFirst = (a: Review, b: Review) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id
const pageOf = <T>(items: T[], page = 1) => ({ items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: items.length })
const nextId = (items: { id: number }[]) => Math.max(0, ...items.map((item) => item.id)) + 1

/** Keeps everything in one object. `save` is called after each change. */
export function createMemoryStore(data: Data, save: (data: Data) => void = () => {}): Store {
  const published = (productId: number) => data.reviews.filter((r) => r.productId === productId && r.status === 'published')
  const withNumbers = (product: NewProduct & { id: number }): Product => ({
    ...product,
    ...summarise(published(product.id).map((r) => r.rating)),
  })
  const product = (id: number) => {
    const found = data.products.find((p) => p.id === id)
    if (!found) throw new NotFoundError('This product does not exist.')
    return found
  }
  const publishedReview = (id: number) => {
    const found = data.reviews.find((r) => r.id === id && r.status === 'published')
    if (!found) throw new NotFoundError('This review does not exist.')
    return found
  }

  return {
    async listProducts() {
      return data.products.map(withNumbers)
    },
    async addProduct(input) {
      const created = { id: nextId(data.products), ...checkProduct(input) }
      data.products.push(created)
      save(data)
      return withNumbers(created)
    },
    async getProduct(id) {
      return { ...withNumbers(product(id)), mentions: findMentions(published(id)) }
    },
    async listReviews(productId, { sort = 'new', rating, page } = {}) {
      product(productId)
      const items = published(productId).filter((r) => !rating || r.rating === rating)
      return structuredClone(pageOf(items.sort((a, b) => ORDER[sort](a, b) || newestFirst(a, b)), page))
    },
    async addReview(productId, input) {
      product(productId)
      const review = checkReview(input)
      const signals = findSignals(review, data.reviews.filter((r) => r.productId === productId))
      const created: Review = {
        ...review, id: nextId(data.reviews), productId, signals, status: firstStatus(signals), helpful: 0, reports: 0,
        createdAt: new Date().toISOString(),
      }
      data.reviews.push(created)
      save(data)
      return structuredClone(created)
    },
    async markHelpful(id) {
      const review = publishedReview(id)
      review.helpful += 1
      save(data)
      return structuredClone(review)
    },
    async report(id) {
      const review = publishedReview(id)
      review.reports += 1
      if (review.reports >= REPORTS_TO_RECHECK) review.status = 'waiting'
      save(data)
      return structuredClone(review)
    },
    async moderation({ view = 'waiting', search = '', page } = {}) {
      const words = search.trim().toLowerCase()
      const found = data.reviews
        .map((r) => ({ ...r, productName: product(r.productId).name }))
        .filter((r) => !words || `${r.productName}\n${r.author}\n${r.title}\n${r.body}`.toLowerCase().includes(words))
      const inView = (name: typeof view) => found.filter((r) => (name === 'reported' ? r.reports > 0 : r.status === name))
      return structuredClone({
        ...pageOf(inView(view).sort(newestFirst), page),
        counts: {
          waiting: inView('waiting').length,
          reported: inView('reported').length,
          published: inView('published').length,
          hidden: inView('hidden').length,
        },
      })
    },
    async setStatus(ids, status) {
      const chosen = data.reviews.filter((r) => ids.includes(r.id))
      for (const review of chosen) {
        review.status = status
        // Someone has now decided, so earlier reports are settled.
        review.reports = 0
      }
      save(data)
      return chosen.length
    },
    async removeReviews(ids) {
      const before = data.reviews.length
      data.reviews = data.reviews.filter((r) => !ids.includes(r.id))
      save(data)
      return before - data.reviews.length
    },
  }
}
