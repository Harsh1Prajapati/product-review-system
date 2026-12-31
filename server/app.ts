import { timingSafeEqual } from 'node:crypto'
import express, { type NextFunction, type Request, type Response } from 'express'
import { InputError, NotFoundError } from '../core/rules.ts'
import { STATUSES, type ModerationQuery, type ReviewSort, type Status, type Store } from '../core/types.ts'

export interface AppOptions {
  store: Store
  /** Needed for adding products and for the moderation desk. */
  adminKey: string
  /** Folder with the built site, if it should be served too. */
  site?: string
  /** Changes one visitor may send in ten minutes. */
  limit?: number
  /** How many proxies stand in front, so that visitors are told apart by their own address. */
  proxies?: number
}

const wholeNumber = (value: unknown, name: string) => {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) throw new InputError(name, `${name} must be a whole number above 0.`)
  return number
}
const optional = <T extends string>(value: unknown, allowed: readonly T[], name: string): T | undefined => {
  if (value === undefined || value === '') return undefined
  if (!allowed.includes(value as T)) throw new InputError(name, `${name} must be one of: ${allowed.join(', ')}.`)
  return value as T
}
const idList = (body: unknown) => {
  const ids = (body as { ids?: unknown } | undefined)?.ids
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw new InputError('ids', 'Send between 1 and 100 review ids.')
  return ids.map((id) => wholeNumber(id, 'ids'))
}

/** Counts changes per visitor in memory. Enough for one server; several would need a shared store. */
function limitChanges(max: number, windowMs = 10 * 60_000) {
  const seen = new Map<string, { count: number; until: number }>()
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now()
    if (seen.size > 10_000) for (const [key, value] of seen) if (value.until < now) seen.delete(key)
    const key = req.ip ?? ''
    const entry = seen.get(key)
    if (!entry || entry.until < now) seen.set(key, { count: 1, until: now + windowMs })
    else if (++entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)))
      return res.status(429).json({ error: 'Too many changes from here. Please try again in a few minutes.' })
    }
    next()
  }
}

export function createApp({ store, adminKey, site, limit = 30, proxies = 0 }: AppOptions) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', proxies)
  app.use(express.json({ limit: '20kb' }))
  const limited = limitChanges(limit)

  const adminOnly = (req: Request, res: Response, next: NextFunction) => {
    const given = Buffer.from(req.get('x-admin-key') ?? '')
    const wanted = Buffer.from(adminKey)
    if (given.length === wanted.length && timingSafeEqual(given, wanted)) return next()
    res.status(401).json({ error: 'The admin key is missing or wrong.' })
  }

  app.get('/api/health', (_req, res) => void res.json({ ok: true }))
  app.get('/api/products', async (_req, res) => void res.json(await store.listProducts()))
  app.post('/api/products', limited, adminOnly, async (req, res) => void res.status(201).json(await store.addProduct(req.body)))
  app.get('/api/products/:id', async (req, res) => void res.json(await store.getProduct(wholeNumber(req.params.id, 'id'))))
  app.get('/api/products/:id/reviews', async (req, res) => {
    const { sort, rating, page } = req.query
    res.json(
      await store.listReviews(wholeNumber(req.params.id, 'id'), {
        sort: optional<ReviewSort>(sort, ['new', 'helpful', 'high', 'low'], 'sort'),
        rating: rating ? wholeNumber(rating, 'rating') : undefined,
        page: page ? wholeNumber(page, 'page') : undefined,
      }),
    )
  })
  app.post('/api/products/:id/reviews', limited, async (req, res) => {
    const review = await store.addReview(wholeNumber(req.params.id, 'id'), req.body)
    // The writer learns that it is being checked, but not which check it met.
    res.status(201).json({ ...review, signals: [] })
  })
  app.post('/api/reviews/:id/helpful', limited, async (req, res) => void res.json(await store.markHelpful(wholeNumber(req.params.id, 'id'))))
  app.post('/api/reviews/:id/report', limited, async (req, res) => void res.json(await store.report(wholeNumber(req.params.id, 'id'))))

  app.use('/api/moderation', adminOnly)
  app.get('/api/moderation', async (req, res) => {
    const { view, search, page } = req.query
    res.json(
      await store.moderation({
        view: optional<NonNullable<ModerationQuery['view']>>(view, [...STATUSES, 'reported'], 'view'),
        search: typeof search === 'string' ? search.slice(0, 100) : undefined,
        page: page ? wholeNumber(page, 'page') : undefined,
      }),
    )
  })
  app.post('/api/moderation/status', async (req, res) => {
    const status = optional<Status>(req.body?.status, STATUSES, 'status')
    if (!status) throw new InputError('status', 'Say which status to set.')
    res.json({ changed: await store.setStatus(idList(req.body), status) })
  })
  app.post('/api/moderation/remove', async (req, res) => void res.json({ changed: await store.removeReviews(idList(req.body)) }))

  app.use('/api', (_req, res) => void res.status(404).json({ error: 'No such address.' }))
  if (site) app.use(express.static(site))

  app.use((error: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof InputError) return void res.status(400).json({ error: error.message, field: error.field })
    if (error instanceof NotFoundError) return void res.status(404).json({ error: error.message })
    if (error.status && error.status < 500) return void res.status(error.status).json({ error: 'The request could not be read.' })
    console.error(error)
    res.status(500).json({ error: 'Something went wrong on the server.' })
  })
  return app
}
