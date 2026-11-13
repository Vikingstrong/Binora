/** Keep native editing and clipboard behaviour inside form controls. */
export function editorShortcut(
  e: {
    key: string;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  },
  editable: boolean,
): "undo" | "redo" | null {
  if (editable || e.altKey || !(e.ctrlKey || e.metaKey)) return null;
  const key = e.key.toLowerCase();
  if (key === "z" || e.key === "я" || e.key === "Я")
    return e.shiftKey ? "redo" : "undo";
  if (key === "y" || e.key === "н" || e.key === "Н") return "redo";
  return null;
}
