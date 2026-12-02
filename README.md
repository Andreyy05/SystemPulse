<div align="center">

<img src="src-tauri/app-icon.svg" alt="SysPulse Logo" width="88" height="88" />

# SysPulse Desktop

**A native, ultra-lightweight real-time system telemetry & process monitor built with Rust and Tauri v2.**

![Rust](https://img.shields.io/badge/Rust-1.82+-000000?style=for-the-badge&logo=rust&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2.x-24C8DB?style=for-the-badge&logo=tauri&logoColor=black)
![React](https://img.shields.io/badge/React-19.x-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-4.x-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Open Source](https://img.shields.io/badge/Open_Source-Public_Code-10B981?style=for-the-badge)
![University](https://img.shields.io/badge/Unicorn_University-Student_Project-1B365D?style=for-the-badge)

[Overview](#-overview) • [Key Features](#-key-features) • [Architecture](#-system-architecture--concurrency) • [IPC Reference](#-ipc-protocol-reference) • [Getting Started](#-getting-started) • [Configuration](#%EF%B8%8F-configuration--persistence) • [Project Structure](#-project-structure) • [Author](#-author)

</div>

---

<p align="center">
  <img src="assets/dashboard-preview.svg" alt="SysPulse Desktop Interface Preview" width="100%" />
</p>

---

## 🌟 Overview

**SysPulse Desktop** is a cross-platform hardware telemetry dashboard and process manager engineered for minimal resource overhead, zero UI thread blocking, and instant visual clarity.

Unlike traditional Electron-based monitors that bundle a dedicated Chromium runtime, SysPulse pairs a **compiled Rust telemetry core** (`sysinfo` + `tokio`) with the operating system's native webview (**WebView2** on Windows, **WKWebView** on macOS, **WebKitGTK** on Linux). Hardware counters are sampled on a dedicated background worker pool, buffered in a fixed-capacity in-memory ring buffer, evaluated against sustained alert rules with hysteresis, and pushed over Tauri's IPC event bus to a precision **Linear / Apple-inspired dark UI**.

---

## ✨ Key Features

### 🦀 Non-Blocking Rust Telemetry Engine
- **Processor Metrics:** Total CPU utilization (%), per-core real-time usage array, processor brand/vendor strings, average clock frequency (`MHz` / `GHz`), physical vs. logical core topology, and `1m / 5m / 15m` load averages (on Unix platforms).
- **Memory & Swap:** Used, available, and total physical RAM (`total - available`, aligned with Windows Task Manager & macOS Activity Monitor) alongside virtual Swap allocation in bytes and percentages.
- **Storage Volumes:** Automatic discovery of mounted drives and partitions, stripped of virtual/pseudo filesystems (`tmpfs`, `proc`, `squashfs`, `/System/Volumes/*`, `/snap/*`), exposing mount point, label, filesystem (`NTFS`, `APFS`, `ext4`, `Btrfs`), media type (`SSD` / `HDD`), removable/read-only flags, and primary system-drive detection.
- **Network Throughput:** Active hardware interfaces sorted by live throughput, computing exact real-time download (`RX`) and upload (`TX`) rates in bytes/sec from inter-tick deltas plus cumulative session totals and MAC addresses.
- **Thermal Sensors & Host Metadata:** Categorized hardware temperature probes (`CPU`, `GPU`, `NVMe`, `SYS`) with peak/critical markers—degrading gracefully on virtual machines or restricted OS thermal zones—paired with hostname, OS build, kernel version, CPU architecture, and live system uptime.

### 📈 60-Second Ring Buffer & Monotone Charts
- **Instant Chart Hydration:** The backend maintains a `VecDeque<HistoryPoint>` of the last **60 ticks**. Opening or restoring the window hydrates all sparklines and area charts immediately via `get_initial_history`—no blank warm-up delay.
- **Zero-Drop Stream Merge:** Event listeners are registered *before* initial hydration and merged by timestamp so zero ticks are lost during startup.
- **Fritsch–Carlson Monotone Cubic Splines:** Custom zero-dependency SVG charts render smooth cubic curves that mathematically guarantee zero overshoot beyond sampled values, complete with interactive hover crosshairs, timestamps, and dashed alert reference lines.

### 🔔 Sustained Threshold Alerts & Hysteresis
- **Configurable Rules:** Independent rules for **CPU** (default `≥ 85%` for `5s`), **Memory** (`≥ 90%` for `5s`), and **Writable Disks** (`≥ 90%`).
- **Anti-Flap State Machine:** Breaches must be sustained continuously for `durationSecs` before raising an alert, and only resolve once utilization drops at least **`3.0%` below the threshold** (hysteresis band).
- **Dual-Channel Delivery:** Displays dismissible in-app severity banners (`Warning` / `Critical`) and dispatches **native OS notifications** (`tauri-plugin-notification`) governed by a configurable per-metric cooldown timer.

### 🧩 Process Manager & System Tray Resident Mode
- **System-Wide Filtering Before Top-N Cut:** Searching by process name or PID updates the Rust collector query (`set_process_query`) so filtering runs across *every* OS process before slicing the Top 10 by CPU or RAM.
- **Guarded Process Termination:** Terminates unresponsive processes (`SIGTERM` on Unix with fallback, `TerminateProcess` on Windows) behind a confirmation dialog while blocking critical system PIDs (`0`, `1`, `4`, and SysPulse's own PID) at the Rust layer.
- **Frameless Tray-First Companion & Dual-Mode Window:**
  - **Compact Tray Widget (`420 × 620`, `decorations: false`):** Docks cleanly above the system tray with 4 instant tabs (**Overview · Charts · Processes · Storage**), custom draggable header, **Pin Always-on-Top**, and optional **Flyout auto-hide on focus loss**.
  - **1-Click Expanded Dashboard (`1280 × 860`):** Switch seamlessly between the compact tray flyout and the full widescreen multi-column dashboard via the header toggle, double-click, or tray menu.
  - **Procedural Rust Tray Icon:** Anti-aliased `32×32` RGBA icon rendered directly in Rust, shifting dynamically between **Emerald** (nominal), **Amber** (elevated), **Rose** (breach/alert), and **Zinc** (paused) with an embedded live CPU/RAM load bar.
  - **Global Shortcut (`Ctrl + Shift + S` / `Cmd + Shift + S`):** Summon or dismiss SysPulse instantly from anywhere across the OS.
  - **Silent OS Autostart (`--autostart`) & Single-Instance Lock:** Boots quietly into the background tray on Windows/macOS/Linux login and focuses the running instance if launched a second time.

---

## 🏗️ System Architecture & Concurrency

### Module & Data-Flow Topology

```mermaid
flowchart LR
    subgraph OS["Operating System Kernel / Hardware"]
        HW["CPU · RAM · Disks · NICs\nThermal Zones · Process Table"]
    end

    subgraph Rust["Rust Backend (Tauri v2 · Tokio)"]
        COL["Collector (telemetry.rs)\nspawn_blocking worker"]
        ENG["AlertEngine (alerts.rs)\nDuration + 3% Hysteresis"]
        ST["AppState (state.rs)\nRwLock RingBuffer (60) + Atomics"]
        CFG["Config Store (config.rs)\nAtomic JSON Persistence"]
        TR["System Tray (tray.rs)\nLive Tooltip & Context Menu"]
        CMD["IPC Commands (commands.rs)\nResult<T, AppError>"]
    end

    subgraph Webview["Native Webview (React 19 · TypeScript · Tailwind v4)"]
        HK["useTelemetry Hook\nHydration + Event Stream"]
        UI["Dashboard Components\nKPIs · AreaCharts · ProcessTable"]
    end

    HW -->|"sysinfo 0.40"| COL
    COL --> ENG
    COL --> ST
    ENG -->|"Native OS Toast"| OS
    COL --> TR
    COL ==>|"app.emit('telemetry-tick')"| HK
    HK <-->|"invoke() Commands"| CMD
    CMD <--> ST
    CMD <--> CFG
    HK --> UI
```

### Real-Time Push vs. Command Sequence

SysPulse eliminates frontend `setInterval` polling. Instead, a single Tokio background loop drives sampling on a blocking thread pool and pushes serialized snapshots to listeners:

```mermaid
sequenceDiagram
    autonumber
    participant UI as React UI (useTelemetry)
    participant IPC as Tauri IPC Bus
    participant Loop as Tokio Loop (telemetry.rs)
    participant Pool as Blocking Thread (sysinfo)

    UI->>IPC: listen("telemetry-tick") & listen("collector-state")
    UI->>IPC: invoke("get_initial_history") + invoke("get_settings")
    IPC-->>UI: InitialHistory (up to 60 points) + Settings

    loop Every 500ms / 1000ms / 2000ms (or instant Notify wakeup)
        Loop->>Pool: spawn_blocking(Collector::collect)
        Pool-->>Loop: TelemetrySnapshot (CPU, RAM, Disks, Net, Temps, Top 10 Procs)
        Loop->>Loop: AlertEngine::evaluate() + AppState::push_history()
        Loop->>IPC: Tray::update_readout() + emit("telemetry-tick", snapshot)
        IPC-->>UI: Push TelemetrySnapshot (zero polling overhead)
    end
```

### Key Engineering Decisions
1. **Strict Off-Thread Collection:** Enumerating hundreds of OS processes via `sysinfo` is synchronous. Moving `Collector` into `tauri::async_runtime::spawn_blocking` on each tick ensures both the native window event loop and Tokio's async executors remain 100% responsive.
2. **Tiered Refresh Cadence:** CPU, memory, network deltas, and processes are sampled every tick, while heavier disk volume metadata (`2s`) and WMI/IOKit/hwmon thermal probes (`3s`) are cached on sub-cadences to keep per-tick collection down to a few milliseconds.
3. **Lock-Free Hot Path:** Sampling interval (`AtomicU64`), pause state (`AtomicBool`), and close-to-tray behavior (`AtomicBool`) are read without locking; `tokio::sync::RwLock` protects the 60-item ring buffer and settings, paired with `tokio::sync::Notify` to wake the sleeping collector immediately when settings change.
4. **Hardened Security Posture:** Strict Content Security Policy (`default-src 'self'`), scoped Tauri v2 capability manifest (`src-tauri/capabilities/default.json`), input sanitization, and atomic temp-file-and-rename config writes.

---

## 🔌 IPC Protocol Reference

### Server-to-Client Events (`app.emit`)

| Event Name | Payload Type | Trigger |
| :--- | :--- | :--- |
| `telemetry-tick` | `TelemetrySnapshot` | Emitted every active sampling cycle (`500ms` / `1s` / `2s`) |
| collector-state | { paused: boolean, intervalMs: number } | Emitted when monitoring is paused/resumed or interval changes (UI or Tray) |
| window-state | { mode, alwaysOnTop, hideOnBlur, shortcut } | Emitted when switching Compact/Expanded mode or pinning Always-on-Top |
| `alert-raised` | `Alert` | Emitted when a metric breaches its threshold for `durationSecs` |
| `alert-resolved` | `Alert` | Emitted when an active alert drops below `threshold - 3%` |

### Client-to-Server Commands (`invoke`)

| Command | Parameters | Returns | Description |
| :--- | :--- | :--- | :--- |
| `get_initial_history` | — | `InitialHistory` | Returns the 60-point ring buffer, latest snapshot, capacity, and collector state |
| `kill_process` | `{ pid: u32 }` | `void` | Sends `SIGTERM` / `TerminateProcess` after verifying PID protection rules |
| get_collector_state | — | CollectorState | Reads current paused flag and intervalMs |
| get_window_state | — | WindowState | Reads active mode (compact \| expanded), lwaysOnTop, hideOnBlur, and shortcut |
| set_window_mode | { mode } | WindowState | Switches between Compact Tray Widget (420×620) and Expanded Dashboard (1280×860) |
| set_always_on_top | { alwaysOnTop: bool } | WindowState | Pins or unpins the window above all other applications |
| hide_to_tray | — | oid | Hides the frameless window into the system tray and syncs menu state |
| `set_paused` | `{ paused: bool }` | `CollectorState` | Pauses/resumes sampling and syncs System Tray menu label |
| `set_refresh_interval` | `{ intervalMs: u64 }` | `CollectorState` | Updates cadence (`500`, `1000`, `2000` ms), wakes collector, and persists config |
| `set_process_query` | `{ sortBy, filter }` | `void` | Sets backend process sort (`"cpu"` \| `"memory"`) & name/PID filter, waking collector |
| `get_settings` | — | `Settings` | Returns current alert thresholds, notification cooldown, and tray preferences |
| `update_settings` | `{ settings }` | `Settings` | Strictly validates, atomically saves, and hot-applies updated settings |
| `reset_settings` | — | `Settings` | Restores factory defaults and persists them to disk |
| `get_settings_path` | — | `string` | Resolves the absolute OS path to `settings.json` |

### Structured Error Codes (`AppError`)

Every fallible command serializes errors into `{ code: string, message: string }`:

| Code | Meaning |
| :--- | :--- |
| `PROTECTED_PROCESS` | Attempted to terminate kernel/init PID (`0`, `1`, `4`) or SysPulse itself |
| `PROCESS_NOT_FOUND` | Target PID exited before termination was issued |
| `KILL_FAILED` | OS denied termination (e.g., elevated/system-owned process) |
| `INVALID_CONFIG` | Threshold out of `(0, 100]` range or unsupported refresh interval |
| `SYSINFO` / `IO` / `JSON` / `TAURI` | Underlying subsystem error with human-readable context |

---

## 🎨 Design System & Visual Tokens

| Token / Element | Value | Purpose |
| :--- | :--- | :--- |
| **Canvas (`--color-base`)** | `#09090B` | Deep OLED-friendly zinc background synchronized with native window frame |
| **Surface (`--color-card`)** | `#121215` | Elevated telemetry panels, KPI cards, and modal surfaces |
| **Hairline (`--color-line`)** | `1px solid #27272A` | Crisp structural separation without heavy drop shadows |
| **Status: Nominal** | `#34D399` (`emerald-400`) | Healthy utilization below warning band |
| **Status: Elevated** | `#FBBF24` (`amber-400`) | Approaching configured alert threshold (`threshold - 20%`) |
| **Status: Breached** | `#FB7185` (`rose-400`) | At or above configured alert threshold |
| **Numeric Typography** | `font-mono tabular-nums` | Fixed-width glyphs ensure live counters never shift layout (`0.00` CLS) |

---

## 🚀 Getting Started

### Prerequisites

1. **Rust** (`>= 1.82`): Install via [rustup.rs](https://rustup.rs/)
2. **Node.js** (`>= 20.x`) & **npm** (`>= 10.x`): Install via [nodejs.org](https://nodejs.org/)
3. **Platform Native Dependencies:**
   - **Windows 10/11:** WebView2 Runtime (pre-installed) + Visual Studio C++ Build Tools *or* Rust GNU toolchain (`build.rs` includes an automatic COFF `.rsrc` manifest fallback for `x86_64-pc-windows-gnu`).
   - **macOS 11+:** Xcode Command Line Tools (`xcode-select --install`).
   - **Linux (Debian / Ubuntu):**
     ```bash
     sudo apt update
     sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
       libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
     ```

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/Andreyy05/SystemPulse.git
cd SystemPulse
npm install
```

### 2. Launch in Development Mode

Starts the Vite HMR server and compiles/launches the native Tauri desktop window with live reload:

```bash
npm run tauri dev
```

### 3. Build Native Production Binaries

Compiles a stripped, LTO-optimized Rust binary (`opt-level = "s"`, `lto = true`, `strip = true`) bundled with minified frontend assets:

```bash
npm run tauri build
```

| Platform | Generated Artifacts (`src-tauri/target/release/bundle/`) |
| :--- | :--- |
| **Windows** | `nsis/SysPulse_0.1.0_x64-setup.exe`, `msi/SysPulse_0.1.0_x64_en-US.msi` |
| **macOS** | `macos/SysPulse.app`, `dmg/SysPulse_0.1.0_aarch64.dmg` |
| **Linux** | `appimage/SysPulse_0.1.0_amd64.AppImage`, `deb/SysPulse_0.1.0_amd64.deb` |

---

## ⚙️ Configuration & Persistence

Preferences are validated and written atomically (`settings.json.tmp` → rename) inside the OS application config directory. Corrupt hand-edited files are automatically backed up to `settings.json.bak` before falling back to safe defaults.

- **Windows:** `%APPDATA%\dev.syspulse.desktop\settings.json`
- **macOS:** `~/Library/Application Support/dev.syspulse.desktop/settings.json`
- **Linux:** `~/.config/dev.syspulse.desktop/settings.json`

```json
{
  "cpu": {
    "enabled": true,
    "percent": 85.0,
    "durationSecs": 5
  },
  "memory": {
    "enabled": true,
    "percent": 90.0,
    "durationSecs": 5
  },
  "disk": {
    "enabled": true,
    "percent": 90.0,
    "durationSecs": 0
  },
  "notificationsEnabled": true,
  "notificationCooldownSecs": 300,
  "closeToTray": true,
  "hideOnBlur": true,
  "alwaysOnTop": false,
  "launchAtStartup": false,
  "windowMode": "compact",
  "refreshIntervalMs": 1000
}
```

---

## 📂 Project Structure

```text
SystemPulse/
├── assets/
│   └── dashboard-preview.svg        # Vector UI preview for documentation
├── src/                             # Frontend (React 19 + TypeScript + Tailwind CSS v4)
│   ├── components/
│   │   ├── AlertBanners.tsx         # Severity-coded threshold breach banners
│   │   ├── AreaChart.tsx            # Interactive 60s monotone cubic SVG area chart
│   │   ├── CompactWidget.tsx        # 4-tab frameless tray flyout (Overview/Charts/Procs/Storage)
│   │   ├── ConfirmKillDialog.tsx    # Accessible modal guard before process termination
│   │   ├── CpuBreakdown.tsx         # CPU model, clock speed, load avg & per-core bars
│   │   ├── DisksPanel.tsx           # Mounted volume capacity bars & filesystem metadata
│   │   ├── Header.tsx               # Sticky host bar, interval selector & pause toggle
│   │   ├── KpiCard.tsx              # Metric card with status dot, progress & sparkline
│   │   ├── NetworkPanel.tsx         # Per-interface live RX/TX rates & cumulative totals
│   │   ├── Panel.tsx                # Shared 1px-bordered card container & empty state
│   │   ├── ProcessTable.tsx         # Searchable/sortable Top 10 process manager
│   │   ├── SensorsPanel.tsx         # Categorized CPU/GPU/NVMe thermal sensor grid
│   │   ├── SettingsModal.tsx        # Threshold, notification cooldown & tray settings UI
│   │   ├── Sparkline.tsx            # Compact gradient SVG sparkline
│   │   └── ToastHost.tsx            # Zero-CLS fixed overlay toast notifications
│   ├── hooks/
│   │   ├── useDebounced.ts          # Input debouncing for live process filtering
│   │   └── useTelemetry.ts          # Event subscription, hydration merge & settings state
│   ├── lib/
│   │   ├── api.ts                   # Typed wrappers around Tauri invoke() and listen()
│   │   ├── chart.ts                 # Fritsch-Carlson monotone cubic spline path math
│   │   ├── format.ts                # Byte/rate/uptime formatters & semantic color tokens
│   │   └── types.ts                 # 1:1 TypeScript mirror of Rust serde structs
│   ├── App.tsx                      # Root telemetry dashboard orchestration
│   ├── index.css                    # Tailwind v4 theme tokens & tabular-nums utilities
│   └── main.tsx                     # React 19 StrictMode entry point
├── src-tauri/                       # Backend (Rust + Tauri v2)
│   ├── capabilities/
│   │   └── default.json             # Least-privilege Tauri v2 window permissions
│   ├── icons/                       # Multi-resolution .ico, .icns & PNG bundle icons
│   ├── src/
│   │   ├── alerts.rs                # Sustained-breach state machine, hysteresis & tests
│   │   ├── commands.rs              # Tauri #[command] handlers
│   │   ├── config.rs                # Settings validation, atomic persistence & tests
│   │   ├── error.rs                 # Serializable thiserror AppError ({ code, message })
│   │   ├── lib.rs                   # Tauri builder, plugins & close-to-tray window hook
│   │   ├── main.rs                  # Native binary entry point (windows_subsystem)
│   │   ├── state.rs                 # Arc<AppState> with RwLock VecDeque(60) & tests
│   │   ├── telemetry.rs             # sysinfo Collector & non-blocking Tokio polling loop
│   │   └── tray.rs                  # System tray icon, live tooltip & context menu sync
│   ├── app-icon.svg                 # Source vector application icon
│   ├── build.rs                     # Tauri build hook + GNU Windows COFF manifest builder
│   ├── Cargo.toml                   # Rust dependencies & release LTO optimization flags
│   └── tauri.conf.json              # Window geometry, dark theme, CSP & bundler config
├── index.html                       # Application HTML shell
├── package.json                     # Scripts & frontend dependencies
├── tsconfig.json                    # Strict TypeScript compiler configuration
└── vite.config.ts                   # Vite 8 + Tailwind v4 bundler setup
```

---

## 🧪 Verification & Quality Assurance

Run the full frontend and backend verification suite locally:

```bash
# 1. Strict TypeScript check + production Vite bundle
npm run build

# 2. Rust Clippy linter (zero warnings policy)
cd src-tauri
cargo clippy -- -D warnings

# 3. Unit tests (ring buffer eviction, alert hysteresis & atomic config persistence)
cargo test
```

---

## 👤 Author

**Andrej Pavliščak**
- Student at **Unicorn University**
- GitHub: [@Andreyy05](https://github.com/Andreyy05)

---

## 📄 License & Ownership

Copyright © 2026 **Andrej Pavliščak** (Unicorn University). All rights reserved.

This project is open-source for public inspection, learning, and reference. It is **not** licensed under the MIT License or any copyleft license. The author retains full and exclusive ownership of this codebase. Unauthorized commercial distribution or claiming authorship is prohibited without explicit written permission from the author.