import { Link } from 'react-router-dom';

export function AdminContentHubPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Contenido</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Administra los Content Assets, slots de contenido y archivos multimedia de tu tienda.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Link
          to="/admin/content/assets"
          className="group flex items-start gap-4 rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-blue-500/50 hover:shadow-md dark:border-white/10 dark:bg-neutral-900 dark:hover:border-blue-400/50"
        >
          <div className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-neutral-900 group-hover:text-blue-600 dark:text-neutral-100 dark:group-hover:text-blue-400">
                Content Assets / Slots
              </h2>
              <span className="text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                →
              </span>
            </div>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Gestiona slots de contenido con campos propios y HTML con vista previa.
            </p>
          </div>
        </Link>

        <Link
          to="/admin/content/media"
          className="group flex items-start gap-4 rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-blue-500/50 hover:shadow-md dark:border-white/10 dark:bg-neutral-900 dark:hover:border-blue-400/50"
        >
          <div className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="9" cy="9" r="2" />
              <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-neutral-900 group-hover:text-blue-600 dark:text-neutral-100 dark:group-hover:text-blue-400">
                Media Library
              </h2>
              <span className="text-neutral-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                →
              </span>
            </div>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Sube imágenes, crea carpetas y organiza los activos DIS de tu tienda.
            </p>
          </div>
        </Link>
      </div>
    </section>
  );
}

export default AdminContentHubPage;
