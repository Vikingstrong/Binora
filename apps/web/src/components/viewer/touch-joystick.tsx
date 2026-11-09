"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { JoystickInput, type StickVector } from "./touch-input";
export function TouchJoystick({
  onChange,
}: {
  onChange: (vector: StickVector) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const input = useRef(new JoystickInput());
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  function move(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = Math.max(1, Math.min(rect.width, rect.height) / 2 - 28);
    const dx = event.clientX - (rect.left + rect.width / 2),
      dy = event.clientY - (rect.top + rect.height / 2);
    const vector = input.current.move(event.pointerId, dx, dy, radius);
    if (!vector) return;
    event.preventDefault();
    const scale = Math.min(1, radius / (Math.hypot(dx, dy) || 1));
    setKnob({ x: dx * scale, y: dy * scale });
    onChange(vector);
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    if (!input.current.end(event.pointerId)) return;
    setKnob({ x: 0, y: 0 });
    onChange({ x: 0, z: 0 });
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  useEffect(() => {
    const model = input.current;
    const clear = () => {
      model.clear();
      setKnob({ x: 0, y: 0 });
      onChange({ x: 0, z: 0 });
    };
    const visibility = () => {
      if (document.visibilityState !== "visible") clear();
    };
    window.addEventListener("blur", clear);
    window.addEventListener("pagehide", clear);
    window.addEventListener("resize", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      model.clear();
      onChange({ x: 0, z: 0 });
      window.removeEventListener("blur", clear);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("resize", clear);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [onChange]);
  return (
    <div className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 select-none">
      <div
        ref={host}
        role="group"
        aria-label="Джойстик движения: удерживайте и отклоняйте в нужную сторону"
        className="relative h-28 w-28 touch-none rounded-full border-2 border-primary bg-card/50 shadow-sm"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0 || !input.current.begin(e.pointerId)) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-primary-foreground bg-primary shadow-sm"
          style={{
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
          }}
        />
      </div>
    </div>
  );
}
