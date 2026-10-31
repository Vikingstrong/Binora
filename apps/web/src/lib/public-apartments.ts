import 'server-only';

export type PublicApartment = {
  description: string;
  photos: string[];
  id: string;
  number: string;
  rooms: number;
  area: string;
  price: string | null;
  currency: string | null;
  status: 'AVAILABLE' | 'RESERVED' | 'SOLD';
  floor: number;
  building: { name: string; floorsCount: number };
  project: { id: string; name: string; city: string; address: string };
  developer: { id: string; name: string };
  drawingUrl: string | null;
  has3d: boolean;
};

export async function getPublicApartment(id: string): Promise<PublicApartment | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return null;
  const origin = new URL(process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000');
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new Error('Apartment service unavailable');
  }
  const response = await fetch(new URL(`/apartments/${id}`, origin), {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error('Apartment service unavailable');
  return response.json() as Promise<PublicApartment>;
}
