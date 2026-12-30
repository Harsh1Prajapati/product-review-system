const path = require('path');
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');

const STATUSES = ['Visible', 'Hidden', 'Reported'];
const FIELDS = ['product_id', 'user_id', 'username', 'rating', 'review_text', 'status'];

const TABLE = `CREATE TABLE IF NOT EXISTS Product_Review (
    review_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review_text TEXT CHECK(length(review_text) <= 1000),
    review_date DATE DEFAULT (date('now')),
    status TEXT DEFAULT 'Visible' CHECK (status IN ('Visible', 'Hidden', 'Reported')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`;

const RULES = {
    product_id: (v) => (Number.isInteger(v) && v > 0 ? null : 'product_id must be a positive whole number.'),
    user_id: (v) => (Number.isInteger(v) && v > 0 ? null : 'user_id must be a positive whole number.'),
    username: (v) => (typeof v === 'string' && v.trim() ? null : 'username is required.'),
    rating: (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? null : 'rating must be a whole number from 1 to 5.'),
    review_text: (v) =>
        v === null || (typeof v === 'string' && v.length <= 1000) ? null : 'review_text can have up to 1000 characters.',
    status: (v) => (STATUSES.includes(v) ? null : `status must be one of: ${STATUSES.join(', ')}.`),
};

function firstError(review) {
    for (const [field, value] of Object.entries(review)) {
        const error = RULES[field](value);
        if (error) return error;
    }
    return null;
}

function createApp(file) {
    const db = new sqlite3.Database(file);
    db.run(TABLE);

    const app = express();
    app.use(cors());
    app.use(express.json());

    app.get('/api/reviews', (req, res, next) => {
        db.all('SELECT * FROM Product_Review ORDER BY created_at DESC, review_id DESC', (err, rows) =>
            err ? next(err) : res.json(rows)
        );
    });

    app.post('/api/reviews', (req, res, next) => {
        const { product_id, user_id, username, rating, review_text = null, status = 'Visible' } = req.body ?? {};
        const review = { product_id, user_id, username, rating, review_text, status };
        const error = firstError(review);
        if (error) return res.status(400).json({ error });

        const sql = `INSERT INTO Product_Review (${FIELDS.join(', ')}) VALUES (?, ?, ?, ?, ?, ?)`;
        db.run(sql, FIELDS.map((f) => review[f]), function (err) {
            if (err) return next(err);
            res.status(201).json({ message: 'Review created successfully', review_id: this.lastID });
        });
    });

    // Only the fields that are sent are changed.
    app.put('/api/reviews/:review_id', (req, res, next) => {
        const body = req.body ?? {};
        const changed = FIELDS.filter((f) => body[f] !== undefined);
        if (!changed.length) return res.status(400).json({ error: 'No valid fields provided.' });
        const error = firstError(Object.fromEntries(changed.map((f) => [f, body[f]])));
        if (error) return res.status(400).json({ error });

        const sql = `UPDATE Product_Review SET ${changed.map((f) => `${f} = ?`).join(', ')},
            updated_at = CURRENT_TIMESTAMP WHERE review_id = ?`;
        db.run(sql, [...changed.map((f) => body[f]), req.params.review_id], function (err) {
            if (err) return next(err);
            if (!this.changes) return res.status(404).json({ error: 'Review not found.' });
            res.json({ message: 'Review updated successfully' });
        });
    });

    app.delete('/api/reviews/:review_id', (req, res, next) => {
        db.run('DELETE FROM Product_Review WHERE review_id = ?', [req.params.review_id], function (err) {
            if (err) return next(err);
            if (!this.changes) return res.status(404).json({ error: 'Review not found.' });
            res.json({ message: 'Review deleted successfully' });
        });
    });

    app.use((err, req, res, next) => {
        if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request is not valid JSON.' });
        console.error(err);
        res.status(500).json({ error: 'Something went wrong on the server.' });
    });

    return app;
}

if (require.main === module) {
    const port = process.env.PORT || 5000;
    createApp(path.join(__dirname, 'database.sqlite')).listen(port, () => {
        console.log(`API running on http://localhost:${port}/api/reviews`);
    });
}

module.exports = { createApp };
