import {
  getAttributeDisplayType,
  getAttributeLabel,
  formatAttributeValue,
  getColorHex,
  sortAttributeNames,
} from '../../shared/helpers/attributeDisplay.js';
import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import { resolveProductImages } from '../../shared/helpers/resolveProductImages.js';
import type {
  ProductAttributeGroup,
  ProductFull,
  ProductSwatch,
  ProductTile,
} from '../../shared/types/index.js';
import {
  getCatalogIndex,
  getOnlineVariants,
  isProductEffectivelyOnline,
  type CatalogIndex,
} from '../db/catalogIndex.js';
import type { CatalogProduct } from '../db/catalogTypes.js';
import { getCatalogRepository } from '../db/catalogRepository.js';
import { createProductFullModel } from '../models/productFullModel.js';
import { buildProductTileModel } from '../models/productTileModel.js';
import { inventoryEngine } from './inventoryEngine.js';
import { pricingEngine } from './pricingEngine.js';
import { loadTenantSalesMetrics, type ProductSalesMetric } from './salesMetricsEngine.js';

export interface ProductContext {
  currency?: string;
  locale?: string;
}

export async function loadCatalogIndex(tenantId: string): Promise<CatalogIndex> {
  const snapshot = await getCatalogRepository().getCatalog(tenantId);
  return getCatalogIndex(snapshot);
}

/**
 * Engine de productos (`standard`, `master`, `variation`): arma tiles de PLP y la
 * ficha PDP con selección de variantes, swatches, precio, stock ATS y galería filtrada.
 */
export class ProductEngine {
  // -------------------------------------------------------------------------
  // Tiles (PLP, sugerencias, admin)
  // -------------------------------------------------------------------------
  public buildTile(
    index: CatalogIndex,
    product: CatalogProduct,
    ctx: ProductContext = {},
    salesMetric?: ProductSalesMetric | null
  ): ProductTile {
    const pricing = pricingEngine.resolveProductPricing(index, product);
    const inventory = inventoryEngine.getProductInventory(index, product);
    const productMedia = (index.mediaByProduct.get(product.id) ?? []).filter(
      (m) => m.type === 'image'
    );
    const secondaryImagePath =
      productMedia.find((m) => m.path !== product.primaryImagePath)?.path ?? null;

    return buildProductTileModel(
      {
        id: product.id,
        slug: product.slug,
        sku: product.sku,
        name: product.name,
        short_description: product.shortDescription,
        product_type: product.type,
        brand: product.brand,
        primary_image_path: product.primaryImagePath,
        secondary_image_path: secondaryImagePath,
        category_slugs: this.categorySlugsOf(index, product.id),
        price_from: pricing.priceFrom,
        list_price_cents: pricing.listCents,
        sale_price_cents: pricing.saleCents,
        ats: inventory.ats,
        perpetual: inventory.perpetual,
        swatches: product.type === 'master' ? this.tileSwatches(index, product) : [],
        sold_count: salesMetric?.soldCount ?? 0,
        category_rank: salesMetric?.bestCategoryRank ?? null,
        is_best_seller: salesMetric?.isBestSeller ?? false,
      },
      ctx
    );
  }

  // -------------------------------------------------------------------------
  // PDP: GET /api/product/:slug
  // -------------------------------------------------------------------------
  public async getProductBySlug(
    tenantId: string,
    slug: string,
    selection: Record<string, string> = {},
    ctx: ProductContext = {}
  ): Promise<ProductFull | null> {
    const index = await loadCatalogIndex(tenantId);
    const sales = await loadTenantSalesMetrics(tenantId, index);
    return this.buildFull(index, slug, selection, undefined, ctx, sales.byProductId);
  }

  // -------------------------------------------------------------------------
  // PDP: GET /api/product/variation
  // -------------------------------------------------------------------------
  public async resolveVariation(
    tenantId: string,
    slug: string,
    selection: Record<string, string>,
    changedAttribute: string | undefined,
    ctx: ProductContext = {}
  ): Promise<ProductFull | null> {
    const index = await loadCatalogIndex(tenantId);
    const sales = await loadTenantSalesMetrics(tenantId, index);
    return this.buildFull(index, slug, selection, changedAttribute, ctx, sales.byProductId);
  }

