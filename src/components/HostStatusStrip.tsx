import { memo } from "react";
import { Clock } from "lucide-react";
import { REFRESH_INTERVALS, type SystemInfo } from "../lib/types";
import { cx, formatUptime } from "../lib/format";

interface Props {
  system: SystemInfo | null;
  intervalMs: number;
  onInterval: (ms: number) => void;
}

export const HostStatusStrip = memo(function HostStatusStrip({
  system,
  intervalMs,
  onInterval,
}: Props) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px]">
      <div className="flex min-w-0 items-center gap-2 text-zinc-400">
        <span className="truncate" title={system?.longOsVersion}>
          {system ? `${system.osName} ${system.osVersion}` : "System"}
        </span>
        {system && (
          <span className="metric inline-flex items-center gap-1 text-zinc-500">
            <Clock className="h-3 w-3" />
            {formatUptime(system.uptimeSecs)}
          </span>
        )}
      </div>
      <div
        className="flex shrink-0 rounded-md border border-line bg-base p-0.5"
        role="radiogroup"
        aria-label="Sampling interval"
      >
        {REFRESH_INTERVALS.map((ms) => (
          <button
            key={ms}
            type="button"
            role="radio"
            aria-checked={intervalMs === ms}
            onClick={() => onInterval(ms)}
            className={cx(
              "metric rounded px-1.5 py-0.5 text-[10px] transition-colors",
              intervalMs === ms
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-500 hover:text-zinc-300",
            )}
          >
            {ms < 1000 ? `${ms}ms` : `${ms / 1000}s`}
          </button>
        ))}
      </div>
    </div>
  );
});