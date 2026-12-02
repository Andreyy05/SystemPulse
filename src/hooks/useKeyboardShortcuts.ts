import { useEffect } from "react";

interface ShortcutHandlers {
  disabled?: boolean;
  onSelectTab?: (index: number) => void;
  onTogglePause?: () => void;
  onOpenSettings?: () => void;
  onToggleMode?: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function useKeyboardShortcuts({
  disabled = false,
  onSelectTab,
  onTogglePause,
  onOpenSettings,
  onToggleMode,
}: ShortcutHandlers) {
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        onToggleMode?.();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key >= "1" && e.key <= "4" && onSelectTab) {
        e.preventDefault();
        onSelectTab(Number(e.key) - 1);
      } else if (e.key === " " && onTogglePause) {
        e.preventDefault();
        onTogglePause();
      } else if (e.key === "," && onOpenSettings) {
        e.preventDefault();
        onOpenSettings();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disabled, onSelectTab, onTogglePause, onOpenSettings, onToggleMode]);
}