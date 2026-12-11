import { MediaBrowserPanel } from './MediaBrowserPanel';

export function AdminMediaLibraryPage() {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Media Library
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Explorador de archivos aislado por tienda. Sube imágenes en alta calidad y DIS las
          optimizará automáticamente.
        </p>
      </div>

      <div className="h-[68vh] min-h-[460px]">
        <MediaBrowserPanel mode="standalone" />
      </div>
    </section>
  );
}

export default AdminMediaLibraryPage;
