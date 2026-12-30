# Product Review System

A full-stack app to manage product reviews: a React dashboard and a REST API with a SQLite database.

## Features

- Add, edit and delete reviews, with a confirmation before deleting
- Click the stars to rate from 1 to 5
- See the average rating of all reviews
- Mark a review as Visible, Hidden or Reported
- Input is checked in the form and again in the API

## Built with

- **Frontend:** React, Axios, React Toastify, React Icons
- **Backend:** Node.js, Express, SQLite

## Run it

You need Node.js 20 or newer. The database file is created on the first start.

```bash
git clone https://github.com/Harsh1Prajapati/product-review-system.git
cd product-review-system/backend
npm install
npm start
```

In a second terminal:

```bash
cd product-review-system/frontend
npm install
npm start
```

Open http://localhost:3000. If the API runs somewhere else, set `REACT_APP_API_URL` before starting the frontend.

## API

| Method | Address | Use |
|---|---|---|
| GET | `/api/reviews` | List all reviews, newest first |
| POST | `/api/reviews` | Add a review |
| PUT | `/api/reviews/:review_id` | Change some fields of a review |
| DELETE | `/api/reviews/:review_id` | Delete a review |

```json
{ "product_id": 1, "user_id": 101, "username": "Asha", "rating": 4, "review_text": "Good product", "status": "Visible" }
```

Run the API tests with `npm test` in `backend/`.

There is no login, so use it on your own computer or put it behind one.
