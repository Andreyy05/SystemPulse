import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { ProcessInfo } from "../lib/types";
import { formatBytes } from "../lib/format";

interface Props {
  process: ProcessInfo | null;
  onCancel: () => void;
  onConfirm: (p: ProcessInfo) => Promise<void>;
}

export function ConfirmKillDialog({ process, onCancel, onConfirm }: Props) {
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!process) return;
    setBusy(false);
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [process, onCancel]);

  if (!process) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(process);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onMouseDown={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="kill-title"
        className="animate-slide-in w-[420px] rounded-xl border border-line bg-card p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10">
            <TriangleAlert className="h-4 w-4 text-rose-400" />
          </div>
          <div className="min-w-0">
            <h3 id="kill-title" className="text-sm font-semibold text-zinc-100">
              End process?
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              <span className="font-medium text-zinc-200">{process.name}</span> will be terminated immediately. Unsaved data in this
              application will be lost.
            </p>
            <div className="metric mt-3 grid grid-cols-3 gap-2 rounded-lg border border-line bg-base p-2.5 text-[11px]">
              <div>
                <div className="text-zinc-600">PID</div>
                <div className="text-zinc-300">{process.pid}</div>
              </div>
              <div>
                <div className="text-zinc-600">CPU</div>
                <div className="text-zinc-300">{process.cpuUsage.toFixed(1)}%</div>
              </div>
              <div>
                <div className="text-zinc-600">Memory</div>
                <div className="text-zinc-300">{formatBytes(process.memoryBytes)}</div>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            onClick={onCancel}
            className="h-8 rounded-lg border border-line px-3 text-xs text-zinc-300 hover:border-zinc-600 hover:text-zinc-100"
          >
            Cancel
          </button>
          <button
            onClick={confirm}
            disabled={busy}
            className="h-8 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {busy ? "Ending..." : "End Process"}
          </button>
        </div>
      </div>
    </div>
  );
}