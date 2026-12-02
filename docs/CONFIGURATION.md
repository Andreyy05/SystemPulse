# Configuration & Tuning Guide

SysPulse persists preferences as UTF-8 JSON inside the OS-standard application configuration directory:

- **Windows:** `%APPDATA%\dev.syspulse.desktop\settings.json`
- **macOS:** `~/Library/Application Support/dev.syspulse.desktop/settings.json`
- **Linux:** `~/.config/dev.syspulse.desktop/settings.json`

Writes are performed atomically (`settings.json.tmp` followed by filesystem rename). If a hand-edited file contains invalid JSON, SysPulse preserves your edits at `settings.json.bak` and boots cleanly using defaults.

---

## Field Reference

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `cpu.enabled` | `boolean` | `true` | Enables sustained CPU load alerts |
| `cpu.percent` | `number` (`1–100`) | `85.0` | CPU utilization percentage required to trigger a breach |
| `cpu.durationSecs` | `number` (`0–3600`) | `5` | Consecutive seconds CPU must remain at/above `percent` |
| `memory.enabled` | `boolean` | `true` | Enables sustained RAM alerts |
| `memory.percent` | `number` (`1–100`) | `90.0` | Physical RAM usage percentage required to trigger a breach |
| `memory.durationSecs` | `number` (`0–3600`) | `5` | Consecutive seconds RAM must remain at/above `percent` |
| `disk.enabled` | `boolean` | `true` | Enables storage capacity alerts on writable volumes |
| `disk.percent` | `number` (`1–100`) | `90.0` | Disk usage percentage required to trigger a breach |
| `disk.durationSecs` | `number` (`0–3600`) | `0` | Immediate (`0s`) or sustained duration for disk alerts |
| `notificationsEnabled` | `boolean` | `true` | Dispatches native OS notifications alongside in-app banners |
| `notificationCooldownSecs` | `number` (`0–86400`) | `300` | Minimum seconds between repeat OS notifications per metric |
| `closeToTray` | `boolean` | `true` | Window close button (`X`) hides to system tray instead of exiting |
| `hideOnBlur` | `boolean` | `true` | Automatically hides Compact Widget when clicking outside (Flyout) |
| `alwaysOnTop` | `boolean` | `false` | Keeps SysPulse floating above all windows (disables blur-hide) |
| `launchAtStartup` | `boolean` | `false` | Registers `--autostart` in OS login startup |
| `windowMode` | `"compact" \| "expanded"` | `"compact"` | Active window geometry (`420×620` flyout vs `1280×860` workstation) |
| `refreshIntervalMs` | `500 \| 1000 \| 2000` | `1000` | Background collector sampling cadence in milliseconds |

---

## Recommended Presets

### Gaming / Benchmark Overlay
Keep the compact widget pinned over games or benchmarks with fast `500 ms` updates and conservative alert thresholds:
- `refreshIntervalMs`: `500`
- `alwaysOnTop`: `true`
- `cpu.percent`: `95`, `cpu.durationSecs`: `15`

### Silent Workstation Sentinel
Start invisibly with Windows, sample at `2000 ms` for near-zero background CPU (`< 0.1%`), and notify only on sustained resource exhaustion:
- `launchAtStartup`: `true`
- `hideOnBlur`: `true`
- `refreshIntervalMs`: `2000`
- `notificationCooldownSecs`: `600`