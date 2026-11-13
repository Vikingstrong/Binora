import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlacements } from '../../../packages/geometry/src/project-environment.ts';
import { moveEnvironmentBuilding } from '../src/components/dashboard/environment-placement.ts';
test('dragging uses world coordinates, snaps to 10 cm and preserves other buildings', () => {
 const buildings = defaultPlacements(['a','b','c']);
 const moved = moveEnvironmentBuilding(buildings, 'a', 4.36, -5.12);
 assert.equal(moved[0].x, 4.4); assert.equal(moved[0].z, -5.1);
 assert.equal(moved[0].width, moved[1].width);
 assert.equal(moved[0].length, moved[2].length);
 assert.deepEqual(moved.slice(1), buildings.slice(1));
 assert.equal(buildings[0].x,0);
});
test('invalid drag positions never mutate the previous layout', () => {
 const buildings = defaultPlacements(['a','b']);
 const before = structuredClone(buildings);
 assert.throws(() => moveEnvironmentBuilding(buildings, 'a', buildings[1].x, buildings[1].z), /3 м/);
 assert.throws(() => moveEnvironmentBuilding(buildings, 'a', 201, 0));
 assert.throws(() => moveEnvironmentBuilding(buildings, 'a', NaN, 0));
 assert.throws(() => moveEnvironmentBuilding(buildings, 'unknown', 0, 0));
 assert.deepEqual(buildings,before);
});
