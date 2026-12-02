import { useMemo } from "react";
import {
  Activity,
  Bell,
  Clock,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Pin,
  Play,
  Settings,
  X,
} from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, inTauri } from "../lib/api";
import { REFRESH_INTERVALS, type CollectorState, type SystemInfo, type WindowState } from "../lib/types";
import { cx, formatUptime, STATUS_STYLES, type Status } from "../lib/format";

interface Props {
  system: SystemInfo | null;
  collector: CollectorState;
  windowState: WindowState;
  overallStatus: Status;
  alertCount: number;
  collectMs: number | null;
  onTogglePause: () => void;
  onInterval: (ms: number) => void;
  onToggleMode: () => void;
  onToggleAlwaysOnTop: () => void;
  onRestoreAlerts: () => void;
  onOpenSettings: () => void;
}

const intervalLabel = (ms: number) => (ms < 1000 ? `${ms}ms` : `${ms / 1000}s`);

export function Header({
  system,
  collector,
  windowState,
  overallStatus,
  alertCount,
  collectMs,
  onTogglePause,
  onInterval,
  onToggleMode,
  onToggleAlwaysOnTop,
  onRestoreAlerts,
  onOpenSettings,
}: Props) {
  const live = !collector.paused;
  const expanded = windowState.mode === "expanded";

  const isMac = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return /Macintosh|Mac OS X|macOS/i.test(navigator.userAgent);
  }, []);

  const handleDragMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!inTauri() || e.buttons !== 1) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, a, select, [role='radiogroup']")) return;
    getCurrentWindow().startDragging().catch(() => {});
  };

  const handleMinimize = () => {
    if (!inTauri()) return;
    getCurrentWindow().minimize().catch(() => {});
  };

  const handleHideToTray = () => {
    if (!inTauri()) return;
    api.hideToTray().catch(() => {});
  };

  const dotClass = live ? cx("animate-pulse-dot", STATUS_STYLES[overallStatus].dot) : "bg-zinc-600";

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      onDoubleClick={onToggleMode}
      className={cx(
        "flex shrink-0 items-center gap-2 border-b border-line bg-base/95 select-none",
        expanded ? "h-11 px-4" : "h-10 px-3",
      )}
    >
      {isMac && (
        <div className="mr-1 flex items-center gap-1.5" data-tauri-drag-region="false">
          <button
            type="button"
            onClick={handleHideToTray}
            title="Hide to Tray"
            aria-label="Hide to Tray"
            className="h-3 w-3 rounded-full bg-rose-500/85 hover:bg-rose-500"
          />
          <button
            type="button"
            onClick={handleMinimize}
            title="Minimize"
            aria-label="Minimize"
            className="h-3 w-3 rounded-full bg-amber-500/85 hover:bg-amber-500"
          />
          <button
            type="button"
            onClick={onToggleMode}
            title={expanded ? "Compact Tray Widget" : "Expand Dashboard"}
            aria-label="Toggle View Mode"
            className="h-3 w-3 rounded-full bg-emerald-500/85 hover:bg-emerald-500"
          />
        </div>
      )}

      {/* Brand + Host + Live Pulse */}
      <div className="flex min-w-0 items-center gap-2" data-tauri-drag-region>
        <div
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-card"
          data-tauri-drag-region
        >
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
        </div>
        <span className="truncate text-xs font-semibold tracking-tight text-zinc-100" data-tauri-drag-region>
          {expanded && system ? system.hostname : "SysPulse"}
        </span>
        <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", dotClass)} title={live ? "Live telemetry" : "Paused"} />
        {!expanded && system && (
          <span className="truncate text-[11px] text-zinc-500" data-tauri-drag-region>
            {system.hostname}
          </span>
        )}
      </div>

      {/* Expanded-only middle metadata */}
      {expanded && system && (
        <div className="hidden min-w-0 items-center gap-2 md:flex" data-tauri-drag-region>
          <span
            className="truncate rounded-md border border-line bg-card px-2 py-0.5 text-[11px] text-zinc-400"
            title={system.longOsVersion}
          >
            {system.osName} {system.osVersion}
            <span className="text-zinc-600"> · {system.arch}</span>
          </span>
          <span
            className="flex items-center gap-1.5 rounded-md border border-line bg-card px-2 py-0.5 text-[11px] text-zinc-400"
            title="System uptime"
          >
            <Clock className="h-3 w-3 text-zinc-500" />
            <span className="metric">{formatUptime(system.uptimeSecs)}</span>
          </span>
          {live && collectMs !== null && (
            <span className="metric text-[11px] text-zinc-600">{collectMs.toFixed(0)}ms</span>
          )}
        </div>
      )}

      {/* Right Toolbar */}
      <div className="ml-auto flex shrink-0 items-center gap-1" data-tauri-drag-region="false">
        {alertCount > 0 && (
          <button
            type="button"
            onClick={onRestoreAlerts}
            title="Show active alert banners"
            className="mr-0.5 flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300 transition-colors hover:bg-rose-500/20"
          >
            <Bell className="h-3 w-3" />
            <span className="metric">{alertCount}</span>
          </button>
        )}

        {expanded && (
          <div
            className="mr-1 flex rounded-lg border border-line bg-card p-0.5"
            role="radiogroup"
            aria-label="Refresh interval"
          >
            {REFRESH_INTERVALS.map((ms) => (
              <button
                key={ms}
                type="button"
                role="radio"
                aria-checked={collector.intervalMs === ms}
                onClick={() => onInterval(ms)}
                className={cx(
                  "metric rounded px-2 py-0.5 text-[11px] transition-colors",
                  collector.intervalMs === ms
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300",
                )}
              >
                {intervalLabel(ms)}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onTogglePause}
          title={live ? "Pause Monitoring" : "Resume Monitoring"}
          aria-label={live ? "Pause Monitoring" : "Resume Monitoring"}
          className={cx(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            live
              ? "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
              : "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25",
          )}
        >
          {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleAlwaysOnTop}
          title={windowState.alwaysOnTop ? "Unpin Always-on-Top" : "Pin Always-on-Top"}
          aria-label="Toggle Always on Top"
          className={cx(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            windowState.alwaysOnTop
              ? "bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25"
              : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100",
          )}
        >
          <Pin className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleMode}
          title={expanded ? "Switch to Compact Tray Widget" : "Expand to Full Dashboard"}
          aria-label={expanded ? "Compact Tray Widget" : "Expand Dashboard"}
          className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
        >
          {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Alerts & Preferences"
          aria-label="Settings"
          className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>

        {!isMac && (
          <>
            <span className="mx-0.5 h-3.5 w-px bg-line" />
            <button
              type="button"
              onClick={handleMinimize}
              title="Minimize"
              aria-label="Minimize"
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleHideToTray}
              title={`Hide to System Tray (${windowState.shortcut})`}
              aria-label="Hide to System Tray"
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}