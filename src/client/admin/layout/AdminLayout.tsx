import { NavLink, Outlet } from 'react-router-dom';

const ADMIN_NAV_ITEMS = [
  { to: '/admin/products', label: 'Products & Catalogs' },
  { to: '/admin/inventory', label: 'Inventory' },
  { to: '/admin/marketing', label: 'Online Marketing' },
  { to: '/admin/orders', label: 'Orders' },
  { to: '/admin/settings', label: 'Settings' },
];

export function AdminLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center justify-between">
            <span className="text-base font-bold tracking-tight">
              HECCOM_BM_LITE — Business Manager Lite
            </span>
          </div>
          <nav className="flex flex-wrap gap-2 text-xs font-medium sm:text-sm">
            {ADMIN_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 transition-colors ${
                    isActive
                      ? 'bg-white text-slate-900'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
