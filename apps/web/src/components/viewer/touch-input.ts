export type StickVector = { x: number; z: number };
export function joystickVector(dx: number, dy: number, radius: number): StickVector {
  if (![dx, dy, radius].every(Number.isFinite) || radius <= 0) return { x: 0, z: 0 };
  const distance = Math.hypot(dx, dy);
  const magnitude = Math.min(distance / radius, 1);
  const deadZone = 0.12;
  if (magnitude <= deadZone) return { x: 0, z: 0 };
  const speed = (magnitude - deadZone) / (1 - deadZone);
  return { x: dx / distance * speed, z: dy / distance * speed };
}
/** Each gesture owns its pointer until that same pointer is released/cancelled. */
export class JoystickInput {
  #pointer: number | null = null;
  get active(): boolean { return this.#pointer !== null; }
  begin(id: number): boolean { if (this.active) return false; this.#pointer = id; return true; }
  move(id: number, dx: number, dy: number, radius: number): StickVector | null {
    return id === this.#pointer ? joystickVector(dx, dy, radius) : null;
  }
  end(id: number): boolean { if (id !== this.#pointer) return false; this.clear(); return true; }
  clear() { this.#pointer = null; }
}
export class LookInput {
  #pointer: { id: number; x: number; y: number } | null = null;
  begin(id: number, x: number, y: number): boolean {
    if (this.#pointer || ![x,y].every(Number.isFinite)) return false;
    this.#pointer = { id, x, y }; return true;
  }
  move(id: number, x: number, y: number): { dx: number; dy: number } | null {
    if (!this.#pointer || this.#pointer.id !== id || ![x,y].every(Number.isFinite)) return null;
    const delta = { dx: x-this.#pointer.x, dy: y-this.#pointer.y }; this.#pointer.x=x; this.#pointer.y=y; return delta;
  }
  end(id: number) { if (this.#pointer?.id === id) this.clear(); }
  clear() { this.#pointer = null; }
}
