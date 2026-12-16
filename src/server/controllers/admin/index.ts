import { Router } from 'express';
import { authAdmin, requireAdminPermission } from '../../middlewares/authAdmin.js';
import { authRateLimiter } from '../../middlewares/rateLimit.js';
import { getAdminMe, loginAdmin, logoutAdmin } from './auth.js';
import { listAdminBestSellers } from './bestSellers.js';
import {
  createAdminCategory,
  deleteAdminCategory,
  listAdminCategories,
  updateAdminCategory,
} from './categories.js';
import {
  copyAdminContentAsset,
  createAdminContentAsset,
  getAdminContentAsset,
  getAdminContentAssets,
  removeAdminContentAsset,
  updateAdminContentAsset,
} from './contentAssets.js';
import {
  createAdminCustomer,
  deleteAdminCustomer,
  deleteAdminCustomerAddress,
  getAdminCustomer,
  getNextAdminCustomerNo,
  listAdminCustomerGroups,
  listAdminCustomers,
  patchAdminCustomer,
  removeAdminCustomerGroup,
  saveAdminCustomerAddress,
  saveAdminCustomerGroup,
} from './customers.js';
import {
  createAdminFeedback,
  getAdminFeedback,
  patchAdminFeedback,
  postAdminFeedbackComment,
  removeAdminFeedback,
} from './feedback.js';
import {
  downloadEntityTemplate,
  executeEntityImport,
  exportEntityData,
  getImportExportJobs,
  validateEntityImport,
} from './importExport.js';
import { getDashboardOverview } from './dashboard.js';
import { listInventory } from './inventory.js';
import { listMarketing } from './marketing.js';
import {
  createMediaFolder,
  deleteMediaItem,
  listMedia,
  uploadMediaFiles,
} from './media.js';
import {
  getPaymentMethods,
  getShippingMethods,
  removePaymentMethod,
  removeShippingMethod,
  upsertPaymentMethod,
  upsertShippingMethod,
} from './ordering.js';
import { getOrderDetail, listOrders, updateOrder } from './orders.js';
import {
  createOrPromoteOrganizationUser,
  listOrganizationRoles,
  listOrganizationUsers,
  patchOrganizationUser,
  updateOrganizationRole,
} from './organization.js';
import {
  copyProduct,
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  patchProduct,
  updateProduct,
} from './products.js';
import {
  getAdminReplicationStatus,
  postAdminReplicationRun,
} from './replication.js';
import { listAdminReviews, updateAdminReviewStatus } from './reviews.js';
import { getSettings, updateSettings } from './settings.js';
import {
  createSystemObjectAttribute,
  getSystemObject,
  getSystemObjects,
  putSystemObjectAttribute,
  removeGroup,
  removeSystemObjectAttribute,
  reorderGroups,
  upsertGroup,
} from './systemObjects.js';

export const adminRouter = Router();

// Endpoints públicos de autenticación BM (con rate limiting en login)
adminRouter.post('/auth/login', authRateLimiter, loginAdmin);
adminRouter.post('/login', authRateLimiter, loginAdmin);
adminRouter.post('/auth/logout', logoutAdmin);

// A partir de aquí, TODAS las rutas de BM requieren sesión BM activa + aislamiento por tienda
adminRouter.use(authAdmin(['super_admin', 'store_admin', 'merchandiser', 'support']));

adminRouter.get('/auth/me', getAdminMe);

// Catálogo e Inventario (catalog)
adminRouter.get('/products', requireAdminPermission('catalog', 'read'), listProducts);
adminRouter.get('/products/:id', requireAdminPermission('catalog', 'read'), getProduct);
adminRouter.post('/products', requireAdminPermission('catalog', 'write'), createProduct);
adminRouter.post('/products/:id/copy', requireAdminPermission('catalog', 'write'), copyProduct);
adminRouter.put('/products/:id', requireAdminPermission('catalog', 'write'), updateProduct);
adminRouter.patch('/products/:id', requireAdminPermission('catalog', 'write'), patchProduct);
adminRouter.delete('/products/:id', requireAdminPermission('catalog', 'write'), deleteProduct);
adminRouter.get('/inventory', requireAdminPermission('catalog', 'read'), listInventory);

// Categorías (catalog)
adminRouter.get('/catalog/best-sellers', requireAdminPermission('catalog', 'write'), listAdminBestSellers);
adminRouter.get('/categories', requireAdminPermission('catalog', 'read'), listAdminCategories);
adminRouter.post('/categories', requireAdminPermission('catalog', 'write'), createAdminCategory);
adminRouter.patch('/categories/:id', requireAdminPermission('catalog', 'write'), updateAdminCategory);
adminRouter.delete('/categories/:id', requireAdminPermission('catalog', 'write'), deleteAdminCategory);

