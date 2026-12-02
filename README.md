# ⚡ SysPulse

<div align="center">

<img src="src-tauri/app-icon.svg" alt="SysPulse Logo" width="84" height="84" />

![Rust](https://img.shields.io/badge/Rust-1.82+-000000?style=for-the-badge&logo=rust&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2.x-24C8DB?style=for-the-badge&logo=tauri&logoColor=black)
![React](https://img.shields.io/badge/React-19.x-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-4.x-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Binary Size](https://img.shields.io/badge/Binary_Size-~4.2_MB-10B981?style=for-the-badge)
![University](https://img.shields.io/badge/Unicorn_University-Student_Project-1B365D?style=for-the-badge)

**A minimalist, Linear & Raycast-inspired native Rust system monitor that lives quietly in your system tray—delivering instant hardware telemetry, smooth 60-second charts, process management, and smart threshold alerts in a ~4.2 MB binary.**

[Overview](#-overview) • [Key Features](#-key-features) • [Shortcuts & Gestures](#%EF%B8%8F-keyboard-shortcuts--gestures) • [Architecture](#%EF%B8%8F-architecture--security) • [Installation](#-installation--setup) • [Configuration](#%EF%B8%8F-configuration) • [Project Structure](#-project-structure) • [Author](#-author)

</div>

---

## 🌟 Overview

**SysPulse** is a native, tray-resident hardware companion built from the ground up in **Rust** and **Tauri v2**. Rather than monopolizing screen real estate with a bulky desktop window or consuming hundreds of megabytes in a bundled Chromium runtime, SysPulse runs silently in the background notification area and snaps open above your taskbar in a fraction of a second via **`Ctrl + Shift + S`** or a single click on its live tray icon.

When you need deeper inspection, a single click (or double-clicking the frameless header) expands the compact `420 × 620` tray flyout into a full `1280 × 860` widescreen telemetry workstation—without dropping a single sample from its 60-second ring buffer.

<p align="center">
  <img src="assets/widget-preview.png" alt="SysPulse Live Compact Tray Widget on Windows 11" width="390" />
</p>

<details>
<summary align="center"><b>🖥️ View Expanded Widescreen Dashboard Mode (1280 × 860)</b></summary>
<br />
<p align="center">
  <img src="assets/dashboard-preview.svg" alt="SysPulse Expanded Widescreen Dashboard" width="100%" />
</p>
</details>

---

## ✨ Key Features

### 🪟 Dual-Mode Frameless Window & Tray Flyout
- **Compact Tray Widget (`420 × 620 px`, `decorations: false`):** Automatically docks to the bottom-right corner of the monitor's usable `work_area` (directly above the Windows taskbar or below the macOS menu bar) with four instant tabs:
  - **`Overview`** — 2×2 KPI grid with live monotone sparklines, OS/uptime/cadence bar, and grouped Top Active Processes.
  - **`Charts`** — Interactive 60-second CPU & Memory/Swap area charts with average/peak readouts and per-core utilization bars.
  - **`Processes`** — System-wide live process search, subprocess grouping (`msedgewebview2.exe ×6`), sorting, and guarded termination.
  - **`Storage`** — Visual capacity bars per mounted volume, CPU/GPU/NVMe temperature probes, and active network interfaces.
- **1-Click Expanded Workstation (`1280 × 860 px`):** Seamlessly morphs into a multi-column widescreen dashboard displaying all panels simultaneously.
- **Flyout Auto-Hide & Pin Always-on-Top:** Dismisses automatically when clicking outside the compact widget (Windows Flyout behavior), or stays floating above games and IDEs when pinned via the header **Pin (`📌`)** toggle.

### 🎨 Procedural Rust System Tray Icon
SysPulse synthesizes an anti-aliased `32 × 32` RGBA icon directly in Rust (`src-tauri/src/tray_icon.rs`) using signed-distance-field (SDF) math—complete with a glowing ECG waveform and a 20px live load gauge along the bottom edge:

| State | Color | Trigger Condition |
| :--- | :--- | :--- |
| **🟢 Nominal** | `#34D399` (`emerald-400`) | All hardware metrics operating comfortably below warning bands |
| **🟡 Elevated** | `#FBBF24` (`amber-400`) | CPU or RAM approaching within `20%` of its configured alert threshold |
| **🔴 Critical** | `#FB7185` (`rose-400`) | Active sustained alert or metric at/above configured threshold |
| **⚪ Paused** | `#A1A1AA` (`zinc-400`) | Background telemetry sampling paused from UI or tray menu |

### 🦀 Non-Blocking Rust Telemetry Core
- **Zero UI-Thread Blocking:** Hardware & process snapshots (`sysinfo 0.40`) execute inside `tauri::async_runtime::spawn_blocking` on Tokio's worker pool, keeping both the OS window loop and async reactor 100% responsive (`~2–5 ms` per tick).
- **Complete Hardware Coverage:**
  - **CPU:** Total usage %, **peak single-core %**, per-core utilization array, processor brand/vendor, clock frequency (`MHz` / `GHz`), physical/logical core count, and Unix load averages (`1m / 5m / 15m`).
  - **Memory:** Physical RAM (`used`, `available`, `total`, `%`) + virtual Swap allocation.
  - **Storage:** Writable & read-only volumes filtered of virtual filesystems (`tmpfs`, `proc`, `squashfs`, `/snap/*`), with media kind (`SSD` / `HDD`), filesystem type, and primary system drive detection.
  - **Network:** Active NICs sorted by live throughput with exact `RX` / `TX` bytes/sec deltas, cumulative session totals, and MAC addresses.
  - **Thermal Sensors:** Categorized `CPU`, `GPU`, `NVMe`, and `SYS` temperature probes with graceful fallback on restricted OS/VM thermal zones.
- **60-Sample Ring Buffer:** `VecDeque<HistoryPoint>` hydrates all sparklines and Fritsch–Carlson monotone cubic area charts immediately when opening the widget—zero blank warm-up delay.

### 🔔 Sustained Threshold Alerts & OS Integration
- **Anti-Flap Hysteresis Engine:** Breaches (e.g. `CPU ≥ 85% for 5s`, `RAM ≥ 90% for 5s`, `Disk ≥ 90%`) must persist for `durationSecs` before firing and only resolve after dropping **`3.0%` below the limit**.
- **Native Desktop Notifications + Clickable Bell:** Dispatches native OS toasts (`tauri-plugin-notification`) with per-metric cooldowns alongside in-app severity banners; clicking the header **`🔔` badge** restores any dismissed active alerts.
- **Silent OS Autostart (`--autostart`) & Single-Instance Lock:** Starts quietly in the system tray on Windows/macOS/Linux login and focuses the running instance whenever launched again.

---

## ⌨️ Keyboard Shortcuts & Gestures

| Shortcut / Gesture | Scope | Action |
| :--- | :--- | :--- |
| **`Ctrl + Shift + S`** (`Cmd + Shift + S`) | **Global (System-Wide)** | Summon or hide the SysPulse widget from anywhere |
| **Left-Click Tray Icon** | System Tray | Toggle widget visibility & focus above taskbar |
| **Right-Click Tray Icon** | System Tray | Quick menu: Live `CPU \| RAM`, Open/Hide, Expand, Snap to Tray, Pause, Quit |
| **`1` / `2` / `3` / `4`** | Compact Widget | Jump between **Overview**, **Charts**, **Processes**, and **Storage** tabs |
| **`Ctrl + M`** (`Cmd + M`) | In-App | Switch between **Compact Tray Widget** and **Expanded Dashboard** |
| **Double-Click Titlebar** | In-App | Toggle between **Compact** and **Expanded** window modes |
| **`Space`** | In-App | Pause or resume real-time telemetry sampling |
| **`,`** | In-App | Open **Tray, Alerts & Preferences** modal |
| **`Esc`** | Modal / Dialog | Close active settings or process-termination dialog |

---

## 🛠️ Architecture & Security

```mermaid
flowchart TD
    subgraph System["OS Kernel & Desktop Shell"]
        HW["Hardware Counters & Process Table\n(PDH / WMI / procfs / IOKit)"]
        SH["Global Shortcut (Ctrl+Shift+S)\nSingle-Instance Lock · OS Autostart"]
        NT["System Tray & Native Toasts"]
    end

    subgraph Rust["Rust Core (Tauri v2 · Tokio)"]
        COL["Collector (telemetry.rs)\nspawn_blocking + Tiered Cache"]
        ENG["AlertEngine (alerts.rs)\nSustained Timer + 3% Hysteresis"]
        ST["AppState (state.rs)\nRwLock VecDeque(60) + Atomics"]
        TI["Procedural Icon (tray_icon.rs)\n32x32 SDF RGBA Renderer"]
        TR["Window & Tray Manager (tray.rs)\nWork-Area Docking · Dual Geometry"]
        CMD["Typed IPC Commands (commands.rs)\nResult<T, AppError>"]
    end

    subgraph UI["Frameless Native Webview (React 19 · TypeScript · Tailwind v4)"]
        HK["useTelemetry + useKeyboardShortcuts\nZero-Drop Stream Merge"]
        CW["CompactWidget (420x620)\nOverview · Charts · Procs · Storage"]
        ED["Expanded Dashboard (1280x860)\nFull Multi-Column Workstation"]
    end

    HW -->|"sysinfo 0.40"| COL
    SH --> TR
    COL --> ENG
    COL --> ST
    COL --> TI --> TR --> NT
    ENG --> NT
    COL ==>|"emit('telemetry-tick')"| HK
    HK <-->|"invoke()"| CMD
    CMD <--> ST
    HK --> CW
    HK --> ED
```

For deep-dive engineering notes and the full wire specification, see:
- 📘 **[Architecture & Concurrency Guide (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** — `spawn_blocking` design, SDF icon math, hysteresis state machine, and the Windows GNU COFF `.rsrc` manifest builder.
- 🔌 **[IPC Protocol Specification (docs/IPC.md)](docs/IPC.md)** — Complete table of events, commands, payloads, and structured AppError codes.
- ⚙️ **[Configuration & Presets (docs/CONFIGURATION.md)](docs/CONFIGURATION.md)** — Field-by-field settings.json guide and tuning presets.
- 📦 **[Build & LTO Packaging (docs/BUILDING.md)](docs/BUILDING.md)** — Cross-platform installer targets and ~4.2 MB binary optimization.

---

## 📦 Installation & Setup

### Prerequisites
- **Rust** `>= 1.82` ([rustup.rs](https://rustup.rs/))
- **Node.js** `>= 20.x` & **npm** `>= 10.x` ([nodejs.org](https://nodejs.org/))
- **Platform Webview & Build Tools:**
  - **Windows 10/11:** WebView2 Runtime (built into Windows) + MSVC Build Tools *or* Rust GNU toolchain (supported out of the box via `src-tauri/build.rs`).
  - **macOS 11+:** Xcode Command Line Tools (`xcode-select --install`).
  - **Linux (Debian/Ubuntu):** `libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev`.

### 1. Clone & Install
```bash
git clone https://github.com/Andreyy05/SystemPulse.git
cd SystemPulse
npm install
```

### 2. Development Mode
Starts Vite with HMR and launches the frameless Tauri widget with live Rust/React reload:
```bash
npm run tauri dev
```

### 3. Build Standalone Production Binary / Installers
```bash
# Standalone ~4.2 MB release executable (src-tauri/target/release/syspulse.exe)
npx tauri build --no-bundle

# Full platform installers (.exe / .msi / .dmg / .AppImage / .deb)
npm run tauri build
```

### 4. Automated Verification Suite
```bash
# TypeScript strict typecheck + Vite production bundle
npm run build

# Rust Clippy lints (zero-warnings policy) + 11 unit tests
cd src-tauri
cargo clippy -- -D warnings
cargo test
```

---

## ⚙️ Configuration

Preferences are validated and persisted atomically (`settings.json.tmp` → rename) inside your OS application config directory:

- **Windows:** `%APPDATA%\dev.syspulse.desktop\settings.json`
- **macOS:** `~/Library/Application Support/dev.syspulse.desktop/settings.json`
- **Linux:** `~/.config/dev.syspulse.desktop/settings.json`

```json
{
  "cpu": { "enabled": true, "percent": 85.0, "durationSecs": 5 },
  "memory": { "enabled": true, "percent": 90.0, "durationSecs": 5 },
  "disk": { "enabled": true, "percent": 90.0, "durationSecs": 0 },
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
│   ├── widget-preview.png           # Live Windows 11 Compact Tray Widget screenshot
│   └── dashboard-preview.svg        # Expanded widescreen dashboard vector preview
├── docs/
│   ├── ARCHITECTURE.md              # Threading, SDF tray icon & hysteresis internals
│   ├── BUILDING.md                  # Cross-platform compilation & LTO sizing guide
│   ├── CONFIGURATION.md             # settings.json reference & tuning presets
│   └── IPC.md                       # Events, commands & AppError wire contract
├── src/                             # React 19 + TypeScript + Tailwind CSS v4
│   ├── components/
│   │   ├── AlertBanners.tsx         # Dismissible warning/critical breach banners
│   │   ├── AreaChart.tsx            # Interactive 60s monotone cubic SVG chart
│   │   ├── CompactWidget.tsx        # 4-tab frameless tray flyout orchestrator
│   │   ├── ConfirmKillDialog.tsx    # Modal safety guard for process termination
│   │   ├── CpuBreakdown.tsx         # CPU model, clock, peak core & per-core grid
│   │   ├── DisksPanel.tsx           # Mounted volume bars & filesystem metadata
│   │   ├── ExpandedDashboard.tsx    # 1280x860 widescreen workstation view
│   │   ├── Header.tsx               # Custom draggable titlebar, pin & mode controls
│   │   ├── HostStatusStrip.tsx      # Compact OS, uptime & sampling cadence bar
│   │   ├── KpiCard.tsx              # Expanded-mode KPI card with sparkline
│   │   ├── MiniKpi.tsx              # Memoized compact 2x2 KPI tile
│   │   ├── NetworkPanel.tsx         # Active NIC throughput & cumulative totals
│   │   ├── Panel.tsx                # Shared 1px hairline card container
│   │   ├── ProcessTable.tsx         # Searchable, groupable Top 10 process manager
│   │   ├── SensorsPanel.tsx         # Categorized CPU/GPU/NVMe thermal probes
│   │   ├── SettingsModal.tsx        # Tray, autostart, thresholds & shortcuts modal
│   │   ├── Sparkline.tsx            # Gradient monotone cubic SVG sparkline
│   │   ├── ToastHost.tsx            # Fixed overlay action feedback toasts
│   │   ├── TopProcessesMini.tsx     # Grouped top-consumers summary card
│   │   └── WidgetFooter.tsx         # Thermal badge, tray dock button & hotkey hint
│   ├── hooks/
│   │   ├── useDebounced.ts          # Debounced input state hook
│   │   ├── useKeyboardShortcuts.ts  # In-app tab, pause, mode & settings hotkeys
│   │   └── useTelemetry.ts          # Event stream subscription & ring-buffer merge
│   ├── lib/
│   │   ├── api.ts                   # Typed Tauri invoke() & listen() client
│   │   ├── chart.ts                 # Monotone cubic spline math & series stats
│   │   ├── format.ts                # Tabular unit formatters & status palette
│   │   └── types.ts                 # Shared Rust <-> TypeScript wire interfaces
│   ├── App.tsx                      # Dual-mode (Compact <-> Expanded) root shell
│   ├── index.css                    # Design tokens (#09090B / #121215 / #27272A)
│   └── main.tsx                     # React StrictMode bootstrap
├── CHANGELOG.md                     # Release history (v0.1.0 -> v0.2.0)
├── CONTRIBUTING.md                  # Local dev & quality-gate workflow
└── src-tauri/                       # Rust + Tauri v2 Core
    ├── capabilities/default.json    # Least-privilege window, shortcut & tray ACLs
    ├── icons/                       # Multi-platform .ico, .icns & PNG icons
    ├── src/
    │   ├── alerts.rs                # Sustained breach state machine + unit tests
    │   ├── commands.rs              # Typed #[tauri::command] handlers
    │   ├── config.rs                # Settings validation, atomic save + unit tests
    │   ├── error.rs                 # Serializable AppError + wire format tests
    │   ├── lib.rs                   # Plugins, Ctrl+Shift+S, autostart & blur-hide
    │   ├── main.rs                  # Native Windows/Unix entry point
    │   ├── state.rs                 # Arc<AppState>, RwLock VecDeque(60) + tests
    │   ├── telemetry.rs             # sysinfo Collector, peak core & polling loop
    │   ├── tray.rs                  # Tray menu, left-click toggle & work-area dock
    │   └── tray_icon.rs             # Procedural 32x32 SDF RGBA icon + unit tests
    ├── build.rs                     # Tauri build + GNU Windows COFF .rsrc fallback
    ├── Cargo.toml                   # Crate manifest & LTO release profile
    └── tauri.conf.json              # Frameless 420x620 default window & CSP config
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