# SysPulse IPC Protocol Specification

SysPulse communicates between the Rust Tauri v2 core and the React 19 webview using typed **server-push events** for continuous telemetry and **request/response commands** for state hydration and user actions.

---

## 1. Events (`Rust → Frontend`)

| Event | Payload Type | Description |
| :--- | :--- | :--- |
| `telemetry-tick` | `TelemetrySnapshot` | Full hardware, network, sensor, process, and active-alert snapshot emitted once per tick |
| `collector-state` | `CollectorState` | `{ paused: boolean, intervalMs: number }` emitted on pause/resume or cadence change |
| `window-state` | `WindowState` | `{ mode: "compact" \| "expanded", alwaysOnTop: boolean, hideOnBlur: boolean, shortcut: string }` |
| `alert-raised` | `Alert` | Emitted when a metric breaches its threshold for `durationSecs` |
| `alert-resolved` | `Alert` | Emitted when an active alert drops below `threshold - 3.0%` or a disk unmounts |

---

## 2. Commands (`Frontend → Rust`)

| Command | Arguments | Return Type | Notes |
| :--- | :--- | :--- | :--- |
| `get_initial_history` | — | `InitialHistory` | Returns up to 60 `HistoryPoint`s, `latest` snapshot, `collector`, and `window` state |
| `kill_process` | `{ pid: number }` | `void` | Blocks protected PIDs (`0`, `1`, `4`, own PID); sends `SIGTERM` on Unix or `TerminateProcess` on Windows |
| `set_process_query` | `{ sortBy: "cpu" \| "memory", filter: string }` | `void` | Filters all OS processes by substring or exact PID before taking Top 10; wakes collector |
| `get_collector_state` | — | `CollectorState` | Reads lock-free collector flags |
| `set_paused` | `{ paused: boolean }` | `CollectorState` | Toggles background polling and updates tray icon/menu |
| `set_refresh_interval` | `{ intervalMs: 500 \| 1000 \| 2000 }` | `CollectorState` | Updates sampling cadence, wakes collector, and persists to `settings.json` |
| `get_window_state` | — | `WindowState` | Returns active `compact` / `expanded` mode, pin state, and global shortcut |
| `set_window_mode` | `{ mode: "compact" \| "expanded" }` | `WindowState` | Resizes & docks (`420×620` near tray) or centers (`1280×860` dashboard) and persists |
| `set_always_on_top` | `{ alwaysOnTop: boolean }` | `WindowState` | Pins/unpins native window above all applications |
| `hide_to_tray` | — | `void` | Hides window into the system tray |
| `snap_to_tray` | — | `void` | Switches to `compact` mode and snaps window to the bottom-right work-area corner |
| `get_settings` | — | `Settings` | Reads settings and reconciles `launchAtStartup` with OS autostart registry |
| `update_settings` | `{ settings: Settings }` | `Settings` | Validates, syncs OS autostart, atomically writes `settings.json`, and hot-applies |
| `reset_settings` | — | `Settings` | Restores factory defaults and saves atomically |
| `get_settings_path` | — | `string` | Absolute filesystem path to `settings.json` |

---

## 3. Error Envelope (`AppError`)

All fallible commands serialize `Err(AppError)` as:

```json
{
  "code": "PROTECTED_PROCESS",
  "message": "Process 4 is protected and cannot be terminated from SysPulse"
}
```

| Code | Trigger |
| :--- | :--- |
| `PROTECTED_PROCESS` | PID is `0`, `1`, `4`, or SysPulse's own process ID |
| `PROCESS_NOT_FOUND` | Process exited prior to termination call |
| `KILL_FAILED` | OS rejected termination (insufficient privileges) |
| `INVALID_CONFIG` | Out-of-bounds threshold percentage, duration, or interval |
| `SYSINFO` / `IO` / `JSON` / `TAURI` / `INTERNAL` | Wrapped subsystem error |