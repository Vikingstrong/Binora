"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { generateWallBoxes } from "@binora/geometry";
import plan from "@binora/geometry/examples/room.json";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Button } from "@/components/ui/button";

type Action = "reset" | "top" | "left" | "right" | "in" | "out";

export function WallPreview() {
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
    scene.background = color("--background");
    const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(2, 1, 1.5);
    controls.minDistance = 3;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI / 2;
    controls.enableDamping = false;
    const render = () => renderer.render(scene, camera);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607080, 2));
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(4, 8, 6);
    scene.add(light);
    const material = new THREE.MeshStandardMaterial({ color: color("--muted-foreground"), roughness: 0.85 });
    const geometries: THREE.BufferGeometry[] = [];
    for (const wall of generateWallBoxes(plan)) {
      const geometry = new THREE.BoxGeometry(...wall.size);
      geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...wall.position);
      mesh.rotation.y = wall.rotationY;
      scene.add(mesh);
    }
    const grid = new THREE.GridHelper(12, 12, color("--muted-foreground"), color("--border"));
    grid.position.set(2, -0.01, 1.5);
    scene.add(grid);
    const act = (action: Action) => {
      if (action === "reset" || action === "top") {
        controls.target.set(2, 1, 1.5);
        if (action === "top") camera.position.set(2, 13, 1.501);
        else camera.position.set(8, 7, 10);
      } else {
        const offset = camera.position.clone().sub(controls.target);
        if (action === "left" || action === "right") {
          offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), action === "left" ? -Math.PI / 8 : Math.PI / 8);
        } else {
          offset.setLength(THREE.MathUtils.clamp(offset.length() * (action === "in" ? 0.8 : 1.25), 3, 22));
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
      grid.geometry.dispose();
      const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
      gridMaterials.forEach(value => value.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [resolvedTheme, attempt]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Управление камерой">
        {([["reset", "Сбросить ракурс"], ["top", "Сверху"], ["left", "Повернуть влево"], ["right", "Повернуть вправо"], ["in", "Приблизить"], ["out", "Отдалить"]] as const).map(([action, label]) => (
          <Button key={action} variant="outline" disabled={Boolean(error)} onClick={() => command.current?.(action)}>{label}</Button>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-xl border bg-card">
        <div ref={host} className="h-[60vh] min-h-80 max-h-[640px] w-full" role="img" aria-label="3D-модель: четыре стены комнаты, перегородка и диагональная стена" />
        {error && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-card p-6 text-center" role="alert">
          <p>{error}</p><Button onClick={() => { setError(null); setAttempt(value => value + 1); }}>Повторить</Button>
        </div>}
      </div>
      <p className="text-sm text-muted-foreground">Перетаскивайте одним пальцем или мышью для вращения; двумя пальцами или колёсиком — для масштаба. Кнопки доступны с клавиатуры. Шаг сетки — 1 метр.</p>
    </div>
  );
}
