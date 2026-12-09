import type { ProductTile } from './product.js';

export interface Review {
  id: string;
  tenant_id: string;
  product_id: string | null;
  author_name: string;
  rating: number;
  title: string;
  comment: string;
  helpful_yes: number;
  helpful_no: number;
  created_at: string;
}

export interface RatingDistributionItem {
  rating: number;
  count: number;
  percentage: number;
}

export interface ReviewSummary {
  averageRating: number;
  totalReviews: number;
  distribution: RatingDistributionItem[];
}

export interface ReviewsResponse {
  summary: ReviewSummary;
  reviews: Review[];
}

export interface ProductRecommendations {
  youMayAlsoLike: ProductTile[];
  boughtTogether: ProductTile[];
}
