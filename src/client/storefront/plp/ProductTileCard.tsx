import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import { formatSoldCount } from '@shared/helpers/soldCountFormatter';
import type { ProductTile } from '@shared/types/index';
import { prefetchPublicGet } from '../../core/apiClient';

export function ProductTileCard({ tile, eager = false }: { tile: ProductTile; eager?: boolean }) {
  const [hoveredSwatchValue, setHoveredSwatchValue] = useState<string | null>(null);
  const [hoveredSwatchPath, setHoveredSwatchPath] = useState<string | null>(null);

  const primaryPath = hoveredSwatchPath ?? tile.imagePath;
  const primaryImage = getDisImageProps(primaryPath, 'plp', tile.imageAlt, {
    loading: eager ? 'eager' : 'lazy',
  });
  const secondaryImage =
    !hoveredSwatchPath && tile.secondaryImagePath
      ? getDisImageProps(tile.secondaryImagePath, 'plp', `${tile.imageAlt} vista alternativa`)
      : null;

  const outOfStock = !tile.inventory.inStock;
  const soldLabel = formatSoldCount(tile.soldCount);
  const visibleSwatches = tile.swatches.slice(0, 5);
  const extraSwatches = tile.swatches.length - visibleSwatches.length;

  const clearSwatchHover = () => {
    setHoveredSwatchValue(null);
    setHoveredSwatchPath(null);
  };

  return (
    <article className="group flex flex-col">
        <Link
          to={`/p/${tile.slug}`}
          onMouseEnter={() => prefetchPublicGet(`/product/${encodeURIComponent(tile.slug)}`)}
          onFocus={() => prefetchPublicGet(`/product/${encodeURIComponent(tile.slug)}`)}
          className="relative block overflow-hidden rounded-xl bg-neutral-100 dark:bg-neutral-900"
        >
        <img
          {...primaryImage}
          height={primaryImage.width}
          fetchPriority={eager ? 'high' : undefined}
          className={`aspect-square w-full object-cover transition duration-300 ${
            secondaryImage ? 'group-hover:opacity-0' : 'group-hover:scale-105'
          } ${outOfStock ? 'opacity-60' : ''}`}
        />

        {secondaryImage && (
          <img
            {...secondaryImage}
            height={secondaryImage.width}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 aspect-square h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          />
        )}

        <div className="absolute left-2 top-2 z-10 flex flex-col items-start gap-1">
          {tile.isBestSeller && (
            <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-xs">
              Más vendido
            </span>
          )}
          {tile.price.onSale && (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
              Oferta
            </span>
          )}
        </div>
        {outOfStock && (
          <span className="absolute right-2 top-2 z-10 rounded-full bg-gray-900 px-2 py-0.5 text-xs font-semibold text-white">
            Agotado
          </span>
        )}
      </Link>

      <div className="mt-3 flex flex-1 flex-col gap-1.5">
        <h3 className="line-clamp-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
          <Link to={`/p/${tile.slug}`} className="hover:underline">
            {tile.name}
          </Link>
        </h3>

        {visibleSwatches.length > 0 && (
          <div
            className="flex items-center gap-1.5 py-0.5"
            aria-label="Variantes disponibles"
            onMouseLeave={clearSwatchHover}
          >
            {visibleSwatches.map((swatch) => {
              const imageSource = swatch.swatchImagePath ?? swatch.swatchImageUrl ?? null;
              const thumbProps = imageSource
                ? getDisImageProps(imageSource, 'thumb', swatch.label)
                : null;
              const isHighlighted = swatch.selected || hoveredSwatchValue === swatch.value;

              const handleEnter = () => {
                setHoveredSwatchValue(swatch.value);
                if (imageSource) {
                  setHoveredSwatchPath(imageSource);
                }
              };

              return (
                <Link
                  key={swatch.value}
                  to={`/p/${tile.slug}?${swatch.attributeName}=${encodeURIComponent(swatch.value)}`}
                  title={swatch.label}
                  aria-label={`Ver ${tile.name} en ${swatch.label}`}
                  onMouseEnter={handleEnter}
                  onFocus={handleEnter}
                  onBlur={clearSwatchHover}
                  className={`swatch-circle relative block h-8 w-8 flex-none overflow-hidden rounded-full border border-white/20 shadow-sm transition hover:scale-105 hover:ring-2 hover:ring-white ${
                    isHighlighted ? 'ring-2 ring-white ring-offset-1 ring-offset-gray-900/20' : ''
                  }`}
                  style={
                    !thumbProps ? { backgroundColor: swatch.swatchHex ?? '#d1d5db' } : undefined
                  }
                >
                  {thumbProps && (
                    <img
                      {...thumbProps}
                      height={thumbProps.width}
                      className="h-full w-full object-cover"
                    />
                  )}
                </Link>
              );
            })}
            {extraSwatches > 0 && (
              <span className="pl-0.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                +{extraSwatches}
              </span>
            )}
          </div>
        )}

        <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
          {tile.priceFrom && <span className="text-xs text-neutral-500 dark:text-neutral-400">Desde</span>}
          <span
            className={`text-base font-semibold ${
              tile.price.onSale
                ? 'text-red-600 dark:text-red-400'
                : 'text-neutral-900 dark:text-neutral-100'
            }`}
          >
            {tile.price.formattedEffectivePrice}
          </span>
          {tile.price.onSale && tile.price.formattedListPrice && (
            <s className="text-sm text-neutral-400 dark:text-neutral-500">
              {tile.price.formattedListPrice}
            </s>
          )}
        </p>

        {soldLabel && (
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{soldLabel}</p>
        )}
      </div>
    </article>
  );
}
