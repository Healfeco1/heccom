import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getDisImageUrl } from '@shared/helpers/disImageHelper';
import {
  resolveProductImages,
  type ImageInheritanceSource,
} from '@shared/helpers/resolveProductImages';
import type { ProductType } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { CustomAttributesSection } from '../components/CustomAttributesSection';
import { useAdminBreadcrumb } from '../layout/AdminBreadcrumbContext';
import { useAdminTenant } from '../layout/AdminTenantContext';
import {
  ImageManagerModal,
  type ProductMediaItem,
  type VariantScopeOption,
} from './ImageManagerModal';

interface CategoryOption {
  id: string;
  slug: string;
  name: string;
}

interface RelatedProductOption {
  id: string;
  sku: string;
  name: string;
  primaryImageUrl: string;
}

interface VariantRow {
  id?: string;
  sku: string;
  color: string;
  colorHex: string;
  size: string;
  priceMxn: string;
  atsInput: string;
  isOnline: boolean;
}

interface ProductFormState {
  sku: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  productType: ProductType;
  masterProduct: { id: string; sku: string; name: string } | null;
  variationAttributes: Record<string, string>;
  isOnline: boolean;
  onlineFrom: string;
  onlineTo: string;
  isOnSale: boolean;
  listPriceMxn: string;
  salePriceMxn: string;
  ats: number;
  perpetual: boolean;
  lowStockThreshold: number;
  categoryIds: string[];
  primaryCategoryId: string | null;
  media: ProductMediaItem[];
  videoPath: string;
  variants: VariantRow[];
  recommendedProductIds: string[];
  customAttributes: Record<string, unknown>;
}

interface AdminProductDetailResponse {
  product: {
    id: string;
    sku: string;
    slug: string;
    name: string;
    shortDescription: string;
    description: string;
    productType: ProductType;
    masterId: string | null;
    masterProduct: { id: string; sku: string; name: string } | null;
    variationAttributes: Record<string, string>;
    isOnline: boolean;
    onlineFrom: string;
    onlineTo: string;
    isSearchable: boolean;
    categoryIds: string[];
    primaryCategoryId: string | null;
    listCents: number | null;
    saleCents: number | null;
    ats: number;
    perpetual: boolean;
    lowStockThreshold: number | null;
    videoPath: string;
    recommendedProductIds: string[];
    customAttributes: Record<string, unknown>;
    media: Array<{
      id: string;
      path: string;
      alt: string;
      title?: string;
      colorFilter: string;
      sortOrder: number;
    }>;
    inheritedMedia?: Array<{
      id: string;
      path: string;
      alt: string;
      title?: string;
      colorFilter: string;
      sortOrder: number;
    }>;
    imageSource?: ImageInheritanceSource;
    inheritedColor?: string | null;
    variants: Array<{
      id: string;
      sku: string;
      slug: string;
      color: string;
      colorHex: string;
      size: string;
      listCents: number | null;
      saleCents: number | null;
      ats: number;
      perpetual: boolean;
      isOnline: boolean;
    }>;
  };
  categories: CategoryOption[];
  availableProducts?: RelatedProductOption[];
}

type EditorTab =
  | 'general'
  | 'variations'
  | 'pricing'
  | 'inventory'
  | 'categories'
  | 'recommendations';

const PRODUCT_TABS: Array<{ id: EditorTab; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'variations', label: 'Variations' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'categories', label: 'Categories' },
  { id: 'recommendations', label: 'Recommendations' },
];

const EMPTY_FORM: ProductFormState = {
  sku: '',
  name: '',
  slug: '',
  shortDescription: '',
  description: '',
  productType: 'standard',
  masterProduct: null,
  variationAttributes: {},
  isOnline: true,
  onlineFrom: '',
  onlineTo: '',
  isOnSale: false,
  listPriceMxn: '',
  salePriceMxn: '',
  ats: 10,
  perpetual: false,
  lowStockThreshold: 5,
  categoryIds: [],
  primaryCategoryId: null,
  media: [],
  videoPath: '',
  variants: [],
  recommendedProductIds: [],
  customAttributes: {},
};

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500';

function centsToMxnInput(cents: number | null): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toFixed(2);
}

