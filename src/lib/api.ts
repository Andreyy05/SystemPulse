// Typed wrappers around Tauri IPC (commands + events).
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  Alert,
  AppError,
  CollectorState,
  InitialHistory,
  ProcessSort,
  Settings,
  TelemetrySnapshot,
  WindowMode,
  WindowState,
} from "./types";

export const EVENTS = {
  tick: "telemetry-tick",
  alertRaised: "alert-raised",
  alertResolved: "alert-resolved",
  collectorState: "collector-state",
  windowState: "window-state",
} as const;

export const inTauri = () => isTauri();

export const api = {
  getInitialHistory: () => invoke<InitialHistory>("get_initial_history"),
  killProcess: (pid: number) => invoke<void>("kill_process", { pid }),
  getCollectorState: () => invoke<CollectorState>("get_collector_state"),
  getWindowState: () => invoke<WindowState>("get_window_state"),
  hideToTray: () => invoke<void>("hide_to_tray"),
  snapToTray: () => invoke<void>("snap_to_tray"),
  setWindowMode: (mode: WindowMode) => invoke<WindowState>("set_window_mode", { mode }),
  setAlwaysOnTop: (alwaysOnTop: boolean) =>
    invoke<WindowState>("set_always_on_top", { alwaysOnTop }),
  setPaused: (paused: boolean) => invoke<CollectorState>("set_paused", { paused }),
  setRefreshInterval: (intervalMs: number) =>
    invoke<CollectorState>("set_refresh_interval", { intervalMs }),
  setProcessQuery: (sortBy: ProcessSort, filter: string) =>
    invoke<void>("set_process_query", { sortBy, filter }),
  getSettings: () => invoke<Settings>("get_settings"),
  updateSettings: (settings: Settings) => invoke<Settings>("update_settings", { settings }),
  resetSettings: () => invoke<Settings>("reset_settings"),
  getSettingsPath: () => invoke<string>("get_settings_path"),
};

export const on = {
  tick: (cb: (s: TelemetrySnapshot) => void): Promise<UnlistenFn> =>
    listen<TelemetrySnapshot>(EVENTS.tick, (e) => cb(e.payload)),
  alertRaised: (cb: (a: Alert) => void): Promise<UnlistenFn> =>
    listen<Alert>(EVENTS.alertRaised, (e) => cb(e.payload)),
  alertResolved: (cb: (a: Alert) => void): Promise<UnlistenFn> =>
    listen<Alert>(EVENTS.alertResolved, (e) => cb(e.payload)),
  collectorState: (cb: (s: CollectorState) => void): Promise<UnlistenFn> =>
    listen<CollectorState>(EVENTS.collectorState, (e) => cb(e.payload)),
  windowState: (cb: (s: WindowState) => void): Promise<UnlistenFn> =>
    listen<WindowState>(EVENTS.windowState, (e) => cb(e.payload)),
};

/** Normalises anything thrown by `invoke` into an `AppError`. */
export function toAppError(err: unknown): AppError {
  if (err && typeof err === "object" && "message" in err) {
    const e = err as Partial<AppError>;
    return { code: e.code ?? "UNKNOWN", message: String(e.message) };
  }
  return { code: "UNKNOWN", message: String(err) };
}