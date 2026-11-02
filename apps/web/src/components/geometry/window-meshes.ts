import * as THREE from "three";
import { generateWindowParts } from "@binora/geometry";
export function addWindowMeshes(
  scene: THREE.Scene,
  plan: unknown,
  color: (token: string) => THREE.Color,
) {
  const { frames, glass } = generateWindowParts(plan),
    geometry = new THREE.BoxGeometry(1, 1, 1);
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: color("--window-frame"),
    roughness: 0.65,
  });
  const glassMaterial = new THREE.MeshBasicMaterial({
    color: color("--window-glass"),
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const create = (parts: typeof frames, material: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length),
      matrix = new THREE.Matrix4(),
      q = new THREE.Quaternion();
    parts.forEach((p, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rotationY);
      matrix.compose(
        new THREE.Vector3(...p.position),
        q,
        new THREE.Vector3(...p.size),
      );
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
    return mesh;
  };
  const meshes = [create(frames, frameMaterial), create(glass, glassMaterial)];
  return () => {
    meshes.forEach((m) => {
      scene.remove(m);
      m.dispose();
    });
    geometry.dispose();
    frameMaterial.dispose();
    glassMaterial.dispose();
  };
}
