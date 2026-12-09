import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PromoBanner } from '@shared/types/index';

interface PromoBannerBarProps {
  banners: PromoBanner[];
  backgroundColor: string;
}

const ROTATION_INTERVAL_MS = 5000;

export function PromoBannerBar({ banners, backgroundColor }: PromoBannerBarProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setIndex(0);
  }, [banners.length]);

  useEffect(() => {
    if (banners.length <= 1 || paused) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % banners.length);
    }, ROTATION_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [banners.length, paused]);

  if (banners.length === 0) return null;

  const current = banners[index % banners.length];
  const prev = () => setIndex((i) => (i - 1 + banners.length) % banners.length);
  const next = () => setIndex((i) => (i + 1) % banners.length);

  return (
    <div
      className="text-white"
      style={{ backgroundColor }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 text-xs font-medium sm:px-6 sm:text-sm">
        {banners.length > 1 ? (
          <button
            type="button"
            onClick={prev}
            aria-label="Anuncio anterior"
            className="rounded px-2 py-0.5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            &lt;
          </button>
        ) : (
          <span className="w-6" />
        )}

        <div className="min-w-0 flex-1 text-center">
          {current.link ? (
            <Link to={current.link} className="truncate hover:underline">
              {current.text}
            </Link>
          ) : (
            <span className="truncate">{current.text}</span>
          )}
        </div>

        {banners.length > 1 ? (
          <button
            type="button"
            onClick={next}
            aria-label="Siguiente anuncio"
            className="rounded px-2 py-0.5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            &gt;
          </button>
        ) : (
          <span className="w-6" />
        )}
      </div>
    </div>
  );
}
