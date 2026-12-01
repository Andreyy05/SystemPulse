import { CircleCheck, Info, OctagonAlert, X } from "lucide-react";
import { cx } from "../lib/format";

export type ToastKind = "ok" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface Props {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export function ToastHost({ toasts, onDismiss }: Props) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => {
        const Icon = t.kind === "ok" ? CircleCheck : t.kind === "error" ? OctagonAlert : Info;
        return (
          <div
            key={t.id}
            className={cx(
              "animate-slide-in pointer-events-auto flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md",
              t.kind === "ok" && "border-emerald-500/30 bg-zinc-950/95 text-emerald-200",
              t.kind === "error" && "border-rose-500/35 bg-zinc-950/95 text-rose-200",
              t.kind === "info" && "border-line bg-zinc-950/95 text-zinc-200",
            )}
          >
            <Icon
              className={cx(
                "h-4 w-4 shrink-0",
                t.kind === "ok" && "text-emerald-400",
                t.kind === "error" && "text-rose-400",
                t.kind === "info" && "text-zinc-400",
              )}
            />
            <span className="min-w-0 flex-1 leading-snug">{t.message}</span>
            <button
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}