"use client";
import { renderScheduler } from "./render-scheduler";
import { addBuildingPlaceholder, addApartmentCeiling, effectiveSceneMode, type SceneMode } from "./building-placeholder";
import { addCourtyard, type ViewerSetting } from "./courtyard";
import {
  bindSceneFurniture,
  type FurnitureInteraction,
} from "@/components/furniture/scene-furniture";
import { useSceneFurniture } from "@/components/furniture/use-scene-furniture";
import {
  useCallback,
  useId,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useTheme } from "next-themes";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  generateFloorOutline,
  generateWallJunctions,
  generateWallSegments,
  generateWindowParts,
  generateWallBoxes,
  type FloorPlanGeometry,
} from "@binora/geometry";
import {
  createSurfaceLibrary,
  surfaceGeometryKey,
  pruneSurfaceLibrary,
} from "@/components/geometry/surface-materials";
import { useSceneMaterials } from "@/components/geometry/use-scene-materials";
import {
  bindMaterialPicking,
  type MaterialInteraction,
} from "@/components/geometry/material-picking";
import { addMaterialSurfaces } from "@/components/geometry/material-meshes";
import { Button } from "@/components/ui/button";
import { bindEditorCamera } from "./editor-camera";
import { bindOverviewMovement } from "./overview-movement";
import { findWalkStart, moveAlongPlan, viewForward } from "./movement";
import {
  addDoorModels,
  doorOpenAngle,
  pickDoor,
  type RenderedDoor,
} from "@/components/geometry/door-models";
import { addWindowMeshes } from "@/components/geometry/window-meshes";
import { ViewerFrame } from "./viewer-frame";
import { TouchJoystick } from "./touch-joystick";
import { LookInput, type StickVector } from "./touch-input";
type Action = "reset" | "top" | "left" | "right" | "in" | "out";
type Direction = "forward" | "back" | "left" | "right";
const touchQuery = "(pointer: coarse)";
function subscribeTouch(callback: () => void) {
  const media = window.matchMedia(touchQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const getTouch = () => window.matchMedia(touchQuery).matches;
const serverTouch = () => false;
export function ApartmentScene({
  setting,
  geometry,
  materialInteraction,
  materialPanel,
  materialToolbar,
  furnitureInteraction,
  furniturePanel,
  furnitureToolbar,
  workspaceToolbar,
  quickSave,
  workspaceStatus,
  workspaceAlert = false,
  saveState,
  startExpanded = false,
  initialWalking = true,
  onClose,
  onLeaveFurniture,
}: {
  setting?: ViewerSetting;
  geometry: FloorPlanGeometry;
  materialInteraction?: MaterialInteraction;
  materialPanel?: ReactNode;
  materialToolbar?: ReactNode;
  furnitureInteraction?: FurnitureInteraction;
  furniturePanel?: ReactNode;
  furnitureToolbar?: ReactNode;
  workspaceToolbar?: ReactNode;
  quickSave?: ReactNode;
  workspaceStatus?: ReactNode;
  workspaceAlert?: boolean;
  saveState?: string;
  startExpanded?: boolean;
  initialWalking?: boolean;
  onClose?: () => void;
  onLeaveFurniture?: () => boolean;
}) {
  const {
    geometry: sceneGeometry,
    liveRef,
    runtimeRef,
  } = useSceneMaterials(geometry, materialInteraction);
  const { ref: furnitureLiveRef, runtime: furnitureRuntimeRef } =
    useSceneFurniture(geometry as FloorPlanGeometry, furnitureInteraction);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{
    key: string;
    mode: SceneMode;
    position: THREE.Vector3;
    target: THREE.Vector3;
    yaw: number;
    pitch: number;
    doors: { id: string; angle: number; target: number }[];
  } | null>(null);
  const touchControls = useSyncExternalStore(
    subscribeTouch,
    getTouch,
    serverTouch,
  );
  const doorAction = useRef<(() => void) | null>(null);
  const [doorHint, setDoorHint] = useState<{
    id: string;
    type: string;
    open: boolean;
    paused: boolean;
  } | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [lockHint, setLockHint] = useState("");
  const lockAction = useRef<(() => void) | null>(null);
  const sprint = useRef(new Set<string>());
  const [touchSprint, setTouchSprint] = useState(false);
  const action = useRef<((value: Action) => void) | null>(null);
  const held = useRef(new Set<Direction>());
  const stick = useRef<StickVector>({ x: 0, z: 0 });
  const updateStick = useCallback((value: StickVector) => {
    stick.current = value;
  }, []);
  const [joystickReset, setJoystickReset] = useState(0);
  const displayChanged = useCallback(() => {
    sprint.current.clear();
    setTouchSprint(false);
    held.current.clear();
    stick.current = { x: 0, z: 0 };
    setJoystickReset((v) => v + 1);
  }, []);
  const { resolvedTheme } = useTheme();
  const [requestedMode, setMode] = useState<SceneMode>(initialWalking ? "walk" : "apartment");
  const mode = effectiveSceneMode(requestedMode, Boolean(furnitureInteraction?.enabled));
  const walking = mode === "walk";
  const modeRef = useRef(mode);
  const modeRuntime = useRef<((mode: SceneMode) => void) | null>(null);
  useLayoutEffect(() => { modeRef.current = mode; modeRuntime.current?.(mode); }, [mode]);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let mode = modeRef.current;
    let walking = mode === "walk";
    const key = surfaceGeometryKey(sceneGeometry);
    const container = host.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      const timer = setTimeout(
        () =>
          setError(
            "Не удалось запустить 3D. Попробуйте повторить или открыть в другом браузере.",
          ),
        0,
      );
      return () => clearTimeout(timer);
    }
    const canvas = renderer.domElement;
    canvas.dataset.sceneInstance = crypto.randomUUID();
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      "3D-планировка. В режиме прогулки: WASD или стрелки для движения, перетаскивание для поворота взгляда.",
    );
    canvas.style.touchAction = "none";
    container.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    const style = getComputedStyle(container);
    const color = (token: string) =>
      new THREE.Color(style.getPropertyValue(token).trim());
    const day = sceneGeometry.viewer?.lighting !== "night";
    const scene = new THREE.Scene();
    scene.background = color(
      day ? "--viewer-day-background" : "--viewer-night-background",
    );
    const boxes = generateWallSegments(sceneGeometry);
    const obstacles = [...boxes, ...generateWindowParts(sceneGeometry).glass];
    const walkFloor = generateFloorOutline(sceneGeometry) ?? undefined;
    const bounds = new THREE.Box3();
    const junctions = generateWallJunctions(sceneGeometry);
    const matrix = new THREE.Matrix4();
    for (const wall of generateWallBoxes(sceneGeometry)) {
      const box = new THREE.Box3(
        new THREE.Vector3(
          -wall.size[0] / 2,
          -wall.size[1] / 2,
          -wall.size[2] / 2,
        ),
        new THREE.Vector3(wall.size[0] / 2, wall.size[1] / 2, wall.size[2] / 2),
      );
      matrix.makeRotationY(wall.rotationY).setPosition(...wall.position);
      bounds.union(box.applyMatrix4(matrix));
    }
    if ("floor" in sceneGeometry && sceneGeometry.floor)
      for (const p of sceneGeometry.floor.outline)
        bounds.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
    const center = bounds.isEmpty()
      ? new THREE.Vector3(0, 1, 0)
      : bounds.getCenter(new THREE.Vector3());
    const size = bounds.isEmpty()
      ? new THREE.Vector3(4, 3, 4)
      : bounds.getSize(new THREE.Vector3());
    const span = Math.max(size.length(), 2);
    let exterior = Boolean(setting && mode !== "apartment");
    const roomHeight = Math.max(sceneGeometry.defaults.height, ...boxes.map(b => b.position[1] + b.size[1] / 2));
    const building = setting ? addBuildingPlaceholder(scene, setting, bounds, roomHeight, day, sceneGeometry, true) : null;
    let orbitCenter = mode === "overview" && building ? building.bounds.getCenter(new THREE.Vector3()) : center;
    let orbitSpan = mode === "overview" && building ? Math.max(building.bounds.getSize(new THREE.Vector3()).length(), 30) : span;
    const disposeCeiling = addApartmentCeiling(scene, sceneGeometry, roomHeight, color("--viewer-wall"));
    disposeCeiling.setVisible(mode !== "apartment");
    building?.setVisible(exterior);
    const camera = new THREE.PerspectiveCamera(
      50,
      1,
      Math.max(0.05, span / 10000),
      Math.max(100, span * 20, setting ? Math.abs(setting.elevation) + setting.floorsCount * setting.floorHeight + 600 : 0),
    );
    const library = createSurfaceLibrary(
      color,
      renderer.capabilities.getMaxAnisotropy(),
    );
    const disposeSurfaces = addMaterialSurfaces(scene, sceneGeometry, library);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607080, day ? 2 : 0.08));
    const light = new THREE.DirectionalLight(0xffffff, day ? 2.5 : 0);
    light.position.copy(center).add(new THREE.Vector3(4, 10, 6));
    scene.add(light);
    const disposeWindows = addWindowMeshes(
      scene,
      sceneGeometry,
      color,
      library,
    );
    const gridSize = Math.max(8, Math.ceil(Math.max(size.x, size.z) + 4));
    const grid = new THREE.GridHelper(
      gridSize,
      Math.min(100, gridSize),
      color("--muted-foreground"),
      color("--border"),
    );
    grid.position.set(center.x, -0.005, center.z);
    if (!setting) scene.add(grid);
    grid.visible = !setting && mode !== "apartment";
    const disposeCourtyard = setting ? addCourtyard(scene, setting, bounds, day) : undefined;
    disposeCourtyard?.setVisible(exterior);
    const doorModels = addDoorModels(scene, sceneGeometry, color, library);
    if (view.current?.key === key)
      doorModels.restore(view.current.doors);
    const solidObstacles = () => [
      ...obstacles,
      ...doorModels.frames,
      ...doorModels.boxes(),
      ...(furnitureRuntimeRef.current?.boxes() ?? []),
    ];
    const doorRay = new THREE.Raycaster();
    let targetDoor: RenderedDoor | null = null,
      lastHint = "";
    const refreshDoor = () => {
      targetDoor =
        walking && !liveRef.current.interaction?.enabled
          ? pickDoor(scene, camera, doorModels.doors, touchControls, doorRay)
          : null;
      const hint = targetDoor
          ? {
              id: targetDoor.model.id,
              type: targetDoor.model.type,
              open: Math.abs(targetDoor.target) > 0.1,
              paused: doorModels.paused(targetDoor.model.id),
            }
          : null,
        key = JSON.stringify(hint);
      if (key !== lastHint) {
        lastHint = key;
        setDoorHint(hint);
      }
      return targetDoor;
    };
    doorAction.current = () => {
      if (liveRef.current.interaction?.enabled) return;
      const d = refreshDoor();
      if (!d || d.model.type === "entrance") return;
      d.target = Math.abs(d.target) > 0.1 ? 0 : doorOpenAngle(d.model);
      refreshDoor();
    };
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.enabled = !walking;
    controls.target.copy(orbitCenter);
    controls.minDistance = orbitSpan * 0.1;
    controls.maxDistance = orbitSpan * 6;
    controls.maxPolarAngle = exterior ? Math.PI / 2 : Math.PI;
    let yaw = 0,
      pitch = 0;
    const rendering = renderScheduler(() => {
      building?.updateDetail(camera, mode === "overview");
      if (exterior) disposeCourtyard?.updateDetail(camera);
      renderer.render(scene, camera);
    }, requestAnimationFrame, cancelAnimationFrame);
    const draw = rendering.draw;
    const furnitureScene = bindSceneFurniture(
      scene,
      camera,
      canvas,
      controls,
      draw,
      color,
    );
    furnitureRuntimeRef.current = furnitureScene;
    furnitureScene.update(
      furnitureLiveRef.current.plan,
      furnitureLiveRef.current.interaction,
    );
    const stopOverviewMovement = bindOverviewMovement(
      camera,
      controls,
      canvas,
      draw,
      () => !walking,
    );
    const stopEditorCamera = bindEditorCamera(
      camera,
      controls,
      canvas,
      draw,
      () => !walking,
    );
    const picker = bindMaterialPicking(
      scene,
      camera,
      canvas,
      draw,
      color("--ring"),
    );
    runtimeRef.current = {
      update: (next, interaction) => {
        picker.clear();
        disposeSurfaces.update(next);
        disposeWindows.update(next);
        doorModels.update(next);
        if (interaction?.enabled) {
          if (document.pointerLockElement === canvas)
            document.exitPointerLock();
          held.current.clear();
          sprint.current.clear();
          stick.current = { x: 0, z: 0 };
        }
        picker.set(interaction);
        pruneSurfaceLibrary(scene, library);
        draw();
      },
    };
    runtimeRef.current.update(
      liveRef.current.plan,
      liveRef.current.interaction,
    );
    const look = () => {
      const facing = viewForward(yaw);
      camera.lookAt(
        camera.position.x + facing.x * Math.cos(pitch),
        camera.position.y + Math.sin(pitch),
        camera.position.z + facing.z * Math.cos(pitch),
      );
    };
    const reset = () => {
      held.current.clear();
      stick.current = { x: 0, z: 0 };
      sprint.current.clear();
      setTouchSprint(false);
      if (walking) {
        const start = findWalkStart(
          solidObstacles(),
          sceneGeometry.viewer?.spawn ?? center,
          Math.max(size.x, size.z, 2),
          walkFloor,
          junctions,
        );
        camera.position.set(start.x, 1.65, start.z);
        yaw = sceneGeometry.viewer?.spawn?.yaw ?? 0;
        pitch = 0;
        look();
      } else {
        controls.target.copy(orbitCenter);
        const outward = mode === "overview" ? building?.viewDirection : undefined;
        const offset = outward ? outward.clone().multiplyScalar(orbitSpan * 1.25).add(new THREE.Vector3(-outward.z, 0, outward.x).multiplyScalar(orbitSpan * 0.35)).setY(orbitSpan * 0.35) : new THREE.Vector3(orbitSpan, orbitSpan * 0.7, orbitSpan);
        camera.position.copy(orbitCenter).add(offset);
        controls.update();
      }
      draw();
    };
    action.current = (value) => {
      if (value === "reset") reset();
      else if (walking) {
        if (value === "left" || value === "right") {
          yaw += value === "left" ? 0.2 : -0.2;
          look();
          draw();
        }
      } else {
        if (value === "top") {
          camera.position
            .copy(orbitCenter)
            .add(new THREE.Vector3(0, orbitSpan * 1.8, orbitSpan * 0.0001));
          controls.target.copy(orbitCenter);
        } else {
          const offset = camera.position.clone().sub(controls.target);
          if (value === "left" || value === "right")
            offset.applyAxisAngle(
              new THREE.Vector3(0, 1, 0),
              value === "left" ? -Math.PI / 8 : Math.PI / 8,
            );
          else
            offset.setLength(
              THREE.MathUtils.clamp(
                offset.length() * (value === "in" ? 0.8 : 1.25),
                controls.minDistance,
                controls.maxDistance,
              ),
            );
          camera.position.copy(controls.target).add(offset);
        }
        controls.update();
        draw();
      }
    };
    controls.addEventListener("change", draw);
    const resize = () => {
      if (!container.clientWidth || !container.clientHeight) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    const lookInput = new LookInput();
    let lockDenied = false;
    const requestLock = () => {
      lockDenied = false;
      if (
        liveRef.current.interaction?.enabled ||
        !walking ||
        touchControls ||
        !canvas.requestPointerLock
      ) {
        setLockHint("Нажмите и тяните сцену для поворота взгляда.");
        return;
      }
      canvas.focus({ preventScroll: true });
      try {
        const result = canvas.requestPointerLock();
        result?.catch(() => {
          lockDenied = true;
          setLockHint(
            "Захват не разрешён. Нажмите «Захватить мышь» повторно или тяните сцену мышью.",
          );
        });
      } catch {
        lockDenied = true;
        setLockHint("Нажмите на сцену или используйте перетаскивание мышью.");
      }
    };
    lockAction.current = requestLock;
    const lockedMove = (e: MouseEvent) => {
      if (!walking || document.pointerLockElement !== canvas) return;
      yaw -= e.movementX * 0.002;
      pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.002, -1.3, 1.3);
      look();
      draw();
    };
    const lockChange = () => {
      const locked = document.pointerLockElement === canvas;
      setPointerLocked(locked);
      if (!locked) {
        held.current.clear();
        sprint.current.clear();
        stick.current = { x: 0, z: 0 };
        lookInput.clear();
        setTouchSprint(false);
      } else setLockHint("");
    };
    const lockError = () => {
      lockDenied = true;
      setLockHint(
        "Захват недоступен: нажмите «Захватить мышь» повторно или используйте перетаскивание.",
      );
    };
    document.addEventListener("mousemove", lockedMove);
    document.addEventListener("pointerlockchange", lockChange);
    document.addEventListener("pointerlockerror", lockError);
    const down = (e: PointerEvent) => {
      if (!walking) {
        canvas.focus({ preventScroll: true });
        return;
      }
      if (e.button !== 0) return;
      if (
        e.pointerType === "mouse" &&
        !touchControls &&
        !liveRef.current.interaction?.enabled &&
        typeof canvas.requestPointerLock === "function" &&
        !lockDenied
      ) {
        if (document.pointerLockElement !== canvas) requestLock();
        return;
      }
      // Do not use isPrimary: the looking finger may be the second contact.
      if (
        e.pointerType === "touch" &&
        !liveRef.current.interaction?.enabled &&
        e.clientX <
          canvas.getBoundingClientRect().left + canvas.clientWidth * 0.45
      )
        return;
      if (lookInput.begin(e.pointerId, e.clientX, e.clientY)) {
        if (e.pointerType !== "touch") canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
      }
    };
    const move = (e: PointerEvent) => {
      if (document.pointerLockElement === canvas) return;
      const delta = lookInput.move(e.pointerId, e.clientX, e.clientY);
      if (!delta) return;
      yaw -= delta.dx * 0.005;
      pitch = THREE.MathUtils.clamp(pitch - delta.dy * 0.005, -1.3, 1.3);
      look();
      draw();
    };
    const up = (e: PointerEvent) => {
      lookInput.end(e.pointerId);
    };
    const keyMap: Record<string, Direction> = {
      KeyW: "forward",
      ArrowUp: "forward",
      KeyS: "back",
      ArrowDown: "back",
      KeyA: "left",
      ArrowLeft: "left",
      KeyD: "right",
      ArrowRight: "right",
    };
    const keyDown = (e: KeyboardEvent) => {
      if (
        liveRef.current.interaction?.enabled ||
        !walking ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.code === "KeyE") {
        e.preventDefault();
        if (!e.repeat) doorAction.current?.();
        return;
      }
      if (e.code === "KeyL") {
        e.preventDefault();
        if (!e.repeat) {
          if (document.pointerLockElement === canvas)
            document.exitPointerLock();
          else requestLock();
        }
        return;
      }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        sprint.current.add(e.code);
        return;
      }
      const direction = keyMap[e.code];
      if (direction) {
        e.preventDefault();
        held.current.add(direction);
      }
    };
    const keyUp = (e: KeyboardEvent) => {
      sprint.current.delete(e.code);
      const direction = keyMap[e.code];
      if (direction) held.current.delete(direction);
    };
    const clear = () => {
      sprint.current.clear();
      setTouchSprint(false);
      held.current.clear();
      stick.current = { x: 0, z: 0 };
      lookInput.clear();
    };
    const visibility = () => {
      if (document.visibilityState !== "visible") clear();
    };
    const lost = (e: Event) => {
      e.preventDefault();
      clear();
      setError(
        "Связь с 3D-сценой потеряна.",
      );
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    canvas.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", clear);
    window.addEventListener("pagehide", clear);
    window.addEventListener("resize", clear);
    document.addEventListener("visibilitychange", visibility);
    canvas.addEventListener("webglcontextlost", lost);
    let frame = 0,
      last = 0,
      lastDoorCheck = 0;
    const animate = (time: number) => {
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      if (doorModels.tick(dt, camera.position)) draw();
      if (time - lastDoorCheck > 120) {
        refreshDoor();
        lastDoorCheck = time;
      }
      const forward =
        Number(held.current.has("forward")) -
        Number(held.current.has("back")) -
        stick.current.z;
      const right =
        Number(held.current.has("right")) -
        Number(held.current.has("left")) +
        stick.current.x;
      if (
        !liveRef.current.interaction?.enabled &&
        (forward || right) &&
        document.visibilityState === "visible"
      ) {
        const norm = Math.max(1, Math.hypot(forward, right)),
          speed = (2 * (sprint.current.size ? 1.5 : 1) * dt) / norm;
        const facing = viewForward(yaw);
        const delta = {
          x: (facing.x * forward + Math.cos(yaw) * right) * speed,
          z: (facing.z * forward - Math.sin(yaw) * right) * speed,
        };
        const next = moveAlongPlan(
          camera.position,
          delta,
          solidObstacles(),
          walkFloor,
          junctions,
        );
        camera.position.x = THREE.MathUtils.clamp(
          next.x,
          bounds.min.x - 3,
          bounds.max.x + 3,
        );
        camera.position.z = THREE.MathUtils.clamp(
          next.z,
          bounds.min.z - 3,
          bounds.max.z + 3,
        );
        draw();
      }
      frame = requestAnimationFrame(animate);
    };
    reset();
    if (view.current?.key === key && view.current.mode === mode) {
      camera.position.copy(view.current.position);
      controls.target.copy(view.current.target);
      yaw = view.current.yaw;
      pitch = view.current.pitch;
      if (walking) look();
      else controls.update();
      draw();
    }
    resize();
    if (furnitureLiveRef.current.interaction?.enabled) furnitureScene.top();
    if (walking) frame = requestAnimationFrame(animate);
    else refreshDoor();
    // Initial capture is permitted only while the triggering user activation is liveRef.
    if (walking && !touchControls && navigator.userActivation?.isActive)
      requestLock();
    const cameras = new Map<SceneMode, {position: THREE.Vector3; target: THREE.Vector3; yaw: number; pitch: number}>();
    modeRuntime.current = next => {
      if (next === mode) return;
      cameras.set(mode, {position: camera.position.clone(), target: controls.target.clone(), yaw, pitch});
      cancelAnimationFrame(frame);
      clear();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      mode = next;
      walking = mode === "walk";
      exterior = Boolean(setting && mode !== "apartment");
      building?.setVisible(exterior);
      disposeCourtyard?.setVisible(exterior);
      disposeCeiling.setVisible(mode !== "apartment");
      grid.visible = !setting && mode !== "apartment";
      orbitCenter = mode === "overview" && building ? building.bounds.getCenter(new THREE.Vector3()) : center;
      orbitSpan = mode === "overview" && building ? Math.max(building.bounds.getSize(new THREE.Vector3()).length(), 30) : span;
      controls.enabled = !walking;
      controls.minDistance = orbitSpan * 0.1;
      controls.maxDistance = orbitSpan * 6;
      controls.maxPolarAngle = exterior ? Math.PI / 2 : Math.PI;
      const saved = cameras.get(mode);
      if (saved) {
        camera.position.copy(saved.position); controls.target.copy(saved.target); yaw = saved.yaw; pitch = saved.pitch;
        if (walking) look(); else controls.update();
      } else reset();
      if (furnitureLiveRef.current.interaction?.enabled) furnitureScene.top();
      refreshDoor();
      last = performance.now();
      if (walking) frame = requestAnimationFrame(animate);
      if (walking && !touchControls && navigator.userActivation?.isActive) requestLock();
      draw();
    };
    return () => {
      modeRuntime.current = null;
      rendering.dispose();
      runtimeRef.current = null;
      picker.dispose();
      furnitureScene.dispose();
      furnitureRuntimeRef.current = null;
      lockAction.current = null;
      setPointerLocked(false);
      document.removeEventListener("mousemove", lockedMove);
      document.removeEventListener("pointerlockchange", lockChange);
      document.removeEventListener("pointerlockerror", lockError);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      action.current = null;
      view.current = {
        key,
        mode,
        position: camera.position.clone(),
        target: controls.target.clone(),
        yaw,
        pitch,
        doors: doorModels.snapshot(),
      };
      clear();
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.removeEventListener("change", draw);
      stopEditorCamera();
      stopOverviewMovement();
      controls.dispose();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("lostpointercapture", up);
      canvas.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", clear);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("resize", clear);
      document.removeEventListener("visibilitychange", visibility);
      canvas.removeEventListener("webglcontextlost", lost);
      building?.dispose();
      disposeCeiling?.();
      disposeCourtyard?.();
      disposeSurfaces();
      library.dispose();
      disposeWindows();
      doorAction.current = null;
      doorModels.dispose();
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach(
        (m) => m.dispose(),
      );
      renderer.dispose();
      canvas.remove();
    };
  }, [
    setting,
    sceneGeometry,
    resolvedTheme,
    retry,
    touchControls,
    liveRef,
    runtimeRef,
    furnitureLiveRef,
    furnitureRuntimeRef,
  ]);
  function retryScene() {
    setError("");
    setRetry((v) => v + 1);
  }
  return (
    <ViewerFrame
      overlayControls
      preferLandscape
      onEscape={() => {
        if (document.pointerLockElement) document.exitPointerLock();
        else {
          setMenuOpen(!menuOpen);
          menuButton.current?.focus({ preventScroll: true });
        }
      }}
      onDisplayChange={displayChanged}
      startExpanded={startExpanded}
      onClose={onClose}
    >
      <div className="pointer-events-none absolute left-[max(0.75rem,env(safe-area-inset-left))] top-[max(0.75rem,env(safe-area-inset-top))] z-30 flex max-w-[calc(100%-8rem)] items-center gap-2">
        <Button
          ref={menuButton}
          className="pointer-events-auto"
          variant="outline"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => {
            if (document.pointerLockElement) document.exitPointerLock();
            setMenuOpen(!menuOpen);
          }}
        >
          Меню
        </Button>
        {quickSave}
        {saveState && (
          <span
            role="status"
            className="hidden truncate rounded bg-card/85 sm:block px-2 py-1 text-xs text-card-foreground"
          >
            {saveState}
          </span>
        )}
      </div>
      <div
        id={menuId}
        hidden={!menuOpen}
        className="absolute left-[max(0.75rem,env(safe-area-inset-left))] top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-30 flex max-h-[65dvh] [&[hidden]]:hidden w-[min(22rem,calc(100%-1.5rem))] flex-wrap gap-2 overflow-y-auto rounded-xl border bg-card p-3 text-card-foreground shadow-md"
        role="group"
        aria-label="Режим и камера"
      >
        <Button
          variant={mode === "overview" ? "default" : "outline"}
          aria-pressed={mode === "overview"}
          onClick={() => {
            held.current.clear();
            if (furnitureInteraction?.enabled && !onLeaveFurniture?.()) return;
            setMode("overview");
            setMenuOpen(false);
          }}
        >
          {setting ? "Осмотр дома" : "Осмотр"}
        </Button>
        <Button
          variant={walking ? "default" : "outline"}
          aria-pressed={walking}
          onClick={() => {
            if (furnitureInteraction?.enabled && !onLeaveFurniture?.()) return;
            held.current.clear();
            setMode("walk");
            setMenuOpen(false);
          }}
        >
          Прогулка
        </Button>
        <Button
          variant={mode === "apartment" ? "default" : "outline"}
          aria-pressed={mode === "apartment"}
          onClick={() => { held.current.clear(); setMode("apartment"); setMenuOpen(false); }}
        >
          Только квартира
        </Button>
        <details>
          <summary className="min-h-11 cursor-pointer rounded-lg border bg-card px-3 py-3 text-sm font-semibold">
            Камера
          </summary>
          <div className="mt-1 flex flex-wrap gap-2">
            {(
              [
                ["reset", "Начальный ракурс"],
                ["top", "Сверху"],
                ["left", "Повернуть влево"],
                ["right", "Повернуть вправо"],
                ["in", "Приблизить"],
                ["out", "Отдалить"],
              ] as const
            )
              .filter(
                ([value]) =>
                  !walking || ["reset", "left", "right"].includes(value),
              )
              .map(([value, label]) => (
                <Button
                  key={value}
                  variant="outline"
                  disabled={Boolean(error)}
                  onClick={() => {
                    if (value === "reset") setJoystickReset((v) => v + 1);
                    action.current?.(value);
                  }}
                >
                  {label}
                </Button>
              ))}
          </div>
        </details>
        {walking && !materialInteraction?.enabled && !touchControls && (
          <Button
            variant="outline"
            disabled={Boolean(error)}
            onClick={() => {
              if (document.pointerLockElement) document.exitPointerLock();
              else lockAction.current?.();
            }}
          >
            {pointerLocked ? "Освободить мышь · Esc" : "Захватить мышь · L"}
          </Button>
        )}
        <div onClick={() => setMenuOpen(false)}>{furnitureToolbar}</div>
        {(materialToolbar || workspaceToolbar) && (
          <details>
            <summary className="min-h-11 cursor-pointer rounded-lg border bg-card px-3 py-3 text-sm font-semibold">
              Действия
            </summary>
            <div className="mt-1 flex flex-wrap gap-2">
              {materialToolbar}
              {workspaceToolbar}
            </div>
          </details>
        )}
        {walking && !materialInteraction?.enabled && touchControls && (
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm">
              Кнопки движения — альтернатива джойстику
            </summary>
            <div
              className="mt-3 flex flex-wrap gap-2"
              role="group"
              aria-label="Движение в квартире"
            >
              {(
                [
                  ["forward", "Вперёд"],
                  ["back", "Назад"],
                  ["left", "Шаг влево"],
                  ["right", "Шаг вправо"],
                ] as const
              ).map(([direction, label]) => (
                <Button
                  key={direction}
                  variant="outline"
                  disabled={Boolean(error)}
                  onPointerDown={(e) => {
                    if (e.isPrimary && e.button === 0) {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      held.current.add(direction);
                    }
                  }}
                  onPointerUp={() => held.current.delete(direction)}
                  onPointerCancel={() => held.current.delete(direction)}
                  onLostPointerCapture={() => held.current.delete(direction)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      held.current.add(direction);
                    }
                  }}
                  onKeyUp={() => held.current.delete(direction)}
                  onBlur={() => held.current.delete(direction)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </details>
        )}
        {walking && touchControls && (
          <Button
            aria-pressed={touchSprint}
            aria-label="Спринт ×1,5"
            className="touch-none select-none"
            variant={touchSprint ? "default" : "outline"}
            onClick={() => {
              const enabled = !touchSprint;
              if (enabled) sprint.current.add("touch");
              else sprint.current.delete("touch");
              setTouchSprint(enabled);
            }}
          >
            Спринт ×1,5 {touchSprint ? "вкл." : ""}
          </Button>
        )}
        <details className="w-full">
          <summary className="min-h-11 cursor-pointer py-3 text-sm">
            Состояние и точность
          </summary>
          <div className="space-y-2 text-sm">
            {!workspaceAlert && workspaceStatus}
          </div>
        </details>
        {walking && lockHint && (
          <p role="status" className="text-xs">
            {lockHint}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {walking
            ? "Слева — движение, справа — взгляд. ПК: WASD, мышь, Esc — курсор."
            : "ПК: удерживайте ПКМ для камеры, WASD/QE — движение. Телефон: один палец вращает вид, два — перенос и масштаб."}
        </p>
      </div>
      {workspaceAlert && (
        <div className="absolute left-3 right-3 top-16 z-20 max-h-[25dvh] overflow-auto rounded-lg border bg-card p-3 text-sm text-card-foreground">
          {workspaceStatus}
        </div>
      )}
      <div
        className="absolute inset-0"
        onPointerDownCapture={() => setMenuOpen(false)}
      >
        <div className="absolute inset-0 overflow-hidden bg-card">
          <div ref={host} className="absolute inset-0 h-full w-full" />
          {walking &&
            !materialInteraction?.enabled &&
            !touchControls &&
            !error && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-foreground bg-background/70"
              />
            )}
          {walking && !materialInteraction?.enabled && doorHint && !error && (
            <div className="absolute right-4 top-1/2 z-20 max-w-[65%] -translate-y-1/2 space-y-2 rounded-lg border bg-card/95 p-3">
              <p className="text-sm">
                {doorHint.type === "entrance"
                  ? "Входная дверь"
                  : doorHint.type === "double"
                    ? "Двустворчатая дверь"
                    : "Межкомнатная дверь"}
              </p>
              <Button
                className="touch-none"
                onClick={() => doorAction.current?.()}
              >
                {doorHint.open ? "Закрыть дверь" : "Открыть дверь"}
                {!touchControls ? " · E" : ""}
              </Button>
              {doorHint.paused && (
                <p role="status" className="max-w-48 text-sm">
                  Отойдите от полотна, чтобы дверь могла двигаться.
                </p>
              )}
            </div>
          )}
          {walking &&
            !materialInteraction?.enabled &&
            touchControls &&
            !error && (
              <>
                <TouchJoystick
                  key={`${resolvedTheme}-${retry}-${joystickReset}`}
                  onChange={updateStick}
                />
              </>
            )}
          {materialPanel}
          {error && (
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-card p-5 text-center"
            >
              <p>{error}</p>
              <Button onClick={retryScene}>Повторить запуск сцены</Button>
            </div>
          )}
        </div>
        {furniturePanel && (
          <aside
            aria-label="Панель мебели"
            className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-20 max-h-[45dvh] overflow-y-auto rounded-lg md:left-auto md:max-h-[70dvh] md:w-80"
          >
            {furniturePanel}
          </aside>
        )}
      </div>
    </ViewerFrame>
  );
}
