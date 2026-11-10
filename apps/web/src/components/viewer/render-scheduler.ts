/** Coalesce pointer, orbit, door and movement updates into one render per frame. */
export function renderScheduler(render: () => void, request: (callback: () => void) => number, cancel: (id:number) => void) {
  let pending: number | null = null;
  let disposed = false;
  return {
    draw() {
      if (disposed || pending !== null) return;
      pending = request(() => { pending = null; if (!disposed) render(); });
    },
    dispose() { disposed = true; if (pending !== null) cancel(pending); pending = null; },
  };
}
