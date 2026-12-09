import { Link } from 'react-router-dom';
import { getDisImageProps } from '@shared/helpers/disImageHelper';
import type { ProductTile } from '@shared/types/index';

export function ProductTileCard({ tile, eager = false }: { tile: ProductTile; eager?: boolean }) {
  const image = getDisImageProps(tile.imagePath, 'plp', tile.imageAlt, {
    loading: eager ? 'eager' : 'lazy',
  });
  const outOfStock = !tile.inventory.inStock;
  const visibleSwatches = tile.swatches.slice(0, 5);
  const extraSwatches = tile.swatches.length - visibleSwatches.length;

  return (
    <article className="group flex flex-col">
      <Link to={`/p/${tile.slug}`} className="relative block overflow-hidden rounded-xl bg-gray-100">
        <img
          {...image}
          height={image.width}
          className={`aspect-square w-full object-cover transition duration-300 group-hover:scale-105 ${
            outOfStock ? 'opacity-60' : ''
          }`}
        />
        {tile.price.onSale && (
          <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
            Oferta
          </span>
        )}
        {outOfStock && (
          <span className="absolute right-2 top-2 rounded-full bg-gray-900 px-2 py-0.5 text-xs font-semibold text-white">
            Agotado
          </span>
        )}
      </Link>

      <div className="mt-3 flex flex-1 flex-col gap-1">
        <h3 className="line-clamp-2 text-sm font-medium text-gray-900">
          <Link to={`/p/${tile.slug}`} className="hover:underline">
            {tile.name}
          </Link>
        </h3>

        {visibleSwatches.length > 0 && (
          <div className="flex items-center gap-1" aria-label="Colores disponibles">
            {visibleSwatches.map((swatch) => (
              <span
                key={swatch.value}
                title={swatch.label}
                className="h-3.5 w-3.5 rounded-full border border-gray-300"
                style={{ backgroundColor: swatch.swatchHex ?? '#d1d5db' }}
              />
            ))}
            {extraSwatches > 0 && <span className="text-xs text-gray-500">+{extraSwatches}</span>}
          </div>
        )}

        <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
          {tile.priceFrom && <span className="text-xs text-gray-500">Desde</span>}
          <span className={`text-base font-semibold ${tile.price.onSale ? 'text-red-600' : 'text-gray-900'}`}>
            {tile.price.formattedEffectivePrice}
          </span>
          {tile.price.onSale && tile.price.formattedListPrice && (
            <s className="text-sm text-gray-400">{tile.price.formattedListPrice}</s>
          )}
        </p>
      </div>
    </article>
  );
}