  // -------------------------------------------------------------------------
  // Internos
  // -------------------------------------------------------------------------
  private buildFull(
    index: CatalogIndex,
    slug: string,
    requestedSelection: Record<string, string>,
    changedAttribute: string | undefined,
    ctx: ProductContext,
    salesByProductId?: Map<string, ProductSalesMetric>
  ): ProductFull | null {
    let product = index.bySlug.get(slug);
    if (!product) return null;
    if (!isProductEffectivelyOnline(product)) return null;

    let selection = requestedSelection;
    // Un slug de variación abre la ficha del master con esa variante preseleccionada.
    if (product.type === 'variation') {
      const master = product.masterId ? index.byId.get(product.masterId) : undefined;
      if (!master || !isProductEffectivelyOnline(master)) return null;
      selection = { ...product.variationAttributes };
      changedAttribute = undefined;
      product = master;
    }
    if (!product.isOnline) return null;

    let variant: CatalogProduct = product;
    let attributes: ProductAttributeGroup[] = [];
    let selected: Record<string, string> = {};

    if (product.type === 'master') {
      const variants = getOnlineVariants(index, product);
      if (variants.length === 0) return null;

      variant = this.pickVariant(index, variants, selection, changedAttribute);
      selected = { ...variant.variationAttributes };
      attributes = this.buildAttributeGroups(index, variants, selected);
    }

    const pricing = pricingEngine.resolveVariantPricing(index, variant.id);
    const inventory = inventoryEngine.getVariantInventory(index, variant.id);

    const gallery = this.filterGallery(index, product, variant, selected);
    const videoPath =
      product.videoPath ??
      (index.mediaByProduct.get(product.id) ?? []).find((m) => m.type === 'video')?.path ??
      null;

    const categories = (index.snapshot.productCategories[product.id] ?? [])
      .map((id) => index.categoriesById.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({ slug: c.slug, name: c.name }));

    const salesMetric = salesByProductId?.get(product.id);

    return createProductFullModel(
      {
        id: product.id,
        slug: product.slug,
        sku: variant.sku,
        name: product.name,
        short_description: product.shortDescription,
        description: product.description,
        product_type: product.type,
        brand: product.brand,
        primary_image_path: gallery[0]?.path ?? product.primaryImagePath,
        category_slugs: categories.map((c) => c.slug),
        price_from: false,
        list_price_cents: pricing.listCents,
        sale_price_cents: pricing.saleCents,
        ats: inventory.ats,
        perpetual: inventory.perpetual,
        sold_count: salesMetric?.soldCount ?? 0,
        category_rank: salesMetric?.bestCategoryRank ?? null,
        is_best_seller: salesMetric?.isBestSeller ?? false,
        master_product_id: product.type === 'master' ? product.id : null,
        variant_id: variant.id,
        variation_attributes: variant.variationAttributes,
        selected_attributes: selected,
        attributes,
        categories,
        video_path: videoPath,
        gallery: gallery.map((m) => ({
          id: m.id,
          type: m.type,
          path: m.path,
          alt: m.alt,
          swatch_value: m.swatchValue,
          variation_filter: m.variationFilter,
          sort_order: m.sortOrder,
        })),
      },
      ctx
    );
  }

  /**
   * Elige la variante que mejor coincide con la selección. Si se indica el atributo que
   * acaba de cambiar, ese valor es obligatorio (si existe) y el resto se ajusta al más cercano.
   */
  private pickVariant(
    index: CatalogIndex,
    variants: CatalogProduct[],
    selection: Record<string, string>,
    changed?: string
  ): CatalogProduct {
    let pool = variants;
    if (changed && selection[changed] !== undefined) {
      const forced = variants.filter((v) => v.variationAttributes[changed] === selection[changed]);
      if (forced.length > 0) pool = forced;
    }

    let best = pool[0];
    let bestScore = -1;
    let bestInStock = false;
    for (const variant of pool) {
      const score = Object.entries(selection).filter(
        ([name, value]) => variant.variationAttributes[name] === value
      ).length;
      const inStock = inventoryEngine.getVariantInventory(index, variant.id).inStock;
      if (score > bestScore || (score === bestScore && inStock && !bestInStock)) {
        best = variant;
        bestScore = score;
        bestInStock = inStock;
      }
    }
    return best;
  }

