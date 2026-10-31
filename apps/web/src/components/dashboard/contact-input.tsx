"use client";
import { useId, useState } from "react";
import { Label } from "@/components/ui/label";

export function ContactInput({ name, label, initial }: { name: string; label: string; initial?: string | null }) {
  const id = useId();
  const [country, setCountry] = useState(initial?.startsWith("+7") ? "+7" : "+992");
  const [number, setNumber] = useState((initial ?? "").replace(/^\+(992|7)/, ""));
  const length = country === "+992" ? 9 : 10;
  return <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <div className="flex h-11 min-w-0 rounded-lg border border-input bg-field focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
      <select aria-label={`Код страны: ${label}`} value={country} onChange={e => setCountry(e.target.value)} className="min-w-0 shrink-0 rounded-l-lg border-r border-input bg-transparent px-2 text-base outline-none focus-visible:outline-2 focus-visible:outline-ring">
        <option value="+992">🇹🇯 +992</option>
        <option value="+7">🇷🇺 +7</option>
      </select>
      <input id={id} type="tel" inputMode="numeric" autoComplete="tel-national" value={number} maxLength={length} pattern={`[0-9]{${length}}`} onChange={e => setNumber(e.target.value.replace(/\D/g, ""))} placeholder={country === "+992" ? "900123456" : "9001234567"} className="h-full w-full min-w-0 rounded-r-lg bg-transparent px-3 text-base outline-none" />
    </div>
    <input type="hidden" name={name} value={number ? country + number : ""} />
  </div>;
}
