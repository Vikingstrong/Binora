import Link from "next/link";
import { Button } from "@/components/ui/button";
export function ApartmentViewerLink({ apartmentId, has3d }: { apartmentId: string; has3d: boolean }) {
  return <div className="space-y-2">{has3d ? <Button asChild><Link href={`/apartments/${apartmentId}/3d`}>Посмотреть квартиру в 3D</Link></Button> : <Button disabled>3D пока недоступно</Button>}<p className="text-sm text-muted-foreground">{has3d ? "Нужен аккаунт. Перед списанием просмотра вы увидите подтверждение." : "Для этой планировки ещё не подготовлена 3D-геометрия."}</p></div>;
}
