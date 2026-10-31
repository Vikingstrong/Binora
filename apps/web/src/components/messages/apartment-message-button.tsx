"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "../auth/auth-provider";
export function ApartmentMessageButton({
  apartmentId,
}: {
  apartmentId: string;
}) {
  const { state } = useAuth();
  const destination = `/messages?apartment=${apartmentId}`;
  return (
    <div className="space-y-2">
      <Button asChild className="w-full" variant="outline">
        <Link href={destination}>Написать в личку</Link>
      </Button>
      {state.status === "guest" && (
        <p className="text-sm text-muted-foreground">
          Для переписки нужен аккаунт. Войдите или зарегистрируйтесь.
        </p>
      )}
    </div>
  );
}
