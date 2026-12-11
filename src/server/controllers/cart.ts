import type { NextFunction, Request, Response } from 'express';
import {
  getActiveCart,
  saveCartCoupons,
  upsertCartItem,
} from '../db/cartRepository.js';
import { inventoryEngine } from '../engines/inventoryEngine.js';
import { pricingEngine } from '../engines/pricingEngine.js';
import { loadCatalogIndex } from '../engines/productEngine.js';
import { promoEngine } from '../engines/promoEngine.js';
import { AppError } from '../middlewares/errorHandler.js';
import { buildCartViewModel } from '../models/cartModel.js';
import { buildMiniCartViewModel } from '../models/miniCartModel.js';

export function resolveCartSessionToken(req: Request): string {
  const headerToken = req.header('x-cart-session')?.trim();
  if (headerToken && headerToken.length >= 6 && headerToken.length <= 128) {
    return headerToken;
  }
  return 'guest-default';
}

function requireTenantContext(req: Request) {
  if (!req.tenantId || !req.tenantSettings) {
    throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
  }
  return {
    tenantId: req.tenantId,
    settings: req.tenantSettings,
    sessionToken: resolveCartSessionToken(req),
  };
}

/**
 * GET /api/cart — Carrito completo con precios, descuentos y totales.
 */
export async function getCart(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, settings, sessionToken } = requireTenantContext(req);
    const [cart, index] = await Promise.all([
      getActiveCart(tenantId, sessionToken),
      loadCatalogIndex(tenantId),
    ]);

    const viewModel = await buildCartViewModel(cart, index, {
      currency: settings.currency,
      locale: settings.locale,
      maxOrderQty: settings.max_order_qty,
    });
    res.json({ cart: viewModel });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/cart/minicart — Payload ligero para el Mini Cart Drawer.
 */
export async function getMiniCart(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, settings, sessionToken } = requireTenantContext(req);
    const [cart, index] = await Promise.all([
      getActiveCart(tenantId, sessionToken),
      loadCatalogIndex(tenantId),
    ]);

    const fullCart = await buildCartViewModel(cart, index, {
      currency: settings.currency,
      locale: settings.locale,
      maxOrderQty: settings.max_order_qty,
    });
    res.json({ miniCart: buildMiniCartViewModel(fullCart) });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/cart/add — Agrega un producto comprable (`standard` o `variation`) validando stock ATS.
 */
