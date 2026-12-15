import type { ProductTile } from './product.js';

export type ReviewStatus = 'published' | 'hidden' | 'pending';

export interface Review {
  id: string;
  tenant_id: string;
  order_id?: string | null;
  product_id: string | null;
  customer_id?: string | null;
  author_name: string;
  rating: number;
  title: string;
  comment: string;
  helpful_count: number;
  helpful_yes: number;
  helpful_no: number;
  is_verified_purchase: boolean;
  status: ReviewStatus;
  created_at: string;
  updated_at?: string;
  product_name?: string | null;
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
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ReviewInviteItem {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  alreadyReviewed: boolean;
}

export interface ReviewInviteResponse {
  order: {
    id: string;
    orderNumber: string;
    customerName: string;
    createdAt: string;
  };
  tenant: {
    slug: string;
    name: string;
    logoUrl?: string | null;
  };
  items: ReviewInviteItem[];
  storeAlreadyReviewed: boolean;
}

export interface ProductRecommendations {
  youMayAlsoLike: ProductTile[];
  boughtTogether: ProductTile[];
}
