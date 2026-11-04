"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { FloorPlanGeometry } from "@binora/geometry";
import { surfaceGeometryKey } from "./surface-materials";
import type { MaterialInteraction } from "./material-picking";
/** Material changes never change the structural dependency of the WebGL effect. */
export function useSceneMaterials(
  plan: FloorPlanGeometry,
  interaction?: MaterialInteraction,
) {
  const key = surfaceGeometryKey(plan);
  const [snapshot, setSnapshot] = useState({ key, plan });
  if (snapshot.key !== key) setSnapshot({ key, plan });
  const geometry = snapshot.key === key ? snapshot.plan : plan;
  const liveRef = useRef({ plan, interaction });
  const runtimeRef = useRef<{
    update: (
      plan: FloorPlanGeometry,
      interaction?: MaterialInteraction,
    ) => void;
  } | null>(null);
  useLayoutEffect(() => {
    liveRef.current = { plan, interaction };
    runtimeRef.current?.update(plan, interaction);
  }, [plan, interaction]);
  return { geometry, liveRef, runtimeRef };
}
