"use client";
import { useEffect, useRef, useState, type RefObject, type Dispatch, type SetStateAction, type PointerEvent, type KeyboardEvent } from 'react';
import { panView, wheelMode, zoomView, type NavigationDevice, type PlanView } from './plan-navigation';
export function usePlanNavigation(board: RefObject<SVGSVGElement | null>, view: PlanView, setView: Dispatch<SetStateAction<PlanView>>, busy: () => boolean) {
  const [device, setDevice] = useState<NavigationDevice>('auto');
  const [panning, setPanning] = useState(false);
  const hand = useRef(false);
  const gesture = useRef<{ pointer: number; x: number; y: number; view: PlanView; scale: number } | null>(null);
  const wheelGesture = useRef<{ at: number; mode: 'pan' | 'zoom' } | null>(null);
  useEffect(() => {
    const svg = board.current; if (!svg) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (busy() || gesture.current) return;
      const matrix = svg.getScreenCTM(); if (!matrix) return;
      const scale = Math.hypot(matrix.a, matrix.b);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? svg.clientHeight : 1;
      const previous = wheelGesture.current;
      const mode = e.ctrlKey ? 'zoom' : previous && e.timeStamp - previous.at < 180 ? previous.mode : wheelMode(device, e);
      wheelGesture.current = { at: e.timeStamp, mode };
      if (mode === 'pan') {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        setView(old => panView(old, -dx * unit, -dy * unit, scale));
      } else {
        const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
        const anchor = p.matrixTransform(matrix.inverse());
        setView(old => zoomView(old, { x: anchor.x, z: anchor.y }, e.deltaY * unit));
      }
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  }, [board, busy, device, setView]);
  function cancel() { const g = gesture.current; if (g) setView(g.view); gesture.current = null; setPanning(false); }
  useEffect(() => { const release = () => { hand.current = false; }; window.addEventListener('keyup', release); window.addEventListener('blur', release); return () => { window.removeEventListener('keyup', release); window.removeEventListener('blur', release); }; }, []);
  function down(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || !(e.button === 1 || e.button === 0 && hand.current) || busy()) return;
    const m = e.currentTarget.getScreenCTM(); if (!m) return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, view, scale: Math.hypot(m.a, m.b) }; setPanning(true);
  }
  function move(e: PointerEvent<SVGSVGElement>) { const g = gesture.current; if (!g || g.pointer !== e.pointerId) return; e.preventDefault(); e.stopPropagation(); setView(panView(g.view, e.clientX - g.x, e.clientY - g.y, g.scale)); }
  function up(e: PointerEvent<SVGSVGElement>) { if (gesture.current?.pointer !== e.pointerId) return; e.preventDefault(); e.stopPropagation(); gesture.current = null; setPanning(false); if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId); }
  function key(e: KeyboardEvent<SVGSVGElement>) { if (e.code === 'Space') { e.preventDefault(); hand.current = true; } if (e.key === 'Escape') cancel(); }
  return { device, setDevice: (d: NavigationDevice) => { wheelGesture.current = null; setDevice(d); }, panning, down, move, up, key, cancel };
}
