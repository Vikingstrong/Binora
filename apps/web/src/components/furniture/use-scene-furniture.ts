"use client";
import { useLayoutEffect, useRef } from "react";
import type { FloorPlanGeometry } from "@binora/geometry";
import type {
  FurnitureInteraction,
  bindSceneFurniture,
} from "./scene-furniture";
export function useSceneFurniture(
  plan: FloorPlanGeometry,
  interaction?: FurnitureInteraction,
) {
  const ref = useRef({ plan, interaction });
  const runtime = useRef<ReturnType<typeof bindSceneFurniture> | null>(null);
  useLayoutEffect(() => {
    ref.current = { plan, interaction };
    runtime.current?.update(plan, interaction);
  }, [plan, interaction]);
  return { ref, runtime };
}
