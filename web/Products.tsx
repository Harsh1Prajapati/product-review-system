import { useMemo, useState, type FormEvent } from 'react'
import { bestFirst, InputError } from '../core/rules.ts'
import type { Product } from '../core/types.ts'
import { Dialog, Field, Problem, ShelfLabel, useLoad } from './parts.tsx'
import { AdminKeyError, store } from './store.ts'

type Sort = 'best' | 'most' | 'name'
const sorted = (products: Product[], sort: Sort) =>
  sort === 'best'
    ? bestFirst(products)
    : [...products].sort((a, b) => (sort === 'most' ? b.count - a.count : a.name.localeCompare(b.name)))

export function Products() {
  const { data: products, error, reload } = useLoad(() => store.listProducts(), 'products')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState<Sort>('best')
  const [adding, setAdding] = useState(false)

  const categories = useMemo(() => [...new Set(products?.map((p) => p.category))].sort(), [products])
  const shown = sorted(products ?? [], sort).filter(
    (p) => (!category || p.category === category) && p.name.toLowerCase().includes(search.trim().toLowerCase()),
  )

  if (error) return <Problem error={error} onRetry={reload} />
  return (
    <>
      <div className="title">
        <h1>What buyers think</h1>
        <button onClick={() => setAdding(true)}>Add a product</button>
      </div>
      <div className="filters">
        <input type="search" aria-label="Search products" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="best">Best rated first</option>
          <option value="most">Most reviews first</option>
          <option value="name">A to Z</option>
        </select>
      </div>

      {products && !shown.length ? (
        <p className="empty">{products.length ? 'No product matches. Try fewer letters or another category.' : 'No products yet. Add the first one.'}</p>
      ) : (
        <ul className="shelf">
          {shown.map((product) => (
            <li key={product.id}>
              <a href={`#/products/${product.id}`}>
                <span className="category">{product.category}</span>
                <h2>{product.name}</h2>
                <Spread spread={product.spread} />
                <ShelfLabel product={product} />
              </a>
            </li>
          ))}
        </ul>
      )}
      {adding ? <AddProduct onClose={() => setAdding(false)} onAdded={reload} categories={categories} /> : null}
    </>
  )
}

/** Small picture of the spread; the product page has the same numbers as text. */
function Spread({ spread }: { spread: Product['spread'] }) {
  const most = Math.max(...spread, 1)
  return (
    <span className="mini-spread" aria-hidden="true">
      {spread.map((n, i) => <i key={i} style={{ height: `${n ? 15 + (n / most) * 85 : 4}%` }} />)}
    </span>
  )
}

function AddProduct({ onClose, onAdded, categories }: { onClose: () => void; onAdded: () => void; categories: string[] }) {
  const [input, setInput] = useState({ name: '', category: '' })
  const [error, setError] = useState<Error>()
  const at = (field: string) => (error instanceof InputError && error.field === field ? error.message : undefined)

  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      await store.addProduct(input)
      onAdded()
      onClose()
    } catch (problem) {
      setError(problem as Error)
    }
  }
  return (
    <Dialog title="Add a product" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <Field label="Product name" name="name" error={at('name')}>
          <input value={input.name} onChange={(e) => setInput({ ...input, name: e.target.value })} />
        </Field>
        <Field label="Category" name="category" error={at('category')}>
          <input list="categories" value={input.category} onChange={(e) => setInput({ ...input, category: e.target.value })} />
          <datalist id="categories">{categories.map((name) => <option key={name} value={name} />)}</datalist>
        </Field>
        {error instanceof AdminKeyError ? <p className="error" role="alert">Open the review desk and enter the admin key first.</p>
          : error && !(error instanceof InputError) ? <p className="error" role="alert">{error.message}</p> : null}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="main">Add product</button>
        </div>
      </form>
    </Dialog>
  )
}
