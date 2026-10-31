"use client";
import { useState } from "react";
import { authRequest, type CurrentUser } from "../auth/auth-provider";
import type { Company } from "../auth/property-form";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
export type DashboardUser = CurrentUser & { isActive: boolean };
type User = DashboardUser;
export function Assignment({
  user,
  companies,
  updated,
  onPendingChange,
}: {
  user: User;
  companies: Company[];
  updated: () => Promise<void>;
  onPendingChange?: (value: boolean) => void;
}) {
  const [company, setCompany] = useState(user.developerId ?? "none");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    setPending(true);
    onPendingChange?.(true);
    setMessage("");
    try {
      await authRequest(`admins/${user.id}`, "PUT", {
        developerId: company === "none" ? null : company,
      });
      setMessage("Сохранено. Права действуют без повторного входа.");
      await updated();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setPending(false);
      onPendingChange?.(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Select value={company} onValueChange={setCompany} disabled={pending}>
          <SelectTrigger
            aria-label={`Компания администратора ${user.email}`}
            className="w-full sm:w-64"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Без роли Admin</SelectItem>
            {companies.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || company === (user.developerId ?? "none")}
          aria-busy={pending}
          onClick={() => void save()}
        >
          {pending ? "Сохраняем…" : "Применить"}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {message}
      </p>
    </div>
  );
}