// Marketing (cms)
adminRouter.get('/marketing', requireAdminPermission('cms', 'read'), listMarketing);

// Dashboard Ejecutivo (solo super_admin y store_admin)
adminRouter.get('/dashboard/overview', getDashboardOverview);

// Pedidos y métodos de envío/pago (orders)
adminRouter.get('/orders', requireAdminPermission('orders', 'read'), listOrders);
adminRouter.get('/orders/:id', requireAdminPermission('orders', 'read'), getOrderDetail);
adminRouter.patch('/orders/:id', requireAdminPermission('orders', 'write'), updateOrder);
adminRouter.get('/ordering/shipping-methods', requireAdminPermission('orders', 'read'), getShippingMethods);
adminRouter.post('/ordering/shipping-methods', requireAdminPermission('orders', 'write'), upsertShippingMethod);
adminRouter.put('/ordering/shipping-methods/:id', requireAdminPermission('orders', 'write'), upsertShippingMethod);
adminRouter.delete('/ordering/shipping-methods/:id', requireAdminPermission('orders', 'write'), removeShippingMethod);
adminRouter.get('/ordering/payment-methods', requireAdminPermission('orders', 'read'), getPaymentMethods);
adminRouter.post('/ordering/payment-methods', requireAdminPermission('orders', 'write'), upsertPaymentMethod);
adminRouter.put('/ordering/payment-methods/:id', requireAdminPermission('orders', 'write'), upsertPaymentMethod);
adminRouter.delete('/ordering/payment-methods/:id', requireAdminPermission('orders', 'write'), removePaymentMethod);

// Configuración de tienda y System Objects (settings; /tenant/settings permite también cms para AdminBannersPage)
adminRouter.get('/settings', requireAdminPermission('settings', 'read'), getSettings);
adminRouter.patch('/settings', requireAdminPermission('settings', 'write'), updateSettings);
adminRouter.get('/tenant/settings', (req, res) => {
  const user = req.adminUser;
  const allowed =
    user?.role === 'super_admin' ||
    Boolean(user?.permissions?.settings?.read) ||
    Boolean(user?.permissions?.cms?.read);
  if (!allowed) {
    res.status(403).json({
      error: {
        code: 'ADMIN_FORBIDDEN',
        message: 'No tienes permisos para consultar la configuración del sitio.',
      },
    });
    return;
  }
  return getSettings(req, res);
});
adminRouter.put('/tenant/settings', (req, res, next) => {
  const user = req.adminUser;
  const canWriteSettings =
    user?.role === 'super_admin' || Boolean(user?.permissions?.settings?.write);
  const canWriteCms = Boolean(user?.permissions?.cms?.write);
  const bodyKeys = Object.keys((req.body ?? {}) as Record<string, unknown>);
  const isBannersOnly =
    bodyKeys.length > 0 && bodyKeys.every((k) => k === 'promo_banners');

  if (!canWriteSettings && !(canWriteCms && isBannersOnly)) {
    res.status(403).json({
      error: {
        code: 'ADMIN_FORBIDDEN',
        message: 'No tienes permisos para modificar esta configuración.',
      },
    });
    return;
  }
  return updateSettings(req, res, next);
});
adminRouter.get('/system-objects', requireAdminPermission('settings', 'read'), getSystemObjects);
adminRouter.get('/system-objects/:objectType', requireAdminPermission('settings', 'read'), getSystemObject);
adminRouter.post('/system-objects/:objectType/attributes', requireAdminPermission('settings', 'write'), createSystemObjectAttribute);
adminRouter.put('/system-objects/:objectType/attributes/:attrId', requireAdminPermission('settings', 'write'), putSystemObjectAttribute);
adminRouter.delete('/system-objects/:objectType/attributes/:attrId', requireAdminPermission('settings', 'write'), removeSystemObjectAttribute);
adminRouter.post('/system-objects/:objectType/groups', requireAdminPermission('settings', 'write'), upsertGroup);
adminRouter.put('/system-objects/:objectType/groups/reorder', requireAdminPermission('settings', 'write'), reorderGroups);
adminRouter.put('/system-objects/:objectType/groups/:groupId', requireAdminPermission('settings', 'write'), upsertGroup);
adminRouter.delete('/system-objects/:objectType/groups/:groupId', requireAdminPermission('settings', 'write'), removeGroup);

// Contenido: Media Library y Content Assets (cms)
adminRouter.get('/media', requireAdminPermission('cms', 'read'), listMedia);
adminRouter.post('/media/folders', requireAdminPermission('cms', 'write'), createMediaFolder);
adminRouter.post('/media/upload', requireAdminPermission('cms', 'write'), uploadMediaFiles);
adminRouter.delete('/media', requireAdminPermission('cms', 'write'), deleteMediaItem);

