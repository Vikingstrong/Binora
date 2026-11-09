"use client";

import { bindSceneFurniture, type FurnitureInteraction } from "@/components/furniture/scene-furniture";
import { useSceneFurniture } from "@/components/furniture/use-scene-furniture";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTheme } from "next-themes";
import {
  generateFloorRectangle,
  generateWallBoxes,
  type FloorPlanGeometry,
} from "@binora/geometry";
import {
  createSurfaceLibrary,
  surfaceGeometryKey,
  pruneSurfaceLibrary,
} from "./surface-materials";
import { useSceneMaterials } from "./use-scene-materials";
import {
  bindMaterialPicking,
  type MaterialInteraction,
} from "./material-picking";
import { addMaterialSurfaces } from "./material-meshes";
import plan from "@binora/geometry/examples/room.json";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { addDoorModels } from "./door-models";
import { addWindowMeshes } from "@/components/geometry/window-meshes";
import { bindOverviewMovement } from "@/components/viewer/overview-movement";
import { ViewerFrame } from "@/components/viewer/viewer-frame";
import { Button } from "@/components/ui/button";

const keepScene = () => {};
type Action = "reset" | "top" | "left" | "right" | "in" | "out";

export function WallPreview({
  geometry = plan,
  materialInteraction,
  materialPanel,
  materialToolbar,
  furnitureInteraction,
  furniturePanel,
  furnitureToolbar,
}: {
  geometry?: FloorPlanGeometry | typeof plan;
  materialInteraction?: MaterialInteraction;
  materialPanel?: ReactNode;
  materialToolbar?: ReactNode;
  furnitureInteraction?: FurnitureInteraction;
  furniturePanel?: ReactNode;
  furnitureToolbar?: ReactNode;
}) {
  const {
    geometry: sceneGeometry,
    liveRef,
    runtimeRef,
  } = useSceneMaterials(geometry as FloorPlanGeometry, materialInteraction);
  const floor = useMemo(() => generateFloorRectangle(geometry), [geometry]);
  const { ref: furnitureLiveRef, runtime: furnitureRuntimeRef } = useSceneFurniture(geometry as FloorPlanGeometry, furnitureInteraction);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{
    key: string;
    position: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);
  const command = useRef<((action: Action) => void) | null>(null);
  const { resolvedTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const key = surfaceGeometryKey(sceneGeometry);
    const container = host.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      const timer = window.setTimeout(
        () =>
          setError(
            "Не удалось запустить 3D. Проверьте поддержку WebGL в браузере.",
          ),
        0,
      );
      return () => window.clearTimeout(timer);
    }
    const styles = getComputedStyle(container);
    const color = (token: string) =>
      new THREE.Color(styles.getPropertyValue(token).trim());
    const scene = new THREE.Scene();
    const day =
      !("viewer" in sceneGeometry) ||
      sceneGeometry.viewer?.lighting !== "night";
    scene.background = color(
      day ? "--viewer-day-background" : "--viewer-night-background",
    );
    const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute(
      "aria-label",
      "3D-планировка. В режиме материалов: нажмите поверхность или Enter для выбора в центре; Escape снимает выделение.",
    );
    const controls = new OrbitControls(camera, renderer.domElement);
    const boxes = generateWallBoxes(sceneGeometry);
    const bounds = new THREE.Box3();
    for (const wall of boxes) {
      const box = new THREE.Box3(
        new THREE.Vector3(
          -wall.size[0] / 2,
          -wall.size[1] / 2,
          -wall.size[2] / 2,
        ),
        new THREE.Vector3(wall.size[0] / 2, wall.size[1] / 2, wall.size[2] / 2),
      );
      const matrix = new THREE.Matrix4().makeRotationY(wall.rotationY);
      matrix.setPosition(...wall.position);
      bounds.union(box.applyMatrix4(matrix));
    }
    if ("floor" in sceneGeometry && sceneGeometry.floor)
      for (const p of sceneGeometry.floor.outline)
        bounds.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
    const center = bounds.isEmpty()
      ? new THREE.Vector3(0, 1, 0)
      : bounds.getCenter(new THREE.Vector3());
    const span = bounds.isEmpty()
      ? 6
      : Math.max(bounds.getSize(new THREE.Vector3()).length(), 2);
    camera.far = Math.max(100, span * 20);
    camera.near = Math.max(0.01, span / 1000);
    controls.target.copy(center);
    controls.minDistance = span * 0.25;
    controls.maxDistance = span * 5;
    controls.maxPolarAngle = Math.PI / 2;
    controls.enableDamping = false;
    const render = () => renderer.render(scene, camera);
    const furnitureScene = bindSceneFurniture(scene, camera, renderer.domElement, controls, render, color);
    furnitureRuntimeRef.current = furnitureScene;
    furnitureScene.update(furnitureLiveRef.current.plan, furnitureLiveRef.current.interaction);
    const stopOverviewMovement = bindOverviewMovement(
      camera,
      controls,
      renderer.domElement,
      render,
    );
    const focusCanvas = () =>
      renderer.domElement.focus({ preventScroll: true });
    renderer.domElement.addEventListener("pointerdown", focusCanvas);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607080, day ? 2 : 0.08));
    const light = new THREE.DirectionalLight(0xffffff, day ? 3 : 0);
    light.position.set(4, 8, 6);
    scene.add(light);
    const library = createSurfaceLibrary(
      color,
      renderer.capabilities.getMaxAnisotropy(),
    );
    const disposeSurfaces = addMaterialSurfaces(scene, sceneGeometry, library);
    const doorModels = addDoorModels(scene, sceneGeometry, color, library);
    const disposeWindows = addWindowMeshes(
      scene,
      sceneGeometry,
      color,
      library,
    );
    const grid = new THREE.GridHelper(
      Math.max(12, Math.ceil(span * 2)),
      Math.min(100, Math.max(12, Math.ceil(span * 2))),
      color("--muted-foreground"),
      color("--border"),
    );
    grid.position.set(center.x, -0.01, center.z);
    scene.add(grid);
    const picker = bindMaterialPicking(
      scene,
      camera,
      renderer.domElement,
      render,
      color("--ring"),
    );
    runtimeRef.current = {
      update: (next, interaction) => {
        picker.clear();
        disposeSurfaces.update(next);
        disposeWindows.update(next);
        doorModels.update(next);
        picker.set(interaction);
        pruneSurfaceLibrary(scene, library);
        render();
      },
    };
    runtimeRef.current.update(
      liveRef.current.plan,
      liveRef.current.interaction,
    );
    const act = (action: Action) => {
      if (action === "reset" || action === "top") {
        controls.target.copy(center);
        const offset =
          action === "top"
            ? new THREE.Vector3(0, span * 1.7, span * 0.0001)
            : new THREE.Vector3(span, span, span);
        camera.position.copy(center).add(offset);
      } else {
        const offset = camera.position.clone().sub(controls.target);
        if (action === "left" || action === "right") {
          offset.applyAxisAngle(
            new THREE.Vector3(0, 1, 0),
            action === "left" ? -Math.PI / 8 : Math.PI / 8,
          );
        } else {
          offset.setLength(
            THREE.MathUtils.clamp(
              offset.length() * (action === "in" ? 0.8 : 1.25),
              controls.minDistance,
              controls.maxDistance,
            ),
          );
        }
        camera.position.copy(controls.target).add(offset);
      }
      controls.update();
      render();
    };
    command.current = act;
    controls.addEventListener("change", render);
    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    const lost = (event: Event) => {
      event.preventDefault();
      setError(
        "3D-просмотр прерван. Нажмите «Повторить», чтобы восстановить сцену.",
      );
    };
    renderer.domElement.addEventListener("webglcontextlost", lost);
    act("reset");
    if (view.current?.key === key) {
      camera.position.copy(view.current.position);
      controls.target.copy(view.current.target);
      controls.update();
    }
    resize();
    if (furnitureLiveRef.current.interaction?.enabled) furnitureScene.top();
    return () => {
      view.current = {
        key,
        position: camera.position.clone(),
        target: controls.target.clone(),
      };
      runtimeRef.current = null;
      picker.dispose();
      furnitureScene.dispose();
      furnitureRuntimeRef.current = null;
      command.current = null;
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      controls.removeEventListener("change", render);
      stopOverviewMovement();
      renderer.domElement.removeEventListener("pointerdown", focusCanvas);
      controls.dispose();
      disposeSurfaces();
      library.dispose();
      disposeWindows();
      doorModels.dispose();
      grid.geometry.dispose();
      const gridMaterials = Array.isArray(grid.material)
        ? grid.material
        : [grid.material];
      gridMaterials.forEach((value) => value.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [resolvedTheme, attempt, sceneGeometry, liveRef, runtimeRef, furnitureLiveRef, furnitureRuntimeRef]);

  return (
    <ViewerFrame onDisplayChange={keepScene}>
      <div className="space-y-3 group-data-[expanded=true]/viewer:flex group-data-[expanded=true]/viewer:min-h-0 group-data-[expanded=true]/viewer:flex-1 group-data-[expanded=true]/viewer:flex-col">
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Управление камерой"
        >
          {(
            [
              ["reset", "Сбросить ракурс"],
              ["top", "Сверху"],
              ["left", "Повернуть влево"],
              ["right", "Повернуть вправо"],
              ["in", "Приблизить"],
              ["out", "Отдалить"],
            ] as const
          ).filter(([action])=>!furnitureInteraction?.enabled || action === "top" || action === "reset").map(([action, label]) => (
            <Button
              key={action}
              variant="outline"
              disabled={Boolean(error)}
              onClick={() => command.current?.(action)}
            >
              {label}
            </Button>
          ))}
          {furnitureToolbar}
        {materialToolbar}
        </div>
        {floor && !furnitureInteraction?.enabled && (
          <p className="text-sm text-muted-foreground">
            Габариты стен: {(floor.size[0] * 100).toFixed(0)} ×{" "}
            {(floor.size[1] * 100).toFixed(0)} см.{" "}
            {"floor" in geometry && geometry.floor
              ? "Задан ручной контур пола."
              : "Автоматический прямоугольник. Для сложной формы задайте контур пола."}
          </p>
        )}
        <div className="relative overflow-hidden rounded-xl border bg-card group-data-[expanded=true]/viewer:flex-1 group-data-[expanded=true]/viewer:min-h-48">
          <div
            ref={host}
            className={`${furnitureInteraction?.enabled ? "h-[45svh] min-h-60" : "h-[60vh] min-h-80"} max-h-[640px] w-full group-data-[expanded=true]/viewer:absolute group-data-[expanded=true]/viewer:inset-0 group-data-[expanded=true]/viewer:h-full group-data-[expanded=true]/viewer:min-h-0 group-data-[expanded=true]/viewer:max-h-none`}
            role="img"
            aria-label="3D-модель стен и пола текущей планировки"
          />
          {materialPanel}
          {error && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-card p-6 text-center"
              role="alert"
            >
              <p>{error}</p>
              <Button
                onClick={() => {
                  setError(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Повторить
              </Button>
            </div>
          )}
        </div>
        {!furnitureInteraction?.enabled && <p className="text-sm text-muted-foreground">
          Перетаскивайте одним пальцем или мышью для вращения; двумя пальцами
          или колёсиком — для масштаба. Кнопки доступны с клавиатуры. Сетка
          помогает оценить масштаб сцены. Нажмите на 3D и используйте WASD для
          перемещения камеры по горизонтали.
        </p>}
      </div>
      {furniturePanel}
    </ViewerFrame>
  );
}
