"use client";
import {
  useCallback,
  useEffect,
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
  geometry,
  materialInteraction,
  materialPanel,
  materialToolbar,
}: {
  geometry: FloorPlanGeometry;
  materialInteraction?: MaterialInteraction;
  materialPanel?: ReactNode;
  materialToolbar?: ReactNode;
}) {
  const {
    geometry: sceneGeometry,
    liveRef,
    runtimeRef,
  } = useSceneMaterials(geometry, materialInteraction);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{
    key: string;
    walking: boolean;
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
  const [walking, setWalking] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const key = surfaceGeometryKey(sceneGeometry);
    const container = host.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      const timer = setTimeout(
        () =>
          setError(
            "Не удалось запустить 3D. Попробуйте повторить или открыть в другом браузере. Новый просмотр не списывается.",
          ),
        0,
      );
      return () => clearTimeout(timer);
    }
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute(
      "aria-label",
      "3D-планировка. В режиме прогулки: WASD или стрелки для движения, перетаскивание для поворота взгляда.",
    );
    canvas.style.touchAction = "none";
    container.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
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
    const camera = new THREE.PerspectiveCamera(
      50,
      1,
      Math.max(0.01, span / 10000),
      Math.max(100, span * 20),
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
    scene.add(grid);
    const doorModels = addDoorModels(scene, sceneGeometry, color, library);
    if (view.current?.key === key && view.current.walking === walking)
      doorModels.restore(view.current.doors);
    const solidObstacles = () => [
      ...obstacles,
      ...doorModels.frames,
      ...doorModels.boxes(),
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
    controls.target.copy(center);
    controls.minDistance = span * 0.2;
    controls.maxDistance = span * 4;
    controls.maxPolarAngle = Math.PI / 2;
    let yaw = 0,
      pitch = 0;
    const draw = () => renderer.render(scene, camera);
    const stopOverviewMovement = bindOverviewMovement(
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
        controls.target.copy(center);
        camera.position.copy(center).add(new THREE.Vector3(span, span, span));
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
            .copy(center)
            .add(new THREE.Vector3(0, span * 1.8, span * 0.0001));
          controls.target.copy(center);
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
        "Связь с 3D-сценой потеряна. Повторный запуск не списывает просмотр.",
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
    if (view.current?.key === key && view.current.walking === walking) {
      camera.position.copy(view.current.position);
      controls.target.copy(view.current.target);
      yaw = view.current.yaw;
      pitch = view.current.pitch;
      if (walking) look();
      else controls.update();
      draw();
    }
    resize();
    if (walking) frame = requestAnimationFrame(animate);
    else refreshDoor();
    // Initial capture is permitted only while the triggering user activation is liveRef.
    if (walking && !touchControls && navigator.userActivation?.isActive)
      requestLock();
    return () => {
      runtimeRef.current = null;
      picker.dispose();
      lockAction.current = null;
      setPointerLocked(false);
      document.removeEventListener("mousemove", lockedMove);
      document.removeEventListener("pointerlockchange", lockChange);
      document.removeEventListener("pointerlockerror", lockError);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      action.current = null;
      view.current = {
        key,
        walking,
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
    sceneGeometry,
    resolvedTheme,
    walking,
    retry,
    touchControls,
    liveRef,
    runtimeRef,
  ]);
  function retryScene() {
    setError("");
    setRetry((v) => v + 1);
  }
  return (
    <ViewerFrame onDisplayChange={displayChanged}>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Режим и камера"
      >
        <Button
          variant={walking ? "outline" : "default"}
          onClick={() => {
            held.current.clear();
            setWalking(false);
          }}
        >
          Осмотр
        </Button>
        <Button
          variant={walking ? "default" : "outline"}
          onClick={() => {
            held.current.clear();
            setWalking(true);
          }}
        >
          Прогулка
        </Button>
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
            ([value]) => !walking || ["reset", "left", "right"].includes(value),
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
        {materialToolbar}
      </div>
      {walking && !materialInteraction?.enabled && !touchControls && (
        <p role="status" className="text-sm text-muted-foreground">
          {pointerLocked
            ? "Мышь захвачена: движение — WASD, спринт — Shift, освободить — Esc или L."
            : lockHint ||
              "Нажмите на сцену для захвата мыши. L — захватить/освободить; Esc — освободить."}
        </p>
      )}
      <div className="relative overflow-hidden rounded-xl border bg-card group-data-[expanded=true]/viewer:min-h-48 group-data-[expanded=true]/viewer:flex-1 group-data-[expanded=true]/viewer:shrink-0">
        <div
          ref={host}
          className="h-[60vh] min-h-80 max-h-[700px] w-full group-data-[expanded=true]/viewer:absolute group-data-[expanded=true]/viewer:inset-0 group-data-[expanded=true]/viewer:h-full group-data-[expanded=true]/viewer:min-h-0 group-data-[expanded=true]/viewer:max-h-none"
        />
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
              <Button
                aria-pressed={touchSprint}
                aria-label="Спринт ×1,5"
                className="absolute bottom-[calc(max(1rem,env(safe-area-inset-bottom))+12rem)] left-6 z-10 touch-none select-none"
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
              <TouchJoystick
                key={`${resolvedTheme}-${retry}-${joystickReset}`}
                onChange={updateStick}
              />
              <p
                aria-hidden="true"
                className="pointer-events-none absolute bottom-6 right-4 max-w-[40%] rounded bg-card/80 px-3 py-2 text-sm text-foreground"
              >
                Правая часть — поворот взгляда
              </p>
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
      <p className="text-sm text-muted-foreground">
        {materialInteraction?.enabled
          ? "Режим отделки: выбирайте поверхности нажатием, меняйте ракурс перетаскиванием. В осмотре WASD перемещает камеру после нажатия на 3D. «Завершить отделку» возвращает управление просмотром."
          : walking
            ? "На телефоне: левый джойстик — движение, перетаскивание правой части — взгляд. Оба пальца работают одновременно. На ПК: WASD или стрелки, мышь — взгляд, Shift — спринт ×1,5, Esc/L — освобождение курсора. На телефоне кнопка «Спринт ×1,5» включает и выключает ускорение. Высота взгляда 1,65 м. Камера не проходит сквозь стены."
            : "Перетаскивайте сцену для вращения; колёсико или два пальца — масштаб. Нажмите на 3D и используйте WASD для перемещения камеры по горизонтали. Управление также доступно кнопками."}
      </p>
      {!materialInteraction?.enabled && (
        <p className="text-sm text-muted-foreground">
          Двери открываются на E при наведении вблизи; на телефоне — кнопкой
          справа. Прогулка ограничена контуром пола.
        </p>
      )}
    </ViewerFrame>
  );
}
