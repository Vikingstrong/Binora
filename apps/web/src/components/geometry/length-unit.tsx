"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
const LengthUnit = createContext({
  unit: "м",
  factor: 1,
  setUnit: (unit: string) => { void unit; },
});
export function LengthUnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnit] = useState("м");
  return (
    <LengthUnit.Provider
      value={{ unit, setUnit, factor: unit === "см" ? 100 : 1 }}
    >
      {children}
    </LengthUnit.Provider>
  );
}
export const useLengthUnit = () => useContext(LengthUnit);
