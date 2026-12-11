/**
 * Exporta TODOS los datos reales actuales del entorno local de Heccom
 * hacia `supabase/seed.sql` (idempotente con ON CONFLICT DO UPDATE).
 *
 * Uso:
 *   npx tsx scripts/export-local-to-seed-sql.ts
 *   npm run seed:generate
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMockOrdersForTenant } from '../src/server/db/cartRepository.js';
import { listContentAssets } from '../src/server/db/contentAssetsStore.js';
import { getCustomerGroups, getCustomerStore } from '../src/server/db/customerStore.js';
import { listFeedbackTickets } from '../src/server/db/feedbackStore.js';
import { getSeedTenants, seedUuid } from '../src/server/db/seedData.js';
import { getSystemObjectDetail, listSystemObjects } from '../src/server/db/systemObjectsStore.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const q = (value: string | null | undefined): string =>
  value === null || value === undefined ? 'NULL' : `'${value.replace(/'/g, "''")}'`;

const num = (value: number | null | undefined): string =>
  value === null || value === undefined ? 'NULL' : String(value);

const bool = (value: boolean | null | undefined): string => (value ? 'true' : 'false');

const json = (value: unknown): string => `${q(JSON.stringify(value))}::jsonb`;

function upsert(
  table: string,
  columns: string[],
  rows: string[][],
  conflictCols: string[],
  updateCols?: string[]
): string {
  if (rows.length === 0) return '';
  const values = rows.map((r) => `  (${r.join(', ')})`).join(',\n');
  const conflictTarget = `(${conflictCols.join(', ')})`;
  const colsToUpdate =
    updateCols ?? columns.filter((col) => !conflictCols.includes(col) && col !== 'created_at');
  if (colsToUpdate.length === 0) {
    return `INSERT INTO public.${table} (${columns.join(', ')}) VALUES\n${values}\nON CONFLICT ${conflictTarget} DO NOTHING;\n`;
  }
  const setClause = colsToUpdate.map((col) => `${col} = EXCLUDED.${col}`).join(', ');
  return `INSERT INTO public.${table} (${columns.join(', ')}) VALUES\n${values}\nON CONFLICT ${conflictTarget} DO UPDATE SET ${setClause};\n`;
}

const out: string[] = [
  '-- ============================================================================',
  '-- Heccom — Seed completo del entorno local (GENERADO AUTOMÁTICAMENTE)',
  '-- Script: scripts/export-local-to-seed-sql.ts',
  '-- Requiere ejecutar previamente las migraciones 001 a 008 en Supabase.',
  '-- Ejecutar con un rol sin restricciones RLS (postgres / service_role).',
  '-- Idempotente: utiliza ON CONFLICT (...) DO UPDATE para re-ejecución segura.',
  '-- ============================================================================',
  '',
  'BEGIN;',
  '',
];

for (const { tenant, settings, catalog, campaigns, promotions, coupons, reviews } of getSeedTenants()) {
  out.push('-- ---------------------------------------------------------------------------');
  out.push(`-- Tenant: ${tenant.slug} (${tenant.name})`);
  out.push('-- ---------------------------------------------------------------------------');

  // 1. Tenants
  out.push(
    upsert(
      'tenants',
      ['id', 'slug', 'name', 'custom_domain', 'status'],
      [[q(tenant.id), q(tenant.slug), q(tenant.name), q(tenant.custom_domain), q(tenant.status)]],
      ['id']
    )
  );

  // 2. Tenant Settings (Site Preferences)
  out.push(
    upsert(
      'tenant_settings',
      [
        'id',
        'tenant_id',
        'plp_page_size',
        'currency',
        'locale',
        'branding',
        'favicon_url',
        'promo_banners',
        'storefront_features',
        'min_order_qty',
        'max_order_qty',
        'free_shipping_min_cents',
        'footer_config',
        'whatsapp_phone',
        'notification_email',
        'bank_details',
        'store_address',
        'delivery_enabled',
        'pickup_enabled',
        'payment_methods',
        'custom_attributes',
      ],
      [
        [
          q(settings.id),
          q(tenant.id),
          num(settings.plp_page_size),
          q(settings.currency),
          q(settings.locale),
          json(settings.branding ?? {}),
          q(settings.favicon_url),
          json(settings.promo_banners ?? []),
          json(settings.storefront_features ?? {}),
          num(settings.min_order_qty ?? 1),
          num(settings.max_order_qty ?? 10),
          num(settings.free_shipping_min_cents ?? null),
          json(settings.footer_config ?? {}),
          q(settings.whatsapp_phone),
          q(settings.notification_email),
          json(settings.bank_details ?? {}),
          json(settings.store_address ?? {}),
          bool(settings.delivery_enabled),
          bool(settings.pickup_enabled),
          json(settings.payment_methods ?? {}),
          json(settings.custom_attributes ?? {}),
        ],
      ],
      ['id']
    )
  );

  // 3. Categories (padres antes que hijos)
  const orderedCategories = [
    ...catalog.categories.filter((c) => !c.parentId),
    ...catalog.categories.filter((c) => Boolean(c.parentId)),
  ];
  out.push(
    upsert(
      'categories',
      ['id', 'tenant_id', 'parent_id', 'slug', 'name', 'description', 'image_path', 'sort_order'],
      orderedCategories.map((c) => [
        q(c.id),
        q(tenant.id),
        q(c.parentId),
        q(c.slug),
        q(c.name),
        q(c.description),
        q(c.imagePath),
        num(c.sortOrder),
      ]),
      ['id']
    )
  );

  // 4. Products (Standard y Master antes que Variations por FK master_product_id)
  const orderedProducts = [
    ...catalog.products.filter((p) => p.type !== 'variation'),
    ...catalog.products.filter((p) => p.type === 'variation'),
  ];
  out.push(
    upsert(
      'products',
      [
        'id',
        'tenant_id',
        'product_type',
        'master_product_id',
        'sku',
        'slug',
        'name',
        'short_description',
        'description',
        'brand',
        'primary_image_path',
        'video_path',
        'variation_attributes',
        'custom_attributes',
        'is_online',
        'is_searchable',
        'created_at',
      ],
      orderedProducts.map((p) => [
        q(p.id),
        q(tenant.id),
        q(p.type),
        q(p.masterId),
        q(p.sku),
        q(p.slug),
        q(p.name),
        q(p.shortDescription),
        q(p.description),
        q(p.brand),
        q(p.primaryImagePath),
        q(p.videoPath),
        json(p.variationAttributes ?? {}),
        json(p.customAttributes ?? {}),
        bool(p.isOnline),
        bool(p.isSearchable),
        q(p.createdAt),
      ]),
      ['id']
    )
  );

  // 5. Product Categories
  out.push(
    upsert(
      'product_categories',
      ['tenant_id', 'product_id', 'category_id', 'is_primary'],
      Object.entries(catalog.productCategories).flatMap(([productId, categoryIds]) =>
        categoryIds.map((categoryId, idx) => [
          q(tenant.id),
          q(productId),
          q(categoryId),
          bool(idx === 0),
        ])
      ),
      ['tenant_id', 'product_id', 'category_id']
    )
  );

  // 6. Product Media
  out.push(
    upsert(
      'product_media',
      [
        'id',
        'tenant_id',
        'product_id',
        'media_type',
        'storage_path',
        'alt_text',
        'swatch_value',
        'sort_order',
        'variation_filter',
      ],
      catalog.media.map((m) => [
        q(m.id),
        q(tenant.id),
        q(m.productId),
        q(m.type),
        q(m.path),
        q(m.alt),
        q(m.swatchValue),
        num(m.sortOrder),
        json(m.variationFilter ?? {}),
      ]),
      ['id']
    )
  );

  // 7. Inventory Records
  out.push(
    upsert(
      'inventory_records',
      ['id', 'tenant_id', 'product_id', 'allocation', 'reserved', 'perpetual', 'low_stock_threshold'],
      Object.values(catalog.inventory).map((i) => [
        q(seedUuid(`${tenant.slug}:inventory:${i.productId}`)),
        q(tenant.id),
        q(i.productId),
        num(i.atsQuantity),
        '0',
        bool(i.perpetual),
        num(i.lowStockThreshold ?? 3),
      ]),
      ['id']
    )
  );

  // 8. Pricebooks & Pricebook Entries
  const listBookId = seedUuid(`${tenant.slug}:pricebook:list`);
  const saleBookId = seedUuid(`${tenant.slug}:pricebook:sale`);
  out.push(
    upsert(
      'pricebooks',
      ['id', 'tenant_id', 'name', 'pricebook_type', 'currency', 'is_active', 'priority'],
      [
        [q(listBookId), q(tenant.id), q('Precios de lista'), q('list'), q(settings.currency), 'true', '0'],
        [q(saleBookId), q(tenant.id), q('Precios de oferta'), q('sale'), q(settings.currency), 'true', '10'],
      ],
      ['id']
    )
  );

  const priceEntries: string[][] = [];
  for (const price of Object.values(catalog.prices)) {
    if (price.listCents !== null) {
      priceEntries.push([
        q(seedUuid(`${tenant.slug}:pbe:list:${price.productId}`)),
        q(tenant.id),
        q(listBookId),
        q(price.productId),
        num(price.listCents),
        '1',
      ]);
    }
    if (price.saleCents !== null) {
      priceEntries.push([
        q(seedUuid(`${tenant.slug}:pbe:sale:${price.productId}`)),
        q(tenant.id),
        q(saleBookId),
        q(price.productId),
        num(price.saleCents),
        '1',
      ]);
    }
  }
  out.push(
    upsert(
      'pricebook_entries',
      ['id', 'tenant_id', 'pricebook_id', 'product_id', 'price_cents', 'min_quantity'],
      priceEntries,
      ['id']
    )
  );

  // 9. Campaigns, Promotions & Coupons
  out.push(
    upsert(
      'campaigns',
      ['id', 'tenant_id', 'name', 'description', 'is_active', 'starts_at', 'ends_at'],
      campaigns.map((c) => [
        q(c.id),
        q(tenant.id),
        q(c.name),
        q(c.description),
        bool(c.is_active),
        q(c.starts_at),
        q(c.ends_at),
      ]),
      ['id']
    )
  );

  out.push(
    upsert(
      'promotions',
      [
        'id',
        'tenant_id',
        'campaign_id',
        'name',
        'scope',
        'discount_type',
        'discount_value',
        'min_order_cents',
        'exclusivity',
        'priority',
        'is_active',
      ],
      promotions.map((p) => [
        q(p.id),
        q(tenant.id),
        q(p.campaign_id),
        q(p.name),
        q(p.scope),
        q(p.discount_type),
        num(p.discount_value),
        num(p.min_order_cents),
        q(p.exclusivity),
        num(p.priority),
        bool(p.is_active),
      ]),
      ['id']
    )
  );

  out.push(
    upsert(
      'coupons',
      [
        'id',
        'tenant_id',
        'promotion_id',
        'code',
        'max_redemptions',
        'redemptions_count',
        'is_active',
        'starts_at',
        'ends_at',
      ],
      coupons.map((c) => [
        q(c.id),
        q(tenant.id),
        q(c.promotion_id),
        q(c.code),
        num(c.max_redemptions),
        num(c.redemptions_count),
        bool(c.is_active),
        q(c.starts_at),
        q(c.ends_at),
      ]),
      ['id']
    )
  );

  // 10. Reviews
  out.push(
    upsert(
      'reviews',
      [
        'id',
        'tenant_id',
        'product_id',
        'author_name',
        'rating',
        'title',
        'comment',
        'helpful_yes',
        'helpful_no',
        'created_at',
      ],
      reviews.map((r) => [
        q(r.id),
        q(tenant.id),
        q(r.product_id),
        q(r.author_name),
        num(r.rating),
        q(r.title),
        q(r.comment),
        num(r.helpful_yes),
        num(r.helpful_no),
        q(r.created_at),
      ]),
      ['id']
    )
  );

  // 11. Banners (tabla normalizada en v1.0)
  const promoBanners = settings.promo_banners ?? [];
  if (promoBanners.length > 0) {
    out.push(
      upsert(
        'banners',
        ['id', 'tenant_id', 'text', 'active', 'sort_order'],
        promoBanners.map((b, idx) => [
          q(seedUuid(`${tenant.slug}:banner:${b.id ?? idx + 1}`)),
          q(tenant.id),
          q(b.text),
          bool(b.active !== false),
          num(idx),
        ]),
        ['id']
      )
    );
  }

  // 12. Customer Groups, Customers, Customer Addresses & Group Members (esquema normalizado v1.0)
  const customerGroups = getCustomerGroups(tenant.slug);
  out.push(
    upsert(
      'customer_groups',
      ['id', 'tenant_id', 'name', 'description', 'created_at'],
      customerGroups.map((g) => [
        q(g.id),
        q(tenant.id),
        q(g.name),
        q(g.description ?? ''),
        q(g.createdAt),
      ]),
      ['tenant_id', 'id']
    )
  );

  const customers = [...getCustomerStore(tenant.slug)].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );
  out.push(
    upsert(
      'customers',
      [
        'id',
        'tenant_id',
        'customer_no',
        'enabled',
        'first_name',
        'last_name',
        'name',
        'email',
        'phone',
        'password_hash',
        'custom_attributes',
        'last_login_at',
        'created_at',
      ],
      customers.map((c, idx) => [
        q(seedUuid(`${tenant.slug}:customer:${c.email}`)),
        q(tenant.id),
        q(String(idx + 1).padStart(8, '0')),
        bool(c.enabled),
        q(c.firstName),
        q(c.lastName),
        q(c.name),
        q(c.email),
        q(c.phone),
        q(c.passwordHash),
        json(c.customAttributes ?? {}),
        q(c.lastLoginAt),
        q(c.createdAt),
      ]),
      ['tenant_id', 'email']
    )
  );

  const addressRows = customers.flatMap((c) => {
    const cId = seedUuid(`${tenant.slug}:customer:${c.email}`);
    return (c.addresses ?? []).map((a) => [
      q(a.id),
      q(tenant.id),
      q(cId),
      q(a.label ?? ''),
      q(a.recipientName ?? c.name),
      q(a.firstName ?? c.firstName),
      q(a.lastName ?? c.lastName),
      q(a.phone ?? c.phone),
      q(a.street ?? ''),
      q(a.extNumber ?? ''),
      q(a.intNumber ?? ''),
      q(a.neighborhood ?? ''),
      q(a.city ?? ''),
      q(a.state ?? ''),
      q(a.postalCode ?? ''),
      q(a.country ?? 'México'),
      q(a.references ?? ''),
      q(a.rfc ?? ''),
      bool(a.isDefaultShipping),
      bool(a.isDefaultBilling),
    ]);
  });
  out.push(
    upsert(
      'customer_addresses',
      [
        'id',
        'tenant_id',
        'customer_id',
        'label',
        'recipient_name',
        'first_name',
        'last_name',
        'phone',
        'street',
        'ext_number',
        'int_number',
        'neighborhood',
        'city',
        'state',
        'postal_code',
        'country',
        'references_note',
        'rfc',
        'is_default_shipping',
        'is_default_billing',
      ],
      addressRows,
      ['tenant_id', 'customer_id', 'id']
    )
  );

  const groupMemberRows = customers.flatMap((c) => {
    const cId = seedUuid(`${tenant.slug}:customer:${c.email}`);
    return (c.groups ?? []).map((groupId) => [q(tenant.id), q(groupId), q(cId)]);
  });
  out.push(
    upsert(
      'customer_group_members',
      ['tenant_id', 'group_id', 'customer_id'],
      groupMemberRows,
      ['tenant_id', 'group_id', 'customer_id']
    )
  );

  // 12. Orders & Order Items (si existen órdenes locales)
  const orders = getMockOrdersForTenant(tenant.id);
  if (orders.length > 0) {
    out.push(
      upsert(
        'orders',
        [
          'id',
          'tenant_id',
          'customer_id',
          'order_number',
          'status',
          'payment_status',
          'payment_method',
          'fulfillment_method',
          'customer_name',
          'customer_email',
          'customer_phone',
          'shipping_address',
          'billing_address',
          'currency',
          'subtotal_cents',
          'discount_cents',
          'shipping_cents',
          'total_cents',
          'applied_coupons',
          'notes',
          'created_at',
        ],
        orders.map((o) => [
          q(o.id),
          q(tenant.id),
          q(o.customer_id ?? null),
          q(o.order_number),
          q(o.status),
          q(o.payment_status),
          q(o.payment_method),
          q(o.fulfillment_method),
          q(o.customer_name),
          q(o.customer_email),
          q(o.customer_phone),
          json(o.shipping_address),
          json(o.billing_address ?? null),
          q(o.currency),
          num(o.subtotal_cents),
          num(o.discount_cents),
          num(o.shipping_cents),
          num(o.total_cents),
          json(o.applied_coupons ?? []),
          q(o.notes),
          q(o.created_at),
        ]),
        ['id']
      )
    );

    const allItems = orders.flatMap((o) => o.items ?? []);
    if (allItems.length > 0) {
      out.push(
        upsert(
          'order_items',
          [
            'id',
            'tenant_id',
            'order_id',
            'product_id',
            'sku',
            'product_name',
            'quantity',
            'unit_price_cents',
            'line_total_cents',
            'variation_attributes',
          ],
          allItems.map((it) => [
            q(it.id),
            q(tenant.id),
            q(it.order_id),
            q(it.product_id),
            q(it.sku),
            q(it.product_name),
            num(it.quantity),
            num(it.unit_price_cents),
            num(it.line_total_cents),
            json(it.variation_attributes ?? {}),
          ]),
          ['id']
        )
      );
    }
  }

  // 13. Content Assets / Slots (top-promo-bar ya sin cta_url)
  const contentAssets = listContentAssets(tenant.id, tenant, settings);
  out.push(
    upsert(
      'content_assets',
      [
        'id',
        'tenant_id',
        'name',
        'description',
        'slot_type',
        'is_online',
        'online_from',
        'online_to',
        'body',
        'custom_fields',
        'custom_attributes',
        'created_at',
      ],
      contentAssets.map((a) => [
        q(a.id),
        q(tenant.id),
        q(a.name),
        q(a.description),
        q(a.slotType),
        bool(a.isOnline),
        q(a.onlineFrom),
        q(a.onlineTo),
        q(a.body),
        json(a.customFields ?? []),
        json(a.customAttributes ?? {}),
        q(a.createdAt),
      ]),
      ['tenant_id', 'id']
    )
  );

  // 14. System Object Types
  const sysObjects = listSystemObjects(tenant.id).map((s) =>
    getSystemObjectDetail(tenant.id, s.objectType)
  );
  out.push(
    upsert(
      'system_object_types',
      ['object_type', 'tenant_id', 'attribute_definitions', 'attribute_groups'],
      sysObjects.map((so) => [
        q(so.objectType),
        q(tenant.id),
        json(so.attributeDefinitions),
        json(so.groups),
      ]),
      ['tenant_id', 'object_type']
    )
  );

  // 15. Feedback Tickets & Ticket Comments (esquema normalizado v1.0)
  const { items: tickets } = listFeedbackTickets(tenant.slug);
  out.push(
    upsert(
      'feedback_tickets',
      [
        'id',
        'tenant_id',
        'type',
        'category',
        'bug_area',
        'priority',
        'assignee',
        'rating',
        'message',
        'steps_to_reproduce',
        'actual_result',
        'expected_result',
        'contact_email',
        'contact_phone',
        'contact_info',
        'attachment_url',
        'attachment_type',
        'metadata',
        'status',
        'internal_notes',
        'created_at',
      ],
      tickets.map((t) => [
        q(t.id),
        q(tenant.id),
        q(t.type),
        q(t.category),
        q(t.bugArea ?? null),
        q(t.priority),
        q(t.assignee),
        num(t.rating ?? null),
        q(t.message),
        q(t.stepsToReproduce ?? null),
        q(t.actualResult ?? null),
        q(t.expectedResult ?? null),
        q(t.contactEmail ?? null),
        q(t.contactPhone ?? null),
        q(t.contactInfo ?? null),
        q(t.attachmentUrl ?? null),
        q(t.attachmentType ?? null),
        json(t.metadata),
        q(t.status),
        q(t.internalNotes ?? ''),
        q(t.metadata.createdAt),
      ]),
      ['tenant_id', 'id']
    )
  );

  const commentRows = tickets.flatMap((t) =>
    (t.comments ?? []).map((c, idx) => [
      q(seedUuid(`${tenant.slug}:ticket_comment:${t.id}:${idx}`)),
      q(tenant.id),
      q(t.id),
      q(c.author),
      q(c.text),
      bool(c.isSystemEvent),
      q(c.createdAt),
    ])
  );
  out.push(
    upsert(
      'ticket_comments',
      ['id', 'tenant_id', 'ticket_id', 'author', 'text', 'is_system_event', 'created_at'],
      commentRows,
      ['id']
    )
  );
}

out.push('COMMIT;', '');

const target = resolve(__dirname, '../supabase/seed.sql');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, out.join('\n'), 'utf8');
console.log(`[Heccom] supabase/seed.sql generado exitosamente (${target})`);
