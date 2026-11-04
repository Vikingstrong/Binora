/** Small built-in catalogue. Repeat dimensions describe one tile in metres. */
export const MATERIAL_CATALOG = [
  {
    id: "white",
    name: "Белая краска",
    color: "#ece9e1",
    pattern: "solid",
    width: 1,
    height: 1,
    roughness: 0.85,
  },
  {
    id: "sand",
    name: "Песочная краска",
    color: "#d5c6ad",
    pattern: "solid",
    width: 1,
    height: 1,
    roughness: 0.85,
  },
  {
    id: "graphite",
    name: "Графит",
    color: "#41464a",
    pattern: "solid",
    width: 1,
    height: 1,
    roughness: 0.65,
  },
  {
    id: "plaster",
    name: "Штукатурка",
    color: "#ddd8cb",
    pattern: "plaster",
    width: 0.5,
    height: 0.5,
    roughness: 1,
  },
  {
    id: "concrete",
    name: "Бетон",
    color: "#a7a7a1",
    pattern: "concrete",
    width: 1,
    height: 1,
    roughness: 1,
  },
  {
    id: "oak",
    name: "Светлый дуб",
    color: "#c29a66",
    pattern: "wood",
    width: 0.2,
    height: 1.2,
    roughness: 0.75,
  },
  {
    id: "walnut",
    name: "Орех",
    color: "#79543a",
    pattern: "wood",
    width: 0.2,
    height: 1.2,
    roughness: 0.7,
  },
  {
    id: "tile",
    name: "Светлая плитка",
    color: "#d5d3cb",
    pattern: "tile",
    width: 0.6,
    height: 0.6,
    roughness: 0.6,
  },
] as const;
export type MaterialId = (typeof MATERIAL_CATALOG)[number]["id"];
export interface SurfaceMaterial {
  readonly id: MaterialId;
  readonly width?: number;
  readonly height?: number;
  readonly rotation?: number;
}
export interface PlanMaterials {
  readonly wall?: SurfaceMaterial;
  readonly floor?: SurfaceMaterial;
  readonly doorLeaf?: SurfaceMaterial;
  readonly doorFrame?: SurfaceMaterial;
  readonly windowFrame?: SurfaceMaterial;
}
export interface WallMaterials {
  readonly sideA?: SurfaceMaterial;
  readonly sideB?: SurfaceMaterial;
}
export interface DoorMaterials {
  readonly leaf?: SurfaceMaterial;
  readonly frame?: SurfaceMaterial;
}
export function materialDefinition(id: MaterialId) {
  return MATERIAL_CATALOG.find((m) => m.id === id)!;
}
