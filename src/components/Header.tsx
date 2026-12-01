import { Activity, Bell, Clock, Pause, Play, Settings } from "lucide-react";
import type { CollectorState, SystemInfo } from "../lib/types";
import { REFRESH_INTERVALS } from "../lib/types";
import { cx, formatUptime } from "../lib/format";

interface Props {
  system: SystemInfo | null;
  collector: CollectorState;
  alertCount: number;
  collectMs: number | null;
  onTogglePause: () => void;
  onInterval: (ms: number) => void;
  onOpenSettings: () => void;
}

const intervalLabel = (ms: number) => (ms < 1000 ? `${ms}ms` : `${ms / 1000}s`);

export function Header({ system, collector, alertCount, collectMs, onTogglePause, onInterval, onOpenSettings }: Props) {
  const live = !collector.paused;
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-line bg-base/85 px-6 backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-card">
          <Activity className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold tracking-tight text-zinc-100">{system?.hostname ?? "SysPulse"}</div>
          <div className="text-[11px] text-zinc-500">SysPulse Desktop</div>
        </div>
      </div>

      {system && (
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate rounded-md border border-line bg-card px-2 py-0.5 text-[11px] text-zinc-400" title={system.longOsVersion}>
            {system.osName} {system.osVersion}
            <span className="text-zinc-600"> · {system.arch}</span>
          </span>
          <span className="flex items-center gap-1.5 rounded-md border border-line bg-card px-2 py-0.5 text-[11px] text-zinc-400" title="System uptime">
            <Clock className="h-3 w-3 text-zinc-500" />
            <span className="metric">{formatUptime(system.uptimeSecs)}</span>
          </span>
        </div>
      )}

      <div className="ml-auto flex items-center gap-3">
        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          <span className={cx("h-1.5 w-1.5 rounded-full", live ? "animate-pulse-dot bg-emerald-400" : "bg-zinc-600")} />
          <span>{live ? "Live" : "Paused"}</span>
          {live && collectMs !== null && <span className="metric text-zinc-600">· {collectMs.toFixed(0)}ms</span>}
        </div>

        {alertCount > 0 && (
          <span className="flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-300">
            <Bell className="h-3 w-3" />
            <span className="metric">{alertCount}</span>
          </span>
        )}

        <div className="flex rounded-lg border border-line bg-card p-0.5" role="radiogroup" aria-label="Refresh interval">
          {REFRESH_INTERVALS.map((ms) => (
            <button
              key={ms}
              role="radio"
              aria-checked={collector.intervalMs === ms}
              onClick={() => onInterval(ms)}
              className={cx(
                "metric rounded-md px-2.5 py-1 text-[11px] transition-colors",
                collector.intervalMs === ms ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300",
              )}
            >
              {intervalLabel(ms)}
            </button>
          ))}
        </div>

        <button
          onClick={onTogglePause}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs text-zinc-300 transition-colors hover:border-zinc-600 hover:text-zinc-100"
        >
          {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {live ? "Pause" : "Resume"}
        </button>

        <button
          onClick={onOpenSettings}
          aria-label="Settings"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-100"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}