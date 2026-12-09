import { useSearchParams } from 'react-router-dom';

export function PlpPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentPage = Number(searchParams.get('page') || '1');
  const query = searchParams.get('q') || '';
  const sort = searchParams.get('sort') || 'relevance';

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key !== 'page') {
      next.set('page', '1');
    }
    setSearchParams(next);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Catálogo de Productos</h1>
          <p className="text-sm text-gray-500">
            Página {currentPage} · Orden: {sort}
            {query ? ` · Búsqueda: "${query}"` : ''}
          </p>
        </div>

        <div className="flex gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => updateParam('q', e.target.value)}
            placeholder="Buscar productos..."
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
          />
          <select
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="relevance">Relevancia</option>
            <option value="newest">Más nuevos</option>
            <option value="price_asc">Menor precio</option>
            <option value="price_desc">Mayor precio</option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500">
        Grid PLP listo para Fase 2 (paginado por tenant_settings.plp_page_size).
      </div>
    </section>
  );
}

export default PlpPage;
