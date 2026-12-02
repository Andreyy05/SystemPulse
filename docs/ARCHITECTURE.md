# SysPulse Architecture & Engineering Notes

This document details the internal design decisions behind **SysPulse Desktop (`v0.2.0`)**.

---

## 1. Threading & Non-Blocking Telemetry Loop

Hardware and process inspection via `sysinfo` is inherently synchronous—enumerating 300+ Windows/Unix processes, querying PDH/procfs counters, and reading disk volume metadata can take `2–12 ms` per sample.

To guarantee zero frame drops on the native OS window thread and zero starvation on Tokio's async reactor:

1. A single coordinator task (`telemetry::spawn_collector`) runs on `tauri::async_runtime`.
2. On every tick (`500 ms` / `1000 ms` / `2000 ms`), ownership of `Collector` is moved into `tauri::async_runtime::spawn_blocking`, executed on Tokio's dedicated blocking thread pool, and returned alongside the freshly built `TelemetrySnapshot`.
3. Expensive, slow-changing subsystems are sampled on tiered sub-cadences inside `Collector`:
   - **Every tick:** Global & per-core CPU deltas, peak core load, RAM/Swap, network RX/TX byte deltas, and filtered Top 10 processes.
   - **Every 2 seconds:** Mounted disk volumes (filtered of virtual/pseudo filesystems).
   - **Every 3 seconds:** Hardware thermal probes (`CPU`, `GPU`, `NVMe`, `Other`).

---

## 2. Lock-Free Hot Flags & Ring Buffer Synchronization

`AppState` (`src-tauri/src/state.rs`) separates synchronization primitives by access pattern:

- **Atomics (`Ordering::Relaxed`):** `interval_ms`, `paused`, `close_to_tray`, `hide_on_blur`, `always_on_top`, `is_expanded`, and `last_shown_ms`. Window focus/close callbacks read these synchronously on the main thread without ever awaiting a lock.
- **`tokio::sync::RwLock`:** Protects `VecDeque<HistoryPoint>` (capacity `60`), `latest: Option<TelemetrySnapshot>`, and `settings: Settings`.
- **`tokio::sync::Notify` (`wake`):** Changing the refresh interval, resuming from pause, or modifying the process filter immediately wakes the sleeping collector loop via `tokio::select!`.

---

## 3. Procedural SDF System Tray Icon (`tray_icon.rs`)

Instead of shipping static pre-rendered tray bitmaps, SysPulse synthesizes a `32×32` RGBA icon directly in Rust using signed-distance-field (SDF) anti-aliasing:

1. **Rounded Squircle Badge:** Evaluated per pixel via `rounded_rect_sdf` with `1px` analytical edge feathering (`#0F0F12` fill, `#2E2E34` border, shifting to `#9F1239` under active alerts).
2. **Soft-Glow ECG Waveform:** Distance-to-segment evaluation across a 7-point pulse polyline with a `3.2px` ambient halo and `1.65px` core stroke in the active `TrayTone`:
   - `Nominal` → `#34D399` (Emerald)
   - `Elevated` → `#FBBF24` (Amber)
   - `Critical` → `#FB7185` (Rose)
   - `Paused` → `#A1A1AA` (Zinc)
3. **Embedded Load Bar:** A `20px` bottom gauge quantized into 11 buckets (`0..=10`) proportional to `max(CPU%, RAM%)`. Icon updates are memoized by `(TrayTone, bucket)` so `Shell_NotifyIconW` / `NSStatusItem` is only called when visual state changes.

---

## 4. Sustained Alert Engine & Hysteresis (`alerts.rs`)

Metrics hovering around a threshold (e.g. `84.8% ↔ 85.2%`) cause notification storms in naive monitors. `AlertEngine` prevents flapping via two mechanisms:

- **Sustained Breach Timer:** A metric must remain `>= threshold.percent` continuously for `threshold.duration_secs` before transitioning to `Raised`.
- **3% Hysteresis Band:** Once active, an alert only transitions to `Resolved` after dropping below `threshold.percent - 3.0%`.
- **Per-Metric Cooldown:** Native OS notifications are rate-limited by `notification_cooldown_secs` while in-app banners always reflect live active breaches. Unmounted removable drives automatically resolve and purge stale trackers.

---

## 5. Windows GNU Toolchain Manifest Fallback (`build.rs`)

Rust's bundled `rust-mingw` (`x86_64-pc-windows-gnu`) ships a stub `windres.exe` that outputs an empty 140-byte `libresource.a` archive when full MSYS2/MinGW is absent. Without a `RT_MANIFEST` resource requesting `Microsoft.Windows.Common-Controls` `6.0.0.0`, Windows binds `comctl32.dll` v5.82 and aborts at startup (`0xc0000139` `STATUS_ENTRYPOINT_NOT_FOUND` on `TaskDialogIndirect`).

`src-tauri/build.rs` detects stub `libresource.a` (`<= 140 B`) and emits a self-contained `x86_64` COFF `.rsrc` object (`syspulse_manifest.o`) with `IMAGE_REL_AMD64_ADDR32NB` relocation, ensuring standalone binaries and `cargo test` targets link and run out of the box on both MSVC and GNU toolchains.