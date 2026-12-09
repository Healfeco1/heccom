import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import type { PromoBanner } from '@shared/types/index';

interface PromoBannerBarProps {
  banners: PromoBanner[];
  backgroundColor: string;
}

const ROTATION_INTERVAL_MS = 5000;
const SWIPE_THRESHOLD_PX = 40;

function ChevronLeftIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

export function PromoBannerBar({ banners, backgroundColor }: PromoBannerBarProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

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

  const hasMultiple = banners.length > 1;
  const safeIndex = index % banners.length;

  const prev = () => setIndex((i) => (i - 1 + banners.length) % banners.length);
  const next = () => setIndex((i) => (i + 1) % banners.length);

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!hasMultiple) return;
    touchStartX.current = event.touches[0]?.clientX ?? null;
    setPaused(true);
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (!hasMultiple || touchStartX.current === null) {
      setPaused(false);
      return;
    }
    const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
    const deltaX = endX - touchStartX.current;
    touchStartX.current = null;
    setPaused(false);

    if (Math.abs(deltaX) >= SWIPE_THRESHOLD_PX) {
      if (deltaX < 0) next();
      else prev();
    }
  };

  return (
    <div
      className="select-none text-white"
      style={{ backgroundColor }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      role="region"
      aria-roledescription="carousel"
      aria-label="Anuncios y promociones"
    >
      <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-1.5 text-xs font-medium sm:text-sm">
        {hasMultiple && (
          <button
            type="button"
            onClick={prev}
            aria-label="Anuncio anterior"
            className="flex h-7 w-7 flex-none items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <ChevronLeftIcon />
          </button>
        )}

        <div className="flex-1 overflow-hidden">
          <div
            className="flex transition-transform duration-500 ease-in-out"
            style={{ transform: `translateX(-${safeIndex * 100}%)` }}
          >
            {banners.map((banner, i) => (
              <div
                key={`${i}-${banner.text}`}
                className="w-full shrink-0 px-2 text-center"
                aria-hidden={i !== safeIndex}
              >
                {banner.link ? (
                  <Link
                    to={banner.link}
                    tabIndex={i === safeIndex ? 0 : -1}
                    className="inline-block max-w-full truncate align-middle hover:underline"
                  >
                    {banner.text}
                  </Link>
                ) : (
                  <span className="inline-block max-w-full truncate align-middle">
                    {banner.text}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={next}
            aria-label="Siguiente anuncio"
            className="flex h-7 w-7 flex-none items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <ChevronRightIcon />
          </button>
        )}
      </div>
    </div>
  );
}
