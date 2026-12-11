import { createContext, useContext, useState, type ReactNode } from 'react';

interface AdminBreadcrumbContextValue {
  tailLabel: string | null;
  setTailLabel: (label: string | null) => void;
}

const AdminBreadcrumbContext = createContext<AdminBreadcrumbContextValue>({
  tailLabel: null,
  setTailLabel: () => {},
});

export function AdminBreadcrumbProvider({ children }: { children: ReactNode }) {
  const [tailLabel, setTailLabel] = useState<string | null>(null);
  return (
    <AdminBreadcrumbContext.Provider value={{ tailLabel, setTailLabel }}>
      {children}
    </AdminBreadcrumbContext.Provider>
  );
}

export function useAdminBreadcrumb() {
  return useContext(AdminBreadcrumbContext);
}
