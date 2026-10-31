import { ApartmentMessageButton } from "@/components/messages/apartment-message-button";
import { Suspense } from 'react';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import { getPublicApartment, type PublicApartment } from '@/lib/public-apartments';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const statuses = {
  AVAILABLE: { label: 'Доступна', variant: 'available' },
  RESERVED: { label: 'Забронирована', variant: 'reserved' },
  SOLD: { label: 'Продана', variant: 'sold' },
} as const;

async function ApartmentDetails({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  let apartment: PublicApartment | null;
  try {
    apartment = await getPublicApartment(id);
  } catch {
    return <section role="alert" className="space-y-3 py-12"><h1>Не удалось загрузить квартиру</h1><p className="text-muted-foreground">Сервис временно недоступен. Обновите страницу позже.</p></section>;
  }
  if (!apartment) notFound();
  const status = statuses[apartment.status];
  return <>
    <a className="text-link underline" href={`/projects/${apartment.project.id}`}>← {apartment.project.name}</a>
    <header className="space-y-3 py-8">
      <p className="text-muted-foreground">{apartment.developer.name} · {apartment.project.name}</p>
      <div className="flex flex-wrap items-center gap-4"><h1>Квартира № {apartment.number}</h1><Badge variant={status.variant}>{status.label}</Badge></div>
      <p className="text-muted-foreground">{apartment.project.city} · {apartment.project.address}</p>
    </header>
    <div className="grid items-start gap-8 pb-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section aria-label="Планировка" className="rounded-xl border bg-card p-4">
        {apartment.drawingUrl && (apartment.drawingUrl === '/demo/floor-plan.svg' || apartment.drawingUrl.startsWith('/api/media/drawings/'))
          ? <Image unoptimized src={apartment.drawingUrl} alt="2D-планировка квартиры" width={800} height={600} className="h-auto w-full" />
          : <p className="py-16 text-center text-muted-foreground">Планировка пока не добавлена</p>}
      </section>
      <section aria-label="Характеристики квартиры" className="space-y-6">
        <p className="type-price [overflow-wrap:anywhere]">{apartment.price === null ? 'Цена не указана' : `${Number(apartment.price).toLocaleString('ru-RU')} ${apartment.currency}`}</p>
        <dl className="grid grid-cols-2 gap-4 rounded-xl bg-muted p-4">
          <div><dt className="text-sm text-muted-foreground">Площадь</dt><dd className="font-semibold">{Number(apartment.area).toLocaleString('ru-RU')} м²</dd></div>
          <div><dt className="text-sm text-muted-foreground">Комнат</dt><dd className="font-semibold">{apartment.rooms === 0 ? "Студия" : apartment.rooms}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Этаж</dt><dd className="font-semibold">{apartment.floor} из {apartment.building.floorsCount}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Корпус</dt><dd className="font-semibold">{apartment.building.name}</dd></div>
        </dl>
        <ApartmentMessageButton apartmentId={apartment.id} />
        <div className="space-y-2"><Button disabled>3D пока недоступно</Button><p className="text-sm text-muted-foreground">{apartment.has3d ? 'Просмотр в 3D будет подключён позже.' : 'Для этой планировки ещё не подготовлена 3D-геометрия.'}</p></div>
      </section>
    </div>
    {apartment.description && <section className="mb-8 max-w-3xl space-y-4"><h2>О квартире</h2><p className="whitespace-pre-wrap">{apartment.description}</p></section>}
    {!!apartment.photos?.length && <section className="mb-12 space-y-4"><h2>Фотографии квартиры</h2><div className="grid gap-4 sm:grid-cols-2">{apartment.photos.map((src,i)=><Image key={src} unoptimized src={src} alt={`Фото квартиры ${i+1}`} width={1200} height={800} className="h-auto w-full rounded-xl" />)}</div></section>}
  </>;
}

export default function ApartmentPage({ params }: { params: Promise<{ id: string }> }) {
  return <section className="page-container break-words"><Suspense fallback={<div aria-label="Загрузка квартиры" className="space-y-6 py-12"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-80 w-full" /></div>}><ApartmentDetails params={params} /></Suspense></section>;
}
