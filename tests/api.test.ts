import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../server/app.ts'
import { createSqliteStore } from '../server/sqliteStore.ts'

let server: Server
let base = ''
const admin = { 'x-admin-key': 'test-key' }
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}
const listen = async (limit?: number) => {
  const running = createApp({ store: createSqliteStore(':memory:'), adminKey: 'test-key', limit }).listen(0)
  await new Promise((resolve) => running.once('listening', resolve))
  return { running, address: `http://localhost:${(running.address() as AddressInfo).port}` }
}

before(async () => {
  const { running, address } = await listen(1000)
  server = running
  base = address
})
after(() => server.close())

test('from a new product to a published review', async () => {
  assert.equal((await call('POST', '/api/products', { name: 'Lamp', category: 'Home' })).status, 401)
  assert.equal((await call('POST', '/api/products', { name: 'Lamp', category: 'Home' }, admin)).status, 201)

  const created = await call('POST', '/api/products/1/reviews', { author: 'Asha', rating: 5, body: 'See www.example.com' })
  assert.deepEqual([created.status, created.body.status, created.body.signals], [201, 'waiting', []])

  assert.equal((await call('GET', '/api/moderation')).status, 401)
  const desk = await call('GET', '/api/moderation?view=waiting', undefined, admin)
  assert.deepEqual(desk.body.items[0].signals, ['Has a link'])
  assert.deepEqual((await call('POST', '/api/moderation/status', { ids: [1], status: 'published' }, admin)).body, { changed: 1 })
  assert.equal((await call('GET', '/api/products/1/reviews?sort=high&rating=5')).body.total, 1)
  assert.equal((await call('POST', '/api/reviews/1/helpful')).body.helpful, 1)
  assert.deepEqual((await call('POST', '/api/moderation/remove', { ids: [1] }, admin)).body, { changed: 1 })
})

test('bad requests get a clear answer, never a crash', async () => {
  assert.equal((await call('POST', '/api/products/1/reviews', '{oops')).status, 400)
  assert.deepEqual((await call('POST', '/api/products/1/reviews', { author: 'A', rating: 9 })).body, { error: 'Pick a rating from 1 to 5 stars.', field: 'rating' })
  assert.equal((await call('GET', '/api/products/77')).status, 404)
  assert.equal((await call('GET', '/api/products/x')).status, 400)
  assert.equal((await call('GET', '/api/products/1/reviews?sort=random')).status, 400)
  assert.equal((await call('POST', '/api/reviews/77/helpful')).status, 404)
  assert.equal((await call('POST', '/api/moderation/status', { ids: [1], status: 'gone' }, admin)).status, 400)
  assert.equal((await call('POST', '/api/moderation/remove', { ids: [] }, admin)).status, 400)
  assert.equal((await call('GET', '/api/nothing')).status, 404)
  assert.equal((await call('GET', '/api/moderation', undefined, { 'x-admin-key': 'wrong-ke' })).status, 401)
})

test('too many changes are slowed down', async () => {
  const { running, address } = await listen(2)
  const vote = () => fetch(`${address}/api/reviews/1/helpful`, { method: 'POST' }).then((r) => r.status)
  assert.deepEqual([await vote(), await vote(), await vote()], [404, 404, 429])
  running.close()
})
