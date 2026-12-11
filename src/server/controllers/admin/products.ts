import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getColorHex } from '../../../shared/helpers/attributeDisplay.js';
import { getDisImageUrl } from '../../../shared/helpers/disImageHelper.js';
import { resolveProductImages } from '../../../shared/helpers/resolveProductImages.js';
import type { ProductType } from '../../../shared/types/index.js';
import { getCatalogIndex, isProductEffectivelyOnline } from '../../db/catalogIndex.js';
import { invalidateCatalogCache } from '../../db/catalogRepository.js';
import type { CatalogMedia, CatalogProduct, CatalogSnapshot } from '../../db/catalogTypes.js';
import { isMockDataMode } from '../../db/runtimeMode.js';
import { getSeedTenantById } from '../../db/seedData.js';
import { loadCatalogIndex } from '../../engines/productEngine.js';
import { inventoryEngine } from '../../engines/inventoryEngine.js';
import { pricingEngine } from '../../engines/pricingEngine.js';
import { AppError } from '../../middlewares/errorHandler.js';

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function toCents(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

interface AdminVariantPayload {
  id?: string;
  sku: string;
  color?: string;
  colorHex?: string;
  size?: string;
  listCents?: number | null;
  saleCents?: number | null;
  ats?: number | null;
  perpetual?: boolean;
  isOnline?: boolean;
}

interface AdminMediaPayload {
  id?: string;
  path: string;
  alt?: string;
  title?: string;
  colorFilter?: string;
}

interface AdminProductPayload {
  sku?: string;
  slug?: string;
  name?: string;
  shortDescription?: string | null;
  description?: string | null;
  productType?: ProductType;
  isOnline?: boolean;
  onlineFrom?: string | null;
  onlineTo?: string | null;
  isSearchable?: boolean;
  variationAttributes?: Record<string, string>;
  categoryIds?: string[];
  primaryCategoryId?: string | null;
  listCents?: number | null;
  saleCents?: number | null;
  ats?: number | null;
  perpetual?: boolean;
  lowStockThreshold?: number | null;
  videoPath?: string | null;
  recommendedProductIds?: string[];
  customAttributes?: Record<string, unknown>;
  media?: AdminMediaPayload[];
  variants?: AdminVariantPayload[];
}

function resolveOnlineStatus(product: CatalogProduct): 'online' | 'offline' | 'scheduled' {
  if (!product.isOnline) return 'offline';
  const now = Date.now();
  if (product.onlineFrom) {
    const fromMs = Date.parse(product.onlineFrom);
    if (Number.isFinite(fromMs) && now < fromMs) return 'scheduled';
  }
  if (product.onlineTo) {
    const toMs = Date.parse(product.onlineTo);
    if (Number.isFinite(toMs) && now > toMs) return 'offline';
  }
  return isProductEffectivelyOnline(product, now) ? 'online' : 'offline';
}

function buildProductDetail(snapshot: CatalogSnapshot, product: CatalogProduct) {
  const index = getCatalogIndex(snapshot);
  const price = snapshot.prices[product.id];
  const inv = snapshot.inventory[product.id];
  const mediaList = (index.mediaByProduct.get(product.id) ?? []).filter((m) => m.type === 'image');
  const categoryIds = snapshot.productCategories[product.id] ?? [];
  const masterProduct =
    product.type === 'variation' && product.masterId
      ? index.byId.get(product.masterId) ?? null
      : null;
  const masterMediaList = masterProduct
    ? (index.mediaByProduct.get(masterProduct.id) ?? []).filter((m) => m.type === 'image')
    : [];
  const resolvedInheritance =
    product.type === 'variation'
      ? resolveProductImages(
          { media: mediaList, variationAttributes: product.variationAttributes },
          { media: masterMediaList }
        )
      : { images: mediaList, source: 'variation' as const, matchedColor: null };
  const inheritedFromMaster =
    product.type === 'variation'
      ? resolveProductImages(
          { media: [], variationAttributes: product.variationAttributes },
          { media: masterMediaList }
        )
      : { images: [], source: 'none' as const, matchedColor: null };
  const variants = (index.variationsByMaster.get(product.id) ?? []).map((v) => {
    const vPrice = snapshot.prices[v.id];
    const vInv = snapshot.inventory[v.id];
    const color = v.variationAttributes.color ?? v.variationAttributes.sabor ?? '';
    const size = v.variationAttributes.talla ?? v.variationAttributes.tamano ?? v.variationAttributes.presentacion ?? '';
    return {
      id: v.id,
      sku: v.sku,
      slug: v.slug,
      color,
      colorHex: color ? getColorHex(color) ?? '#94a3b8' : '#94a3b8',
      size,
      listCents: vPrice?.listCents ?? null,
      saleCents: vPrice?.saleCents ?? null,
      ats: vInv?.atsQuantity ?? 0,
      perpetual: vInv?.perpetual ?? false,
      isOnline: v.isOnline,
    };
  });

  return {
    id: product.id,
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    shortDescription: product.shortDescription ?? '',
    description: product.description ?? '',
    productType: product.type,
    masterId: product.masterId,
    masterProduct: masterProduct
      ? { id: masterProduct.id, sku: masterProduct.sku, name: masterProduct.name }
      : null,
    variationAttributes: product.variationAttributes ?? {},
    isOnline: product.isOnline,
    onlineFrom: product.onlineFrom ?? '',
    onlineTo: product.onlineTo ?? '',
    isSearchable: product.isSearchable,
    categoryIds,
    primaryCategoryId: product.primaryCategoryId ?? categoryIds[0] ?? null,
    listCents: price?.listCents ?? null,
    saleCents: price?.saleCents ?? null,
    ats: inv?.atsQuantity ?? 0,
    perpetual: inv?.perpetual ?? false,
    lowStockThreshold: inv?.lowStockThreshold ?? 5,
    videoPath: product.videoPath ?? '',
    recommendedProductIds: product.recommendedProductIds ?? [],
    customAttributes: product.customAttributes ?? {},
    media: mediaList.map((m) => ({
      id: m.id,
      path: m.path,
      alt: m.alt ?? '',
      title: m.title ?? '',
      colorFilter: m.swatchValue ?? m.variationFilter.color ?? '',
      sortOrder: m.sortOrder,
    })),
    inheritedMedia: inheritedFromMaster.images.map((m) => ({
      id: m.id,
      path: m.path,
      alt: m.alt ?? '',
      title: m.title ?? '',
      colorFilter: m.swatchValue ?? m.variationFilter.color ?? '',
      sortOrder: m.sortOrder,
    })),
    imageSource: resolvedInheritance.source,
    inheritedColor: inheritedFromMaster.matchedColor,
    variants,
  };
}

/**
 * GET /api/admin/products
 * Soporta filtros: q, category (slug), type (standard|master|variation),
 * status (online|offline|out_of_stock), ids (coma/salto de línea), page, pageSize.
 */
export async function listProducts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenantSettings) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const index = await loadCatalogIndex(req.tenantId);
    const snapshot = index.snapshot;

    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const categorySlug = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const idsRaw = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';

    const idTokens = idsRaw
      ? idsRaw
          .split(/[\n,;]+/)
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      : [];

    const categoryScope = categorySlug ? index.categoryScope.get(categorySlug) : undefined;

    let list = [...snapshot.products];

    // Filtro por IDs / SKUs exactos o parciales
    if (idTokens.length > 0) {
      const tokenSet = new Set(idTokens);
      list = list.filter(
        (p) => tokenSet.has(p.sku.toLowerCase()) || tokenSet.has(p.id.toLowerCase()) || tokenSet.has(p.slug.toLowerCase())
      );
    }

    // Búsqueda simple (nombre, SKU, slug)
    if (q) {
      list = list.filter((p) =>
        `${p.name} ${p.sku} ${p.slug} ${p.shortDescription ?? ''}`.toLowerCase().includes(q)
      );
    }

    // Filtro por tipo
    if (typeFilter === 'standard' || typeFilter === 'master' || typeFilter === 'variation') {
      list = list.filter((p) => p.type === typeFilter);
    }

    // Filtro por categoría (hereda del master si es variation)
    if (categorySlug) {
      list = list.filter((p) => {
        const targetId = p.type === 'variation' && p.masterId ? p.masterId : p.id;
        const catIds = snapshot.productCategories[targetId] ?? [];
        if (categoryScope) {
          return catIds.some((cid) => categoryScope.has(cid));
        }
        return catIds.includes(categorySlug);
      });
    }

    // Mapear con precio e inventario calculados para filtrar por estado
    const enriched = list.map((p) => {
      const pricing = pricingEngine.resolveProductPricing(index, p);
      const inv = inventoryEngine.getProductInventory(index, p);
      const targetCatOwner = p.type === 'variation' && p.masterId ? p.masterId : p.id;
      const catIds = snapshot.productCategories[targetCatOwner] ?? [];
      const categories = catIds
        .map((cid) => index.categoriesById.get(cid))
        .filter((c): c is NonNullable<typeof c> => Boolean(c))
        .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));

      const variantCount =
        p.type === 'master' ? (index.variationsByMaster.get(p.id) ?? []).length : 0;
      const masterObj =
        p.type === 'variation' && p.masterId ? index.byId.get(p.masterId) ?? null : null;
      const ownImgs = (index.mediaByProduct.get(p.id) ?? []).filter((m) => m.type === 'image');
      const masterImgs = masterObj
        ? (index.mediaByProduct.get(masterObj.id) ?? []).filter((m) => m.type === 'image')
        : [];
      const resolvedRowImgs =
        p.type === 'variation'
          ? resolveProductImages(
              { media: ownImgs, variationAttributes: p.variationAttributes },
              { media: masterImgs }
            )
          : { images: ownImgs };
      const effectivePrimaryPath =
        resolvedRowImgs.images[0]?.path ?? p.primaryImagePath ?? masterObj?.primaryImagePath ?? null;

      return {
        id: p.id,
        sku: p.sku,
        slug: p.slug,
        name: p.name,
        productType: p.type,
        masterId: p.masterId,
        masterSku: masterObj?.sku ?? null,
        masterName: masterObj?.name ?? null,
        categories,
        isCategorized: categories.length > 0,
        listCents: pricing.listCents,
        saleCents: pricing.saleCents,
        ats: inv.ats,
        perpetual: inv.perpetual,
        inStock: inv.inStock,
        isOnline: p.isOnline,
        onlineStatus: resolveOnlineStatus(p),
        onlineFrom: p.onlineFrom ?? null,
        onlineTo: p.onlineTo ?? null,
        isSearchable: p.isSearchable,
        primaryImageUrl: getDisImageUrl(effectivePrimaryPath, 'thumb'),
        variationAttributes: p.variationAttributes,
        variantCount,
        createdAt: p.createdAt,
      };
    });

    const filteredByStatus =
      statusFilter === 'online'
        ? enriched.filter((p) => p.isOnline)
        : statusFilter === 'offline'
          ? enriched.filter((p) => !p.isOnline)
          : statusFilter === 'out_of_stock'
            ? enriched.filter((p) => !p.inStock)
            : enriched;

    const total = filteredByStatus.length;
    const rawPageSize = String(req.query.pageSize ?? '10').trim().toLowerCase();
    const pageSize =
      rawPageSize === 'all'
        ? Math.max(1, total)
        : Math.min(500, Math.max(1, Number.parseInt(rawPageSize, 10) || 10));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(
      totalPages,
      Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)
    );
    const startIdx = (page - 1) * pageSize;
    const items = filteredByStatus.slice(startIdx, startIdx + pageSize);

    res.json({
      items,
      categories: snapshot.categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages,
        from: total === 0 ? 0 : startIdx + 1,
        to: Math.min(total, startIdx + items.length),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/products/:id
 */
export async function getProduct(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }
    const index = await loadCatalogIndex(req.tenantId);
    const product = index.byId.get(String(req.params.id));
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado');
    }

    const availableProducts = index.snapshot.products
      .filter((p) => p.type !== 'variation' && p.id !== product.id)
      .map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        primaryImageUrl: getDisImageUrl(p.primaryImagePath, 'thumb'),
      }));

    res.json({
      product: buildProductDetail(index.snapshot, product),
      categories: index.snapshot.categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name })),
      availableProducts,
    });
  } catch (error) {
    next(error);
  }
}

