import * as THREE from "three";
import { materialDefinition, type SurfaceMaterial } from "@binora/geometry";

/** UVs are physical metres, before the material's repeat transform. */
export function physicalBox(
  size: readonly [number, number, number],
  offset: readonly [number, number, number] = [0, 0, 0],
) {
  const g = new THREE.BoxGeometry(...size);
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + offset[0],
      y = p.getY(i) + offset[1],
      z = p.getZ(i) + offset[2];
    uv.setXY(
      i,
      Math.abs(n.getX(i)) > 0.5 ? z : x,
      Math.abs(n.getY(i)) > 0.5 ? z : y,
    );
  }
  return g;
}

/** Deterministic, seamless, small tiles; one texture per material configuration per scene. */
export function materialCanvas(id: SurfaceMaterial["id"]) {
  const def = materialDefinition(id),
    size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = def.color;
  ctx.fillRect(0, 0, size, size);
  let seed = 1729;
  const random = () =>
    (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  if (def.pattern === "wood") {
    for (let x = 0; x < size; x++) {
      const alpha = 0.025 + random() * 0.11;
      ctx.fillStyle = `rgba(45,25,10,${alpha})`;
      const wave = Math.sin(x * 0.17) * 2;
      ctx.fillRect(x + wave, 0, 1, size);
    }
    ctx.fillStyle = "rgba(35,25,15,0.2)";
    ctx.fillRect(0, 0, 2, size);
    ctx.fillRect(0, 0, size, 1);
  } else if (def.pattern === "tile") {
    ctx.fillStyle = "rgba(70,65,55,0.35)";
    ctx.fillRect(0, 0, 2, size);
    ctx.fillRect(0, 0, size, 2);
  }
  if (def.pattern !== "solid") {
    const image = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < image.data.length; i += 4) {
      const noise = (random() - 0.5) * (def.pattern === "concrete" ? 22 : 8);
      for (let c = 0; c < 3; c++) image.data[i + c]! += noise;
    }
    ctx.putImageData(image, 0, 0);
  }
  return canvas;
}
function makeTile(id: SurfaceMaterial["id"]) {
  const texture = new THREE.CanvasTexture(materialCanvas(id));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
export function createSurfaceLibrary(
  color: (token: string) => THREE.Color,
  anisotropy = 1,
) {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const textures = new Map<string, THREE.Texture>();
  return {
    get(value: SurfaceMaterial | undefined, fallback: string) {
      const key = value
        ? JSON.stringify([value.id, value.width, value.height, value.rotation])
        : fallback;
      const cached = materials.get(key);
      if (cached) return cached;
      let material: THREE.MeshStandardMaterial;
      if (!value)
        material = new THREE.MeshStandardMaterial({
          color: color(fallback),
          roughness:
            (
              {
                "--viewer-floor": 1,
                "--door-entrance": 0.6,
                "--door-interior": 0.8,
                "--door-trim": 0.7,
                "--window-frame": 0.65,
              } as Record<string, number>
            )[fallback] ?? 0.85,
          metalness: fallback === "--door-entrance" ? 0.25 : 0,
        });
      else {
        const def = materialDefinition(value.id);
        let map: THREE.Texture | undefined;
        if (def.pattern !== "solid") {
          const source = textures.get(value.id) ?? makeTile(value.id);
          textures.set(value.id, source);
          map = source.clone();
          map.repeat.set(
            1 / (value.width ?? def.width),
            1 / (value.height ?? def.height),
          );
          map.rotation = THREE.MathUtils.degToRad(value.rotation ?? 0);
          map.anisotropy = Math.min(4, anisotropy);
          map.needsUpdate = true;
        }
        material = new THREE.MeshStandardMaterial({
          color: map ? 0xffffff : def.color,
          ...(map ? { map } : {}),
          roughness: def.roughness,
        });
      }
      materials.set(key, material);
      return material;
    },
    prune(used: Set<THREE.Material>) {
      for (const [key, material] of materials)
        if (!used.has(material)) {
          material.map?.dispose();
          material.dispose();
          materials.delete(key);
        }
    },
    dispose() {
      materials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      textures.forEach((t) => t.dispose());
      materials.clear();
      textures.clear();
    },
  };
}
export type SurfaceLibrary = ReturnType<typeof createSurfaceLibrary>;
/** Material edits keep the existing camera/door state; geometric edits still reset it. */
export function surfaceGeometryKey(input: unknown) {
  const plan = input as {
    rooms?: readonly {
      id: string;
      outline: readonly { x: number; z: number }[];
      review?: true;
    }[];
  };
  const normalized = plan?.rooms
    ? {
        ...plan,
        rooms: plan.rooms.map((r) => ({
          id: r.id,
          outline: r.outline.map((p) => ({ x: p.x, z: p.z })),
          ...(r.review ? { review: r.review } : {}),
        })),
      }
    : input;
  return JSON.stringify(normalized, (key, value: unknown) => {
    if (key === "materials" || key === "material" || key === "furniture") return undefined;
    return value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value;
  });
}

export function pruneSurfaceLibrary(
  scene: THREE.Scene,
  library: SurfaceLibrary,
) {
  const used = new Set<THREE.Material>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh)
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material])
        used.add(material);
  });
  library.prune(used);
}