function mxnInputToCents(val: string): number | null {
  const clean = val.trim();
  if (!clean) return null;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

function isoToDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function datetimeLocalToIso(localVal: string): string | null {
  const clean = localVal.trim();
  if (!clean) return null;
  const d = new Date(clean);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function isEditorTab(value: string | null): value is EditorTab {
  return PRODUCT_TABS.some((t) => t.id === value);
}

function productTypeBadgeInfo(type: ProductType): { label: string; className: string } {
  if (type === 'master') {
    return {
      label: 'Variation Base Product',
      className: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300',
    };
  }
  if (type === 'variation') {
    return {
      label: 'Variation Product',
      className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    };
  }
  return {
    label: 'Product',
    className: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
  };
}

export function AdminProductEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tenantSlug } = useAdminTenant();
  const { setTailLabel } = useAdminBreadcrumb();

  const tabParam = searchParams.get('tab');
  const activeTab: EditorTab = isEditorTab(tabParam) ? tabParam : 'general';

  const setActiveTab = (next: EditorTab) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [initialForm, setInitialForm] = useState<ProductFormState>(EMPTY_FORM);

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [availableProducts, setAvailableProducts] = useState<RelatedProductOption[]>([]);
  const [inheritedMedia, setInheritedMedia] = useState<ProductMediaItem[]>([]);
  const [inheritedColor, setInheritedColor] = useState<string | null>(null);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageModalInitialScope, setImageModalInitialScope] = useState('');

  // Generador rápido de variantes
  const [genColors, setGenColors] = useState('negro, blanco');
  const [genSizes, setGenSizes] = useState('S, M, L');

  // Estado UI
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<'copy' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Breadcrumb dinámico (<SKU> - <Tab>)
  useEffect(() => {
    const tabLabel = PRODUCT_TABS.find((t) => t.id === activeTab)?.label ?? 'General';
    const prefix = isNew ? form.sku.trim() || 'Nuevo producto' : form.sku.trim() || id || 'Producto';
    setTailLabel(`${prefix} - ${tabLabel}`);
    return () => setTailLabel(null);
  }, [activeTab, form.sku, id, isNew, setTailLabel]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setToast(null);

    if (isNew) {
      apiFetch<{
        items: Array<{
          id: string;
          sku: string;
          name: string;
          primaryImageUrl: string;
          productType: ProductType;
        }>;
        categories: CategoryOption[];
      }>('/admin/products', {
        params: { page: 1, pageSize: 'all' },
        headers: { 'x-tenant-slug': tenantSlug },
        signal: controller.signal,
      })
        .then((res) => {
          const cats = res.categories ?? [];
          setCategories(cats);
          setAvailableProducts(
            (res.items ?? [])
              .filter((p) => p.productType !== 'variation')
              .map((p) => ({
                id: p.id,
                sku: p.sku,
                name: p.name,
                primaryImageUrl: p.primaryImageUrl,
              }))
          );
          const fresh: ProductFormState = {
            ...EMPTY_FORM,
            categoryIds: cats[0] ? [cats[0].id] : [],
            primaryCategoryId: cats[0]?.id ?? null,
          };
          setForm(fresh);
          setInitialForm(fresh);
          setLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setLoading(false);
        });
      return () => controller.abort();
    }

    apiFetch<AdminProductDetailResponse>(`/admin/products/${encodeURIComponent(id)}`, {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then(({ product, categories: cats, availableProducts: related }) => {
        setCategories(cats ?? []);
        setAvailableProducts(related ?? []);
        setInheritedMedia(
          (product.inheritedMedia ?? []).map((m) => ({
            id: m.id,
            path: m.path,
            alt: m.alt,
            title: m.title ?? '',
            colorFilter: m.colorFilter,
          }))
        );
        setInheritedColor(product.inheritedColor ?? null);
        const hydrated: ProductFormState = {
          sku: product.sku,
          name: product.name,
          slug: product.slug,
          shortDescription: product.shortDescription ?? '',
          description: product.description ?? '',
          productType: product.productType,
          masterProduct: product.masterProduct ?? null,
          variationAttributes: product.variationAttributes ?? {},
          isOnline: product.isOnline,
          onlineFrom: isoToDatetimeLocal(product.onlineFrom),
          onlineTo: isoToDatetimeLocal(product.onlineTo),
          isOnSale: product.saleCents !== null && product.saleCents > 0,
          listPriceMxn: centsToMxnInput(product.listCents),
          salePriceMxn: centsToMxnInput(product.saleCents),
          ats: product.ats ?? 0,
          perpetual: product.perpetual ?? false,
          lowStockThreshold: product.lowStockThreshold ?? 5,
          categoryIds: product.categoryIds ?? [],
          primaryCategoryId: product.primaryCategoryId ?? product.categoryIds[0] ?? null,
          videoPath: product.videoPath ?? '',
          media: product.media.map((m) => ({
            id: m.id,
            path: m.path,
            alt: m.alt,
            title: m.title ?? '',
            colorFilter: m.colorFilter,
          })),
          variants: product.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            color: v.color,
            colorHex: v.colorHex,
            size: v.size,
            priceMxn: centsToMxnInput(v.listCents),
            atsInput: v.perpetual && v.ats === 0 ? '' : String(v.ats),
            isOnline: v.isOnline,
          })),
          recommendedProductIds: product.recommendedProductIds ?? [],
          customAttributes: product.customAttributes ?? {},
        };
        setForm(hydrated);
        setInitialForm(hydrated);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el producto');
        setLoading(false);
      });

    return () => controller.abort();
  }, [id, isNew, tenantSlug]);

  const updateForm = <K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const variantScopes = useMemo<VariantScopeOption[]>(() => {
    const seenColors = new Set<string>();
    const seenSizes = new Set<string>();
    const scopes: VariantScopeOption[] = [];

    for (const v of form.variants) {
      const c = v.color.trim();
      if (c && !seenColors.has(c.toLowerCase())) {
        seenColors.add(c.toLowerCase());
        scopes.push({ value: c.toLowerCase(), label: c, group: 'color' });
      }
    }
    for (const v of form.variants) {
      const s = v.size.trim();
      if (s && !seenSizes.has(s.toLowerCase()) && !seenColors.has(s.toLowerCase())) {
        seenSizes.add(s.toLowerCase());
        scopes.push({ value: s.toLowerCase(), label: s, group: 'size' });
      }
    }
    for (const m of form.media) {
      const f = m.colorFilter.trim();
      if (f && !seenColors.has(f.toLowerCase()) && !seenSizes.has(f.toLowerCase())) {
        seenColors.add(f.toLowerCase());
        scopes.push({ value: f.toLowerCase(), label: f, group: 'color' });
      }
    }
    return scopes;
  }, [form.variants, form.media]);

  const openImageManager = (scope = '') => {
    setImageModalInitialScope(scope);
    setImageModalOpen(true);
  };

  const detectedMasterAttributes = useMemo(() => {
    const attrs: Array<{ name: string; values: string[] }> = [];
    const colors = [...new Set(form.variants.map((v) => v.color.trim()).filter(Boolean))];
    const sizes = [...new Set(form.variants.map((v) => v.size.trim()).filter(Boolean))];
    if (colors.length > 0) attrs.push({ name: 'Color / Sabor', values: colors });
    if (sizes.length > 0) attrs.push({ name: 'Talla / Tamaño', values: sizes });
    return attrs;
  }, [form.variants]);

  const changedFields = useMemo<Record<string, unknown>>(() => {
    const diff: Record<string, unknown> = {};

    if (form.sku.trim() !== initialForm.sku.trim()) diff.sku = form.sku.trim();
    if (form.name.trim() !== initialForm.name.trim()) diff.name = form.name.trim();
    if (form.slug.trim() !== initialForm.slug.trim()) diff.slug = form.slug.trim() || undefined;
    if (form.shortDescription.trim() !== initialForm.shortDescription.trim()) {
      diff.shortDescription = form.shortDescription.trim();
    }
    if (form.description.trim() !== initialForm.description.trim()) {
      diff.description = form.description.trim();
    }
    if (form.productType !== initialForm.productType) diff.productType = form.productType;
    if (form.isOnline !== initialForm.isOnline) diff.isOnline = form.isOnline;
    if (form.onlineFrom !== initialForm.onlineFrom) {
      diff.onlineFrom = datetimeLocalToIso(form.onlineFrom);
    }
    if (form.onlineTo !== initialForm.onlineTo) {
      diff.onlineTo = datetimeLocalToIso(form.onlineTo);
    }

    const curList = mxnInputToCents(form.listPriceMxn);
    const initList = mxnInputToCents(initialForm.listPriceMxn);
    if (curList !== initList) diff.listCents = curList;

    const curSale = form.isOnSale ? mxnInputToCents(form.salePriceMxn) : null;
    const initSale = initialForm.isOnSale ? mxnInputToCents(initialForm.salePriceMxn) : null;
    if (curSale !== initSale) diff.saleCents = curSale;

    if (form.ats !== initialForm.ats) diff.ats = form.ats;
    if (form.perpetual !== initialForm.perpetual) diff.perpetual = form.perpetual;
    if (form.lowStockThreshold !== initialForm.lowStockThreshold) {
      diff.lowStockThreshold = form.lowStockThreshold;
    }

    if (JSON.stringify(form.categoryIds) !== JSON.stringify(initialForm.categoryIds)) {
      diff.categoryIds = form.categoryIds;
    }
    if (form.primaryCategoryId !== initialForm.primaryCategoryId) {
      diff.primaryCategoryId = form.primaryCategoryId;
    }
    if (form.videoPath.trim() !== initialForm.videoPath.trim()) {
      diff.videoPath = form.videoPath.trim() || null;
    }
    if (JSON.stringify(form.media) !== JSON.stringify(initialForm.media)) {
      diff.media = form.media
        .filter((m) => m.path.trim())
        .map((m) => ({
          id: m.id,
          path: m.path.trim(),
          alt: m.alt.trim() || form.name.trim(),
          title: m.title.trim(),
          colorFilter: m.colorFilter.trim(),
        }));
    }
    if (
      form.productType === 'master' &&
      JSON.stringify(form.variants) !== JSON.stringify(initialForm.variants)
    ) {
      diff.variants = form.variants
        .filter((v) => v.sku.trim())
        .map((v) => ({
          id: v.id,
          sku: v.sku.trim(),
          color: v.color.trim(),
          colorHex: v.colorHex,
          size: v.size.trim(),
          listCents: mxnInputToCents(v.priceMxn),
          ats: v.atsInput.trim() === '' ? null : Math.max(0, Number.parseInt(v.atsInput, 10) || 0),
          isOnline: v.isOnline,
        }));
    }
    if (
      form.productType === 'variation' &&
      JSON.stringify(form.variationAttributes) !== JSON.stringify(initialForm.variationAttributes)
    ) {
      diff.variationAttributes = form.variationAttributes;
    }
    if (
      JSON.stringify(form.recommendedProductIds) !==
      JSON.stringify(initialForm.recommendedProductIds)
    ) {
      diff.recommendedProductIds = form.recommendedProductIds;
    }

    // Diff por clave para customAttributes (no enviar atributos no tocados)
    const customDiff: Record<string, unknown> = {};
    const allKeys = new Set([
      ...Object.keys(initialForm.customAttributes),
      ...Object.keys(form.customAttributes),
    ]);
    for (const k of allKeys) {
      if (
        JSON.stringify(form.customAttributes[k]) !==
        JSON.stringify(initialForm.customAttributes[k])
      ) {
        customDiff[k] = form.customAttributes[k];
      }
    }
    if (Object.keys(customDiff).length > 0) {
      diff.customAttributes = customDiff;
    }

    return diff;
  }, [form, initialForm]);

  const hasChanges = Object.keys(changedFields).length > 0;
  const canSave = isNew
    ? Boolean(form.name.trim() && form.sku.trim()) && !saving
    : hasChanges && !saving;

  const handleReset = () => {
    setForm(initialForm);
    setError(null);
    setToast('Cambios restablecidos al último estado guardado.');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setToast(null);

    if (!form.name.trim() || !form.sku.trim()) {
      setError('El ID / SKU y el Nombre son obligatorios.');
      setActiveTab('general');
      return;
    }

    if (!isNew && !hasChanges) return;

    setSaving(true);
    try {
      if (isNew) {
        const createPayload = {
          sku: form.sku.trim(),
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          shortDescription: form.shortDescription.trim(),
          description: form.description.trim(),
          productType: form.productType,
          isOnline: form.isOnline,
          onlineFrom: datetimeLocalToIso(form.onlineFrom),
          onlineTo: datetimeLocalToIso(form.onlineTo),
          isSearchable: form.productType !== 'variation',
          categoryIds: form.categoryIds,
          primaryCategoryId: form.primaryCategoryId,
          listCents: mxnInputToCents(form.listPriceMxn),
          saleCents: form.isOnSale ? mxnInputToCents(form.salePriceMxn) : null,
          ats: form.ats,
          perpetual: form.perpetual,
          lowStockThreshold: form.lowStockThreshold,
          videoPath: form.videoPath.trim() || null,
          recommendedProductIds: form.recommendedProductIds,
          customAttributes: form.customAttributes,
          media: form.media
            .filter((m) => m.path.trim())
            .map((m) => ({
              id: m.id,
              path: m.path.trim(),
              alt: m.alt.trim() || form.name.trim(),
              title: m.title.trim(),
              colorFilter: m.colorFilter.trim(),
            })),
          variants:
            form.productType === 'master'
              ? form.variants
                  .filter((v) => v.sku.trim())
                  .map((v) => ({
                    id: v.id,
                    sku: v.sku.trim(),
                    color: v.color.trim(),
                    colorHex: v.colorHex,
                    size: v.size.trim(),
                    listCents: mxnInputToCents(v.priceMxn),
                    ats:
                      v.atsInput.trim() === ''
                        ? null
                        : Math.max(0, Number.parseInt(v.atsInput, 10) || 0),
                    isOnline: v.isOnline,
                  }))
              : [],
        };

        const created = await apiFetch<{ product: { id: string; slug: string } }>(
          '/admin/products',
          {
            method: 'POST',
            headers: { 'x-tenant-slug': tenantSlug },
            body: JSON.stringify(createPayload),
          }
        );
        setToast('Producto creado correctamente.');
        navigate(
          `/admin/catalog/products/${encodeURIComponent(created.product.id)}?tab=${activeTab}`,
          { replace: true }
        );
      } else {
        const res = await apiFetch<{ product: AdminProductDetailResponse['product'] }>(
          `/admin/products/${encodeURIComponent(id!)}`,
          {
            method: 'PATCH',
            headers: { 'x-tenant-slug': tenantSlug },
            body: JSON.stringify(changedFields),
          }
        );

        const p = res.product;
        setInheritedMedia(
          (p.inheritedMedia ?? []).map((m) => ({
            id: m.id,
            path: m.path,
            alt: m.alt,
            title: m.title ?? '',
            colorFilter: m.colorFilter,
          }))
        );
        setInheritedColor(p.inheritedColor ?? null);
        const synced: ProductFormState = {
          sku: p.sku,
          name: p.name,
          slug: p.slug,
          shortDescription: p.shortDescription ?? '',
          description: p.description ?? '',
          productType: p.productType,
          masterProduct: p.masterProduct ?? null,
          variationAttributes: p.variationAttributes ?? {},
          isOnline: p.isOnline,
          onlineFrom: isoToDatetimeLocal(p.onlineFrom),
          onlineTo: isoToDatetimeLocal(p.onlineTo),
          isOnSale: p.saleCents !== null && p.saleCents > 0,
          listPriceMxn: centsToMxnInput(p.listCents),
          salePriceMxn: centsToMxnInput(p.saleCents),
          ats: p.ats ?? 0,
          perpetual: p.perpetual ?? false,
          lowStockThreshold: p.lowStockThreshold ?? 5,
          categoryIds: p.categoryIds ?? [],
          primaryCategoryId: p.primaryCategoryId ?? p.categoryIds[0] ?? null,
          videoPath: p.videoPath ?? '',
          media: p.media.map((m) => ({
            id: m.id,
            path: m.path,
            alt: m.alt,
            title: m.title ?? '',
            colorFilter: m.colorFilter,
          })),
          variants: p.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            color: v.color,
            colorHex: v.colorHex,
            size: v.size,
            priceMxn: centsToMxnInput(v.listCents),
            atsInput: v.perpetual && v.ats === 0 ? '' : String(v.ats),
            isOnline: v.isOnline,
          })),
          recommendedProductIds: p.recommendedProductIds ?? [],
          customAttributes: p.customAttributes ?? {},
        };
        setForm(synced);
        setInitialForm(synced);
        setToast('Cambios guardados. El Storefront ya refleja la actualización.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el producto');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (isNew || !id) return;
    setBusy('copy');
    setError(null);
    try {
      const copied = await apiFetch<{ product: { id: string } }>(
        `/admin/products/${encodeURIComponent(id)}/copy`,
        {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
        }
      );
      navigate(`/admin/catalog/products/${encodeURIComponent(copied.product.id)}?tab=general`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo copiar el producto');
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (isNew || !id) return;
    if (!window.confirm(`¿Eliminar definitivamente "${form.name}"?`)) return;
    setBusy('delete');
    try {
      await apiFetch(`/admin/products/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
      });
      navigate('/admin/catalog/products');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el producto');
      setBusy(null);
    }
  };

  const handleGenerateVariants = () => {
    const colors = genColors
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const sizes = genSizes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (colors.length === 0 && sizes.length === 0) return;

    const baseSku = (form.sku || 'SKU').trim().toUpperCase();
    const existingSkus = new Set(form.variants.map((v) => v.sku.toLowerCase()));
    const added: VariantRow[] = [];

    const cList = colors.length > 0 ? colors : [''];
    const sList = sizes.length > 0 ? sizes : [''];

    for (const c of cList) {
      for (const s of sList) {
        const suffix = [c, s]
          .filter(Boolean)
          .map((p) => p.slice(0, 3).toUpperCase())
          .join('-');
        const candidateSku = `${baseSku}-${suffix || added.length + 1}`;
        if (existingSkus.has(candidateSku.toLowerCase())) continue;
        existingSkus.add(candidateSku.toLowerCase());
        added.push({
          sku: candidateSku,
          color: c,
          colorHex: '#111827',
          size: s,
          priceMxn: '',
          atsInput: form.perpetual ? '' : '10',
          isOnline: true,
        });
      }
    }

    if (added.length > 0) {
      updateForm('productType', 'master');
      updateForm('variants', [...form.variants, ...added]);
    }
  };

  const toggleCategory = (catId: string) => {
    const exists = form.categoryIds.includes(catId);
    const nextIds = exists
      ? form.categoryIds.filter((c) => c !== catId)
      : [...form.categoryIds, catId];
    const nextPrimary =
      form.primaryCategoryId && nextIds.includes(form.primaryCategoryId)
        ? form.primaryCategoryId
        : nextIds[0] ?? null;
    setForm((prev) => ({
      ...prev,
      categoryIds: nextIds,
      primaryCategoryId: nextPrimary,
    }));
  };

  const toggleRecommended = (prodId: string) => {
    const exists = form.recommendedProductIds.includes(prodId);
    updateForm(
      'recommendedProductIds',
      exists
        ? form.recommendedProductIds.filter((x) => x !== prodId)
        : [...form.recommendedProductIds, prodId]
    );
  };

  const listVal = Number(form.listPriceMxn);
  const saleVal = Number(form.salePriceMxn);
  const discountPct =
    form.isOnSale && listVal > 0 && saleVal > 0 && saleVal < listVal
      ? Math.round(((listVal - saleVal) / listVal) * 100)
      : null;

  const typeBadge = productTypeBadgeInfo(form.productType);

  if (loading) {
    return (
      <section className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
        Cargando ficha de producto...
      </section>
    );
  }

  return (
    <section className="space-y-0">
      {/* Barra horizontal de pestañas estilo Salesforce BM */}
      <div className="flex items-end justify-between gap-2 border-b border-neutral-200 dark:border-white/10">
        <div
          role="tablist"
          aria-label="Secciones del producto"
          className="-mb-px flex flex-wrap items-center gap-0.5"
        >
          {PRODUCT_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const disabledInNew = isNew && tab.id === 'variations';
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-t-lg border px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                  isActive
                    ? 'border-neutral-200 border-b-white bg-white font-semibold text-neutral-900 dark:border-white/10 dark:border-b-neutral-900 dark:bg-neutral-900 dark:text-white'
                    : 'border-transparent text-neutral-600 hover:bg-neutral-100/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/5 dark:hover:text-white'
                } ${disabledInNew ? 'opacity-70' : ''}`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Ícono discreto de vista previa en Storefront */}
        {!isNew && form.slug && (
          <a
            href={`/p/${encodeURIComponent(form.slug)}?tenant=${encodeURIComponent(tenantSlug)}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Vista previa del producto en el Storefront"
            aria-label="Vista previa en Storefront"
            className="mb-1.5 inline-flex h-8 w-8 flex-none items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 transition hover:border-blue-500 hover:text-blue-600 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:text-blue-400"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </a>
        )}
      </div>

      {/* Contenedor conectado a la pestaña activa */}
      <div className="space-y-5 rounded-b-xl border border-t-0 border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 sm:p-6">
        {/* Encabezado del producto + Badge de tipo + Barra de acciones */}
        <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-bold text-neutral-900 dark:text-neutral-100">
                {isNew
                  ? 'Nuevo producto'
                  : `${form.name || 'Sin nombre'} ${form.sku ? `<${form.sku}>` : ''}`}
              </h1>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${typeBadge.className}`}
              >
                {typeBadge.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {form.isOnline ? 'Online' : 'Offline'}
              {form.onlineFrom ? ` · Desde ${form.onlineFrom.replace('T', ' ')}` : ''}
              {form.onlineTo ? ` · Hasta ${form.onlineTo.replace('T', ' ')}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              form="bm-product-editor-form"
              disabled={!canSave}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
            >
              {saving ? 'Guardando...' : 'Guardar (Apply)'}
            </button>

            <button
              type="button"
              disabled={!hasChanges || saving}
              onClick={handleReset}
              className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700 sm:text-sm"
            >
              Restablecer
            </button>

            {!isNew && (
              <>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleCopy}
                  className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700 sm:text-sm"
                >
                  {busy === 'copy' ? 'Copiando...' : 'Copiar'}
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleDelete}
                  className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300 sm:text-sm"
                >
                  {busy === 'delete' ? 'Eliminando...' : 'Eliminar'}
                </button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-200"
          >
            ✓ {toast}
          </div>
        )}

        <form id="bm-product-editor-form" onSubmit={handleSubmit} className="space-y-6">
          {/* TAB: GENERAL */}
          {activeTab === 'general' && (
            <div className="space-y-6">
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                  <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                    ID / SKU *
                  </label>
                  <div className="sm:col-span-9">
                    <input
                      type="text"
                      required
                      value={form.sku}
                      onChange={(e) => updateForm('sku', e.target.value)}
                      placeholder="Ej. FQ-SET-001"
                      className={`${INPUT_CLASS} max-w-md font-mono`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                  <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                    Nombre *
                  </label>
                  <div className="sm:col-span-9">
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => updateForm('name', e.target.value)}
                      placeholder="Nombre visible en tienda"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                  <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                    Slug (URL)
                  </label>
                  <div className="sm:col-span-9">
                    <input
                      type="text"
                      value={form.slug}
                      onChange={(e) => updateForm('slug', e.target.value)}
                      placeholder="Se genera automáticamente si lo dejas vacío"
                      className={`${INPUT_CLASS} max-w-md font-mono`}
                    />
                  </div>
                </div>

                {form.productType !== 'variation' && (
                  <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                    <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                      Tipo de producto
                    </label>
                    <div className="sm:col-span-9">
                      <select
                        value={form.productType}
                        onChange={(e) =>
                          updateForm('productType', e.target.value as 'standard' | 'master')
                        }
                        className={`${INPUT_CLASS} max-w-xs`}
                      >
                        <option value="standard">Product (Standard)</option>
                        <option value="master">Variation Base Product (Master)</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-12 sm:gap-4">
                  <label className="pt-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                    Descripción corta
                  </label>
                  <div className="sm:col-span-9">
                    <input
                      type="text"
                      value={form.shortDescription}
                      onChange={(e) => updateForm('shortDescription', e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-12 sm:gap-4">
                  <label className="pt-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                    Descripción completa
                  </label>
                  <div className="sm:col-span-9">
                    <textarea
                      rows={3}
                      value={form.description}
                      onChange={(e) => updateForm('description', e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>

              {/* Sección Online / Offline con vigencia programada */}
              <div className="space-y-3.5 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Online / Offline
                </h2>
                <div className="grid gap-4 sm:grid-cols-3">
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Online
                    <select
                      value={form.isOnline ? 'yes' : 'no'}
                      onChange={(e) => updateForm('isOnline', e.target.value === 'yes')}
                      className={`${INPUT_CLASS} mt-1`}
                    >
                      <option value="yes">Sí (Publicado)</option>
                      <option value="no">No (Oculto)</option>
                    </select>
                  </label>

                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Online From (opcional)
                    <input
                      type="datetime-local"
                      value={form.onlineFrom}
                      onChange={(e) => updateForm('onlineFrom', e.target.value)}
                      className={`${INPUT_CLASS} mt-1`}
                    />
                  </label>

                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Online To (opcional)
                    <input
                      type="datetime-local"
                      value={form.onlineTo}
                      onChange={(e) => updateForm('onlineTo', e.target.value)}
                      className={`${INPUT_CLASS} mt-1`}
                    />
                  </label>
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  El producto solo será visible en el Storefront cuando Online sea “Sí” y la fecha
                  actual esté dentro del rango [Online From, Online To].
                </p>
              </div>

              {/* Sección Images integrada (con indicador de herencia en variaciones) */}
              <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
                {(() => {
                  const isVariation = form.productType === 'variation';
                  const isInheriting = isVariation && form.media.length === 0;
                  const displayMedia = isInheriting ? inheritedMedia : form.media;

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                              Images
                            </h2>
                            {isVariation && isInheriting && (
                              <span className="inline-flex rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                                {inheritedMedia.length > 0
                                  ? inheritedColor
                                    ? `Heredando ${inheritedMedia.length} imagen(es) del producto padre (Color: ${inheritedColor})`
                                    : `Heredando ${inheritedMedia.length} imagen(es) del producto base`
                                  : 'Heredando del producto base'}
                              </span>
                            )}
                            {isVariation && !isInheriting && (
                              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                Imágenes personalizadas (override)
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                            {displayMedia.length}{' '}
                            {displayMedia.length === 1
                              ? 'imagen configurada'
                              : 'imágenes configuradas'}{' '}
                            (DIS auto-resize)
                            {form.videoPath ? ' · Video 360° activo' : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {isVariation && !isInheriting && (
                            <button
                              type="button"
                              onClick={() => {
                                updateForm('media', []);
                                setToast(
                                  'Herencia restaurada. Haz clic en "Guardar (Apply)" para aplicar.'
                                );
                              }}
                              className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                            >
                              Restaurar herencia del padre
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openImageManager('')}
                            className="rounded-lg border border-blue-600/40 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-400/30 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50"
                          >
                            {isInheriting ? 'Personalizar imágenes' : 'Editar imágenes'}
                          </button>
                        </div>
                      </div>

                      {displayMedia.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {displayMedia.slice(0, 8).map((m, idx) => (
                            <button
                              key={`${m.path}-${idx}`}
                              type="button"
                              onClick={() => setImageModalOpen(true)}
                              className="relative h-16 w-16 overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 dark:border-white/10 dark:bg-neutral-800"
                            >
                              <img
                                src={getDisImageUrl(m.path, 'thumb')}
                                alt={m.alt || 'Imagen'}
                                className="h-full w-full object-cover"
                              />
                              {idx === 0 && (
                                <span className="absolute inset-x-0 bottom-0 bg-black/65 py-0.5 text-center text-[9px] font-semibold text-white">
                                  {isInheriting ? 'Heredada' : 'Principal'}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          Aún no hay imágenes asignadas. Haz clic en “
                          {isInheriting ? 'Personalizar imágenes' : 'Editar imágenes'}” para subir o
                          elegir desde tu Media Library.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Atributos personalizados de System Object Product */}
              <CustomAttributesSection
                objectType="Product"
                values={form.customAttributes}
                onChange={(next) => updateForm('customAttributes', next)}
                title="Atributos personalizados (Product)"
              />
            </div>
          )}

          {/* TAB: VARIATIONS */}
          {activeTab === 'variations' && (
            <div className="space-y-5">
              {/* Caso 1: Variation Product -> Base Product + Variant Values */}
              {form.productType === 'variation' ? (
                <div className="space-y-5">
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40">
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Base Product (Master)
                    </h2>
                    {form.masterProduct ? (
                      <div className="mt-2.5 flex items-center justify-between rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-sm dark:border-white/10 dark:bg-neutral-900">
                        <div>
                          <Link
                            to={`/admin/catalog/products/${encodeURIComponent(form.masterProduct.id)}?tab=variations`}
                            className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {form.masterProduct.name}
                          </Link>
                          <span className="ml-2 font-mono text-xs text-neutral-500">
                            &lt;{form.masterProduct.sku}&gt;
                          </span>
                        </div>
                        <Link
                          to={`/admin/catalog/products/${encodeURIComponent(form.masterProduct.id)}?tab=variations`}
                          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Abrir Master →
                        </Link>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-neutral-500">Sin producto Master enlazado.</p>
                    )}
                  </div>

                  <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Variant Values
                    </h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Valores específicos que diferencian esta variación del resto de variantes del
                      Master.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {Object.keys(form.variationAttributes).length > 0 ? (
                        Object.entries(form.variationAttributes).map(([attrKey, attrVal]) => (
                          <label
                            key={attrKey}
                            className="block text-xs font-medium capitalize text-neutral-700 dark:text-neutral-300"
                          >
                            {attrKey}
                            <input
                              type="text"
                              value={attrVal}
                              onChange={(e) =>
                                updateForm('variationAttributes', {
                                  ...form.variationAttributes,
                                  [attrKey]: e.target.value,
                                })
                              }
                              className={`${INPUT_CLASS} mt-1`}
                            />
                          </label>
                        ))
                      ) : (
                        <>
                          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Color
                            <input
                              type="text"
                              value={form.variationAttributes.color ?? ''}
                              onChange={(e) =>
                                updateForm('variationAttributes', {
                                  ...form.variationAttributes,
                                  color: e.target.value,
                                })
                              }
                              className={`${INPUT_CLASS} mt-1`}
                            />
                          </label>
                          <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Talla
                            <input
                              type="text"
                              value={form.variationAttributes.talla ?? ''}
                              onChange={(e) =>
                                updateForm('variationAttributes', {
                                  ...form.variationAttributes,
                                  talla: e.target.value,
                                })
                              }
                              className={`${INPUT_CLASS} mt-1`}
                            />
                          </label>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : form.productType === 'standard' ? (
                /* Caso 2: Standard Product */
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 text-sm dark:border-white/10 dark:bg-neutral-800/40">
                  <p className="font-medium text-neutral-900 dark:text-neutral-100">
                    Este es un producto estándar (Product).
                  </p>
                  <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                    Los productos estándar se compran directamente sin selector de variantes. Si
                    deseas agregar colores o tallas, puedes convertirlo a Variation Base Product
                    (Master).
                  </p>
                  <button
                    type="button"
                    onClick={() => updateForm('productType', 'master')}
                    className="mt-3 rounded-lg bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
                  >
                    Convertir a Master (Variation Base Product)
                  </button>
                </div>
              ) : (
                /* Caso 3: Variation Base Product (Master) */
                <>
                  {isNew && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                      Tip: Guarda primero el ID/SKU y Nombre en <strong>General</strong> para crear
                      el Master base antes de editar variaciones individuales.
                    </div>
                  )}

                  {/* Variation Attributes resumen */}
                  {detectedMasterAttributes.length > 0 && (
                    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-white/10 dark:bg-neutral-800/40">
                      <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                        Variation Attributes
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs">
                        {detectedMasterAttributes.map((attr) => (
                          <div
                            key={attr.name}
                            className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 dark:border-white/10 dark:bg-neutral-900"
                          >
                            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                              {attr.name}:{' '}
                            </span>
                            <span className="text-neutral-600 dark:text-neutral-400">
                              {attr.values.join(', ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Generador rápido de variantes */}
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-neutral-800/40">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      Generador rápido de variantes (Color × Talla)
                    </p>
                    <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                      <input
                        type="text"
                        value={genColors}
                        onChange={(e) => setGenColors(e.target.value)}
                        placeholder="Colores (ej. negro, rosa, blanco)"
                        className={INPUT_CLASS}
                      />
                      <input
                        type="text"
                        value={genSizes}
                        onChange={(e) => setGenSizes(e.target.value)}
                        placeholder="Tallas (ej. S, M, L)"
                        className={INPUT_CLASS}
                      />
                      <button
                        type="button"
                        onClick={handleGenerateVariants}
                        className="rounded-lg bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
                      >
                        Generar combinaciones
                      </button>
                    </div>
                  </div>

                  {/* Tabla de variaciones hijas con link clicable a cada variación */}
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                      {form.variants.length} variación(es) hija(s)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateForm('variants', [
                          ...form.variants,
                          {
                            sku: `${form.sku || 'SKU'}-V${form.variants.length + 1}`,
                            color: '',
                            colorHex: '#111827',
                            size: '',
                            priceMxn: '',
                            atsInput: form.perpetual ? '' : '10',
                            isOnline: true,
                          },
                        ])
                      }
                      className="rounded-lg border border-neutral-300 bg-white px-3 py-1 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      + Agregar fila
                    </button>
                  </div>

                  {form.variants.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[820px] text-left text-xs">
                        <thead className="border-b border-neutral-200 text-neutral-500 dark:border-white/10 dark:text-neutral-400">
                          <tr>
                            <th className="w-11 py-2 pr-2">Img</th>
                            <th className="min-w-[250px] py-2 pr-2">SKU hijo</th>
                            <th className="min-w-[160px] py-2 pr-2">Color + Swatch</th>
                            <th className="w-20 py-2 pr-2">Talla</th>
                            <th className="w-36 py-2 pr-2">Precio ($ MXN)</th>
                            <th className="w-24 py-2 pr-2">Stock ATS</th>
                            <th className="w-16 py-2 pr-2 text-center">Online</th>
                            <th className="w-16 py-2 text-right">Quitar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                          {form.variants.map((v, idx) => {
                            const resolvedRow = resolveProductImages(
                              {
                                media: [],
                                color: v.color,
                                size: v.size,
                              },
                              { media: form.media }
                            );
                            const rowThumbPath = resolvedRow.images[0]?.path ?? null;
                            const hasSpecificMatch = resolvedRow.source === 'master_color';
                            const clickScope =
                              v.color.trim().toLowerCase() || v.size.trim().toLowerCase() || '';

                            return (
                              <tr key={v.id ?? `v-${idx}`}>
                                <td className="py-2 pr-2">
                                  <button
                                    type="button"
                                    onClick={() => openImageManager(clickScope)}
                                    title={
                                      hasSpecificMatch && rowThumbPath
                                        ? `Editar imágenes (${v.color || v.size})`
                                        : 'Sin imagen para este color'
                                    }
                                    className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-md border border-neutral-200 bg-neutral-100 transition hover:border-blue-500 dark:border-white/15 dark:bg-neutral-800"
                                  >
                                    {hasSpecificMatch && rowThumbPath ? (
                                      <img
                                        src={getDisImageUrl(rowThumbPath, 'thumb')}
                                        alt={v.sku}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500">
                                        +
                                      </span>
                                    )}
                                  </button>
                                </td>
                                <td className="min-w-[250px] py-2 pr-2">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={v.sku}
                                      onChange={(e) =>
                                        updateForm(
                                          'variants',
                                          form.variants.map((row, i) =>
                                            i === idx ? { ...row, sku: e.target.value } : row
                                          )
                                        )
                                      }
                                      className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono text-xs text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                                    />
                                    {v.id && (
                                      <Link
                                        to={`/admin/catalog/products/${encodeURIComponent(v.id)}`}
                                        title="Abrir ficha de esta variación"
                                        aria-label={`Abrir ficha de ${v.sku}`}
                                        className="inline-flex h-7 w-7 flex-none items-center justify-center rounded border border-neutral-300 bg-white text-blue-600 transition hover:border-blue-500 hover:bg-blue-50 dark:border-white/15 dark:bg-neutral-800 dark:text-blue-400 dark:hover:bg-blue-950/40"
                                      >
                                        ↗
                                      </Link>
                                    )}
                                  </div>
                                </td>
                              <td className="py-2 pr-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="color"
                                    value={v.colorHex}
                                    onChange={(e) =>
                                      updateForm(
                                        'variants',
                                        form.variants.map((row, i) =>
                                          i === idx ? { ...row, colorHex: e.target.value } : row
                                        )
                                      )
                                    }
                                    className="h-7 w-7 cursor-pointer rounded border border-neutral-300 bg-transparent p-0.5 dark:border-white/15"
                                  />
                                  <input
                                    type="text"
                                    value={v.color}
                                    onChange={(e) =>
                                      updateForm(
                                        'variants',
                                        form.variants.map((row, i) =>
                                          i === idx ? { ...row, color: e.target.value } : row
                                        )
                                      )
                                    }
                                    className="w-28 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                                  />
                                </div>
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="text"
                                  value={v.size}
                                  onChange={(e) =>
                                    updateForm(
                                      'variants',
                                      form.variants.map((row, i) =>
                                        i === idx ? { ...row, size: e.target.value } : row
                                      )
                                    )
                                  }
                                  className="w-20 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  value={v.priceMxn}
                                  placeholder={
                                    listVal > 0
                                      ? `Hereda ($${listVal.toLocaleString('es-MX', {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2,
                                        })})`
                                      : 'Hereda'
                                  }
                                  onChange={(e) =>
                                    updateForm(
                                      'variants',
                                      form.variants.map((row, i) =>
                                        i === idx ? { ...row, priceMxn: e.target.value } : row
                                      )
                                    )
                                  }
                                  className="w-36 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                                />
                              </td>
                              <td className="py-2 pr-2">
                                <input
                                  type="number"
                                  min={0}
                                  value={v.atsInput}
                                  placeholder={form.perpetual ? 'Perpetuo' : '0'}
                                  onChange={(e) =>
                                    updateForm(
                                      'variants',
                                      form.variants.map((row, i) =>
                                        i === idx ? { ...row, atsInput: e.target.value } : row
                                      )
                                    )
                                  }
                                  className="w-24 rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 placeholder:text-neutral-400 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                                />
                              </td>
                              <td className="w-16 py-2 pr-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={v.isOnline}
                                  onChange={(e) =>
                                    updateForm(
                                      'variants',
                                      form.variants.map((row, i) =>
                                        i === idx ? { ...row, isOnline: e.target.checked } : row
                                      )
                                    )
                                  }
                                  className="h-4 w-4 rounded border-neutral-300"
                                />
                              </td>
                              <td className="w-16 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateForm(
                                      'variants',
                                      form.variants.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="text-red-600 hover:underline dark:text-red-400"
                                >
                                  Quitar
                                </button>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB: PRICING */}
          {activeTab === 'pricing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                  Precio regular ($ MXN)
                </label>
                <div className="sm:col-span-9">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.listPriceMxn}
                    onChange={(e) => updateForm('listPriceMxn', e.target.value)}
                    placeholder="Ej. 599.00"
                    className={`${INPUT_CLASS} max-w-xs`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                  Precio de oferta ($ MXN)
                </label>
                <div className="flex flex-wrap items-center gap-3 sm:col-span-9">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.salePriceMxn}
                    onChange={(e) => {
                      updateForm('salePriceMxn', e.target.value);
                      updateForm('isOnSale', e.target.value.trim().length > 0);
                    }}
                    placeholder="Opcional"
                    className={`${INPUT_CLASS} max-w-xs`}
                  />
                  {discountPct !== null && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                      -{discountPct}% de descuento
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: INVENTORY */}
          {activeTab === 'inventory' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                  Stock disponible (ATS)
                </label>
                <div className="sm:col-span-9">
                  <input
                    type="number"
                    min={0}
                    disabled={form.perpetual}
                    value={form.ats}
                    onChange={(e) =>
                      updateForm('ats', Math.max(0, Number.parseInt(e.target.value, 10) || 0))
                    }
                    className={`${INPUT_CLASS} max-w-xs disabled:opacity-50`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                  Inventario perpetuo
                </span>
                <div className="sm:col-span-9">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={form.perpetual}
                      onChange={(e) => updateForm('perpetual', e.target.checked)}
                      className="h-4 w-4 rounded border-neutral-300"
                    />
                    <span>Perpetual (siempre en stock sin descontar ATS)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12 sm:gap-4">
                <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 sm:col-span-3">
                  Umbral de bajo stock
                </label>
                <div className="sm:col-span-9">
                  <input
                    type="number"
                    min={0}
                    value={form.lowStockThreshold}
                    onChange={(e) =>
                      updateForm(
                        'lowStockThreshold',
                        Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                      )
                    }
                    className={`${INPUT_CLASS} max-w-xs`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB: CATEGORIES */}
          {activeTab === 'categories' && (
            <div className="space-y-3">
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Selecciona las categorías donde aparecerá este producto y marca cuál es su categoría
                primaria.
              </p>

              <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-white/10 dark:border-white/10">
                {categories.map((cat) => {
                  const checked = form.categoryIds.includes(cat.id);
                  const isPrimary = form.primaryCategoryId === cat.id;
                  return (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
                    >
                      <label className="inline-flex cursor-pointer items-center gap-2.5 text-neutral-900 dark:text-neutral-100">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCategory(cat.id)}
                          className="h-4 w-4 rounded border-neutral-300"
                        />
                        <span className="font-medium">{cat.name}</span>
                        <span className="font-mono text-xs text-neutral-400">({cat.slug})</span>
                      </label>

                      {checked && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
                          <input
                            type="radio"
                            name="primaryCategory"
                            checked={isPrimary}
                            onChange={() => updateForm('primaryCategoryId', cat.id)}
                          />
                          <span>Primaria</span>
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB: RECOMMENDATIONS */}
          {activeTab === 'recommendations' && (
            <div className="space-y-3">
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Elige productos relacionados o sugeridos como “Comprados juntos” en el PDP (
                {form.recommendedProductIds.length} seleccionados).
              </p>

              <div className="grid max-h-96 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                {availableProducts.map((p) => {
                  const selected = form.recommendedProductIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 text-sm transition ${
                        selected
                          ? 'border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/30'
                          : 'border-neutral-200 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/5'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleRecommended(p.id)}
                        className="h-4 w-4 rounded border-neutral-300"
                      />
                      <img
                        src={p.primaryImageUrl}
                        alt={p.name}
                        className="h-9 w-9 flex-none rounded object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                          {p.name}
                        </p>
                        <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                          {p.sku}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Modal Image Manager */}
      <ImageManagerModal
        open={imageModalOpen}
        productName={form.name || form.sku}
        variantScopes={variantScopes}
        initialScope={imageModalInitialScope}
        initialMedia={form.media}
        initialVideoPath={form.videoPath}
        onClose={() => setImageModalOpen(false)}
        onApply={(nextMedia, nextVideo) => {
          setForm((prev) => ({
            ...prev,
            media: nextMedia,
            videoPath: nextVideo,
          }));
          setImageModalOpen(false);
          setToast('Imágenes actualizadas en el formulario. Haz clic en "Guardar (Apply)" para publicar.');
        }}
      />
    </section>
  );
}

export default AdminProductEditorPage;
