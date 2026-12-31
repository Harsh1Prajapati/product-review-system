import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { sampleData } from '../core/sample.ts'
import { createApp } from './app.ts'
import { createSqliteStore } from './sqliteStore.ts'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const port = Number(process.env.PORT ?? 5000)
const adminKey = process.env.ADMIN_KEY || randomBytes(12).toString('base64url')
const store = createSqliteStore(process.env.DATABASE_FILE ?? at('../reviews.sqlite'))

if (process.argv.includes('--sample') && !(await store.listProducts()).length) {
  const { products, reviews } = sampleData()
  for (const product of products) await store.addProduct(product)
  for (const review of reviews) await store.addReview(review.productId, review)
  console.log(`Added ${products.length} sample products and ${reviews.length} sample reviews.`)
}

const site = at('../dist')
createApp({ store, adminKey, site: existsSync(site) ? site : undefined, proxies: Number(process.env.PROXIES ?? 0) }).listen(port, () => {
  console.log(`Running on http://localhost:${port}`)
  if (!process.env.ADMIN_KEY) console.log(`Admin key for this run: ${adminKey}  (set ADMIN_KEY to choose your own)`)
})
