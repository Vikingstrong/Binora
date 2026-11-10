import * as THREE from 'three';
/** Batch static boxes sharing geometry/material, retaining their transforms. */
export function batchStaticMeshes(group: THREE.Group) {
  const batches = new Map<THREE.Material, THREE.Mesh[]>();
  for(const child of [...group.children]) if(child instanceof THREE.Mesh && !(child instanceof THREE.InstancedMesh) && !Array.isArray(child.material)) {
    const list=batches.get(child.material)??[];list.push(child);batches.set(child.material,list);
  }
  const instances:THREE.InstancedMesh[]=[];
  for(const [material,meshes] of batches) {
    if(meshes.length<2) continue;
    const batch=new THREE.InstancedMesh(meshes[0]!.geometry,material,meshes.length);
    meshes.forEach((mesh,i)=>{mesh.updateMatrix();batch.setMatrixAt(i,mesh.matrix);group.remove(mesh);});
    group.add(batch);instances.push(batch);
  }
  return ()=>instances.forEach(mesh=>mesh.dispose());
}