export async function addItem(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, settings, sessionToken } = requireTenantContext(req);
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
    const quantity =
      typeof req.body?.quantity === 'number' ? Math.floor(req.body.quantity) : 1;

    if (!productId) {
      throw new AppError(400, 'PRODUCT_ID_REQUIRED', 'Falta el parámetro productId');
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new AppError(400, 'INVALID_QUANTITY', 'La cantidad debe ser mayor a 0');
    }

    const [cart, index] = await Promise.all([
      getActiveCart(tenantId, sessionToken),
      loadCatalogIndex(tenantId),
    ]);

    const product = index.byId.get(productId);
    if (!product || !product.isOnline) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto no existe o no está disponible');
    }

    if (product.type === 'master') {
      throw new AppError(
        400,
        'VARIATION_REQUIRED',
        'Selecciona una variante disponible antes de agregar al carrito'
      );
    }

    const resolvedPrice = pricingEngine.resolveVariantPricing(index, productId);
    if (resolvedPrice.effectiveCents <= 0) {
      throw new AppError(
        400,
        'PRICE_UNAVAILABLE',
        'Este producto no tiene un precio válido configurado'
      );
    }

    const minOrderQty = Math.max(1, settings.min_order_qty ?? 1);
    const maxOrderQty = Math.max(minOrderQty, settings.max_order_qty ?? 10);

    const existingQty =
      cart.items.find((item) => item.productId === productId)?.quantity ?? 0;
    const nextQty = existingQty + quantity;

    if (nextQty < minOrderQty) {
      throw new AppError(
        400,
        'MIN_ORDER_QTY_NOT_MET',
        `La cantidad mínima permitida por producto es ${minOrderQty}`
      );
    }

    if (nextQty > maxOrderQty) {
      throw new AppError(
        400,
        'MAX_ORDER_QTY_EXCEEDED',
        `La cantidad máxima permitida por producto es ${maxOrderQty}`
      );
    }

    const availability = await inventoryEngine.validateAvailability(
      tenantId,
      productId,
      nextQty
    );
    if (!availability.available) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        availability.ats > 0
          ? `Solo hay ${availability.ats} unidades disponibles de "${product.name}"`
          : `"${product.name}" se encuentra agotado`
      );
    }

    const updatedCart = await upsertCartItem(cart, productId, nextQty);
    const viewModel = await buildCartViewModel(updatedCart, index, {
      currency: settings.currency,
      locale: settings.locale,
      maxOrderQty,
    });

    res.status(200).json({
      cart: viewModel,
      miniCart: buildMiniCartViewModel(viewModel),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/cart/update — Actualiza la cantidad de un ítem o lo elimina si `quantity <= 0`.
 */
export async function updateItem(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, settings, sessionToken } = requireTenantContext(req);
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
    const quantity =
      typeof req.body?.quantity === 'number' ? Math.floor(req.body.quantity) : NaN;

    if (!productId) {
      throw new AppError(400, 'PRODUCT_ID_REQUIRED', 'Falta el parámetro productId');
    }
    if (!Number.isFinite(quantity)) {
      throw new AppError(400, 'INVALID_QUANTITY', 'La cantidad es inválida');
    }

    const [cart, index] = await Promise.all([
      getActiveCart(tenantId, sessionToken),
      loadCatalogIndex(tenantId),
    ]);

    const minOrderQty = Math.max(1, settings.min_order_qty ?? 1);
    const maxOrderQty = Math.max(minOrderQty, settings.max_order_qty ?? 10);

    if (quantity > 0) {
      if (quantity < minOrderQty) {
        throw new AppError(
          400,
          'MIN_ORDER_QTY_NOT_MET',
          `La cantidad mínima permitida por producto es ${minOrderQty}`
        );
      }

      if (quantity > maxOrderQty) {
        throw new AppError(
          400,
          'MAX_ORDER_QTY_EXCEEDED',
          `La cantidad máxima permitida por producto es ${maxOrderQty}`
        );
      }

      const product = index.byId.get(productId);
      if (!product || !product.isOnline) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'El producto ya no está disponible');
      }

      const availability = await inventoryEngine.validateAvailability(
        tenantId,
        productId,
        quantity
      );
      if (!availability.available) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Solo hay ${availability.ats} unidades disponibles de "${product.name}"`
        );
      }
    }

    const updatedCart = await upsertCartItem(cart, productId, quantity);
    const viewModel = await buildCartViewModel(updatedCart, index, {
      currency: settings.currency,
      locale: settings.locale,
      maxOrderQty,
    });

    res.json({
      cart: viewModel,
      miniCart: buildMiniCartViewModel(viewModel),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/cart/coupon — Aplica o quita un cupón en el carrito.
 */
export async function applyCoupon(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { tenantId, settings, sessionToken } = requireTenantContext(req);
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const action = req.body?.action === 'remove' || rawCode === '' ? 'remove' : 'apply';

    const [cart, index] = await Promise.all([
      getActiveCart(tenantId, sessionToken),
      loadCatalogIndex(tenantId),
    ]);

    let nextCoupons: string[];
    if (action === 'remove') {
      nextCoupons = rawCode
        ? cart.appliedCoupons.filter((c) => c.toUpperCase() !== rawCode)
        : [];
    } else {
      const currentViewModel = await buildCartViewModel(cart, index, {
        currency: settings.currency,
        locale: settings.locale,
      });

      const validated = await promoEngine.validateCoupon(
        tenantId,
        rawCode,
        currentViewModel.totals.subtotalCents
      );

      nextCoupons = Array.from(new Set([...cart.appliedCoupons, validated.coupon.code]));
    }

    const updatedCart = await saveCartCoupons(cart, nextCoupons);
    const viewModel = await buildCartViewModel(updatedCart, index, {
      currency: settings.currency,
      locale: settings.locale,
    });

    res.json({
      cart: viewModel,
      miniCart: buildMiniCartViewModel(viewModel),
    });
  } catch (error) {
    next(error);
  }
}
