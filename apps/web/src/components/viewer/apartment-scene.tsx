"use client";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { generateWallBoxes, type FloorPlanGeometry } from "@binora/geometry";
import { Button } from "@/components/ui/button";
import { findWalkStart, moveAlongPlan } from "./movement";
type Action = "reset" | "top" | "left" | "right" | "in" | "out";
type Direction = "forward" | "back" | "left" | "right";
export function ApartmentScene({ geometry }: { geometry: FloorPlanGeometry }) {
  const host = useRef<HTMLDivElement>(null);
  const action = useRef<((value: Action) => void) | null>(null);
  const held = useRef(new Set<Direction>());
  const { resolvedTheme } = useTheme();
  const [walking, setWalking] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" }); }
    catch { const timer = setTimeout(() => setError("Не удалось запустить 3D. Попробуйте повторить или открыть в другом браузере. Новый просмотр не списывается."), 0); return () => clearTimeout(timer); }
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "3D-планировка. В режиме прогулки: WASD или стрелки для движения, перетаскивание для поворота взгляда.");
    canvas.style.touchAction = "none";
    container.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    const style = getComputedStyle(container);
    const color = (token: string) => new THREE.Color(style.getPropertyValue(token).trim());
    const scene = new THREE.Scene(); scene.background = color("--background");
    const boxes = generateWallBoxes(geometry);
    const bounds = new THREE.Box3();
    const matrix = new THREE.Matrix4();
    for (const wall of boxes) {
      const box = new THREE.Box3(new THREE.Vector3(-wall.size[0]/2, -wall.size[1]/2, -wall.size[2]/2), new THREE.Vector3(wall.size[0]/2, wall.size[1]/2, wall.size[2]/2));
      matrix.makeRotationY(wall.rotationY).setPosition(...wall.position); bounds.union(box.applyMatrix4(matrix));
    }
    const center = bounds.isEmpty() ? new THREE.Vector3(0, 1, 0) : bounds.getCenter(new THREE.Vector3());
    const size = bounds.isEmpty() ? new THREE.Vector3(4, 3, 4) : bounds.getSize(new THREE.Vector3());
    const span = Math.max(size.length(), 2);
    const camera = new THREE.PerspectiveCamera(50, 1, Math.max(0.01, span / 10000), Math.max(100, span * 20));
    const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({ color: color("--muted-foreground"), roughness: 0.9 });
    const mesh = new THREE.InstancedMesh(boxGeometry, material, boxes.length);
    const quaternion = new THREE.Quaternion();
    boxes.forEach((wall, index) => {
      quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0), wall.rotationY);
      matrix.compose(new THREE.Vector3(...wall.position), quaternion, new THREE.Vector3(...wall.size)); mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); scene.add(mesh);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607080, 2));
    const light = new THREE.DirectionalLight(0xffffff, 2.5); light.position.copy(center).add(new THREE.Vector3(4, 10, 6)); scene.add(light);
    const gridSize = Math.max(8, Math.ceil(Math.max(size.x, size.z) + 4));
    const grid = new THREE.GridHelper(gridSize, Math.min(100, gridSize), color("--muted-foreground"), color("--border"));
    grid.position.set(center.x, -0.005, center.z); scene.add(grid);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false; controls.enabled = !walking;
    controls.target.copy(center); controls.minDistance = span * 0.2; controls.maxDistance = span * 4; controls.maxPolarAngle = Math.PI / 2;
    let yaw = 0, pitch = 0;
    const draw = () => renderer.render(scene, camera);
    const look = () => { camera.rotation.order = "YXZ"; camera.rotation.set(pitch, yaw, 0); };
    const reset = () => {
      held.current.clear();
      if (walking) { const start = findWalkStart(boxes, center, Math.max(size.x, size.z, 2)); camera.position.set(start.x, 1.65, start.z); yaw = 0; pitch = 0; look(); }
      else { controls.target.copy(center); camera.position.copy(center).add(new THREE.Vector3(span, span, span)); controls.update(); }
      draw();
    };
    action.current = value => {
      if (value === "reset") reset();
      else if (walking) {
        if (value === "left" || value === "right") { yaw += value === "left" ? 0.2 : -0.2; look(); draw(); }
      } else {
        if (value === "top") { camera.position.copy(center).add(new THREE.Vector3(0, span * 1.8, span * 0.0001)); controls.target.copy(center); }
        else {
          const offset = camera.position.clone().sub(controls.target);
          if (value === "left" || value === "right") offset.applyAxisAngle(new THREE.Vector3(0,1,0), value === "left" ? -Math.PI/8 : Math.PI/8);
          else offset.setLength(THREE.MathUtils.clamp(offset.length() * (value === "in" ? 0.8 : 1.25), controls.minDistance, controls.maxDistance));
          camera.position.copy(controls.target).add(offset);
        }
        controls.update(); draw();
      }
    };
    controls.addEventListener("change", draw);
    const resize = () => { if (!container.clientWidth || !container.clientHeight) return; camera.aspect = container.clientWidth / container.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(container.clientWidth, container.clientHeight); draw(); };
    const observer = new ResizeObserver(resize); observer.observe(container);
    let pointer: { id: number; x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { canvas.focus({ preventScroll: true }); if (walking && e.isPrimary && e.button === 0) { pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); } };
    const move = (e: PointerEvent) => { if (!pointer || e.pointerId !== pointer.id) return; yaw -= (e.clientX-pointer.x)*0.005; pitch = THREE.MathUtils.clamp(pitch-(e.clientY-pointer.y)*0.005, -1.3, 1.3); pointer.x=e.clientX;pointer.y=e.clientY;look();draw(); };
    const up = () => { pointer = null; };
    const keyMap: Record<string, Direction> = { KeyW:"forward",ArrowUp:"forward",KeyS:"back",ArrowDown:"back",KeyA:"left",ArrowLeft:"left",KeyD:"right",ArrowRight:"right" };
    const keyDown = (e: KeyboardEvent) => { if (!walking || e.ctrlKey || e.metaKey || e.altKey) return; const direction=keyMap[e.code]; if(direction){e.preventDefault();held.current.add(direction);} };
    const keyUp = (e: KeyboardEvent) => { const direction=keyMap[e.code];if(direction)held.current.delete(direction); };
    const clear = () => { held.current.clear();pointer=null; };
    const visibility = () => { if(document.visibilityState!=='visible')clear(); };
    const lost = (e: Event) => {e.preventDefault();clear();setError("Связь с 3D-сценой потеряна. Повторный запуск не списывает просмотр.");};
    canvas.addEventListener("pointerdown",down);canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerup",up);canvas.addEventListener("pointercancel",up);canvas.addEventListener("lostpointercapture",up);
    canvas.addEventListener("keydown",keyDown);window.addEventListener("keyup",keyUp);window.addEventListener("blur",clear);document.addEventListener("visibilitychange",visibility);canvas.addEventListener("webglcontextlost",lost);
    let frame=0,last=0;
    const animate=(time:number)=>{const dt=Math.min((time-last)/1000,0.05);last=time;
      const forward=Number(held.current.has('forward'))-Number(held.current.has('back'));
      const right=Number(held.current.has('right'))-Number(held.current.has('left'));
      if((forward||right)&&document.visibilityState==='visible'){
        const norm=Math.hypot(forward,right),speed=2*dt/norm;
        const delta={x:(-Math.sin(yaw)*forward+Math.cos(yaw)*right)*speed,z:(-Math.cos(yaw)*forward-Math.sin(yaw)*right)*speed};
        const next=moveAlongPlan(camera.position,delta,boxes);
        camera.position.x=THREE.MathUtils.clamp(next.x,bounds.min.x-3,bounds.max.x+3);camera.position.z=THREE.MathUtils.clamp(next.z,bounds.min.z-3,bounds.max.z+3);draw();
      }frame=requestAnimationFrame(animate);
    };
    reset();resize();if(walking)frame=requestAnimationFrame(animate);
    return()=>{action.current=null;clear();cancelAnimationFrame(frame);observer.disconnect();controls.removeEventListener('change',draw);controls.dispose();
      canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);canvas.removeEventListener('lostpointercapture',up);canvas.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('webglcontextlost',lost);
      boxGeometry.dispose();material.dispose();mesh.dispose();grid.geometry.dispose();(Array.isArray(grid.material)?grid.material:[grid.material]).forEach(m=>m.dispose());renderer.dispose();canvas.remove();};
  },[geometry,resolvedTheme,walking,retry]);
  function retryScene(){setError("");setRetry(v=>v+1);}
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Режим и камера">
      <Button variant={walking?"outline":"default"} onClick={()=>{held.current.clear();setWalking(false);}}>Осмотр</Button>
      <Button variant={walking?"default":"outline"} onClick={()=>{held.current.clear();setWalking(true);}}>Прогулка</Button>
      {([["reset","Начальный ракурс"],["top","Сверху"],["left","Повернуть влево"],["right","Повернуть вправо"],["in","Приблизить"],["out","Отдалить"]] as const).filter(([value])=>!walking||['reset','left','right'].includes(value)).map(([value,label])=><Button key={value} variant="outline" disabled={Boolean(error)} onClick={()=>action.current?.(value)}>{label}</Button>)}
    </div>
    <div className="relative overflow-hidden rounded-xl border bg-card"><div ref={host} className="h-[60vh] min-h-80 max-h-[700px] w-full" />{error&&<div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-card p-5 text-center"><p>{error}</p><Button onClick={retryScene}>Повторить запуск сцены</Button></div>}</div>
    {walking&&<div className="flex flex-wrap gap-2" role="group" aria-label="Движение в квартире">{([["forward","Вперёд"],["back","Назад"],["left","Шаг влево"],["right","Шаг вправо"]] as const).map(([direction,label])=><Button key={direction} variant="outline" disabled={Boolean(error)} onPointerDown={e=>{if(e.isPrimary&&e.button===0){e.currentTarget.setPointerCapture(e.pointerId);held.current.add(direction);}}} onPointerUp={()=>held.current.delete(direction)} onPointerCancel={()=>held.current.delete(direction)} onLostPointerCapture={()=>held.current.delete(direction)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();held.current.add(direction);}}} onKeyUp={()=>held.current.delete(direction)} onBlur={()=>held.current.delete(direction)}>{label}</Button>)}</div>}
    <p className="text-sm text-muted-foreground">{walking?"Перетаскивайте сцену для поворота взгляда; WASD, стрелки или удержание кнопок — движение. Высота взгляда 1,65 м. Камера не проходит сквозь стены.":"Перетаскивайте сцену для вращения; колёсико или два пальца — масштаб. Управление также доступно кнопками."}</p>
    <p className="text-sm text-muted-foreground">Сейчас показаны сохранённые стены. Сетка — ориентир, а не план пола. Пол, потолок, двери и окна появятся после поддержки их геометрии.</p>
  </div>;
}
