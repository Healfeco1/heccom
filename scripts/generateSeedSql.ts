/**
 * Genera supabase/seed.sql a partir de src/server/db/seedData.ts
 * (misma fuente que el fallback en memoria → IDs idénticos).
 *
 * Uso: npm run seed:generate
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSeedTenants, seedUuid } from '../src/server/db/seedData.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const q = (value: string | null | undefined): string =>
  value === null || value === undefined ? 'NULL' : `'${value.replace(/'/g, "''")}'`;
const json = (value: unknown): string => `${q(JSON.stringify(value))}::jsonb`;

function insert(table: string, columns: string[], rows: string[][], conflict: string): string {
  if (rows.length === 0) return '';
  const values = rows.map((r) => `  (${r.join(', ')})`).join(',\n');
  return `INSERT INTO public.${table} (${columns.join(', ')}) VALUES\n${values}\nON CONFLICT ${conflict} DO NOTHING;\n`;
}

const out: string[] = [
  '-- ============================================================================',
  '-- Heccom — seed de datos de prueba (GENERADO: no editar a mano)',
  '-- Fuente: src/server/db/seedData.ts  |  Regenerar con: npm run seed:generate',
  '-- Requiere 001_initial_schema.sql y 002_product_media_variation_filter.sql.',
  '-- Ejecutar con un rol que no esté sujeto a RLS (service role / postgres).',
  '-- Las columnas generadas (products.search_vector, inventory_records.ats) no se insertan:',
  '--   ats = allocation - reserved, por lo que allocation = ats_quantity del seed.',
  '-- Las imágenes usan el esquema `mock:HEX|Etiqueta` (SVG de color vía disImageHelper).',
  '-- ============================================================================',
  '',
  'BEGIN;',
  '',
];

for (const { tenant, settings, catalog, campaigns, promotions, coupons, reviews } of getSeedTenants()) {
  out.push(`-- ---------------------------------------------------------------------------`);
  out.push(`-- Tenant: ${tenant.slug}`);
  out.push(`-- ---------------------------------------------------------------------------`);

  out.push(
    insert(
      'tenants',
      ['id', 'slug', 'name', 'custom_domain', 'status'],
      [[q(tenant.id), q(tenant.slug), q(tenant.name), 'NULL', q(tenant.status)]],
      '(id)'
    )
  );

  out.push(
    insert(
      'tenant_settings',
      [
        'id', 'tenant_id', 'plp_page_size', 'currency', 'locale', 'branding',
        'favicon_url', 'promo_banners', 'storefront_features', 'min_order_qty', 'max_order_qty',
        'footer_config', 'whatsapp_phone', 'notification_email', 'bank_details', 'store_address',
        'delivery_enabled', 'pickup_enabled', 'payment_methods',
      ],
      [[
        q(settings.id), q(tenant.id), String(settings.plp_page_size), q(settings.currency),
        q(settings.locale), json(settings.branding), q(settings.favicon_url),
        json(settings.promo_banners), json(settings.storefront_features),
        String(settings.min_order_qty), String(settings.max_order_qty),
        json(settings.footer_config), q(settings.whatsapp_phone), q(settings.notification_email),
        json(settings.bank_details), json(settings.store_address), String(settings.delivery_enabled),
        String(settings.pickup_enabled), json(settings.payment_methods),
      ]],
      '(id)'
    )
  );

  out.push(
    insert(
      'categories',
      ['id', 'tenant_id', 'parent_id', 'slug', 'name', 'description', 'image_path', 'sort_order'],
      catalog.categories.map((c) => [
        q(c.id), q(tenant.id), q(c.parentId), q(c.slug), q(c.name), q(c.description),
        q(c.imagePath), String(c.sortOrder),
      ]),
      '(id)'
    )
  );

  // Masters / standard primero para respetar la FK master_product_id.
  const ordered = [
    ...catalog.products.filter((p) => p.type !== 'variation'),
    ...catalog.products.filter((p) => p.type === 'variation'),
  ];
  out.push(
    insert(
      'products',
      [
        'id', 'tenant_id', 'product_type', 'master_product_id', 'sku', 'slug', 'name',
        'short_description', 'description', 'brand', 'primary_image_path', 'video_path',
        'variation_attributes', 'is_online', 'is_searchable', 'created_at',
      ],
      ordered.map((p) => [
        q(p.id), q(tenant.id), q(p.type), q(p.masterId), q(p.sku), q(p.slug), q(p.name),
        q(p.shortDescription), q(p.description), q(p.brand), q(p.primaryImagePath),
        q(p.videoPath), json(p.variationAttributes), String(p.isOnline), String(p.isSearchable),
        q(p.createdAt),
      ]),
      '(id)'
    )
  );

  out.push(
    insert(
      'product_categories',
      ['tenant_id', 'product_id', 'category_id', 'is_primary'],
      Object.entries(catalog.productCategories).flatMap(([productId, categoryIds]) =>
        categoryIds.map((categoryId, i) => [q(tenant.id), q(productId), q(categoryId), String(i === 0)])
      ),
      '(tenant_id, product_id, category_id)'
    )
  );

  out.push(
    insert(
      'product_media',
      ['id', 'tenant_id', 'product_id', 'media_type', 'storage_path', 'alt_text', 'swatch_value', 'sort_order', 'variation_filter'],
      catalog.media.map((m) => [
        q(m.id), q(tenant.id), q(m.productId), q(m.type), q(m.path), q(m.alt),
        q(m.swatchValue), String(m.sortOrder), json(m.variationFilter),
      ]),
      '(id)'
    )
  );

  out.push(
    insert(
      'inventory_records',
      ['id', 'tenant_id', 'product_id', 'allocation', 'reserved', 'perpetual'],
      Object.values(catalog.inventory).map((i) => [
        q(seedUuid(`${tenant.slug}:inventory:${i.productId}`)), q(tenant.id), q(i.productId),
        String(i.atsQuantity), '0', String(i.perpetual),
      ]),
      '(id)'
    )
  );

  const listBookId = seedUuid(`${tenant.slug}:pricebook:list`);
  const saleBookId = seedUuid(`${tenant.slug}:pricebook:sale`);
  out.push(
    insert(
      'pricebooks',
      ['id', 'tenant_id', 'name', 'pricebook_type', 'currency', 'is_active', 'priority'],
      [
        [q(listBookId), q(tenant.id), q('Precios de lista'), q('list'), q(settings.currency), 'true', '0'],
        [q(saleBookId), q(tenant.id), q('Precios de oferta'), q('sale'), q(settings.currency), 'true', '10'],
      ],
      '(id)'
    )
  );

  const entries: string[][] = [];
  for (const price of Object.values(catalog.prices)) {
    if (price.listCents !== null) {
      entries.push([
        q(seedUuid(`${tenant.slug}:pbe:list:${price.productId}`)), q(tenant.id), q(listBookId),
        q(price.productId), String(price.listCents), '1',
      ]);
    }
    if (price.saleCents !== null) {
      entries.push([
        q(seedUuid(`${tenant.slug}:pbe:sale:${price.productId}`)), q(tenant.id), q(saleBookId),
        q(price.productId), String(price.saleCents), '1',
      ]);
    }
  }
  out.push(
    insert(
      'pricebook_entries',
      ['id', 'tenant_id', 'pricebook_id', 'product_id', 'price_cents', 'min_quantity'],
      entries,
      '(id)'
    )
  );

  out.push(
    insert(
      'campaigns',
      ['id', 'tenant_id', 'name', 'description', 'is_active', 'starts_at', 'ends_at'],
      campaigns.map((c) => [
        q(c.id), q(tenant.id), q(c.name), q(c.description),
        String(c.is_active), q(c.starts_at), q(c.ends_at),
      ]),
      '(id)'
    )
  );

  out.push(
    insert(
      'promotions',
      [
        'id', 'tenant_id', 'campaign_id', 'name', 'scope', 'discount_type',
        'discount_value', 'min_order_cents', 'exclusivity', 'priority', 'is_active',
      ],
      promotions.map((p) => [
        q(p.id), q(tenant.id), q(p.campaign_id), q(p.name), q(p.scope),
        q(p.discount_type), String(p.discount_value),
        p.min_order_cents === null ? 'NULL' : String(p.min_order_cents),
        q(p.exclusivity), String(p.priority), String(p.is_active),
      ]),
      '(id)'
    )
  );

  out.push(
    insert(
      'coupons',
      [
        'id', 'tenant_id', 'promotion_id', 'code', 'max_redemptions',
        'redemptions_count', 'is_active', 'starts_at', 'ends_at',
      ],
      coupons.map((c) => [
        q(c.id), q(tenant.id), q(c.promotion_id), q(c.code),
        c.max_redemptions === null ? 'NULL' : String(c.max_redemptions),
        String(c.redemptions_count), String(c.is_active), q(c.starts_at), q(c.ends_at),
      ]),
      '(id)'
    )
  );

  out.push(
    insert(
      'reviews',
      [
        'id', 'tenant_id', 'product_id', 'author_name', 'rating', 'title',
        'comment', 'helpful_yes', 'helpful_no', 'created_at',
      ],
      reviews.map((r) => [
        q(r.id), q(tenant.id), q(r.product_id), q(r.author_name), String(r.rating),
        q(r.title), q(r.comment), String(r.helpful_yes), String(r.helpful_no), q(r.created_at),
      ]),
      '(id)'
    )
  );
}

out.push('COMMIT;', '');

const target = resolve(__dirname, '../supabase/seed.sql');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, out.join('\n'));
console.log(`seed.sql generado: ${target}`);
