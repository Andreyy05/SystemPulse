# SysPulse Desktop

Lightweight, native real-time Desktop System Monitor built with **Rust**, **Tauri v2**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

SysPulse samples hardware and OS telemetry off the UI thread, streams live snapshots to a Linear-inspired dark interface, maintains a 60-sample in-memory ring buffer for instant charts, evaluates sustained threshold alerts with native OS notifications, and minimizes quietly to the system tray.

---

## Features

- **Async Rust Telemetry Engine (`sysinfo` + `tokio`)**
  - **CPU:** Total usage %, per-core utilization bars, model/brand string, average clock frequency (MHz/GHz), physical/logical core count, and 1m / 5m / 15m load average (on Unix platforms).
  - **Memory:** Used, available, and total physical RAM + Swap usage (bytes and %).
  - **Storage:** Mounted volumes (filtered of virtual/pseudo filesystems) with mount point, volume name, filesystem type, media kind (`SSD`/`HDD`), capacity bars, and free space.
  - **Network:** Active hardware interfaces with real-time download/upload throughput (bytes/sec computed from inter-tick deltas), cumulative RX/TX totals, and MAC address.
  - **Thermal Sensors & System Info:** CPU/GPU/NVMe temperature sensors (gracefully handled when the OS or VM restricts thermal zones), hostname, OS version, architecture, and live system uptime.
  - **Top Processes Manager:** System-wide searchable & sortable Top 10 processes (by CPU % or RAM) with PID, status badge, and safe process termination (`kill_process`) protected by a confirmation dialog and system-PID guards.
- **60-Second Ring Buffer:** `VecDeque<HistoryPoint>` (capacity `60`) hydrates sparklines and area charts immediately on window open via `get_initial_history`.
- **Configurable Threshold Alerts:** Sustained-duration breach detection (e.g. `CPU ≥ 85% for 5s`, `RAM ≥ 90% for 5s`, `Disk ≥ 90%`) with `3%` hysteresis, notification cooldowns, in-app alert banners, and native OS desktop notifications (`tauri-plugin-notification`).
- **System Tray Integration:** Live `CPU | RAM` readout in tray tooltip and menu, quick Show/Hide Window toggle, Pause/Resume monitoring, and optional close-to-tray background mode.

---

## Architecture Overview

```text
SysPulse/
├── src-tauri/                  # Rust backend (Tauri v2)
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/default.json
│   └── src/
│       ├── main.rs             # Binary entry point
│       ├── lib.rs              # Tauri builder, plugins, window close-to-tray hook
│       ├── telemetry.rs        # Collector, sysinfo sampling, spawn_blocking loop
│       ├── state.rs            # Thread-safe AppState (RwLock ring buffer + atomics)
│       ├── alerts.rs           # Sustained-breach state machine, hysteresis & OS notifications
│       ├── config.rs           # Atomic JSON load/save & validation (<app_config_dir>/settings.json)
│       ├── commands.rs         # Typed Tauri IPC commands
│       ├── tray.rs             # System tray menu, live tooltip & pause/window sync
│       └── error.rs            # Serializable AppError ({ code, message }) via thiserror
└── src/                        # React + TypeScript + Tailwind v4 frontend
    ├── App.tsx
    ├── hooks/
    │   ├── useTelemetry.ts     # Event subscription + ring-buffer hydration
    │   └── useDebounced.ts
    ├── lib/
    │   ├── types.ts            # 1:1 mirror of Rust serde wire structs
    │   ├── api.ts              # Typed invoke() & listen() wrappers
    │   ├── chart.ts            # Fritsch-Carlson monotone cubic SVG paths
    │   └── format.ts           # Tabular unit formatters & status palette
    └── components/             # Header, KpiCard, AreaChart, Sparkline, ProcessTable, ...
```

### Push Events vs. Request/Response IPC

SysPulse avoids frontend timer polling (`setInterval` + `invoke`):

1. **Server-push stream (`app.emit` → `listen`):**
   - `telemetry-tick`: Emitted once per sampling interval (`500ms` / `1s` / `2s` selectable at runtime) carrying the full `TelemetrySnapshot`.
   - `collector-state`: Broadcasts pause/interval updates triggered from either the UI or the System Tray menu.
   - `alert-raised` / `alert-resolved`: Transition events emitted by `AlertEngine`.
2. **Commands (`invoke`) for state hydration & mutations:**
   - `get_initial_history`: Hydrates the 60-point ring buffer and latest snapshot when the window opens. Listeners are registered *before* `get_initial_history` resolves and merged by timestamp so zero ticks are dropped.
   - `kill_process(pid)`, `set_paused`, `set_refresh_interval`, `set_process_query`, `get_settings`, `update_settings`, `reset_settings`, `get_settings_path`.

### Concurrency & Non-Blocking Collection

- `sysinfo` process and hardware enumeration is synchronous and can take several milliseconds on systems with hundreds or thousands of processes. Each tick moves `Collector` into `tauri::async_runtime::spawn_blocking`, keeping both the Win32/Cocoa/GTK main UI thread and Tokio's async worker threads completely non-blocking.
- Shared state (`Arc<AppState>`) uses `tokio::sync::RwLock` for the ring buffer, latest snapshot, and settings, paired with lock-free atomics (`AtomicU64`, `AtomicBool`) and `tokio::sync::Notify` so changing the refresh interval or resuming monitoring wakes the collector immediately.

---

## Prerequisites

1. **Rust Toolchain** (`1.82+`): [rustup.rs](https://rustup.rs/)
2. **Node.js** (`20+`) & **npm**
3. **Platform System Dependencies** (see [Tauri v2 Prerequisites](https://v2.tauri.app/start/prerequisites/)):
   - **Windows:** Microsoft C++ Build Tools & WebView2 Runtime (preinstalled on Windows 10/11).
   - **macOS:** Xcode Command Line Tools (`xcode-select --install`).
   - **Linux (Debian/Ubuntu):**
     ```bash
     sudo apt update
     sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
     ```

`@tauri-apps/cli` v2 is included in `devDependencies`, so `npm run tauri ...` works out of the box without requiring a global `cargo install tauri-cli` (though `cargo tauri dev` / `cargo tauri build` also work if `tauri-cli` is installed).

---

## Development & Build

Install frontend dependencies once:

```bash
npm install
```

### Run in Development Mode

```bash
npm run tauri dev
# or, if cargo-tauri is installed globally:
cargo tauri dev
```

### Build Native Production Binary

Produces optimized, stripped platform installers (`.exe` / `.msi` on Windows, `.app` / `.dmg` on macOS, `.AppImage` / `.deb` on Linux) under `src-tauri/target/release/bundle/`:

```bash
npm run tauri build
# or:
cargo tauri build
```

### Verification Commands

```bash
# TypeScript typecheck + production Vite bundle
npm run build

# Rust compiler + Clippy lints + unit tests
cd src-tauri
cargo clippy --all-targets
cargo test
```

---

## Configuration Storage

User preferences and alert thresholds are persisted atomically as JSON in the OS config directory:

- **Windows:** `%APPDATA%\dev.syspulse.desktop\settings.json`
- **macOS:** `~/Library/Application Support/dev.syspulse.desktop/settings.json`
- **Linux:** `~/.config/dev.syspulse.desktop/settings.json`