adminRouter.get('/content-assets', requireAdminPermission('cms', 'read'), getAdminContentAssets);
adminRouter.get('/content-assets/:id', requireAdminPermission('cms', 'read'), getAdminContentAsset);
adminRouter.post('/content-assets', requireAdminPermission('cms', 'write'), createAdminContentAsset);
adminRouter.post('/content-assets/:id/copy', requireAdminPermission('cms', 'write'), copyAdminContentAsset);
adminRouter.put('/content-assets/:id', requireAdminPermission('cms', 'write'), updateAdminContentAsset);
adminRouter.delete('/content-assets/:id', requireAdminPermission('cms', 'write'), removeAdminContentAsset);

// Opiniones y reseñas verificadas (super_admin, store_admin, support)
adminRouter.get('/reviews', listAdminReviews);
adminRouter.patch('/reviews/:id', updateAdminReviewStatus);

// Feedback y Tickets QA (orders / soporte)
adminRouter.get('/feedback', requireAdminPermission('orders', 'read'), getAdminFeedback);
adminRouter.post('/feedback', requireAdminPermission('orders', 'write'), createAdminFeedback);
adminRouter.patch('/feedback/:id', requireAdminPermission('orders', 'write'), patchAdminFeedback);
adminRouter.post('/feedback/:id/comments', requireAdminPermission('orders', 'write'), postAdminFeedbackComment);
adminRouter.delete('/feedback/:id', requireAdminPermission('orders', 'write'), removeAdminFeedback);

// Clientes y Grupos de clientes (customers)
adminRouter.get('/customers', requireAdminPermission('customers', 'read'), listAdminCustomers);
adminRouter.get('/customers/next-number', requireAdminPermission('customers', 'read'), getNextAdminCustomerNo);
adminRouter.post('/customers', requireAdminPermission('customers', 'write'), createAdminCustomer);
adminRouter.get('/customers/:id', requireAdminPermission('customers', 'read'), getAdminCustomer);
adminRouter.patch('/customers/:id', requireAdminPermission('customers', 'write'), patchAdminCustomer);
adminRouter.delete('/customers/:id', requireAdminPermission('customers', 'write'), deleteAdminCustomer);
adminRouter.post('/customers/:id/addresses', requireAdminPermission('customers', 'write'), saveAdminCustomerAddress);
adminRouter.patch('/customers/:id/addresses/:addressId', requireAdminPermission('customers', 'write'), saveAdminCustomerAddress);
adminRouter.delete('/customers/:id/addresses/:addressId', requireAdminPermission('customers', 'write'), deleteAdminCustomerAddress);
adminRouter.get('/customer-groups', requireAdminPermission('customers', 'read'), listAdminCustomerGroups);
adminRouter.post('/customer-groups', requireAdminPermission('customers', 'write'), saveAdminCustomerGroup);
adminRouter.delete('/customer-groups/:groupId', requireAdminPermission('customers', 'write'), removeAdminCustomerGroup);

// Motor unificado de Import & Export (catalog)
adminRouter.get('/import-export/jobs', requireAdminPermission('catalog', 'read'), getImportExportJobs);
adminRouter.get('/import-export/:entity/export', requireAdminPermission('catalog', 'read'), exportEntityData);
adminRouter.get('/import-export/:entity/template', requireAdminPermission('catalog', 'read'), downloadEntityTemplate);
adminRouter.post('/import-export/:entity/validate', requireAdminPermission('catalog', 'write'), validateEntityImport);
adminRouter.post('/import-export/:entity/execute', requireAdminPermission('catalog', 'write'), executeEntityImport);

// Data Replication (replication — bloqueado en producción)
adminRouter.get('/replication/status', requireAdminPermission('replication', 'read'), getAdminReplicationStatus);
adminRouter.post('/replication/run', requireAdminPermission('replication', 'write'), postAdminReplicationRun);

// Organización: Usuarios y Roles & Permisos (users_roles)
adminRouter.get('/organization/users', requireAdminPermission('users_roles', 'read'), listOrganizationUsers);
adminRouter.post('/organization/users', requireAdminPermission('users_roles', 'write'), createOrPromoteOrganizationUser);
adminRouter.patch('/organization/users/:id', requireAdminPermission('users_roles', 'write'), patchOrganizationUser);
adminRouter.get('/organization/roles', requireAdminPermission('users_roles', 'read'), listOrganizationRoles);
adminRouter.put('/organization/roles/:roleId', requireAdminPermission('users_roles', 'write'), updateOrganizationRole);
