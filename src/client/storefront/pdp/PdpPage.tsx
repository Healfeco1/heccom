import { useParams } from 'react-router-dom';

export function PdpPage() {
  const { slug } = useParams<{ slug: string }>();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Detalle de Producto (PDP)</h1>
      <p className="text-sm text-gray-500">Slug: {slug}</p>
    </section>
  );
}

export default PdpPage;
