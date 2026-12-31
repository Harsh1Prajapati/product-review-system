import { useState, type FormEvent } from 'react'
import { PAGE_SIZE } from '../core/rules.ts'
import type { ModerationQuery, Status } from '../core/types.ts'
import { ago, Dialog, Field, Pager, Problem, Stars, useLoad } from './parts.tsx'
import { AdminKeyError, setAdminKey, store } from './store.ts'

type View = NonNullable<ModerationQuery['view']>
const VIEWS: [View, string, string][] = [
  ['waiting', 'Waiting', 'Nothing is waiting. New reviews that need a look will show up here.'],
  ['reported', 'Reported', 'Nobody has reported a review.'],
  ['published', 'Published', 'No published review matches.'],
  ['hidden', 'Hidden', 'No review is hidden.'],
]
const DONE: Record<Status, string> = { published: 'published', hidden: 'hidden', waiting: 'moved back to waiting' }
const many = (n: number) => `${n} review${n === 1 ? '' : 's'}`

export function Desk() {
  const [view, setView] = useState<View>('waiting')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [chosen, setChosen] = useState<number[]>([])
  const [removing, setRemoving] = useState<number[]>()
  const [message, setMessage] = useState('')
  const { data, error, loading, reload } = useLoad(() => store.moderation({ view, search, page }), `desk ${view} ${search} ${page}`)

  if (error instanceof AdminKeyError) return <KeyForm onSaved={reload} />
  if (error) return <Problem error={error} onRetry={reload} />

  const items = data?.items ?? []
  const show = (next: View) => {
    setView(next)
    setPage(1)
    setChosen([])
  }
  async function act(work: Promise<number>, done: string) {
    try {
      setMessage(`${many(await work)} ${done}.`)
    } catch (problem) {
      setMessage((problem as Error).message)
    }
    setChosen([])
    setPage(1)
    reload()
  }
  const buttons = (ids: number[], which = view) => (
    <>
      {which !== 'published' ? <button className="main" onClick={() => act(store.setStatus(ids, 'published'), DONE.published)}>{which === 'reported' ? 'Keep it' : 'Publish'}</button> : null}
      {which !== 'hidden' ? <button onClick={() => act(store.setStatus(ids, 'hidden'), DONE.hidden)}>Hide</button> : null}
      <button className="quiet" onClick={() => setRemoving(ids)}>Delete</button>
    </>
  )

  return (
    <>
      <div className="title">
        <h1>Review desk</h1>
        <input type="search" aria-label="Search reviews" placeholder="Search text, name or product" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); setChosen([]) }} />
      </div>
      <div className="tabs" role="group" aria-label="Which reviews">
        {VIEWS.map(([id, label]) => (
          <button key={id} aria-pressed={view === id} onClick={() => show(id)}>{label} <b>{data?.counts[id] ?? 0}</b></button>
        ))}
      </div>
      <div className="bulk">
        <label>
          <input type="checkbox" checked={items.length > 0 && chosen.length === items.length} disabled={!items.length} onChange={(e) => setChosen(e.target.checked ? items.map((r) => r.id) : [])} />
          {chosen.length ? `${many(chosen.length)} chosen` : 'Choose all on this page'}
        </label>
        {chosen.length ? buttons(chosen) : null}
        <p role="status">{message}</p>
      </div>

      {data && !items.length ? <p className="empty">{search ? 'No review matches this search.' : VIEWS.find(([id]) => id === view)![2]}</p> : null}
      <ul className="desk" aria-busy={loading}>
        {items.map((review) => (
          <li key={review.id}>
            <input type="checkbox" aria-label={`Choose the review by ${review.author}`} checked={chosen.includes(review.id)}
              onChange={(e) => setChosen(e.target.checked ? [...chosen, review.id] : chosen.filter((id) => id !== review.id))} />
            <div>
              <p className="about"><a href={`#/products/${review.productId}`}>{review.productName}</a> <span>{review.author}, {ago(review.createdAt)}</span></p>
              <Stars value={review.rating} />
              {review.title ? <h3>{review.title}</h3> : null}
              {review.body ? <p>{review.body}</p> : <p className="none">Rating only, no text.</p>}
              {review.signals.length || review.reports ? (
                <ul className="signals">
                  {review.reports ? <li>Reported {review.reports === 1 ? 'once' : `${review.reports} times`}</li> : null}
                  {review.signals.map((signal) => <li key={signal}>{signal}</li>)}
                </ul>
              ) : null}
            </div>
            <div className="row-actions">{buttons([review.id])}</div>
          </li>
        ))}
      </ul>
      <Pager page={page} total={data?.total ?? 0} size={PAGE_SIZE} onPage={(next) => { setPage(next); setChosen([]) }} />

      {removing ? (
        <Dialog title={`Delete ${many(removing.length)}?`} onClose={() => setRemoving(undefined)}>
          <p>This cannot be undone. To take a review off the page but keep it, hide it instead.</p>
          <div className="actions">
            <button onClick={() => setRemoving(undefined)}>Cancel</button>
            <button className="danger" onClick={() => { act(store.removeReviews(removing), 'deleted'); setRemoving(undefined) }}>Delete</button>
          </div>
        </Dialog>
      ) : null}
    </>
  )
}

function KeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState('')
  const [tried, setTried] = useState(false)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setAdminKey(key)
    setTried(true)
    onSaved()
  }
  return (
    <form className="key-form" onSubmit={submit}>
      <h1>Review desk</h1>
      <Field label="Admin key" name="key" error={tried ? 'That key is not right.' : undefined}>
        <input type="password" autoComplete="off" value={key} onChange={(e) => { setKey(e.target.value); setTried(false) }} />
      </Field>
      <p>The server prints the key when it starts, unless ADMIN_KEY is set.</p>
      <button className="main">Open the desk</button>
    </form>
  )
}
