"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
type Mode = "normal" | "native" | "immersive";
const focusable =
  'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
let activeFrame: HTMLElement | null = null;
export function ViewerFrame({
  children,
  onDisplayChange,
  label = "3D-планировка",
}: {
  children: ReactNode;
  onDisplayChange: () => void;
  label?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const modeRef = useRef<Mode>("normal");
  const mounted = useRef(false);
  const request = useRef(0);
  const [mode, setMode] = useState<Mode>("normal");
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
    trigger.current?.focus({ preventScroll: true });
  }, [change]);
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
        change("normal");
        trigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("fullscreenchange", sync);
    return () => {
      mounted.current = false;
      invalidate();
      document.removeEventListener("fullscreenchange", sync);
      if (node && document.fullscreenElement === node)
        void document.exitFullscreen().catch(() => {});
    };
  }, [change]);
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
      if (event.key === "Escape") {
        event.preventDefault();
        void exit();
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
    if (modeRef.current !== "normal") {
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
      className={`group/viewer bg-background text-foreground ${expanded ? "fixed inset-0 z-[100] flex h-[100dvh] w-screen flex-col gap-3 overflow-hidden pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]" : "space-y-3"}`}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {mode === "immersive"
            ? "Развёрнуто в окне браузера"
            : expanded
              ? "Полноэкранный просмотр"
              : label}
        </p>
        <Button
          title="Полный экран — F"
          ref={trigger}
          variant="outline"
          disabled={pending}
          aria-pressed={expanded}
          onClick={() => void toggle()}
        >
          {pending
            ? "Открываем…"
            : expanded
              ? "Выйти из полного экрана"
              : "На весь экран"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div
        className={
          expanded
            ? "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
            : "space-y-3"
        }
      >
        {children}
      </div>
    </div>
  );
}
