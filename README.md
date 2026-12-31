# Product Review System

Product reviews from the first star to the moderation desk: buyers read and write reviews, suspicious ones are held
back, and a person decides what to show.

**Demo:** https://harsh1prajapati.github.io/product-review-system/ (made-up products and reviews, saved only in your browser)

![Product list with each average rating on a yellow shelf label](screenshot.png)

## What it does

**For buyers**
- Product list with search, categories and a fair "best rated" order
- Rating breakdown, with a click to see only the 2-star reviews
- What reviews mention (battery, size, price and so on) and the average rating of those reviews
- Write a review, mark one as helpful, or report it

**For the shop**
- A review desk with waiting, reported, published and hidden reviews, search, and actions on many at once
- New reviews are held back when they have a link or contact details, are mostly capitals, copy another review, repeat a
  name, or when the words do not match the stars. The desk shows the reason.
- A published review goes back to the desk after three reports

## Run it

You need Node.js 24 or newer. The database is a file made on the first start; there is nothing else to install.

```bash
git clone https://github.com/Harsh1Prajapati/product-review-system.git
cd product-review-system
npm install
npm run build
npm run start:sample
```

Open http://localhost:5000. The admin key for the review desk is printed in the terminal.
Use `npm start` to begin with no products.

| Setting | Use | Without it |
|---|---|---|
| `ADMIN_KEY` | Opens the review desk and lets you add products | A new key on every start |
| `PORT` | Port of the server | 5000 |
| `DATABASE_FILE` | Where the data is kept | `reviews.sqlite` |
| `PROXIES` | Number of proxies in front of the server | 0 |

While working on the pages, run `npm start` and `npm run dev` side by side. `npm run demo` needs no server.

## How it is built

React 19 and TypeScript, Express 5, and the SQLite that comes with Node.js.

| Folder | What it holds |
|---|---|
| `core/` | Rules and types, used by the server and the browser |
| `server/` | The API and the SQLite store |
| `web/` | The pages |
| `tests/` | `npm test` |

The app talks to a `Store` with ten functions. One version keeps the data in SQLite, the other in the browser for the
demo. The same tests run against both, so the demo cannot drift away from the real thing.

**Best rated** is not the plain average, which would put one 5-star review above two hundred that average 4.7. Every
product starts with the weight of five reviews at the average of the whole shop, and has to earn its place.

**Suspicious reviews** are found with fixed rules in `core/rules.ts`, not with a trained model. They only decide who
looks first; nothing is deleted without a person.

### API

| Method | Address | Use |
|---|---|---|
| GET | `/api/products` | All products with their ratings |
| GET | `/api/products/:id` | One product and what its reviews mention |
| GET | `/api/products/:id/reviews?sort=new&rating=5&page=1` | Its published reviews |
| POST | `/api/products/:id/reviews` | Add a review: `author`, `rating`, `title`, `body` |
| POST | `/api/reviews/:id/helpful`, `/api/reviews/:id/report` | Vote or report |
| POST | `/api/products` | Add a product (key) |
| GET | `/api/moderation?view=waiting&search=` | The desk (key) |
| POST | `/api/moderation/status`, `/api/moderation/remove` | Publish, hide or delete several (key) |

Send the key in the `x-admin-key` header. One visitor can send 30 changes in ten minutes.

There are no buyer accounts, so the app cannot tell whether someone bought the product.
