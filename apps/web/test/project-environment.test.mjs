import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { batchStaticMeshes } from "../src/components/viewer/batch-static-meshes.ts";
import { addGeneratedCourtyard } from "../src/components/viewer/generated-courtyard.ts";
import {
  generateEnvironment,
  defaultPlacements,
  projectToApartment,
} from "../../../packages/geometry/src/project-environment.ts";
test("batching keeps different geometries separate even when they share a material", () => {
  const group = new THREE.Group(),
    m = new THREE.MeshBasicMaterial(),
    box = new THREE.BoxGeometry(),
    ball = new THREE.SphereGeometry();
  group.add(
    new THREE.Mesh(box, m),
    new THREE.Mesh(box, m),
    new THREE.Mesh(ball, m),
    new THREE.Mesh(ball, m),
  );
  const dispose = batchStaticMeshes(group);
  assert.equal(group.children.length, 2);
  assert.equal(new Set(group.children.map((x) => x.geometry)).size, 2);
  dispose();
  box.dispose();
  ball.dispose();
  m.dispose();
});
test("all floor plans and floors reconstruct the same project, with correct building rotation and ground height", () => {
  const environment = generateEnvironment(10, [
    {
      ...defaultPlacements(["a"])[0],
      x: 30,
      z: 40,
      yaw: 90,
      floorHeight: 3.2,
      groundHeight: 1,
    },
  ]);
  const tree = environment.objects.find((o) => o.kind === "tree");
  const pose = environment.buildings[0];
  for (const [n, c] of [
    [2, 10],
    [20, 100],
  ]) {
    const scene = new THREE.Scene(),
      bounds = new THREE.Box3(
        new THREE.Vector3(c - 5, 0, c - 4),
        new THREE.Vector3(c + 5, 3, c + 4),
      );
    const setting = {
      projectId: "p",
      floorNumber: n,
      floorsCount: 24,
      elevation: 1 + (n - 1) * 3.2,
      floorHeight: 3.2,
      approximate: true,
      courtyardVersion: "simple-v1",
      environment,
      buildingId: "a",
      buildingFloors: { a: 24 },
    };
    const dispose = addGeneratedCourtyard(scene, setting, bounds, true);
    const group = scene.children[0];
    group.updateMatrixWorld(true);
    const local = group.localToWorld(new THREE.Vector3(tree.x, 0, tree.z));
    const expected = projectToApartment(tree.x, tree.z, pose, { x: c, z: c });
    assert.ok(Math.abs(local.x - expected.x) < 1e-8);
    assert.ok(Math.abs(local.z - expected.z) < 1e-8);
    assert.equal(local.y, -setting.elevation);
    const geometry = group.children.find((x) => x.isInstancedMesh)?.geometry;
    let freed = false;
    geometry?.addEventListener("dispose", () => {
      freed = true;
    });
    dispose.setVisible(false);
    assert.equal(group.visible, false);
    dispose();
    assert.equal(scene.children.length, 0);
    assert.equal(scene.fog, null);
    assert.equal(freed, true);
  }
});
