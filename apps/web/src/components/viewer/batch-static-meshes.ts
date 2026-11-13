import * as THREE from "three";
/** Batch static meshes only when both geometry and material match. */
export function batchStaticMeshes(group: THREE.Group) {
  const batches = new Map<string, THREE.Mesh[]>();
  for (const child of [...group.children])
    if (
      child instanceof THREE.Mesh &&
      !(child instanceof THREE.InstancedMesh) &&
      !Array.isArray(child.material)
    ) {
      const list =
        batches.get(`${child.geometry.uuid}:${child.material.uuid}`) ?? [];
      list.push(child);
      batches.set(`${child.geometry.uuid}:${child.material.uuid}`, list);
    }
  const instances: THREE.InstancedMesh[] = [];
  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue;
    const batch = new THREE.InstancedMesh(
      meshes[0]!.geometry,
      meshes[0]!.material as THREE.Material,
      meshes.length,
    );
    meshes.forEach((mesh, i) => {
      mesh.updateMatrix();
      batch.setMatrixAt(i, mesh.matrix);
      group.remove(mesh);
    });
    group.add(batch);
    instances.push(batch);
  }
  return () => instances.forEach((mesh) => mesh.dispose());
}
