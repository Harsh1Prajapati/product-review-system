import type { Data } from './memoryStore.ts'
import { findSignals, firstStatus } from './rules.ts'
import type { Review } from './types.ts'

/** Made-up products and reviews, so there is something to look at. */
const PRODUCTS = [
  ['Nimbus over-ear headphones', 'Audio'],
  ['Trailhead 28-litre backpack', 'Bags'],
  ['Copperline electric kettle', 'Kitchen'],
  ['Lumen desk lamp', 'Home'],
  ['Stride running shoes', 'Sports'],
  ['Fernway lunch box', 'Kitchen'],
] as const

/** product number, author, rating, headline, text, days ago, helpful votes, reports */
type Row = [number, string, number, string, string, number, number?, number?]
const REVIEWS: Row[] = [
  [1, 'Asha', 5, 'Quiet train rides at last', 'The noise from the tracks is gone. Battery lasts me the whole week.', 2, 14],
  [1, 'Rohan', 4, 'Great sound, tight at first', 'Sound is rich with enough bass. The ear cushions needed a week to feel soft.', 5, 9],
  [1, 'Meera', 5, '', 'Charging takes under an hour and the battery really does last.', 9, 4],
  [1, 'Kabir', 2, 'Mic lets it down', 'People on calls say my voice is far away. Fine for music, but the mic is weak.', 12, 11],
  [1, 'Zoya', 4, 'Worth the price', 'Good value for the sound you get. I wish the box had a hard case.', 16, 3],
  [1, 'Dev', 3, 'Okay', 'Sound is nice. Too warm on long summer walks.', 24, 2],
  [1, 'Ishaan', 5, '', 'Comfortable with glasses, which is rare.', 31, 6],
  [2, 'Nikhil', 5, 'My weekend bag', 'Roomy without looking big. The straps stay comfortable even when it is full.', 3, 8],
  [2, 'Sana', 4, 'Good zip, good straps', 'Every zip feels solid. A side pocket for the bottle would be nice.', 8, 5],
  [2, 'Arjun', 2, 'Stitching came loose', 'The stitching near one strap opened in the second month.', 14, 12],
  [2, 'Priya', 5, '', 'Fits a laptop, a jacket and lunch. Very light.', 19, 2],
  [2, 'Farhan', 4, 'Survived the monsoon', 'Things inside stayed dry in ordinary rain.', 27, 7],
  [3, 'Lata', 5, 'Boils in three minutes', 'Quick, quiet and easy to clean. The handle stays cool.', 1, 5],
  [3, 'Vivek', 3, 'Short cord', 'Works well, but the cord is too short for my counter.', 7, 6],
  [3, 'Tara', 4, '', 'Good build. Water marks need cleaning every week.', 15, 1],
  [3, 'Omkar', 1, 'Leaks', 'Leaks from the base when it is full. Delivery was quick, that is all.', 20, 9],
  [4, 'Neha', 5, 'Kind to the eyes', 'Warm light in the evening and white light for work. Takes little space.', 4, 6],
  [4, 'Aditya', 4, 'Solid base', 'The base is heavy, so it never tips. The switch is a bit stiff.', 11, 2],
  [4, 'Ritu', 5, '', 'Small, bright and simple.', 22, 1],
  [5, 'Sameer', 4, 'Soft landings', 'Soft under the heel. They run small, so go one size up.', 2, 10],
  [5, 'Kavya', 5, 'Ten kilometres, no blisters', 'The size chart is right if you measure your foot first.', 6, 7],
  [5, 'Yash', 2, 'Sole wore out', 'The sole was flat after four months of daily runs. Expensive for that.', 13, 8],
  [5, 'Anika', 4, '', 'Good price in the sale. They wash well too.', 18, 1],
  [5, 'Harish', 5, 'Light', 'So light that I forget them.', 29, 2],
  [6, 'Pooja', 5, 'No leaks', 'Dal stays where it should. Goes in the dishwasher.', 3, 9],
  [6, 'Imran', 4, 'Right size', 'Compact, but fits a full lunch. The box cleans easily.', 10, 3],
  // These wait for a person, each for a different reason.
  [1, 'BestDeals', 5, 'CHEAPER HERE', 'Get it for half price at www.example.com today', 1],
  [2, 'Gaurav', 5, '', 'Terrible zip, broke in a week. Waste of money.', 1],
  [3, 'Lata', 5, 'Still quick', 'Second month now and it still boils quickly.', 0],
  [5, 'Nisha', 4, 'WHAT A SHOE', 'BEST SHOES I HAVE EVER WORN IN MY LIFE', 2],
  [6, 'Pooja R', 5, '', 'Dal stays where it should. Goes in the dishwasher.', 0],
  [4, 'Manav', 1, 'Wrong item sent', 'I ordered this lamp and got a phone cover. Not a review of the lamp.', 5, 0, 2],
]

export function sampleData(now = Date.now()): Data {
  const reviews: Review[] = []
  // Oldest first, the way they would have come in.
  for (const [productId, author, rating, title, body, daysAgo, helpful = 0, reports = 0] of [...REVIEWS].sort((a, b) => b[5] - a[5])) {
    const signals = findSignals({ author, rating, title, body }, reviews.filter((r) => r.productId === productId))
    reviews.push({
      id: reviews.length + 1, productId, author, rating, title, body, signals, helpful, reports,
      status: firstStatus(signals), createdAt: new Date(now - daysAgo * 86_400_000 - reviews.length * 60_000).toISOString(),
    })
  }
  return { products: PRODUCTS.map(([name, category], i) => ({ id: i + 1, name, category })), reviews }
}
