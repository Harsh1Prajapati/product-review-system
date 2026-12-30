const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createApp } = require('./server');

let server;
let url;
before(async () => {
    server = createApp(':memory:').listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    url = `http://localhost:${server.address().port}/api/reviews`;
});
after(() => server.close());

const send = (method, path, body) =>
    fetch(url + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const review = { product_id: 1, user_id: 7, username: 'Asha', rating: 4, review_text: 'Good' };

test('add, edit and delete a review', async () => {
    const created = await send('POST', '', review);
    assert.equal(created.status, 201);
    const { review_id } = await created.json();

    assert.equal((await send('PUT', `/${review_id}`, { rating: 5, status: 'Hidden' })).status, 200);
    const [saved] = await (await fetch(url)).json();
    assert.deepEqual([saved.username, saved.rating, saved.status], ['Asha', 5, 'Hidden']);

    assert.equal((await send('DELETE', `/${review_id}`)).status, 200);
    assert.deepEqual(await (await fetch(url)).json(), []);
});

test('wrong input is refused', async () => {
    assert.equal((await send('POST', '', { ...review, rating: 6 })).status, 400);
    assert.equal((await send('POST', '', { ...review, username: ' ' })).status, 400);
    assert.equal((await send('PUT', '/1', { status: 'Unknown' })).status, 400);
    assert.equal((await send('PUT', '/999', { rating: 3 })).status, 404);
    assert.equal((await send('DELETE', '/999')).status, 404);
});
