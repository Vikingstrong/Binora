"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createLandscapeLock } from "./landscape-orientation";
import { X, Maximize } from "lucide-react";
import { Button } from "@/components/ui/button";
type Mode = "normal" | "native" | "immersive";
const focusable =
  'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
let activeFrame: HTMLElement | null = null;
export function ViewerFrame({
  children,
  onDisplayChange,
  label = "3D-планировка",
  startExpanded = false,
  onClose,
  overlayControls = false,
  onEscape,
  preferLandscape = false,
}: {
  children: ReactNode;
  onDisplayChange: () => void;
  label?: string;
  startExpanded?: boolean;
  onClose?: () => void;
  overlayControls?: boolean;
  onEscape?: () => void;
  preferLandscape?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    closeRef.current = onClose;
    escapeRef.current = onEscape;
  }, [onClose, onEscape]);
  const trigger = useRef<HTMLButtonElement>(null);
  const modeRef = useRef<Mode>(startExpanded ? "immersive" : "normal");
  const mounted = useRef(false);
  const request = useRef(0);
  const [mode, setMode] = useState<Mode>(
    startExpanded ? "immersive" : "normal",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const change = useCallback(
    (next: Mode) => {
      if (modeRef.current === next || !mounted.current) return;
      modeRef.current = next;
      setMode(next);
      onDisplayChange();
    },
    [onDisplayChange],
  );
  const exit = useCallback(async () => {
    request.current++;
    const node = root.current;
    if (node && document.fullscreenElement === node) {
      try {
        await document.exitFullscreen();
      } catch {
        if (mounted.current)
          setError(
            "Не удалось выйти автоматически. Используйте Escape или системную кнопку выхода из полного экрана.",
          );
        return;
      }
    }
    change("normal");
    closeRef.current?.();
    trigger.current?.focus({ preventScroll: true });
  }, [change]);
  useEffect(() => {
    if (!preferLandscape) return;
    const node = root.current;
    const mobile = window.matchMedia("(pointer: coarse)");
    // Some DOM typings omit lock() because not all browsers implement it.
    const orientation = window.screen.orientation as ScreenOrientation & {
      lock?: (value: "landscape") => Promise<void>;
    };
    const lock = createLandscapeLock(orientation);
    const sync = () => {
      if (mobile.matches && node && document.fullscreenElement === node)
        void lock.enter();
      else lock.leave();
    };
    document.addEventListener("fullscreenchange", sync);
    mobile.addEventListener("change", sync);
    sync();
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      mobile.removeEventListener("change", sync);
      lock.dispose();
    };
  }, [preferLandscape]);
  useEffect(() => {
    mounted.current = true;
    const node = root.current;
    const invalidate = () => {
      request.current++;
    };
    const sync = () => {
      if (document.fullscreenElement === node) change("native");
      else if (modeRef.current === "native") {
        request.current++;
        change(startExpanded ? "immersive" : "normal");
        trigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("fullscreenchange", sync);
    // A click that opens an already-loaded scene may still have activation.
    // After asynchronous loading the browser can require another explicit tap;
    // the viewport workspace remains open in that case.
    if (
      startExpanded &&
      navigator.userActivation?.isActive &&
      document.fullscreenEnabled &&
      node?.requestFullscreen
    ) {
      void node.requestFullscreen().catch(() => {});
    }
    return () => {
      mounted.current = false;
      invalidate();
      document.removeEventListener("fullscreenchange", sync);
      if (node && document.fullscreenElement === node)
        void document.exitFullscreen().catch(() => {});
    };
  }, [change, startExpanded]);
  const expanded = mode !== "normal";
  useEffect(() => {
    if (!expanded || !root.current) return;
    const node = root.current;
    const oldBody = document.body.style.overflow,
      oldHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    // Keep the same scene mounted; make the rest of the document non-interactive.
    const outside: { node: HTMLElement; inert: boolean }[] = [];
    let ancestor: HTMLElement = node;
    while (ancestor.parentElement && ancestor !== document.body) {
      for (const sibling of Array.from(ancestor.parentElement.children)) {
        if (sibling !== ancestor && sibling instanceof HTMLElement) {
          outside.push({ node: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
      ancestor = ancestor.parentElement;
    }
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (escapeRef.current) escapeRef.current();
        else void exit();
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(
        node.querySelectorAll<HTMLElement>(focusable),
      ).filter(
        (item) =>
          !item.closest("[hidden]") &&
          getComputedStyle(item).display !== "none" &&
          getComputedStyle(item).visibility !== "hidden" &&
          (item === trigger.current || item.getClientRects().length > 0),
      );
      const first = items[0],
        last = items.at(-1);
      if (!first || !last) {
        event.preventDefault();
        node.focus();
        return;
      }
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          !node.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !node.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Node && !node.contains(event.target))
        trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", key);
    document.addEventListener("focusin", focus);
    trigger.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = oldBody;
      document.documentElement.style.overflow = oldHtml;
      for (const item of outside) item.node.inert = item.inert;
      document.removeEventListener("keydown", key);
      document.removeEventListener("focusin", focus);
    };
  }, [expanded, exit]);
  async function toggle() {
    if (pending) return;
    setError("");
    if (modeRef.current === "native" && overlayControls) {
      try {
        if (document.fullscreenElement === root.current)
          await document.exitFullscreen();
        change("immersive");
      } catch {
        setError("Используйте системную кнопку выхода из полного экрана.");
      }
      return;
    }
    if (
      modeRef.current === "native" ||
      (modeRef.current === "immersive" && !startExpanded)
    ) {
      await exit();
      return;
    }
    const node = root.current;
    if (!node) return;
    const generation = ++request.current;
    if (!node.requestFullscreen || document.fullscreenEnabled === false) {
      change("immersive");
      return;
    }
    setPending(true);
    try {
      await node.requestFullscreen();
      if (mounted.current && generation === request.current)
        change(document.fullscreenElement === node ? "native" : "immersive");
    } catch {
      // Mobile browsers may not support element fullscreen. Still use the available viewport.
      if (mounted.current && generation === request.current)
        change("immersive");
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  useEffect(() => {
    const node = root.current;
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        !(event.code === "KeyF" || event.key.toLowerCase() === "f")
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      const focused = document.activeElement?.closest(
        "[data-fullscreen-frame]",
      );
      if ((focused ?? activeFrame) !== node) return;
      event.preventDefault();
      void toggle();
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      if (activeFrame === node) activeFrame = null;
    };
  });
  return (
    <div
      ref={root}
      data-fullscreen-frame=""
      onPointerEnter={() => {
        activeFrame = root.current;
      }}
      onFocusCapture={(e) => {
        if (
          (e.target as Element).closest("[data-fullscreen-frame]") ===
          root.current
        )
          activeFrame = root.current;
      }}
      tabIndex={-1}
      role={mode === "immersive" ? "dialog" : undefined}
      aria-modal={mode === "immersive" ? true : undefined}
      aria-label={
        mode === "immersive" ? `Полноэкранный режим: ${label}` : undefined
      }
      data-viewer-expanded={expanded}
      data-expanded={expanded}
      data-fullscreen-mode={mode}
      className={`group/viewer bg-background text-foreground ${expanded && overlayControls ? "fixed inset-0 z-[100] h-[100dvh] w-screen overflow-hidden" : expanded ? "fixed inset-0 z-[100] flex h-[100dvh] w-screen flex-col gap-3 overflow-hidden pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]" : overlayControls ? "relative h-[75dvh] min-h-80 overflow-hidden" : "space-y-3"}`}
    >
      <div
        className={
          overlayControls
            ? "absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex gap-2"
            : "flex shrink-0 items-center justify-between gap-2"
        }
      >
        <p
          className={`${overlayControls ? "hidden" : startExpanded ? "hidden sm:block" : ""} text-sm text-muted-foreground`}
        >
          {mode === "immersive"
            ? "Развёрнуто в окне браузера"
            : expanded
              ? "Полноэкранный просмотр"
              : label}
        </p>
        <div className="ml-auto flex min-w-0 gap-2">
          <Button
            type="button"
            title="Полный экран — F"
            size={overlayControls ? "icon" : "default"}
            aria-label={overlayControls ? "Полный экран" : undefined}
            ref={trigger}
            variant="outline"
            disabled={pending}
            aria-pressed={expanded}
            onClick={() => void toggle()}
          >
            {overlayControls ? (
              <Maximize aria-hidden="true" />
            ) : pending ? (
              "Открываем…"
            ) : expanded ? (
              startExpanded && mode === "immersive" ? (
                "Скрыть панели браузера"
              ) : (
                "Выйти из полного экрана"
              )
            ) : (
              "На весь экран"
            )}
          </Button>
          {startExpanded && expanded && (
            <Button
              type="button"
              variant="outline"
              size={overlayControls ? "icon" : "default"}
              aria-label="Закрыть 3D"
              onClick={() => void exit()}
            >
              {overlayControls ? <X aria-hidden="true" /> : "Закрыть 3D"}
            </Button>
          )}
        </div>
      </div>
      {preferLandscape && expanded && (
        <p
          role="status"
          className="pointer-events-none absolute left-1/2 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)] z-20 hidden max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-lg bg-card/90 px-3 py-2 text-center text-sm text-card-foreground [@media(pointer:coarse)_and_(orientation:portrait)]:block"
        >
          Поверните телефон горизонтально
        </p>
      )}
      {error && (
        <p
          role="alert"
          className={
            overlayControls
              ? "absolute left-3 right-3 top-16 z-50 rounded-lg bg-card p-3 text-sm text-destructive"
              : "text-sm text-destructive"
          }
        >
          {error}
        </p>
      )}
      <div
        className={
          overlayControls
            ? "absolute inset-0"
            : expanded
              ? `flex min-h-0 flex-1 flex-col gap-2 ${startExpanded ? "overflow-hidden" : "overflow-y-auto"}`
              : "space-y-3"
        }
      >
        {children}
      </div>
    </div>
  );
}
