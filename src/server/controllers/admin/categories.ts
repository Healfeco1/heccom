import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { invalidateCatalogCache } from '../../db/catalogRepository.js';
import { isMockDataMode } from '../../db/runtimeMode.js';
import { getSeedTenantById } from '../../db/seedData.js';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { clearTenantCache } from '../../middlewares/tenantResolver.js';
import { assertValidUuid } from '../../utils/uuid.js';

export interface AdminCategoryDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  parentId: string | null;
  productCount: number;
  createdAt?: string;
  updatedAt?: string;
}

function slugifyCategory(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function parseSortOrder(value: unknown, fallback = 0): number {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 99999) {
    throw new AppError(400, 'INVALID_SORT_ORDER', 'La posición debe ser un número entre 0 y 99999.');
  }
  return Math.round(num);
}

/**
 * GET /api/admin/categories
 */
export async function listAdminCategories(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantId = req.tenantId;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      const cats = seed?.catalog.categories ?? [];
      const linkMap = seed?.catalog.productCategories ?? {};
      const mapped: AdminCategoryDto[] = cats
        .map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          description: c.description ?? null,
          sortOrder: c.sortOrder,
          isActive: true,
          parentId: c.parentId,
          productCount: Object.values(linkMap).filter((ids) => ids.includes(c.id)).length,
        }))
        .filter((c) => {
          if (q && !c.name.toLowerCase().includes(q) && !c.slug.toLowerCase().includes(q)) {
            return false;
          }
          if (status === 'active' && !c.isActive) return false;
          if (status === 'inactive' && c.isActive) return false;
          return true;
        })
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

      res.json({ categories: mapped });
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');

    const [catResult, linkResult] = await Promise.all([
      supabase
        .from('categories')
        .select('id, slug, name, description, sort_order, is_active, parent_id, created_at, updated_at')
        .eq('tenant_id', tenantId)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('product_categories')
        .select('category_id')
        .eq('tenant_id', tenantId),
    ]);

    if (catResult.error) {
      throw new AppError(500, 'CATEGORIES_LOAD_FAILED', 'No se pudieron cargar las categorías', catResult.error.message);
    }

    const countByCategory = new Map<string, number>();
    for (const row of (linkResult.data ?? []) as Array<{ category_id: string }>) {
      countByCategory.set(row.category_id, (countByCategory.get(row.category_id) ?? 0) + 1);
    }

    const categories: AdminCategoryDto[] = ((catResult.data ?? []) as Array<Record<string, unknown>>)
      .map((row) => ({
        id: String(row.id),
        slug: String(row.slug),
        name: String(row.name),
        description: row.description ? String(row.description) : null,
        sortOrder: Number(row.sort_order ?? 0),
        isActive: row.is_active !== false,
        parentId: row.parent_id ? String(row.parent_id) : null,
        productCount: countByCategory.get(String(row.id)) ?? 0,
        createdAt: row.created_at ? String(row.created_at) : undefined,
        updatedAt: row.updated_at ? String(row.updated_at) : undefined,
      }))
      .filter((c) => {
        if (q && !c.name.toLowerCase().includes(q) && !c.slug.toLowerCase().includes(q)) {
          return false;
        }
        if (status === 'active' && !c.isActive) return false;
        if (status === 'inactive' && c.isActive) return false;
        return true;
      });

    res.json({ categories });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/categories
 */