  private buildAttributeGroups(
    index: CatalogIndex,
    variants: CatalogProduct[],
    selected: Record<string, string>
  ): ProductAttributeGroup[] {
    const names = sortAttributeNames(
      Array.from(new Set(variants.flatMap((v) => Object.keys(v.variationAttributes))))
    );

    return names.map((name) => {
      const displayType = getAttributeDisplayType(name);
      const values = Array.from(
        new Set(variants.map((v) => v.variationAttributes[name]).filter(Boolean))
      );

      return {
        id: name,
        label: getAttributeLabel(name),
        displayType,
        values: values.map((value) => {
          const matching = variants.filter(
            (v) =>
              v.variationAttributes[name] === value &&
              names.every((other) => other === name || v.variationAttributes[other] === selected[other])
          );
          return {
            value,
            label: formatAttributeValue(name, value),
            swatchHex: displayType === 'swatch' ? getColorHex(value) : null,
            selected: selected[name] === value,
            selectable: matching.length > 0,
            inStock: matching.some((v) => inventoryEngine.getVariantInventory(index, v.id).inStock),
          };
        }),
      };
    });
  }

  /** Galería resuelta con cascada de herencia (variación -> master por color -> master base). */
  private filterGallery(
    index: CatalogIndex,
    product: CatalogProduct,
    variant: CatalogProduct,
    selected: Record<string, string>
  ) {
    const masterImages = (index.mediaByProduct.get(product.id) ?? []).filter(
      (m) => m.type === 'image'
    );
    const variantImages =
      variant.id === product.id
        ? []
        : (index.mediaByProduct.get(variant.id) ?? []).filter((m) => m.type === 'image');

    const mergedAttrs =
      Object.keys(variant.variationAttributes).length > 0
        ? { ...selected, ...variant.variationAttributes }
        : selected;

    const resolved = resolveProductImages(
      { media: variantImages, variationAttributes: mergedAttrs },
      { media: masterImages }
    );
    return resolved.images;
  }

  private categorySlugsOf(index: CatalogIndex, productId: string): string[] {
    return (index.snapshot.productCategories[productId] ?? [])
      .map((id) => index.categoriesById.get(id)?.slug)
      .filter((slug): slug is string => Boolean(slug));
  }

  private tileSwatches(index: CatalogIndex, master: CatalogProduct): ProductSwatch[] {
    const variants = getOnlineVariants(index, master);
    const masterMedia = (index.mediaByProduct.get(master.id) ?? []).filter(
      (m) => m.type === 'image'
    );
    const colors = Array.from(
      new Set(variants.map((v) => v.variationAttributes.color).filter(Boolean))
    );

    return colors.map((value) => {
      const matchingVariant = variants.find((v) => v.variationAttributes.color === value);
      const variantMedia = matchingVariant
        ? (index.mediaByProduct.get(matchingVariant.id) ?? []).filter((m) => m.type === 'image')
        : [];
      const resolved = resolveProductImages(
        { media: variantMedia, variationAttributes: { color: value } },
        { media: masterMedia }
      );
      const imagePath = resolved.images[0]?.path ?? matchingVariant?.primaryImagePath ?? null;

      return {
        attributeName: 'color',
        value,
        label: formatAttributeValue('color', value),
        selectable: true,
        selected: false,
        swatchHex: getColorHex(value),
        swatchImagePath: imagePath,
        swatchImageUrl: imagePath ? getDisImageUrl(imagePath, 'plp') : null,
        variationId: matchingVariant?.id,
      };
    });
  }
}

export const productEngine = new ProductEngine();
