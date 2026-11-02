"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { generateFloorRectangle, generateWallBoxes, generateWallSegments, type FloorPlanGeometry } from "@binora/geometry";
import plan from "@binora/geometry/examples/room.json";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Button } from "@/components/ui/button";

type Action = "reset" | "top" | "left" | "right" | "in" | "out";

export function WallPreview({ geometry = plan }: { geometry?: FloorPlanGeometry | typeof plan }) {
  const floor = useMemo(() => generateFloorRectangle(geometry), [geometry]);
  const host = useRef<HTMLDivElement>(null);
  const command = useRef<((action: Action) => void) | null>(null);
  const { resolvedTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      const timer = window.setTimeout(() => setError("Не удалось запустить 3D. Проверьте поддержку WebGL в браузере."), 0);
      return () => window.clearTimeout(timer);
    }
    const styles = getComputedStyle(container);
    const color = (token: string) => new THREE.Color(styles.getPropertyValue(token).trim());
    const scene = new THREE.Scene();
    const day = !("viewer" in geometry) || geometry.viewer?.lighting !== "night";
    scene.background = color(day ? "--viewer-day-background" : "--viewer-night-background");
    const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    const controls = new OrbitControls(camera, renderer.domElement);
    const boxes = generateWallBoxes(geometry);
    const bounds = new THREE.Box3();
    for (const wall of boxes) {
      const box = new THREE.Box3(new THREE.Vector3(-wall.size[0] / 2, -wall.size[1] / 2, -wall.size[2] / 2), new THREE.Vector3(wall.size[0] / 2, wall.size[1] / 2, wall.size[2] / 2));
      const matrix = new THREE.Matrix4().makeRotationY(wall.rotationY);
      matrix.setPosition(...wall.position);
      bounds.union(box.applyMatrix4(matrix));
    }
    const center = bounds.isEmpty() ? new THREE.Vector3(0, 1, 0) : bounds.getCenter(new THREE.Vector3());
    const span = bounds.isEmpty() ? 6 : Math.max(bounds.getSize(new THREE.Vector3()).length(), 2);
    camera.far = Math.max(100, span * 20);
    camera.near = Math.max(0.01, span / 1000);
    controls.target.copy(center);
    controls.minDistance = span * 0.25;
    controls.maxDistance = span * 5;
    controls.maxPolarAngle = Math.PI / 2;
    controls.enableDamping = false;
    const render = () => renderer.render(scene, camera);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607080, day ? 2 : 0.08));
    const light = new THREE.DirectionalLight(0xffffff, day ? 3 : 0);
    light.position.set(4, 8, 6);
    scene.add(light);
    const material = new THREE.MeshStandardMaterial({ color: color("--viewer-wall"), roughness: 0.85 });
    const geometries: THREE.BufferGeometry[] = [];
    for (const wall of generateWallSegments(geometry)) {
      const geometry = new THREE.BoxGeometry(...wall.size);
      geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...wall.position);
      mesh.rotation.y = wall.rotationY;
      scene.add(mesh);
    }
    const floorMaterial = new THREE.MeshStandardMaterial({ color: color("--viewer-floor"), roughness: 1 });
    if (floor) {
      const floorGeometry = new THREE.PlaneGeometry(...floor.size);
      geometries.push(floorGeometry);
      const surface = new THREE.Mesh(floorGeometry, floorMaterial);
      surface.rotation.x = -Math.PI / 2;
      surface.position.set(...floor.position);
      scene.add(surface);
    }
    const grid = new THREE.GridHelper(Math.max(12, Math.ceil(span * 2)), Math.min(100, Math.max(12, Math.ceil(span * 2))), color("--muted-foreground"), color("--border"));
    grid.position.set(center.x, -0.01, center.z);
    scene.add(grid);
    const act = (action: Action) => {
      if (action === "reset" || action === "top") {
        controls.target.copy(center);
        const offset = action === "top" ? new THREE.Vector3(0, span * 1.7, span * 0.0001) : new THREE.Vector3(span, span, span);
        camera.position.copy(center).add(offset);
      } else {
        const offset = camera.position.clone().sub(controls.target);
        if (action === "left" || action === "right") {
          offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), action === "left" ? -Math.PI / 8 : Math.PI / 8);
        } else {
          offset.setLength(THREE.MathUtils.clamp(offset.length() * (action === "in" ? 0.8 : 1.25), controls.minDistance, controls.maxDistance));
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
      setError("3D-просмотр прерван. Нажмите «Повторить», чтобы восстановить сцену.");
    };
    renderer.domElement.addEventListener("webglcontextlost", lost);
    act("reset");
    resize();
    return () => {
      command.current = null;
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      controls.removeEventListener("change", render);
      controls.dispose();
      geometries.forEach(geometry => geometry.dispose());
      material.dispose();
      floorMaterial.dispose();
      grid.geometry.dispose();
      const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
      gridMaterials.forEach(value => value.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [resolvedTheme, attempt, geometry, floor]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Управление камерой">
        {([["reset", "Сбросить ракурс"], ["top", "Сверху"], ["left", "Повернуть влево"], ["right", "Повернуть вправо"], ["in", "Приблизить"], ["out", "Отдалить"]] as const).map(([action, label]) => (
          <Button key={action} variant="outline" disabled={Boolean(error)} onClick={() => command.current?.(action)}>{label}</Button>
        ))}
      </div>
      {floor && <p className="text-sm text-muted-foreground">Пол: {(floor.size[0] * 100).toFixed(0)} × {(floor.size[1] * 100).toFixed(0)} см. Размер автоматически подстраивается под габариты стен.</p>}
      <div className="relative overflow-hidden rounded-xl border bg-card">
        <div ref={host} className="h-[60vh] min-h-80 max-h-[640px] w-full" role="img" aria-label="3D-модель стен и пола текущей планировки" />
        {error && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-card p-6 text-center" role="alert">
          <p>{error}</p><Button onClick={() => { setError(null); setAttempt(value => value + 1); }}>Повторить</Button>
        </div>}
      </div>
      <p className="text-sm text-muted-foreground">Перетаскивайте одним пальцем или мышью для вращения; двумя пальцами или колёсиком — для масштаба. Кнопки доступны с клавиатуры. Сетка помогает оценить масштаб сцены.</p>
    </div>
  );
}
