import { StrictMode, useEffect, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Desk } from './Desk.tsx'
import { ProductPage } from './ProductPage.tsx'
import { Products } from './Products.tsx'
import { isDemo, resetDemo } from './store.ts'
import './style.css'

const watch = (listener: () => void) => {
  addEventListener('hashchange', listener)
  return () => removeEventListener('hashchange', listener)
}

function App() {
  const path = useSyncExternalStore(watch, () => location.hash.slice(1) || '/')
  const product = /^\/products\/(\d+)$/.exec(path)
  const desk = path === '/desk'
  // In braces: new browsers return a promise here, and React would take it for a clean-up function.
  useEffect(() => {
    scrollTo(0, 0)
  }, [path])

  return (
    <>
      <header>
        <a className="brand" href="#/">Product Review System</a>
        <nav>
          <a href="#/" aria-current={desk ? undefined : 'page'}>Products</a>
          <a href="#/desk" aria-current={desk ? 'page' : undefined}>Review desk</a>
        </nav>
      </header>
      {isDemo ? (
        <p className="demo">Demo with made-up products and reviews. Your changes stay in this browser. <button onClick={resetDemo}>Start again</button></p>
      ) : null}
      <main>{desk ? <Desk /> : product ? <ProductPage key={path} id={Number(product[1])} /> : <Products />}</main>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
