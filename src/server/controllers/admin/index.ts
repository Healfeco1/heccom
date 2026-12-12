import { Router } from 'express';
import { authAdmin } from '../../middlewares/authAdmin.js';
import { authRateLimiter } from '../../middlewares/rateLimit.js';
import { getAdminMe, loginAdmin, logoutAdmin } from './auth.js';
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
import { listOrders } from './orders.js';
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
adminRouter.use(authAdmin(['store_admin', 'super_admin']));

adminRouter.get('/auth/me', getAdminMe);

adminRouter.get('/products', listProducts);
adminRouter.get('/products/:id', getProduct);
adminRouter.post('/products', createProduct);
adminRouter.post('/products/:id/copy', copyProduct);
adminRouter.put('/products/:id', updateProduct);
adminRouter.patch('/products/:id', patchProduct);
adminRouter.delete('/products/:id', deleteProduct);
adminRouter.get('/inventory', listInventory);
adminRouter.get('/marketing', listMarketing);
adminRouter.get('/orders', listOrders);
adminRouter.get('/settings', getSettings);
adminRouter.patch('/settings', updateSettings);
adminRouter.get('/tenant/settings', getSettings);
adminRouter.put('/tenant/settings', updateSettings);
adminRouter.get('/system-objects', getSystemObjects);
adminRouter.get('/system-objects/:objectType', getSystemObject);
adminRouter.post('/system-objects/:objectType/attributes', createSystemObjectAttribute);
adminRouter.put('/system-objects/:objectType/attributes/:attrId', putSystemObjectAttribute);
adminRouter.delete('/system-objects/:objectType/attributes/:attrId', removeSystemObjectAttribute);
adminRouter.post('/system-objects/:objectType/groups', upsertGroup);
adminRouter.put('/system-objects/:objectType/groups/reorder', reorderGroups);
adminRouter.put('/system-objects/:objectType/groups/:groupId', upsertGroup);
adminRouter.delete('/system-objects/:objectType/groups/:groupId', removeGroup);

// Ordering: Shipping Methods & Payment Methods
adminRouter.get('/ordering/shipping-methods', getShippingMethods);
adminRouter.post('/ordering/shipping-methods', upsertShippingMethod);
adminRouter.put('/ordering/shipping-methods/:id', upsertShippingMethod);
adminRouter.delete('/ordering/shipping-methods/:id', removeShippingMethod);

adminRouter.get('/ordering/payment-methods', getPaymentMethods);
adminRouter.post('/ordering/payment-methods', upsertPaymentMethod);
adminRouter.put('/ordering/payment-methods/:id', upsertPaymentMethod);
adminRouter.delete('/ordering/payment-methods/:id', removePaymentMethod);

// Content: Media Library y Content Assets por tenant
adminRouter.get('/media', listMedia);
adminRouter.post('/media/folders', createMediaFolder);
adminRouter.post('/media/upload', uploadMediaFiles);
adminRouter.delete('/media', deleteMediaItem);

adminRouter.get('/content-assets', getAdminContentAssets);
adminRouter.get('/content-assets/:id', getAdminContentAsset);
adminRouter.post('/content-assets', createAdminContentAsset);
adminRouter.post('/content-assets/:id/copy', copyAdminContentAsset);
adminRouter.put('/content-assets/:id', updateAdminContentAsset);
adminRouter.delete('/content-assets/:id', removeAdminContentAsset);

// Feedback y Tickets QA
adminRouter.get('/feedback', getAdminFeedback);
adminRouter.post('/feedback', createAdminFeedback);
adminRouter.patch('/feedback/:id', patchAdminFeedback);
adminRouter.post('/feedback/:id/comments', postAdminFeedbackComment);
adminRouter.delete('/feedback/:id', removeAdminFeedback);

// Clientes y Grupos de clientes
adminRouter.get('/customers', listAdminCustomers);
adminRouter.get('/customers/next-number', getNextAdminCustomerNo);
adminRouter.post('/customers', createAdminCustomer);
adminRouter.get('/customers/:id', getAdminCustomer);
adminRouter.patch('/customers/:id', patchAdminCustomer);
adminRouter.delete('/customers/:id', deleteAdminCustomer);
adminRouter.post('/customers/:id/addresses', saveAdminCustomerAddress);
adminRouter.patch('/customers/:id/addresses/:addressId', saveAdminCustomerAddress);
adminRouter.delete('/customers/:id/addresses/:addressId', deleteAdminCustomerAddress);
adminRouter.get('/customer-groups', listAdminCustomerGroups);
adminRouter.post('/customer-groups', saveAdminCustomerGroup);
adminRouter.delete('/customer-groups/:groupId', removeAdminCustomerGroup);

// Motor unificado de Import & Export
adminRouter.get('/import-export/jobs', getImportExportJobs);
adminRouter.get('/import-export/:entity/export', exportEntityData);
adminRouter.get('/import-export/:entity/template', downloadEntityTemplate);
adminRouter.post('/import-export/:entity/validate', validateEntityImport);
adminRouter.post('/import-export/:entity/execute', executeEntityImport);

// Data Replication (Dev <-> Prod — bloqueado en producción)
adminRouter.get('/replication/status', getAdminReplicationStatus);
adminRouter.post('/replication/run', postAdminReplicationRun);
