import { Link } from 'react-router-dom';

export function CartPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Carrito de Compras</h1>
      <p className="text-sm text-gray-500">
        Soporte para cupones y promociones listo para Fase 2.
      </p>
      <Link
        to="/checkout"
        className="inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white"
      >
        Ir a Checkout
      </Link>
    </section>
  );
}

export default CartPage;
