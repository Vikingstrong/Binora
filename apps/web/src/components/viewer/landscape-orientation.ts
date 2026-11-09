/** Best-effort orientation lock. Unsupported browsers keep a usable viewer. */
type Orientation = {
  lock?: (value: "landscape") => Promise<void>;
  unlock?: () => void;
};
let owner: symbol | null = null;
export function createLandscapeLock(orientation: Orientation | undefined) {
  const token = Symbol("viewer-orientation");
  let wanted = false,
    owned = false,
    disposed = false;
  function release() {
    if (owned && owner === token) {
      try {
        orientation?.unlock?.();
      } catch {
        /* Browser may already have released it on fullscreen exit. */
      }
      owner = null;
    }
    owned = false;
  }
  return {
    async enter() {
      if (disposed || wanted) return;
      wanted = true;
      if (!orientation?.lock) return;
      owner = token;
      try {
        await orientation.lock("landscape");
        // A newer viewer owns any lock now; an old completion must not unlock it.
        if (owner !== token) return;
        owned = true;
        if (!wanted || disposed) release();
      } catch {
        if (owner === token) owner = null;
        // Permission/support failures are handled by the rotate-phone hint.
      }
    },
    leave() {
      wanted = false;
      release();
    },
    dispose() {
      disposed = true;
      wanted = false;
      release();
    },
  };
}
