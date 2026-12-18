import { PackageClient } from '@/components/package/PackageClient';
export const metadata = { title: 'Meu Pacote (editando) | GarimpaTrip' };
// R6d: ?exemplo=1 abre o pacote de exemplo (links dos cards da página inicial)
export default async function PackagePage({ searchParams }: { searchParams: Promise<{ trip?: string; exemplo?: string }> }) {
  const { trip, exemplo } = await searchParams;
  return <PackageClient initialTripId={trip} preferSample={exemplo === '1'} />;
}
