import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { createMemoryStore } from '../core/memoryStore.ts'
import { InputError, NotFoundError } from '../core/rules.ts'
import { sampleData } from '../core/sample.ts'
import type { NewReview, Store } from '../core/types.ts'
import { createSqliteStore } from '../server/sqliteStore.ts'

const review = (change: Partial<NewReview> = {}): NewReview => ({ author: 'Asha', rating: 4, title: 'Fine', body: 'Works as it should.', ...change })

const makers: Record<string, () => Store> = {
  'in the browser': () => createMemoryStore({ products: [], reviews: [] }),
  'in SQLite': () => createSqliteStore(':memory:'),
}

for (const [name, make] of Object.entries(makers)) {
  describe(`store ${name}`, () => {
    const withProduct = async () => {
      const store = make()
      const { id } = await store.addProduct({ name: ' Desk lamp ', category: 'Home' })
      return { store, id }
    }

    test('a new product has no rating yet', async () => {
      const { store } = await withProduct()
      assert.deepEqual(await store.listProducts(), [
        { id: 1, name: 'Desk lamp', category: 'Home', count: 0, average: null, spread: [0, 0, 0, 0, 0] },
      ])
    })

    test('a normal review is published and counted', async () => {
      const { store, id } = await withProduct()
      await store.addReview(id, review())
      await store.addReview(id, review({ author: 'Dev', rating: 1, body: 'Too dim for my desk.' }))
      const product = await store.getProduct(id)
      assert.deepEqual([product.count, product.average, product.spread], [2, 2.5, [1, 0, 0, 1, 0]])
    })

    test('a suspicious review waits and does not count', async () => {
      const { store, id } = await withProduct()
      const created = await store.addReview(id, review({ body: 'Buy at www.example.com' }))
      assert.deepEqual([created.status, created.signals], ['waiting', ['Has a link']])
      assert.equal((await store.getProduct(id)).count, 0)
      assert.equal(await store.setStatus([created.id], 'published'), 1)
      assert.equal((await store.getProduct(id)).count, 1)
    })

    test('three reports send a review back to a person, and a decision settles them', async () => {
      const { store, id } = await withProduct()
      const { id: reviewId } = await store.addReview(id, review())
      await store.report(reviewId)
      assert.equal((await store.report(reviewId)).status, 'published')
      assert.equal((await store.moderation({ view: 'reported' })).total, 1)
      assert.equal((await store.report(reviewId)).status, 'waiting')
      await assert.rejects(store.report(reviewId), NotFoundError)
      await store.setStatus([reviewId], 'published')
      const { items, counts } = await store.moderation({ view: 'published' })
      assert.deepEqual([items[0].reports, items[0].productName, counts.reported], [0, 'Desk lamp', 0])
    })

    test('reviews can be sorted, filtered and paged', async () => {
      const { store, id } = await withProduct()
      for (let i = 0; i < 12; i++) await store.addReview(id, review({ author: `Reader ${i}`, rating: (i % 5) + 1, title: '', body: `Note number ${i}` }))
      const { items: [first] } = await store.listReviews(id, { rating: 3 })
      await store.markHelpful(first.id)
      assert.equal((await store.listReviews(id, { sort: 'helpful' })).items[0].id, first.id)
      assert.deepEqual((await store.listReviews(id, { sort: 'low' })).items.slice(0, 4).map((r) => r.rating), [1, 1, 1, 2])
      const second = await store.listReviews(id, { page: 2 })
      assert.deepEqual([second.items.length, second.total], [2, 12])
      assert.equal(second.items[1].author, 'Reader 0')
    })

    test('moderation finds words in the text, the name and the product', async () => {
      const { store, id } = await withProduct()
      await store.addReview(id, review({ body: '100% cotton_soft' }))
      for (const search of ['ASHA', 'desk', '100%', 'n_s']) assert.equal((await store.moderation({ view: 'published', search })).total, 1, search)
      assert.equal((await store.moderation({ view: 'published', search: "' OR 1=1 --" })).total, 0)
    })

    test('reviews can be removed, several at once', async () => {
      const { store, id } = await withProduct()
      const a = await store.addReview(id, review())
      const b = await store.addReview(id, review({ author: 'Dev', body: 'Bright enough.' }))
      assert.equal(await store.removeReviews([a.id, b.id, 999]), 2)
      assert.equal((await store.listReviews(id)).total, 0)
    })

    test('wrong input is refused and names the field', async () => {
      const { store, id } = await withProduct()
      const field = (name: string) => (error: unknown) => error instanceof InputError && error.field === name
      await assert.rejects(store.addReview(id, review({ rating: 6 })), field('rating'))
      await assert.rejects(store.addReview(id, review({ rating: 4.5 })), field('rating'))
      await assert.rejects(store.addReview(id, review({ author: '  ' })), field('author'))
      await assert.rejects(store.addReview(id, review({ body: 'x'.repeat(1001) })), field('body'))
      await assert.rejects(store.addReview(id, null as never), field('rating'))
      await assert.rejects(store.addProduct({ name: '', category: 'Home' }), field('name'))
      await assert.rejects(store.addReview(99, review()), NotFoundError)
      await assert.rejects(store.getProduct(99), NotFoundError)
    })
  })
}

test('both stores give the same answers for the sample data', async () => {
  const { products, reviews } = sampleData()
  const [memory, sqlite] = Object.values(makers).map((make) => make())
  for (const store of [memory, sqlite]) {
    for (const product of products) await store.addProduct(product)
    for (const r of reviews) await store.addReview(r.productId, r)
  }
  assert.deepEqual(await memory.listProducts(), await sqlite.listProducts())
  for (const { id } of products) assert.deepEqual(await memory.getProduct(id), await sqlite.getProduct(id))
  const strip = async (store: Store) => (await store.moderation()).items.map(({ createdAt: _, ...rest }) => rest)
  assert.deepEqual(await strip(memory), await strip(sqlite))
})
