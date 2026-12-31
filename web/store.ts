import { createMemoryStore, type Data } from '../core/memoryStore.ts'
import { InputError, NotFoundError } from '../core/rules.ts'
import { sampleData } from '../core/sample.ts'
import type { Store } from '../core/types.ts'

export const isDemo = import.meta.env.MODE === 'demo'

const DATA = 'product-reviews'
const KEY = 'admin-key'

export class AdminKeyError extends Error {}
export const setAdminKey = (key: string) => sessionStorage.setItem(KEY, key)

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin-key': sessionStorage.getItem(KEY) ?? '' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('The server cannot be reached. Check that it is running, then try again.')
  }
  if (response.ok) return response.json()
  const { error = 'Something went wrong.', field } = await response.json().catch(() => ({}))
  if (response.status === 401) throw new AdminKeyError(error)
  if (response.status === 404) throw new NotFoundError(error)
  if (field) throw new InputError(field, error)
  throw new Error(error)
}

const query = (values: object) => {
  const used = Object.entries(values).filter(([, value]) => value !== undefined && value !== '')
  return used.length ? `?${new URLSearchParams(used.map(([key, value]) => [key, String(value)]))}` : ''
}

const serverStore: Store = {
  listProducts: () => call('GET', '/products'),
  addProduct: (input) => call('POST', '/products', input),
  getProduct: (id) => call('GET', `/products/${id}`),
  listReviews: (id, options = {}) => call('GET', `/products/${id}/reviews${query(options)}`),
  addReview: (id, input) => call('POST', `/products/${id}/reviews`, input),
  markHelpful: (id) => call('POST', `/reviews/${id}/helpful`),
  report: (id) => call('POST', `/reviews/${id}/report`),
  moderation: (options = {}) => call('GET', `/moderation${query(options)}`),
  setStatus: async (ids, status) => (await call<{ changed: number }>('POST', '/moderation/status', { ids, status })).changed,
  removeReviews: async (ids) => (await call<{ changed: number }>('POST', '/moderation/remove', { ids })).changed,
}

function savedData(): Data {
  try {
    const data = JSON.parse(localStorage.getItem(DATA) ?? 'null')
    if (Array.isArray(data?.products) && Array.isArray(data?.reviews)) return data
  } catch {
    // Unreadable or blocked storage: start from the sample.
  }
  return sampleData()
}

export function resetDemo() {
  localStorage.removeItem(DATA)
  location.reload()
}

export const store: Store = isDemo
  ? createMemoryStore(savedData(), (data) => {
      try {
        localStorage.setItem(DATA, JSON.stringify(data))
      } catch {
        // Private window: the demo still works until the tab is closed.
      }
    })
  : serverStore

/** Votes are remembered here, so one visitor does not vote twice by accident. */
export const votes = {
  has: (kind: 'helpful' | 'report', id: number) => sessionStorage.getItem(`${kind}-${id}`) !== null,
  add: (kind: 'helpful' | 'report', id: number) => sessionStorage.setItem(`${kind}-${id}`, '1'),
}
