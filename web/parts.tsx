import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Product } from '../core/types.ts'

/** Loads something, keeps the old answer on screen while a new one is on its way. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: Error; key?: string }>({})
  const [round, setRound] = useState(0)
  const latest = useRef(load)
  useEffect(() => {
    latest.current = load
  })
  useEffect(() => {
    let current = true
    latest.current().then(
      (data) => current && setState({ data, key }),
      (error: Error) => current && setState({ error, key }),
    )
    return () => {
      current = false
    }
  }, [key, round])
  const reload = useCallback(() => setRound((n) => n + 1), [])
  return { ...state, loading: state.key !== key, reload }
}

export function Problem({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <p>{error.message}</p>
      {onRetry ? <button onClick={onRetry}>Try again</button> : null}
    </div>
  )
}

const STAR = 'm12 2.500 2.900 6.200 6.800.8-5 4.700 1.300 6.700-6-3.300-6 3.300 1.300-6.700-5-4.700 6.800-.8z'

export function Stars({ value }: { value: number }) {
  return (
    <span className="stars" role="img" aria-label={`${value.toFixed(value % 1 ? 1 : 0)} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24" aria-hidden="true">
          <path className="off" d={STAR} />
          <path className="on" d={STAR} style={{ clipPath: `inset(0 ${100 - Math.max(0, Math.min(1, value - i)) * 100}% 0 0)` }} />
        </svg>
      ))}
    </span>
  )
}

export function StarInput({ value, onChange, invalid }: { value: number; onChange: (value: number) => void; invalid: boolean }) {
  const names = ['Poor', 'Below average', 'Okay', 'Good', 'Excellent']
  return (
    <fieldset className="star-input" aria-describedby={invalid ? 'rating-error' : undefined}>
      <legend>Rating</legend>
      <div>
        {[5, 4, 3, 2, 1].map((n) => (
          <label key={n} title={names[n - 1]}>
            <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} />
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
            <span className="sr">{n} stars, {names[n - 1]}</span>
          </label>
        ))}
      </div>
      <output>{value ? names[value - 1] : 'Pick 1 to 5'}</output>
    </fieldset>
  )
}

/** The yellow label on the edge of a shop shelf, with the rating where the price would be. */
export function ShelfLabel({ product, large }: { product: Pick<Product, 'average' | 'count'>; large?: boolean }) {
  const [whole, part] = (product.average ?? 0).toFixed(1).split('.')
  return (
    <div className={`label ${large ? 'large' : ''} ${product.average === null ? 'blank' : ''}`}>
      {product.average === null ? (
        <p>No reviews yet</p>
      ) : (
        <>
          <p className="number" aria-label={`${whole}.${part} out of 5`}>{whole}<sup>.{part}</sup></p>
          <p className="of">of 5<br />{product.count} review{product.count === 1 ? '' : 's'}</p>
        </>
      )}
    </div>
  )
}

export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (page: number) => void }) {
  const pages = Math.ceil(total / size)
  if (pages < 2) return null
  return (
    <nav className="pager" aria-label="Pages">
      <button disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button disabled={page === pages} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  )
}

/** A native dialog: it holds the focus, and Escape closes it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="dialog-title" onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div>
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
    </dialog>
  )
}

export function Field({ label, name, error, hint, children }: { label: string; name: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}{hint ? <small> {hint}</small> : null}</span>
      {children}
      {error ? <em id={`${name}-error`} role="alert">{error}</em> : null}
    </label>
  )
}

export function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days < 1) return 'today'
  if (days < 45) return days === 1 ? 'yesterday' : `${days} days ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
