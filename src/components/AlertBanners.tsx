import { OctagonAlert, TriangleAlert, X } from "lucide-react";
import type { Alert } from "../lib/types";
import { cx, formatTime } from "../lib/format";

interface Props {
  alerts: Alert[];
  onDismiss: (alert: Alert) => void;
}

export function AlertBanners({ alerts, onDismiss }: Props) {
  if (alerts.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" role="alert" aria-live="polite">
      {alerts.map((a) => {
        const critical = a.severity === "critical";
        const Icon = critical ? OctagonAlert : TriangleAlert;
        return (
          <div
            key={`${a.id}@${a.raisedAt}`}
            className={cx(
              "animate-slide-in flex items-center gap-3 rounded-xl border px-4 py-2.5",
              critical ? "border-rose-500/30 bg-rose-500/[0.07]" : "border-amber-500/30 bg-amber-500/[0.07]",
            )}
          >
            <Icon className={cx("h-4 w-4 shrink-0", critical ? "text-rose-400" : "text-amber-400")} />
            <div className="min-w-0 flex-1">
              <span className={cx("text-[13px] font-medium", critical ? "text-rose-200" : "text-amber-200")}>{a.title}</span>
              <span className="ml-2 text-xs text-zinc-400">{a.message}</span>
            </div>
            <span className="metric text-[11px] text-zinc-500">since {formatTime(a.raisedAt)}</span>
            <button onClick={() => onDismiss(a)} aria-label="Dismiss alert" className="rounded p-1 text-zinc-500 hover:bg-white/5 hover:text-zinc-200">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}