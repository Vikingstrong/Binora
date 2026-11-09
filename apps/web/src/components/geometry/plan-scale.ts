import type { FloorPlanGeometry } from "@binora/geometry";
import type { EditorCommand } from "@binora/geometry/editor";
/** Correct the measured horizontal scale around the underlay origin, not building heights. */
export function planScaleCommands(
  plan: FloorPlanGeometry,
  factor: number,
  origin: { x: number; z: number },
): EditorCommand[] {
  if (
    !Number.isFinite(factor) ||
    factor <= 0 ||
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.z)
  )
    throw Error("Недопустимый масштаб");
  const position = (p: { x: number; z: number }) => ({
    x: origin.x + (p.x - origin.x) * factor,
    z: origin.z + (p.z - origin.z) * factor,
  });
  const commands: EditorCommand[] = plan.points.map((p) => ({
    type: "movePoint",
    id: p.id,
    position: position(p),
  }));
  commands.push({
    type: "setDefaults",
    height: plan.defaults.height,
    thickness: plan.defaults.thickness * factor,
  });
  for (const w of plan.walls) {
    if (w.thickness !== undefined)
      commands.push({
        type: "setWallDimensions",
        id: w.id,
        thickness: w.thickness * factor,
      });
    if (w.doors)
      commands.push({
        type: "setDoors",
        id: w.id,
        doors: w.doors.map((d) => ({
          ...d,
          offset: d.offset * factor,
          width: d.width * factor,
        })),
      });
    if (w.windows)
      commands.push({
        type: "setWindows",
        id: w.id,
        windows: w.windows.map((d) => ({
          ...d,
          offset: d.offset * factor,
          width: d.width * factor,
          ...(d.frameWidth === undefined
            ? {}
            : { frameWidth: d.frameWidth * factor }),
          ...(d.frameDepth === undefined
            ? {}
            : { frameDepth: d.frameDepth * factor }),
        })),
      });
  }
  if (plan.floor)
    commands.push({
      type: "setFloor",
      floor: { outline: plan.floor.outline.map(position) },
    });
  if (plan.rooms)
    commands.push({
      type: "setRooms",
      rooms: plan.rooms.map((room) => ({
        ...room,
        outline: room.outline.map((p) => ({ ...p, ...position(p) })),
      })),
    });
  if (plan.furniture) commands.push({type:"setFurniture", furniture:plan.furniture.map(f=>({...f,...position(f)}))});
  if (plan.viewer?.spawn)
    commands.push({
      type: "setViewer",
      viewer: {
        ...plan.viewer,
        spawn: { ...plan.viewer.spawn, ...position(plan.viewer.spawn) },
      },
    });
  return commands;
}

/** Keep the measured pixel locations fixed while the image's world scale changes. */
export function calibrationMarkers(
  pixels: readonly { x: number; z: number }[],
  underlay: { x: number; z: number; scale: number },
) {
  return pixels.map(p => ({ x: underlay.x + p.x * underlay.scale, z: underlay.z + p.z * underlay.scale }));
}
