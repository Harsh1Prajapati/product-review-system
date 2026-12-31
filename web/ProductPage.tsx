import { useState, type FormEvent } from 'react'
import { InputError, MAX, PAGE_SIZE } from '../core/rules.ts'
import type { Review, ReviewSort } from '../core/types.ts'
import { ago, Field, Pager, Problem, ShelfLabel, StarInput, Stars, useLoad } from './parts.tsx'
import { store, votes } from './store.ts'

export function ProductPage({ id }: { id: number }) {
  const [sort, setSort] = useState<ReviewSort>('new')
  const [rating, setRating] = useState<number>()
  const [page, setPage] = useState(1)
  const product = useLoad(() => store.getProduct(id), `product ${id}`)
  const reviews = useLoad(() => store.listReviews(id, { sort, rating, page }), `reviews ${id} ${sort} ${rating} ${page}`)

  if (product.error) return <Problem error={product.error} onRetry={product.reload} />
  if (!product.data) return <p className="empty">Loading</p>
  const { name, category, count, spread, mentions } = product.data
  const pick = (stars?: number) => {
    setRating(stars)
    setPage(1)
  }
  const reload = () => {
    product.reload()
    reviews.reload()
  }

  return (
    <>
      <a className="back" href="#/">All products</a>
      <div className="product-head">
        <div>
          <span className="category">{category}</span>
          <h1>{name}</h1>
          <a className="button main" href="#write" onClick={(e) => { e.preventDefault(); document.getElementById('write')?.scrollIntoView({ behavior: 'smooth' }) }}>Write a review</a>
        </div>
        <ShelfLabel product={product.data} large />
      </div>

      <div className="columns">
        <aside>
          <h2>Ratings</h2>
          <ul className="spread">
            {[5, 4, 3, 2, 1].map((stars) => {
              const n = spread[stars - 1]
              return (
                <li key={stars}>
                  <button aria-pressed={rating === stars} disabled={!n} onClick={() => pick(rating === stars ? undefined : stars)} aria-label={`${stars} stars: ${n} reviews. Show only these.`}>
                    <span>{stars}</span>
                    <i><b style={{ width: `${count ? (n / count) * 100 : 0}%` }} /></i>
                    <span>{n}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {mentions.length ? (
            <>
              <h2>What they mention</h2>
              <table className="mentions">
                <thead><tr><th>Topic</th><th>Reviews</th><th>Average rating</th></tr></thead>
                <tbody>
                  {mentions.map((m) => <tr key={m.topic}><th scope="row">{m.topic}</th><td>{m.count}</td><td>{m.average.toFixed(1)}</td></tr>)}
                </tbody>
              </table>
            </>
          ) : null}
        </aside>

        <section aria-label="Reviews" aria-busy={reviews.loading}>
          <div className="section-head">
            <h2>{rating ? `${rating}-star reviews` : 'Reviews'}</h2>
            {rating ? <button onClick={() => pick()}>Show all</button> : null}
            <select aria-label="Order" value={sort} onChange={(e) => { setSort(e.target.value as ReviewSort); setPage(1) }}>
              <option value="new">Newest first</option>
              <option value="helpful">Most helpful first</option>
              <option value="high">Highest rating first</option>
              <option value="low">Lowest rating first</option>
            </select>
          </div>
          {reviews.error ? <Problem error={reviews.error} onRetry={reviews.reload} /> : null}
          {reviews.data?.total === 0 ? <p className="empty">No reviews here yet. Yours could be the first.</p> : null}
          <ul className="reviews">
            {reviews.data?.items.map((review) => <ReviewItem key={review.id} review={review} onChange={reload} />)}
          </ul>
          <Pager page={page} total={reviews.data?.total ?? 0} size={PAGE_SIZE} onPage={setPage} />
          <WriteReview key={id} productId={id} onSent={reload} />
        </section>
      </div>
    </>
  )
}

function ReviewItem({ review, onChange }: { review: Review; onChange: () => void }) {
  const [message, setMessage] = useState('')
  const vote = async (kind: 'helpful' | 'report') => {
    try {
      const { status } = await (kind === 'helpful' ? store.markHelpful(review.id) : store.report(review.id))
      votes.add(kind, review.id)
      setMessage(kind === 'helpful' ? 'Thanks.' : 'Reported. A person will look at it.')
      if (kind === 'helpful' || status !== 'published') onChange()
    } catch (error) {
      setMessage((error as Error).message)
    }
  }
  return (
    <li>
      <Stars value={review.rating} />
      {review.title ? <h3>{review.title}</h3> : null}
      {review.body ? <p>{review.body}</p> : null}
      <footer>
        <span><strong>{review.author}</strong>, {ago(review.createdAt)}</span>
        <span className="votes">
          <button disabled={votes.has('helpful', review.id)} onClick={() => vote('helpful')}>Helpful ({review.helpful})</button>
          <button className="quiet" disabled={votes.has('report', review.id)} onClick={() => vote('report')}>Report</button>
        </span>
      </footer>
      <p className="note" role="status">{message}</p>
    </li>
  )
}

const EMPTY = { author: '', rating: 0, title: '', body: '' }

function WriteReview({ productId, onSent }: { productId: number; onSent: () => void }) {
  const [input, setInput] = useState(EMPTY)
  const [error, setError] = useState<Error>()
  const [sent, setSent] = useState<Review>()
  const at = (field: string) => (error instanceof InputError && error.field === field ? error.message : undefined)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSent(undefined)
    setError(undefined)
    try {
      setSent(await store.addReview(productId, input))
      setInput(EMPTY)
      onSent()
    } catch (problem) {
      setError(problem as Error)
    }
  }
  return (
    <form id="write" className="write" onSubmit={submit} noValidate>
      <h2>Write a review</h2>
      <StarInput value={input.rating} onChange={(rating) => setInput({ ...input, rating })} invalid={Boolean(at('rating'))} />
      {at('rating') ? <em id="rating-error" role="alert">{at('rating')}</em> : null}
      <div className="two">
        <Field label="Your name" name="author" error={at('author')}>
          <input autoComplete="nickname" maxLength={MAX.author} value={input.author} onChange={(e) => setInput({ ...input, author: e.target.value })} />
        </Field>
        <Field label="Headline" hint="optional" name="title" error={at('title')}>
          <input maxLength={MAX.title} value={input.title} onChange={(e) => setInput({ ...input, title: e.target.value })} />
        </Field>
      </div>
      <Field label="Review" hint={`optional, ${MAX.body - input.body.length} characters left`} name="body" error={at('body')}>
        <textarea rows={4} maxLength={MAX.body} value={input.body} onChange={(e) => setInput({ ...input, body: e.target.value })} />
      </Field>
      {error && !(error instanceof InputError) ? <p className="error" role="alert">{error.message}</p> : null}
      <button className="main">Send review</button>
      <p role="status" className="sent">
        {sent ? (sent.status === 'published' ? 'Thank you. Your review is on the page.' : 'Thank you. A person will check your review before it is shown.') : ''}
      </p>
    </form>
  )
}