function applyProductMutationToSnapshot(
  snapshot: CatalogSnapshot,
  existingProduct: CatalogProduct | null,
  payload: AdminProductPayload,
  brandName: string
): CatalogProduct {
  const name = (payload.name ?? '').trim();
  const sku = (payload.sku ?? '').trim();
  if (!name) {
    throw new AppError(400, 'NAME_REQUIRED', 'El nombre del producto es obligatorio');
  }
  if (!sku) {
    throw new AppError(400, 'SKU_REQUIRED', 'El ID / SKU del producto es obligatorio');
  }

  const productType: ProductType =
    payload.productType === 'master' || payload.productType === 'variation'
      ? payload.productType
      : 'standard';

  const productId = existingProduct?.id ?? crypto.randomUUID();

  // Validar SKU único
  const duplicateSku = snapshot.products.find(
    (p) => p.id !== productId && p.sku.toLowerCase() === sku.toLowerCase()
  );
  if (duplicateSku) {
    throw new AppError(409, 'DUPLICATE_SKU', `Ya existe un producto con el SKU "${sku}"`);
  }

  const rawSlug = (payload.slug ?? '').trim() || slugify(name) || slugify(sku);
  let finalSlug = rawSlug;
  if (snapshot.products.some((p) => p.id !== productId && p.slug === finalSlug)) {
    finalSlug = `${rawSlug}-${sku.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  }

  // Media
  const incomingMedia = Array.isArray(payload.media) ? payload.media : [];
  const cleanMedia: CatalogMedia[] = incomingMedia
    .map((m, idx) => {
      const path = (m.path ?? '').trim();
      if (!path) return null;
      const colorFilter = (m.colorFilter ?? '').trim().toLowerCase();
      return {
        id: m.id || crypto.randomUUID(),
        productId,
        type: 'image' as const,
        path,
        alt: (m.alt ?? '').trim() || name,
        title: (m.title ?? '').trim() || null,
        swatchValue: colorFilter || null,
        variationFilter: (colorFilter ? { color: colorFilter } : {}) as Record<string, string>,
        sortOrder: idx,
      };
    })
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const primaryImagePath = cleanMedia[0]?.path ?? existingProduct?.primaryImagePath ?? null;

  const nextProduct: CatalogProduct = {
    id: productId,
    type: productType,
    masterId: existingProduct?.masterId ?? null,
    sku,
    slug: finalSlug,
    name,
    shortDescription: (payload.shortDescription ?? '').trim() || null,
    description: (payload.description ?? '').trim() || null,
    brand: existingProduct?.brand ?? brandName,
    primaryImagePath,
    videoPath: (payload.videoPath ?? '').trim() || null,
    variationAttributes:
      productType === 'variation' &&
      payload.variationAttributes &&
      typeof payload.variationAttributes === 'object'
        ? Object.fromEntries(
            Object.entries(payload.variationAttributes)
              .map(([k, v]) => [k.trim().toLowerCase(), String(v ?? '').trim()])
              .filter(([k, v]) => k.length > 0 && v.length > 0)
          )
        : existingProduct?.variationAttributes ?? {},
    isOnline: payload.isOnline ?? true,
    onlineFrom:
      payload.onlineFrom !== undefined
        ? (payload.onlineFrom ?? '').trim() || null
        : existingProduct?.onlineFrom ?? null,
    onlineTo:
      payload.onlineTo !== undefined
        ? (payload.onlineTo ?? '').trim() || null
        : existingProduct?.onlineTo ?? null,
    isSearchable: payload.isSearchable ?? true,
    primaryCategoryId:
      payload.primaryCategoryId !== undefined
        ? payload.primaryCategoryId
        : existingProduct?.primaryCategoryId ?? null,
    recommendedProductIds: Array.isArray(payload.recommendedProductIds)
      ? payload.recommendedProductIds.filter((rid) => typeof rid === 'string' && rid !== productId)
      : existingProduct?.recommendedProductIds ?? [],
    customAttributes:
      payload.customAttributes && typeof payload.customAttributes === 'object'
        ? payload.customAttributes
        : existingProduct?.customAttributes ?? {},
    createdAt: existingProduct?.createdAt ?? new Date().toISOString(),
  };

  // Actualizar o insertar producto principal
  if (existingProduct) {
    const idx = snapshot.products.findIndex((p) => p.id === productId);
    if (idx >= 0) snapshot.products[idx] = nextProduct;
  } else {
    snapshot.products.unshift(nextProduct);
  }

  // Categorías
  const categoryIds = Array.isArray(payload.categoryIds)
    ? payload.categoryIds.filter((cid) => snapshot.categories.some((c) => c.id === cid))
    : [];
  snapshot.productCategories[productId] = categoryIds;

  // Media del producto
  snapshot.media = snapshot.media.filter((m) => m.productId !== productId);
  snapshot.media.push(...cleanMedia);

  // Precio e Inventario del producto principal
  const listCents = toCents(payload.listCents);
  const saleCents = toCents(payload.saleCents);
  snapshot.prices[productId] = {
    productId,
    listCents,
    saleCents,
  };
  snapshot.inventory[productId] = {
    productId,
    atsQuantity: Math.max(0, Number.parseInt(String(payload.ats ?? 0), 10) || 0),
    perpetual: Boolean(payload.perpetual),
    lowStockThreshold:
      payload.lowStockThreshold !== undefined && payload.lowStockThreshold !== null
        ? Math.max(0, Number.parseInt(String(payload.lowStockThreshold), 10) || 0)
        : snapshot.inventory[productId]?.lowStockThreshold ?? 5,
  };

  // Si es master, sincronizar variantes hijas
  if (productType === 'master' && Array.isArray(payload.variants)) {
    const existingChildren = snapshot.products.filter(
      (p) => p.type === 'variation' && p.masterId === productId
    );
    const keepIds = new Set<string>();

    for (const v of payload.variants) {
      const vSku = (v.sku ?? '').trim();
      if (!vSku) continue;
      const vId = v.id && existingChildren.some((c) => c.id === v.id) ? v.id : crypto.randomUUID();
      keepIds.add(vId);

      const attrs: Record<string, string> = {};
      if (v.color?.trim()) attrs.color = slugify(v.color.trim());
      if (v.size?.trim()) attrs.talla = slugify(v.size.trim());

      const variantLabel = [v.color?.trim(), v.size?.trim()].filter(Boolean).join(' / ');
      const vSlug = slugify(`${finalSlug}-${vSku}`);
      const variantOwnMedia = snapshot.media.filter(
        (m) => m.productId === vId && m.type === 'image'
      );
      const resolvedVarImgs = resolveProductImages(
        { media: variantOwnMedia, variationAttributes: attrs },
        { media: cleanMedia }
      );

      const variantProduct: CatalogProduct = {
        id: vId,
        type: 'variation',
        masterId: productId,
        sku: vSku,
        slug: vSlug,
        name: variantLabel ? `${name} — ${variantLabel}` : `${name} — ${vSku}`,
        shortDescription: nextProduct.shortDescription,
        description: nextProduct.description,
        brand: nextProduct.brand,
        primaryImagePath: resolvedVarImgs.images[0]?.path ?? primaryImagePath,
        videoPath: null,
        variationAttributes: attrs,
        isOnline: v.isOnline ?? true,
        isSearchable: false,
        createdAt:
          existingChildren.find((c) => c.id === vId)?.createdAt ?? new Date().toISOString(),
      };

      const existingIdx = snapshot.products.findIndex((p) => p.id === vId);
      if (existingIdx >= 0) {
        snapshot.products[existingIdx] = variantProduct;
      } else {
        snapshot.products.push(variantProduct);
      }

      const rawVarList = toCents(v.listCents);
      snapshot.prices[vId] = {
        productId: vId,
        listCents: rawVarList,
        saleCents:
          rawVarList !== null
            ? v.saleCents !== undefined
              ? toCents(v.saleCents)
              : null
            : null,
      };
      const rawAts =
        v.ats === null || v.ats === undefined || String(v.ats).trim() === ''
          ? null
          : Math.max(0, Number.parseInt(String(v.ats), 10) || 0);
      snapshot.inventory[vId] = {
        productId: vId,
        atsQuantity: rawAts ?? 0,
        perpetual: Boolean(v.perpetual || (rawAts === null && payload.perpetual)),
      };
    }

    // Eliminar variantes removidas
    for (const oldChild of existingChildren) {
      if (!keepIds.has(oldChild.id)) {
        snapshot.products = snapshot.products.filter((p) => p.id !== oldChild.id);
        delete snapshot.prices[oldChild.id];
        delete snapshot.inventory[oldChild.id];
      }
    }
  }

  return nextProduct;
}

/**
 * POST /api/admin/products
 */
export async function createProduct(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    if (!isMockDataMode()) {
      throw new AppError(
        501,
        'SUPABASE_WRITE_PENDING',
        'La escritura directa en Supabase estará disponible al conectar credenciales de BD.'
      );
    }

    const seed = getSeedTenantById(req.tenantId);
    if (!seed) {
      throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant no encontrado');
    }

    const created = applyProductMutationToSnapshot(
      seed.catalog,
      null,
      (req.body ?? {}) as AdminProductPayload,
      req.tenant.name
    );

    // Nuevo objeto snapshot para invalidar el WeakMap de CatalogIndex al instante
    seed.catalog = { ...seed.catalog };
    invalidateCatalogCache(req.tenantId);

    res.status(201).json({
      product: buildProductDetail(seed.catalog, created),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PUT /api/admin/products/:id
 */
export async function updateProduct(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    if (!isMockDataMode()) {
      throw new AppError(
        501,
        'SUPABASE_WRITE_PENDING',
        'La escritura directa en Supabase estará disponible al conectar credenciales de BD.'
      );
    }

    const seed = getSeedTenantById(req.tenantId);
    if (!seed) {
      throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant no encontrado');
    }

    const existing = seed.catalog.products.find((p) => p.id === String(req.params.id));
    if (!existing) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado');
    }

    const updated = applyProductMutationToSnapshot(
      seed.catalog,
      existing,
      (req.body ?? {}) as AdminProductPayload,
      req.tenant.name
    );

    seed.catalog = { ...seed.catalog };
    invalidateCatalogCache(req.tenantId);

    res.json({
      product: buildProductDetail(seed.catalog, updated),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/products/:id
 * Actualización parcial: recibe solo los campos modificados, hace merge seguro sobre el producto
 * existente (incluyendo merge por clave en `customAttributes` / `custom_attributes`).
 */
export async function patchProduct(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    if (!isMockDataMode()) {
      throw new AppError(
        501,
        'SUPABASE_WRITE_PENDING',
        'La escritura directa en Supabase estará disponible al conectar credenciales de BD.'
      );
    }

    const seed = getSeedTenantById(req.tenantId);
    if (!seed) {
      throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant no encontrado');
    }

    const existing = seed.catalog.products.find((p) => p.id === String(req.params.id));
    if (!existing) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const currentDetail = buildProductDetail(seed.catalog, existing);

    const incomingCustom =
      (body.customAttributes && typeof body.customAttributes === 'object'
        ? (body.customAttributes as Record<string, unknown>)
        : undefined) ??
      (body.custom_attributes && typeof body.custom_attributes === 'object'
        ? (body.custom_attributes as Record<string, unknown>)
        : undefined);

    const mergedCustomAttributes: Record<string, unknown> = incomingCustom
      ? { ...currentDetail.customAttributes, ...incomingCustom }
      : currentDetail.customAttributes;

    const mergedIsOnline =
      typeof body.isOnline === 'boolean'
        ? body.isOnline
        : typeof body.online === 'boolean'
          ? body.online
          : currentDetail.isOnline;

    const mergedPayload: AdminProductPayload = {
      sku: body.sku !== undefined ? String(body.sku) : currentDetail.sku,
      slug: body.slug !== undefined ? String(body.slug) : currentDetail.slug,
      name: body.name !== undefined ? String(body.name) : currentDetail.name,
      shortDescription:
        body.shortDescription !== undefined
          ? (body.shortDescription as string | null)
          : currentDetail.shortDescription,
      description:
        body.description !== undefined
          ? (body.description as string | null)
          : currentDetail.description,
      productType:
        body.productType !== undefined
          ? (body.productType as ProductType)
          : currentDetail.productType,
      variationAttributes:
        body.variationAttributes !== undefined
          ? (body.variationAttributes as Record<string, string>)
          : currentDetail.variationAttributes,
      isOnline: mergedIsOnline,
      onlineFrom:
        body.onlineFrom !== undefined
          ? (body.onlineFrom as string | null)
          : currentDetail.onlineFrom || null,
      onlineTo:
        body.onlineTo !== undefined
          ? (body.onlineTo as string | null)
          : currentDetail.onlineTo || null,
      isSearchable:
        typeof body.isSearchable === 'boolean' ? body.isSearchable : currentDetail.isSearchable,
      categoryIds: Array.isArray(body.categoryIds)
        ? (body.categoryIds as string[])
        : currentDetail.categoryIds,
      primaryCategoryId:
        body.primaryCategoryId !== undefined
          ? (body.primaryCategoryId as string | null)
          : currentDetail.primaryCategoryId,
      listCents:
        body.listCents !== undefined ? (body.listCents as number | null) : currentDetail.listCents,
      saleCents:
        body.saleCents !== undefined ? (body.saleCents as number | null) : currentDetail.saleCents,
      ats: body.ats !== undefined ? Number(body.ats) : currentDetail.ats,
      perpetual: typeof body.perpetual === 'boolean' ? body.perpetual : currentDetail.perpetual,
      lowStockThreshold:
        body.lowStockThreshold !== undefined
          ? (body.lowStockThreshold as number | null)
          : currentDetail.lowStockThreshold,
      videoPath:
        body.videoPath !== undefined
          ? (body.videoPath as string | null)
          : currentDetail.videoPath || null,
      recommendedProductIds: Array.isArray(body.recommendedProductIds)
        ? (body.recommendedProductIds as string[])
        : currentDetail.recommendedProductIds,
      customAttributes: mergedCustomAttributes,
      media: Array.isArray(body.media)
        ? (body.media as AdminMediaPayload[])
        : currentDetail.media.map((m) => ({
            id: m.id,
            path: m.path,
            alt: m.alt,
            title: m.title,
            colorFilter: m.colorFilter,
          })),
      variants: Array.isArray(body.variants)
        ? (body.variants as AdminVariantPayload[])
        : currentDetail.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            color: v.color,
            colorHex: v.colorHex,
            size: v.size,
            listCents: v.listCents,
            saleCents: v.saleCents,
            ats: v.ats,
            perpetual: v.perpetual,
            isOnline: v.isOnline,
          })),
    };

    const updated = applyProductMutationToSnapshot(
      seed.catalog,
      existing,
      mergedPayload,
      req.tenant.name
    );

    seed.catalog = { ...seed.catalog };
    invalidateCatalogCache(req.tenantId);

    res.json({
      product: buildProductDetail(seed.catalog, updated),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/admin/products/:id
 */
export async function deleteProduct(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    if (!isMockDataMode()) {
      throw new AppError(
        501,
        'SUPABASE_WRITE_PENDING',
        'La eliminación directa en Supabase estará disponible al conectar credenciales de BD.'
      );
    }

    const seed = getSeedTenantById(req.tenantId);
    if (!seed) {
      throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant no encontrado');
    }

    const targetId = String(req.params.id);
    const existing = seed.catalog.products.find((p) => p.id === targetId);
    if (!existing) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado');
    }

    const toDeleteIds = new Set<string>([targetId]);
    if (existing.type === 'master') {
      for (const child of seed.catalog.products) {
        if (child.masterId === targetId) toDeleteIds.add(child.id);
      }
    }

    seed.catalog.products = seed.catalog.products.filter((p) => !toDeleteIds.has(p.id));
    seed.catalog.media = seed.catalog.media.filter((m) => !toDeleteIds.has(m.productId));
    for (const id of toDeleteIds) {
      delete seed.catalog.prices[id];
      delete seed.catalog.inventory[id];
      delete seed.catalog.productCategories[id];
    }

    seed.catalog = { ...seed.catalog };
    invalidateCatalogCache(req.tenantId);

    res.json({ deleted: true, id: targetId });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/products/:id/copy
 */
export async function copyProduct(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }
    if (!isMockDataMode()) {
      throw new AppError(
        501,
        'SUPABASE_WRITE_PENDING',
        'La copia directa en Supabase estará disponible al conectar credenciales de BD.'
      );
    }

    const seed = getSeedTenantById(req.tenantId);
    if (!seed) {
      throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant no encontrado');
    }

    const source = seed.catalog.products.find((p) => p.id === String(req.params.id));
    if (!source) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Producto origen no encontrado');
    }

    const detail = buildProductDetail(seed.catalog, source);
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const copyPayload: AdminProductPayload = {
      sku: `${detail.sku}-COPY-${suffix}`,
      slug: `${detail.slug}-copia-${suffix.toLowerCase()}`,
      name: `${detail.name} (Copia)`,
      shortDescription: detail.shortDescription,
      description: detail.description,
      productType: detail.productType === 'master' ? 'master' : 'standard',
      isOnline: false,
      isSearchable: true,
      categoryIds: detail.categoryIds,
      primaryCategoryId: detail.primaryCategoryId,
      listCents: detail.listCents,
      saleCents: detail.saleCents,
      ats: detail.ats,
      perpetual: detail.perpetual,
      lowStockThreshold: detail.lowStockThreshold,
      videoPath: detail.videoPath || null,
      recommendedProductIds: detail.recommendedProductIds,
      customAttributes: { ...detail.customAttributes },
      media: detail.media.map((m) => ({
        path: m.path,
        alt: m.alt,
        colorFilter: m.colorFilter,
      })),
      variants: detail.variants.map((v) => ({
        sku: `${v.sku}-${suffix}`,
        color: v.color,
        colorHex: v.colorHex,
        size: v.size,
        listCents: v.listCents,
        saleCents: v.saleCents,
        ats: v.ats,
        perpetual: v.perpetual,
        isOnline: v.isOnline,
      })),
    };

    const copied = applyProductMutationToSnapshot(
      seed.catalog,
      null,
      copyPayload,
      req.tenant.name
    );
    seed.catalog = { ...seed.catalog };
    invalidateCatalogCache(req.tenantId);

    res.status(201).json({ product: buildProductDetail(seed.catalog, copied) });
  } catch (error) {
    next(error);
  }
}
