import { useEffect, useRef, useState } from 'react';

interface ProductVideoProps {
  src: string;
  poster?: string;
  title: string;
}

/** Video corto con lazy loading: no descarga nada hasta que entra al viewport. */
export function ProductVideo({ src, poster, title }: ProductVideoProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (!('IntersectionObserver' in window)) {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="overflow-hidden rounded-xl bg-black">
      <video
        controls
        playsInline
        muted
        loop
        preload={shouldLoad ? 'metadata' : 'none'}
        poster={poster}
        src={shouldLoad ? src : undefined}
        aria-label={`Video de ${title}`}
        className="aspect-video w-full object-cover"
      />
    </div>
  );
}
