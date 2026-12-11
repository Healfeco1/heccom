import { useEffect, useRef, useState, type TouchEvent } from 'react';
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
  const activeBanners = banners.filter((b) => b.active !== false && Boolean(b.text?.trim()));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setIndex(0);
  }, [activeBanners.length]);

  useEffect(() => {
    if (activeBanners.length <= 1 || paused) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % activeBanners.length);
    }, ROTATION_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [activeBanners.length, paused]);

  if (activeBanners.length === 0) return null;

  const hasMultiple = activeBanners.length > 1;
  const safeIndex = index % activeBanners.length;

  const prev = () => setIndex((i) => (i - 1 + activeBanners.length) % activeBanners.length);
  const next = () => setIndex((i) => (i + 1) % activeBanners.length);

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
            {activeBanners.map((banner, i) => (
              <div
                key={banner.id ?? `${i}-${banner.text}`}
                className="w-full shrink-0 px-2 text-center"
                aria-hidden={i !== safeIndex}
              >
                <span className="inline-block max-w-full truncate align-middle no-underline">
                  {banner.text}
                </span>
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