export async function createAdminCategory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantId = req.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length < 2) {
      throw new AppError(400, 'INVALID_NAME', 'El nombre de la categoría debe tener al menos 2 caracteres.');
    }

    const rawSlug = typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim() : name;
    const slug = slugifyCategory(rawSlug);
    if (!slug) {
      throw new AppError(400, 'INVALID_SLUG', 'El slug de la categoría no es válido.');
    }

    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 500)
        : null;
    const sortOrder = parseSortOrder(body.sortOrder ?? body.sort_order, 0);
    const isActive =
      typeof body.isActive === 'boolean'
        ? body.isActive
        : typeof body.is_active === 'boolean'
          ? body.is_active
          : true;

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      if (!seed) throw new AppError(404, 'TENANT_NOT_FOUND', 'Tenant no encontrado');
      if (seed.catalog.categories.some((c) => c.slug === slug)) {
        throw new AppError(409, 'CATEGORY_SLUG_EXISTS', `Ya existe una categoría con el slug "${slug}".`);
      }
      const created = {
        id: crypto.randomUUID(),
        slug,
        name,
        description,
        imagePath: null,
        parentId: null,
        sortOrder,
      };
      seed.catalog.categories.push(created);
      res.status(201).json({
        category: {
          ...created,
          description,
          isActive,
          productCount: 0,
        },
      });
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');

    const { data, error } = await supabase
      .from('categories')
      .insert({
        tenant_id: tenantId,
        name,
        slug,
        description,
        sort_order: sortOrder,
        is_active: isActive,
      })
      .select('id, slug, name, description, sort_order, is_active, parent_id, created_at, updated_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'CATEGORY_SLUG_EXISTS', `Ya existe una categoría con el slug "${slug}".`);
      }
      throw new AppError(500, 'CATEGORY_CREATE_FAILED', 'No se pudo crear la categoría', error.message);
    }

    invalidateCatalogCache(tenantId);
    clearTenantCache();

    const row = data as Record<string, unknown>;
    res.status(201).json({
      category: {
        id: String(row.id),
        slug: String(row.slug),
        name: String(row.name),
        description: row.description ? String(row.description) : null,
        sortOrder: Number(row.sort_order ?? 0),
        isActive: row.is_active !== false,
        parentId: row.parent_id ? String(row.parent_id) : null,
        productCount: 0,
        createdAt: row.created_at ? String(row.created_at) : undefined,
        updatedAt: row.updated_at ? String(row.updated_at) : undefined,
      } satisfies AdminCategoryDto,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/categories/:id
 */
export async function updateAdminCategory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantId = req.tenantId;
    const categoryId = String(req.params.id ?? '');
    assertValidUuid(categoryId, 'id de categoría');

    const body = (req.body ?? {}) as Record<string, unknown>;
    const updates: Record<string, unknown> = {};

    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2) {
        throw new AppError(400, 'INVALID_NAME', 'El nombre de la categoría debe tener al menos 2 caracteres.');
      }
      updates.name = name;
    }

    if (body.slug !== undefined) {
      const slug = slugifyCategory(String(body.slug ?? ''));
      if (!slug) {
        throw new AppError(400, 'INVALID_SLUG', 'El slug de la categoría no es válido.');
      }
      updates.slug = slug;
    }

    if (body.description !== undefined) {
      updates.description =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 500)
          : null;
    }

    if (body.sortOrder !== undefined || body.sort_order !== undefined) {
      updates.sort_order = parseSortOrder(body.sortOrder ?? body.sort_order, 0);
    }

    if (body.isActive !== undefined || body.is_active !== undefined) {
      const flag = body.isActive ?? body.is_active;
      if (typeof flag !== 'boolean') {
        throw new AppError(400, 'INVALID_ACTIVE', 'El estado activo debe ser booleano.');
      }
      updates.is_active = flag;
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'NO_CHANGES', 'No se enviaron campos para actualizar.');
    }

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      const cat = seed?.catalog.categories.find((c) => c.id === categoryId);
      if (!cat) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría no encontrada');
      if (typeof updates.name === 'string') cat.name = updates.name;
      if (typeof updates.slug === 'string') cat.slug = updates.slug;
      if (typeof updates.sort_order === 'number') cat.sortOrder = updates.sort_order;
      res.json({
        category: {
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
          description: (updates.description as string | null) ?? cat.description ?? null,
          sortOrder: cat.sortOrder,
          isActive: (updates.is_active as boolean) ?? true,
          parentId: cat.parentId,
          productCount: Object.values(seed?.catalog.productCategories ?? {}).filter((ids) =>
            ids.includes(cat.id)
          ).length,
        },
      });
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');

    const { data, error } = await supabase
      .from('categories')
      .update(updates)
      .eq('tenant_id', tenantId)
      .eq('id', categoryId)
      .select('id, slug, name, description, sort_order, is_active, parent_id, created_at, updated_at')
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        throw new AppError(
          409,
          'CATEGORY_SLUG_EXISTS',
          `Ya existe otra categoría con el slug "${String(updates.slug)}".`
        );
      }
      throw new AppError(500, 'CATEGORY_UPDATE_FAILED', 'No se pudo actualizar la categoría', error.message);
    }

    if (!data) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría no encontrada en esta tienda.');
    }

    const { count } = await supabase
      .from('product_categories')
      .select('product_id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('category_id', categoryId);

    invalidateCatalogCache(tenantId);
    clearTenantCache();

    const row = data as Record<string, unknown>;
    res.json({
      category: {
        id: String(row.id),
        slug: String(row.slug),
        name: String(row.name),
        description: row.description ? String(row.description) : null,
        sortOrder: Number(row.sort_order ?? 0),
        isActive: row.is_active !== false,
        parentId: row.parent_id ? String(row.parent_id) : null,
        productCount: count ?? 0,
        createdAt: row.created_at ? String(row.created_at) : undefined,
        updatedAt: row.updated_at ? String(row.updated_at) : undefined,
      } satisfies AdminCategoryDto,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/admin/categories/:id
 * Si la categoría tiene productos asociados y no viene `?force=true`, responde 409 CATEGORY_HAS_PRODUCTS.
 * Con `?force=true`, desasocia los productos (sin borrarlos) y elimina la categoría.
 */
export async function deleteAdminCategory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantId = req.tenantId;
    const categoryId = String(req.params.id ?? '');
    assertValidUuid(categoryId, 'id de categoría');

    const force = req.query.force === 'true' || req.query.force === '1';

    if (isMockDataMode()) {
      const seed = getSeedTenantById(tenantId);
      const idx = seed?.catalog.categories.findIndex((c) => c.id === categoryId) ?? -1;
      if (!seed || idx === -1) {
        throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría no encontrada');
      }
      const linkedProductIds = Object.entries(seed.catalog.productCategories)
        .filter(([, ids]) => ids.includes(categoryId))
        .map(([pid]) => pid);
      if (linkedProductIds.length > 0 && !force) {
        throw new AppError(
          409,
          'CATEGORY_HAS_PRODUCTS',
          `Esta categoría tiene ${linkedProductIds.length} producto(s) asociado(s). Confirma para desasociarlos y eliminarla.`
        );
      }
      for (const pid of linkedProductIds) {
        seed.catalog.productCategories[pid] = (seed.catalog.productCategories[pid] ?? []).filter(
          (cid) => cid !== categoryId
        );
      }
      seed.catalog.categories.splice(idx, 1);
      res.json({ deleted: true, id: categoryId, unlinkedProducts: linkedProductIds.length });
      return;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');

    const { data: existing, error: fetchErr } = await supabase
      .from('categories')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .eq('id', categoryId)
      .maybeSingle();

    if (fetchErr) {
      throw new AppError(500, 'CATEGORY_FETCH_FAILED', 'No se pudo consultar la categoría', fetchErr.message);
    }
    if (!existing) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoría no encontrada en esta tienda.');
    }

    const { count: linkedCount, error: countErr } = await supabase
      .from('product_categories')
      .select('product_id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('category_id', categoryId);

    if (countErr) {
      throw new AppError(500, 'CATEGORY_LINK_CHECK_FAILED', 'No se pudo verificar productos asociados', countErr.message);
    }

    const totalLinked = linkedCount ?? 0;
    if (totalLinked > 0 && !force) {
      throw new AppError(
        409,
        'CATEGORY_HAS_PRODUCTS',
        `Esta categoría tiene ${totalLinked} producto(s) asociado(s). Confirma para desasociarlos y eliminar la categoría.`,
        { productCount: totalLinked }
      );
    }

    if (totalLinked > 0) {
      const { error: unlinkErr } = await supabase
        .from('product_categories')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('category_id', categoryId);

      if (unlinkErr) {
        throw new AppError(500, 'CATEGORY_UNLINK_FAILED', 'No se pudieron desasociar los productos', unlinkErr.message);
      }
    }

    const { error: deleteErr } = await supabase
      .from('categories')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('id', categoryId);

    if (deleteErr) {
      throw new AppError(500, 'CATEGORY_DELETE_FAILED', 'No se pudo eliminar la categoría', deleteErr.message);
    }

    invalidateCatalogCache(tenantId);
    clearTenantCache();

    res.json({ deleted: true, id: categoryId, unlinkedProducts: totalLinked });
  } catch (error) {
    next(error);
  }
}
