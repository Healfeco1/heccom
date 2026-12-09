import { Router } from 'express';
import { authAdmin } from '../../middlewares/authAdmin.js';
import { listInventory } from './inventory.js';
import { listMarketing } from './marketing.js';
import { listOrders } from './orders.js';
import { listProducts } from './products.js';
import { getSettings, updateSettings } from './settings.js';

export const adminRouter = Router();

adminRouter.use(authAdmin(['owner', 'staff']));

adminRouter.get('/products', listProducts);
adminRouter.get('/inventory', listInventory);
adminRouter.get('/marketing', listMarketing);
adminRouter.get('/orders', listOrders);
adminRouter.get('/settings', getSettings);
adminRouter.patch('/settings', updateSettings);
