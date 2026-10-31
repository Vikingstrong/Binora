"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const previewHeight = 192; // Six lines at the description's 32px line height.

export function ProjectDescription({ text }: { text: string }) {
  const id = useId();
  const content = useRef<HTMLParagraphElement>(null);
  const [height, setHeight] = useState(previewHeight);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const node = content.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      setHeight(node.getBoundingClientRect().height);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [text]);

  const long = height > previewHeight + 1;
  return (
    <div className="space-y-3">
      <div
        id={id}
        className="overflow-hidden transition-[max-height] duration-300 ease-in-out motion-reduce:transition-none"
        style={{ maxHeight: expanded ? height : previewHeight }}
      >
        <p
          ref={content}
          className="whitespace-pre-wrap break-words leading-8 text-muted-foreground"
        >
          {text}
        </p>
      </div>
      {long && (
        <Button
          type="button"
          variant="outline"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Свернуть описание" : "Показать полностью"}
        </Button>
      )}
    </div>
  );
}
