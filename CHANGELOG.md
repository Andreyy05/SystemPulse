# Changelog

All notable changes to **SysPulse** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-02

### Added
- **Tray-First Frameless Widget (`420 × 620`):** Custom draggable header, bottom-right `work_area` taskbar docking, and 4 instant tabs (`Overview`, `Charts`, `Processes`, `Storage`).
- **Dual-Mode Window Switching:** 1-click header button, titlebar double-click, `Ctrl+M` hotkey, and tray menu item to switch between the Compact Tray Widget and the `1280 × 860` Expanded Workstation.
- **Procedural 32×32 SDF Tray Icon (`tray_icon.rs`):** Real-time anti-aliased RGBA icon rendered in Rust with Nominal (Emerald), Elevated (Amber), Critical (Rose), and Paused (Zinc) states plus an embedded load gauge.
- **System Integrations:** Global toggle shortcut (`Ctrl+Shift+S` / `Cmd+Shift+S`), silent OS login autostart (`--autostart`), Single-Instance Lock, Flyout auto-hide on focus loss, Pin Always-on-Top, and Snap-to-Tray-Corner action.
- **Telemetry & UX Upgrades:** Peak single-core CPU tracking (`peakCore`), 60s chart min/avg/peak readouts, subprocess grouping (`×N`) in `ProcessTable` and `TopProcessesMini`, clickable alert bell to restore dismissed banners, and in-app hotkeys (`1–4`, `Space`, `,`, `Ctrl+M`).

## [0.1.0] - 2026-12-01

### Added
- Initial release of **SysPulse Desktop** (`Rust` + `Tauri v2` + `React 19` + `TypeScript` + `Tailwind CSS v4`).
- Non-blocking `sysinfo` collector on Tokio `spawn_blocking` with 60-sample `VecDeque` ring buffer.
- Sustained threshold alert engine with `3%` hysteresis and native OS notifications.
- Searchable/sortable Top 10 process manager with protected-PID guards and confirmation dialog.