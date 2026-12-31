import type { Mention, NewProduct, NewReview, Product, Review, Status } from './types.ts'

export const PAGE_SIZE = 10
/** A published review goes back to a person after this many reports. */
export const REPORTS_TO_RECHECK = 3
export const MAX = { name: 80, category: 40, author: 40, title: 80, body: 1000 }

/** Wrong input. `field` says which box to point at. */
export class InputError extends Error {
  field: string
  constructor(field: string, message: string) {
    super(message)
    this.field = field
  }
}

export class NotFoundError extends Error {}

function text(source: Record<string, unknown>, field: string, label: string, max: number, required: boolean): string {
  const value = source[field] ?? ''
  if (typeof value !== 'string') throw new InputError(field, `${label} must be text.`)
  const trimmed = value.trim()
  if (required && !trimmed) throw new InputError(field, `${label} is needed.`)
  if (trimmed.length > max) throw new InputError(field, `${label} can have up to ${max} characters.`)
  return trimmed
}

const asRecord = (input: unknown) => (typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {})

export function checkProduct(input: unknown): NewProduct {
  const source = asRecord(input)
  return {
    name: text(source, 'name', 'Product name', MAX.name, true),
    category: text(source, 'category', 'Category', MAX.category, true),
  }
}

export function checkReview(input: unknown): NewReview {
  const source = asRecord(input)
  const { rating } = source
  if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5) {
    throw new InputError('rating', 'Pick a rating from 1 to 5 stars.')
  }
  return {
    rating: rating as number,
    author: text(source, 'author', 'Your name', MAX.author, true),
    title: text(source, 'title', 'Headline', MAX.title, false),
    body: text(source, 'body', 'Review', MAX.body, false),
  }
}

/* ---------- which reviews need a person ---------- */

const POSITIVE = /\b(good|great|excellent|amazing|love|loved|perfect|best|happy|comfortable|recommend|awesome|fantastic)\b/gi
const NEGATIVE = /\b(bad|poor|terrible|awful|broke|broken|worst|waste|disappointed|disappointing|useless|refund|stopped|faulty|horrible)\b/gi
const plain = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const stars = (n: number) => `${n} star${n === 1 ? '' : 's'}`

/**
 * Looks for things that often mean spam or a mistake. It never rejects a
 * review; it only decides whether a person should see it first.
 */
export function findSignals(review: NewReview, others: Pick<Review, 'author' | 'body'>[]): string[] {
  const all = `${review.title} ${review.body}`
  const letters = all.replace(/[^\p{L}]/gu, '')
  const signals: string[] = []

  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|in|shop|xyz)\b/i.test(all)) signals.push('Has a link')
  if (/[\w.+-]+@[\w-]+\.\w+|(?:\+?\d[\s-]?){10,}/.test(all)) signals.push('Has contact details')
  if (letters.length >= 12 && letters.replace(/[^\p{Lu}]/gu, '').length / letters.length > 0.7) signals.push('Mostly capital letters')
  if (review.body.length >= 20 && others.some((other) => plain(other.body) === plain(review.body))) signals.push('Same text as another review')
  if (others.some((other) => plain(other.author) === plain(review.author))) signals.push('This name has already reviewed the product')

  // "Not good" would count as positive, so a negation stops this check.
  if (!/\b(not|never|no|isn't|wasn't|don't|didn't)\b/i.test(all)) {
    const good = all.match(POSITIVE)?.length ?? 0
    const bad = all.match(NEGATIVE)?.length ?? 0
    if (review.rating >= 4 && bad >= 2 && good === 0) signals.push(`Reads as negative, but gives ${stars(review.rating)}`)
    if (review.rating <= 2 && good >= 2 && bad === 0) signals.push(`Reads as positive, but gives ${stars(review.rating)}`)
  }
  return signals
}

export const firstStatus = (signals: string[]): Status => (signals.length ? 'waiting' : 'published')

/* ---------- numbers ---------- */

export function summarise(ratings: number[]): Pick<Product, 'count' | 'average' | 'spread'> {
  const spread: Product['spread'] = [0, 0, 0, 0, 0]
  for (const rating of ratings) spread[rating - 1] += 1
  const count = ratings.length
  return { count, spread, average: count ? ratings.reduce((a, b) => a + b, 0) / count : null }
}

/**
 * Order for "best rated". A plain average puts one 5-star review above two
 * hundred that average 4.7. Here every product starts with a few reviews at
 * the average of the whole shop, so it has to earn a high place.
 */
export function bestFirst(products: Product[]): Product[] {
  const total = products.reduce((sum, p) => sum + p.count, 0)
  const overall = total ? products.reduce((sum, p) => sum + (p.average ?? 0) * p.count, 0) / total : 3
  const score = (p: Product) => ((p.average ?? 0) * p.count + overall * 5) / (p.count + 5)
  return [...products].sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || score(b) - score(a))
}

const TOPICS: Record<string, RegExp> = {
  Battery: /\b(battery|charge[ds]?|charging)\b/i,
  Sound: /\b(sound|audio|bass|volume|noise|mic)\b/i,
  Comfort: /\b(comfort|comfortable|soft|padding|ear cushions?|straps?)\b/i,
  Build: /\b(build|quality|sturdy|solid|broke|broken|material|zip|stitching)\b/i,
  Price: /\b(price|value|money|worth|expensive|cheap)\b/i,
  Size: /\b(size|fits?|small|large|big|space|roomy|compact)\b/i,
  Delivery: /\b(delivery|delivered|arrived|packaging|box)\b/i,
  Cleaning: /\b(clean|cleaning|wash|washing|stains?|dishwasher)\b/i,
}

/** What reviews talk about, with the average rating of the reviews that do. */
export function findMentions(reviews: Pick<Review, 'title' | 'body' | 'rating'>[]): Mention[] {
  return Object.entries(TOPICS)
    .map(([topic, pattern]) => {
      const { count, average } = summarise(reviews.filter((r) => pattern.test(`${r.title} ${r.body}`)).map((r) => r.rating))
      return { topic, count, average: average ?? 0 }
    })
    .filter((mention) => mention.count >= 2)
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
}
