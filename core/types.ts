export type Status = 'published' | 'waiting' | 'hidden'
export const STATUSES: readonly Status[] = ['waiting', 'published', 'hidden']

export interface NewProduct {
  name: string
  category: string
}

export interface NewReview {
  author: string
  rating: number
  title: string
  body: string
}

export interface Review extends NewReview {
  id: number
  productId: number
  status: Status
  helpful: number
  reports: number
  /** Why a person should look at this review. Empty when nothing stood out. */
  signals: string[]
  createdAt: string
}

export interface Product extends NewProduct {
  id: number
  /** Published reviews only. */
  count: number
  average: number | null
  /** How many reviews gave 1, 2, 3, 4 and 5 stars, in that order. */
  spread: [number, number, number, number, number]
}

export interface Mention {
  topic: string
  count: number
  average: number
}

export type ProductDetail = Product & { mentions: Mention[] }
export type ReviewSort = 'new' | 'helpful' | 'high' | 'low'

export interface Page<T> {
  items: T[]
  total: number
}

export type ReviewWithProduct = Review & { productName: string }
export type ModerationPage = Page<ReviewWithProduct> & { counts: Record<Status | 'reported', number> }

export interface ReviewQuery {
  sort?: ReviewSort
  rating?: number
  page?: number
}

export interface ModerationQuery {
  view?: Status | 'reported'
  search?: string
  page?: number
}

/**
 * Everything the app can do. There are two versions: SQLite on the server,
 * and one that lives in the browser for the demo. Both must pass the same
 * tests (tests/store.test.ts).
 */
export interface Store {
  listProducts(): Promise<Product[]>
  addProduct(input: NewProduct): Promise<Product>
  getProduct(id: number): Promise<ProductDetail>
  listReviews(productId: number, query?: ReviewQuery): Promise<Page<Review>>
  addReview(productId: number, input: NewReview): Promise<Review>
  markHelpful(reviewId: number): Promise<Review>
  report(reviewId: number): Promise<Review>
  moderation(query?: ModerationQuery): Promise<ModerationPage>
  setStatus(reviewIds: number[], status: Status): Promise<number>
  removeReviews(reviewIds: number[]): Promise<number>
}
