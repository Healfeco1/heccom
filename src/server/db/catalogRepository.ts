import { AppError } from '../middlewares/errorHandler.js';
import type {
  CatalogCategory,
  CatalogInventory,
  CatalogMedia,
  CatalogPrice,
  CatalogProduct,
  CatalogSnapshot,
} from './catalogTypes.js';
import { isMockDataMode } from './runtimeMode.js';
import { getSeedTenantById } from './seedData.js';
import { getSupabaseAdminClient } from './supabaseClient.js';

export interface CatalogRepository {
  getCatalog(tenantId: string): Promise<CatalogSnapshot>;
}

// ---------------------------------------------------------------------------
// Mock (seed en memoria)
// ---------------------------------------------------------------------------
class MockCatalogRepository implements CatalogRepository {
  async getCatalog(tenantId: string): Promise<CatalogSnapshot> {
    const seed = getSeedTenantById(tenantId);
    if (!seed) {
      throw new AppError(404, 'CATALOG_NOT_FOUND', 'No existe catálogo de prueba para este tenant');
    }
    return seed.catalog;
  }
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------
const CATALOG_CACHE_TTL_MS = 60_000;
const PAGE = 1000;

type Row = Record<string, any>;

async function fetchAll(table: string, tenantId: string, orderBy: string[]): Promise<Row[]> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(table).select('*').eq('tenant_id', tenantId);
    for (const column of orderBy) {
      query = query.order(column, { ascending: true });
    }
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) {
      throw new AppError(500, 'CATALOG_LOAD_FAILED', `No se pudo cargar ${table}`, error.message);
    }
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

function isWithinWindow(row: Row, now: number): boolean {
  const from = row.valid_from ? Date.parse(row.valid_from) : null;
  const to = row.valid_to ? Date.parse(row.valid_to) : null;
  return (from === null || from <= now) && (to === null || to >= now);
}

class SupabaseCatalogRepository implements CatalogRepository {
  private readonly cache = new Map<string, { snapshot: CatalogSnapshot; expiresAt: number }>();

  invalidate(tenantId?: string): void {
    if (tenantId) this.cache.delete(tenantId);
    else this.cache.clear();
  }

  async getCatalog(tenantId: string): Promise<CatalogSnapshot> {
    const cached = this.cache.get(tenantId);
    if (cached && cached.expiresAt > Date.now()) return cached.snapshot;

    const [categoryRows, productRows, pcRows, mediaRows, inventoryRows, pricebookRows, entryRows] =
      await Promise.all([
        fetchAll('categories', tenantId, ['sort_order', 'id']),
        fetchAll('products', tenantId, ['created_at', 'id']),
        fetchAll('product_categories', tenantId, ['product_id', 'category_id']),
        fetchAll('product_media', tenantId, ['id']),
        fetchAll('inventory_records', tenantId, ['product_id']),
        fetchAll('pricebooks', tenantId, ['id']),
        fetchAll('pricebook_entries', tenantId, ['id']),
      ]);

    const categories: CatalogCategory[] = categoryRows
      .filter((r) => r.is_active !== false)
      .map((r) => ({
        id: r.id,
        parentId: r.parent_id ?? null,
        slug: r.slug,
        name: r.name,
        description: r.description ?? null,
        imagePath: r.image_path ?? null,
        sortOrder: r.sort_order ?? 0,
      }));

    const products: CatalogProduct[] = productRows.map((r) => ({
      id: r.id,
      type: r.product_type,
      masterId: r.master_product_id ?? null,
      sku: r.sku,
      slug: r.slug,
      name: r.name,
      shortDescription: r.short_description ?? null,
      description: r.description ?? null,
      brand: r.brand ?? null,
      primaryImagePath: r.primary_image_path ?? null,
      videoPath: r.video_path ?? null,
      variationAttributes: (r.variation_attributes ?? {}) as Record<string, string>,
      isOnline: r.is_online,
      isSearchable: r.is_searchable,
      createdAt: r.created_at,
    }));

    const productCategories: Record<string, string[]> = {};
    for (const r of pcRows) {
      (productCategories[r.product_id] ??= []).push(r.category_id);
    }

    const media: CatalogMedia[] = mediaRows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      type: r.media_type,
      path: r.storage_path,
      alt: r.alt_text ?? null,
      swatchValue: r.swatch_value ?? null,
      variationFilter: (r.variation_filter ?? {}) as Record<string, string>,
      sortOrder: r.sort_order ?? 0,
    }));

    const inventory: Record<string, CatalogInventory> = {};
    for (const r of inventoryRows) {
      inventory[r.product_id] = {
        productId: r.product_id,
        atsQuantity: r.ats ?? 0,
        perpetual: Boolean(r.perpetual),
      };
    }

    // Pricebooks activos: por tipo y prioridad (mayor prioridad gana).
    const now = Date.now();
    const pricebooks = new Map<string, { type: 'list' | 'sale'; priority: number }>();
    for (const r of pricebookRows) {
      if (r.is_active) {
        pricebooks.set(r.id, { type: r.pricebook_type, priority: r.priority ?? 0 });
      }
    }

    const best: Record<string, { list?: { cents: number; priority: number }; sale?: { cents: number; priority: number } }> = {};
    for (const entry of entryRows) {
      const pb = pricebooks.get(entry.pricebook_id);
      if (!pb || entry.min_quantity !== 1 || !isWithinWindow(entry, now)) continue;
      const slot = (best[entry.product_id] ??= {});
      const current = slot[pb.type];
      if (!current || pb.priority > current.priority) {
        slot[pb.type] = { cents: entry.price_cents, priority: pb.priority };
      }
    }

    const prices: Record<string, CatalogPrice> = {};
    for (const [productId, slot] of Object.entries(best)) {
      prices[productId] = {
        productId,
        listCents: slot.list?.cents ?? null,
        saleCents: slot.sale?.cents ?? null,
      };
    }

    const snapshot: CatalogSnapshot = {
      tenantId,
      categories,
      products,
      productCategories,
      media,
      inventory,
      prices,
    };
    this.cache.set(tenantId, { snapshot, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS });
    return snapshot;
  }
}

const mockRepository = new MockCatalogRepository();
const supabaseRepository = new SupabaseCatalogRepository();

export function getCatalogRepository(): CatalogRepository {
  return isMockDataMode() ? mockRepository : supabaseRepository;
}

export function invalidateCatalogCache(tenantId?: string): void {
  supabaseRepository.invalidate(tenantId);
}
