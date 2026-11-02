export type PlanView = { x: number; z: number; width: number; height: number };
export type NavigationDevice = 'auto' | 'mouse' | 'trackpad';
export function wheelMode(device: NavigationDevice, event: { ctrlKey: boolean; shiftKey: boolean; deltaMode: number; deltaX: number; deltaY: number }): 'zoom' | 'pan' {
  if (event.ctrlKey) return 'zoom'; // Browser pinch events on trackpads.
  if (event.shiftKey) return 'pan';
  if (device === 'mouse') return 'zoom';
  if (device === 'trackpad') return 'pan';
  return event.deltaMode === 0 && (event.deltaX !== 0 || Math.abs(event.deltaY) < 40 || !Number.isInteger(event.deltaY)) ? 'pan' : 'zoom';
}
export function panView(view: PlanView, dx: number, dy: number, pixelsPerMetre: number): PlanView {
  if (![dx, dy, pixelsPerMetre].every(Number.isFinite) || pixelsPerMetre <= 0) return view;
  return { ...view, x: view.x - dx / pixelsPerMetre, z: view.z - dy / pixelsPerMetre };
}
export function zoomView(view: PlanView, anchor: { x: number; z: number }, delta: number): PlanView {
  if (![anchor.x, anchor.z, delta].every(Number.isFinite)) return view;
  const width = Math.max(0.5, Math.min(100000, view.width * Math.exp(Math.max(-100, Math.min(100, delta)) * 0.002)));
  const ratio = width / view.width;
  return { x: anchor.x + (view.x - anchor.x) * ratio, z: anchor.z + (view.z - anchor.z) * ratio, width, height: view.height * ratio };
}
