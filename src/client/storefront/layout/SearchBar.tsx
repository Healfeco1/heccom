import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { SearchSuggestionsResult } from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

export function SearchBar() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [value, setValue] = useState(searchParams.get('q') ?? '');
  const [result, setResult] = useState<SearchSuggestionsResult | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sugerencias en vivo (debounce + cancelación de la petición anterior)
  useEffect(() => {
    const query = value.trim();
    if (query.length < MIN_CHARS) {
      setResult(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      apiFetch<SearchSuggestionsResult>('/search/suggestions', {
        params: { q: query, limit: 6 },
        signal: controller.signal,
      })
        .then((data) => {
          setResult(data);
          setOpen(true);
          setLoading(false);
        })
        .catch((error: unknown) => {
          if (!isAbortError(error)) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  // Cierra el dropdown al hacer clic fuera
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const query = value.trim();
    setOpen(false);
    navigate(query ? `/search?q=${encodeURIComponent(query)}` : '/');
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={submit} role="search">
        <input
          type="search"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => result && setOpen(true)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          placeholder="Buscar productos..."
          aria-label="Buscar productos"
          autoComplete="off"
          className="w-full rounded-full border border-neutral-300 bg-neutral-50 px-4 py-2 text-sm text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-500 focus:bg-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-neutral-500 dark:focus:bg-neutral-900"
        />
      </form>

      {open && value.trim().length >= MIN_CHARS && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
          {loading && !result && (
            <p className="p-3 text-sm text-neutral-500 dark:text-neutral-400">Buscando...</p>
          )}

          {result && result.products.length === 0 && (
            <p className="p-3 text-sm text-neutral-500 dark:text-neutral-400">
              Sin resultados para "{result.query}"
            </p>
          )}

          {result && result.products.length > 0 && (
            <ul>
              {result.products.map((product) => (
                <li key={product.id}>
                  <Link
                    to={`/p/${product.slug}`}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                  >
                    <img
                      src={product.thumbUrl}
                      alt=""
                      width={150}
                      height={150}
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 flex-none rounded-md bg-neutral-100 object-cover dark:bg-neutral-800"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-neutral-900 dark:text-neutral-100">
                      {product.name}
                    </span>
                    <span className="flex-none text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      {product.formattedPrice}
                    </span>
                  </Link>
                </li>
              ))}
              <li className="border-t border-neutral-100 dark:border-neutral-800">
                <Link
                  to={`/search?q=${encodeURIComponent(result.query)}`}
                  onClick={() => setOpen(false)}
                  className="block px-3 py-2 text-center text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Ver los {result.totalMatches} resultados
                </Link>
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
