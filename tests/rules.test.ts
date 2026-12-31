import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bestFirst, findMentions, findSignals, summarise } from '../core/rules.ts'
import { sampleData } from '../core/sample.ts'

const check = (body: string, rating = 5, others: { author: string; body: string }[] = []) => findSignals({ author: 'Asha', rating, title: '', body }, others)

test('ordinary reviews raise no signal', () => {
  for (const body of ['', 'Good. Works.', 'Not bad, not broken after a year.', 'I love it. The old one broke.', 'USB-C port', 'Used 3 times in 2025'])
    assert.deepEqual(check(body), [], body)
})

test('each signal is found', () => {
  assert.deepEqual(check('see https://x.example/1'), ['Has a link'])
  assert.deepEqual(check('call 98765 43210 now'), ['Has contact details'])
  assert.deepEqual(check('BEST PRODUCT EVER MADE'), ['Mostly capital letters'])
  assert.deepEqual(check('Terrible. Broke in a day.'), ['Reads as negative, but gives 5 stars'])
  assert.deepEqual(check('Excellent, I love it', 1), ['Reads as positive, but gives 1 star'])
  assert.deepEqual(check('Dal stays where it should!', 5, [{ author: 'B', body: 'dal stays where it should' }]), ['Same text as another review'])
  assert.deepEqual(check('Again', 5, [{ author: ' ASHA', body: '' }]), ['This name has already reviewed the product'])
})

test('one perfect review does not beat many good ones', () => {
  const product = (id: number, ratings: number[]) => ({ id, name: `${id}`, category: '', ...summarise(ratings) })
  const order = bestFirst([product(1, [5]), product(2, Array(40).fill(5).concat([4, 4])), product(3, [1, 2]), product(4, [])])
  assert.deepEqual(order.map((p) => p.id), [2, 1, 3, 4])
})

test('topics need two reviews and show their average', () => {
  const reviews = [
    { title: 'Battery', body: '', rating: 5 },
    { title: '', body: 'It charges fast', rating: 2 },
    { title: '', body: 'sound', rating: 1 },
  ]
  assert.deepEqual(findMentions(reviews), [{ topic: 'Battery', count: 2, average: 3.5 }])
})

test('the sample shows every kind of signal', () => {
  const found = new Set(sampleData().reviews.flatMap((r) => r.signals.map((s) => s.replace(/, but.*/, ''))))
  assert.equal(found.size, 5)
})
