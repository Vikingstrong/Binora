"use client";
import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
export function ManagementPanel({
  title,
  description,
  close,
  returnFocusId,
  children,
}: {
  title: string;
  description: string;
  close: () => void;
  returnFocusId?: string;
  children: (controls: {
    busy: boolean;
    setBusy: (value: boolean) => void;
  }) => ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex w-[calc(100vw_-_2rem)] max-h-[calc(100dvh_-_2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          const target = returnFocusId
            ? document.getElementById(returnFocusId)
            : null;
          if (target) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <DialogHeader className="shrink-0 border-b px-5 py-5 pr-24 sm:px-7">
          <DialogTitle className="break-words text-xl">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          <Button
            className="absolute top-4 right-4"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={close}
          >
            Закрыть
          </Button>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-7">
          {children({ busy, setBusy })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
