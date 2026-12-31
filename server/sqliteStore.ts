import { DatabaseSync } from 'node:sqlite'
import {
  checkProduct, checkReview, findMentions, findSignals, firstStatus, NotFoundError, PAGE_SIZE, REPORTS_TO_RECHECK, summarise,
} from '../core/rules.ts'
import type { NewProduct, Product, Review, ReviewSort, Store } from '../core/types.ts'

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('waiting', 'published', 'hidden')),
  helpful INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  signals TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reviews_by_product ON reviews (product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS reviews_by_status ON reviews (status, created_at DESC);`

const ORDER: Record<ReviewSort, string> = {
  new: 'created_at DESC, id DESC',
  helpful: 'helpful DESC, created_at DESC, id DESC',
  high: 'rating DESC, created_at DESC, id DESC',
  low: 'rating ASC, created_at DESC, id DESC',
}

type Row = Record<string, unknown>

const toReview = (row: Row): Review => ({
  id: row.id as number,
  productId: row.product_id as number,
  author: row.author as string,
  rating: row.rating as number,
  title: row.title as string,
  body: row.body as string,
  status: row.status as Review['status'],
  helpful: row.helpful as number,
  reports: row.reports as number,
  signals: JSON.parse(row.signals as string),
  createdAt: row.created_at as string,
})

export function createSqliteStore(file: string): Store & { close(): void } {
  const db = new DatabaseSync(file)
  db.exec(SCHEMA)

  const productRow = (id: number) => {
    const row = db.prepare('SELECT id, name, category FROM products WHERE id = ?').get(id)
    if (!row) throw new NotFoundError('This product does not exist.')
    return { ...row } as unknown as NewProduct & { id: number }
  }
  const publishedOf = (productId: number) =>
    db.prepare("SELECT * FROM reviews WHERE product_id = ? AND status = 'published'").all(productId).map(toReview)
  const withNumbers = (product: NewProduct & { id: number }): Product => ({
    ...product,
    ...summarise(publishedOf(product.id).map((r) => r.rating)),
  })
  const byId = (id: number) => toReview(db.prepare('SELECT * FROM reviews WHERE id = ?').get(id) as Row)
  const marks = (ids: number[]) => ids.map(() => '?').join(', ')

  /** Changes a published review in one statement, so two clicks at once both count. */
  const changePublished = (id: number, change: string) => {
    const { changes } = db.prepare(`UPDATE reviews SET ${change} WHERE id = ? AND status = 'published'`).run(id)
    if (!changes) throw new NotFoundError('This review does not exist.')
    return byId(id)
  }

  return {
    close: () => db.close(),

    async listProducts() {
      const products = db.prepare('SELECT id, name, category FROM products ORDER BY id').all()
      const ratings = new Map<number, number[]>()
      for (const row of db.prepare("SELECT product_id, rating FROM reviews WHERE status = 'published'").all()) {
        const list = ratings.get(row.product_id as number) ?? []
        list.push(row.rating as number)
        ratings.set(row.product_id as number, list)
      }
      return products.map((p) => ({ ...(p as unknown as NewProduct & { id: number }), ...summarise(ratings.get(p.id as number) ?? []) }))
    },
    async addProduct(input) {
      const { name, category } = checkProduct(input)
      const { lastInsertRowid } = db.prepare('INSERT INTO products (name, category) VALUES (?, ?)').run(name, category)
      return withNumbers(productRow(Number(lastInsertRowid)))
    },
    async getProduct(id) {
      return { ...withNumbers(productRow(id)), mentions: findMentions(publishedOf(id)) }
    },
    async listReviews(productId, { sort = 'new', rating, page = 1 } = {}) {
      productRow(productId)
      const where = `product_id = ? AND status = 'published'${rating ? ' AND rating = ?' : ''}`
      const values = rating ? [productId, rating] : [productId]
      const items = db.prepare(`SELECT * FROM reviews WHERE ${where} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`)
        .all(...values, PAGE_SIZE, (page - 1) * PAGE_SIZE).map(toReview)
      const total = db.prepare(`SELECT COUNT(*) AS n FROM reviews WHERE ${where}`).get(...values)!.n as number
      return { items, total }
    },
    async addReview(productId, input) {
      productRow(productId)
      const review = checkReview(input)
      const others = db.prepare('SELECT author, body FROM reviews WHERE product_id = ?').all(productId)
      const signals = findSignals(review, others as unknown as Pick<Review, 'author' | 'body'>[])
      const { lastInsertRowid } = db
        .prepare('INSERT INTO reviews (product_id, author, rating, title, body, status, signals, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(productId, review.author, review.rating, review.title, review.body, firstStatus(signals), JSON.stringify(signals), new Date().toISOString())
      return byId(Number(lastInsertRowid))
    },
    async markHelpful(id) {
      return changePublished(id, 'helpful = helpful + 1')
    },
    async report(id) {
      return changePublished(id, `status = CASE WHEN reports + 1 >= ${REPORTS_TO_RECHECK} THEN 'waiting' ELSE status END, reports = reports + 1`)
    },
    async moderation({ view = 'waiting', search = '', page = 1 } = {}) {
      const from = `FROM reviews r JOIN products p ON p.id = r.product_id
        WHERE instr(lower(p.name || char(10) || r.author || char(10) || r.title || char(10) || r.body), ?) > 0`
      const words = search.trim().toLowerCase()
      const inView = view === 'reported' ? 'r.reports > 0' : 'r.status = ?'
      const values = view === 'reported' ? [words] : [words, view]
      const items = db.prepare(`SELECT r.*, p.name AS product_name ${from} AND ${inView} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`)
        .all(...values, PAGE_SIZE, (page - 1) * PAGE_SIZE)
        .map((row) => ({ ...toReview(row), productName: row.product_name as string }))
      const count = db.prepare(`SELECT
        COALESCE(SUM(r.status = 'waiting'), 0) AS waiting, COALESCE(SUM(r.reports > 0), 0) AS reported,
        COALESCE(SUM(r.status = 'published'), 0) AS published, COALESCE(SUM(r.status = 'hidden'), 0) AS hidden ${from}`).get(words)!
      const counts = { waiting: Number(count.waiting), reported: Number(count.reported), published: Number(count.published), hidden: Number(count.hidden) }
      return { items, total: counts[view], counts }
    },
    async setStatus(ids, status) {
      if (!ids.length) return 0
      // Someone has now decided, so earlier reports are settled.
      return Number(db.prepare(`UPDATE reviews SET status = ?, reports = 0 WHERE id IN (${marks(ids)})`).run(status, ...ids).changes)
    },
    async removeReviews(ids) {
      if (!ids.length) return 0
      return Number(db.prepare(`DELETE FROM reviews WHERE id IN (${marks(ids)})`).run(...ids).changes)
    },
  }
}
