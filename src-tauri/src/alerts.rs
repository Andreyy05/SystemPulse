//! Threshold alert engine.
//!
//! Each metric (CPU, memory, every disk) has a tracker. A breach must be
//! sustained for `duration_secs` before an alert is raised; it resolves once the
//! value drops below `threshold - HYSTERESIS` so a value hovering around the
//! limit does not flap. In-app banners always reflect the current state; native
//! OS notifications are rate-limited per alert by `notification_cooldown_secs`.

use std::{
    collections::{HashMap, HashSet},
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use crate::{
    config::{Settings, Threshold},
    telemetry::TelemetrySnapshot,
};

pub const ALERT_RAISED_EVENT: &str = "alert-raised";
pub const ALERT_RESOLVED_EVENT: &str = "alert-resolved";
const HYSTERESIS: f32 = 3.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AlertKind {
    Cpu,
    Memory,
    Disk,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Warning,
    Critical,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    /// Stable per metric: `cpu`, `memory`, `disk:<mount point>`.
    pub id: String,
    pub kind: AlertKind,
    pub severity: Severity,
    pub title: String,
    pub message: String,
    pub value: f32,
    pub threshold: f32,
    /// Unix epoch ms when the alert was raised.
    pub raised_at: u64,
}

#[derive(Debug)]
pub enum AlertTransition {
    Raised { alert: Alert, notify: bool },
    Resolved(Alert),
}

#[derive(Default)]
struct Tracker {
    breach_started: Option<Instant>,
    active: Option<Alert>,
    last_notified: Option<Instant>,
}

#[derive(Default)]
pub struct AlertEngine {
    trackers: HashMap<String, Tracker>,
}

struct Check<'a> {
    id: String,
    kind: AlertKind,
    label: &'a str,
    value: f32,
    threshold: &'a Threshold,
}

fn severity_for(value: f32, threshold: f32) -> Severity {
    // Critical when at least halfway between the threshold and 100 %, or >= 97 %.
    if value >= 97.0 || value >= threshold + (100.0 - threshold) / 2.0 {
        Severity::Critical
    } else {
        Severity::Warning
    }
}

impl AlertEngine {
    pub fn evaluate(&mut self, snap: &TelemetrySnapshot, settings: &Settings, now: Instant) -> Vec<AlertTransition> {
        let cooldown = Duration::from_secs(settings.notification_cooldown_secs);
        let mut checks = vec![
            Check { id: "cpu".into(), kind: AlertKind::Cpu, label: "CPU", value: snap.cpu.usage, threshold: &settings.cpu },
            Check {
                id: "memory".into(),
                kind: AlertKind::Memory,
                label: "Memory",
                value: snap.memory.usage_percent,
                threshold: &settings.memory,
            },
        ];
        // Read-only volumes (ISOs, recovery partitions) are always "full"; skip them.
        for disk in snap.disks.iter().filter(|d| !d.is_read_only) {
            checks.push(Check {
                id: format!("disk:{}", disk.mount_point),
                kind: AlertKind::Disk,
                label: &disk.mount_point,
                value: disk.usage_percent,
                threshold: &settings.disk,
            });
        }

        let mut out = Vec::new();
        let mut seen = HashSet::new();
        for check in checks {
            seen.insert(check.id.clone());
            self.check(check, cooldown, snap.timestamp, now, &mut out);
        }

        // Disks that disappeared (unmounted USB drive): resolve and forget.
        let gone: Vec<String> = self.trackers.keys().filter(|k| !seen.contains(*k)).cloned().collect();
        for id in gone {
            if let Some(alert) = self.trackers.remove(&id).and_then(|t| t.active) {
                out.push(AlertTransition::Resolved(alert));
            }
        }
        out
    }

    fn check(&mut self, c: Check<'_>, cooldown: Duration, ts: u64, now: Instant, out: &mut Vec<AlertTransition>) {
        let t = self.trackers.entry(c.id.clone()).or_default();
        let limit = c.threshold.percent;

        if !c.threshold.enabled {
            t.breach_started = None;
            if let Some(alert) = t.active.take() {
                out.push(AlertTransition::Resolved(alert));
            }
            return;
        }

        if c.value >= limit {
            let started = *t.breach_started.get_or_insert(now);
            if let Some(active) = t.active.as_mut() {
                active.value = c.value;
                active.severity = severity_for(c.value, limit);
                active.message = describe(&c, active.raised_at, ts);
                return;
            }
            if now.duration_since(started) >= Duration::from_secs(c.threshold.duration_secs) {
                let notify = t.last_notified.is_none_or(|last| now.duration_since(last) >= cooldown);
                if notify {
                    t.last_notified = Some(now);
                }
                let alert = Alert {
                    id: c.id.clone(),
                    kind: c.kind,
                    severity: severity_for(c.value, limit),
                    title: match c.kind {
                        AlertKind::Cpu => "High CPU usage".into(),
                        AlertKind::Memory => "High memory usage".into(),
                        AlertKind::Disk => format!("Disk {} almost full", c.label),
                    },
                    message: describe(&c, ts, ts),
                    value: c.value,
                    threshold: limit,
                    raised_at: ts,
                };
                t.active = Some(alert.clone());
                out.push(AlertTransition::Raised { alert, notify });
            }
        } else {
            t.breach_started = None;
            if t.active.is_some() && c.value < limit - HYSTERESIS {
                if let Some(alert) = t.active.take() {
                    out.push(AlertTransition::Resolved(alert));
                }
            } else if let Some(active) = t.active.as_mut() {
                active.value = c.value;
            }
        }
    }

    pub fn active_alerts(&self) -> Vec<Alert> {
        let mut alerts: Vec<Alert> = self.trackers.values().filter_map(|t| t.active.clone()).collect();
        alerts.sort_by(|a, b| a.raised_at.cmp(&b.raised_at).then(a.id.cmp(&b.id)));
        alerts
    }
}

fn describe(c: &Check<'_>, raised_at: u64, now_ts: u64) -> String {
    let what = match c.kind {
        AlertKind::Cpu => "CPU usage".to_string(),
        AlertKind::Memory => "Memory usage".to_string(),
        AlertKind::Disk => format!("{} usage", c.label),
    };
    let sustained = c.threshold.duration_secs.max((now_ts.saturating_sub(raised_at)) / 1000);
    if c.threshold.duration_secs > 0 {
        format!("{what} is {:.0}% (threshold {:.0}% for {}s+)", c.value, c.threshold.percent, sustained)
    } else {
        format!("{what} is {:.0}% (threshold {:.0}%)", c.value, c.threshold.percent)
    }
}

/// Emits alert events to the UI and shows native notifications.
pub fn dispatch(app: &AppHandle, settings: &Settings, transitions: Vec<AlertTransition>) {
    for transition in transitions {
        match transition {
            AlertTransition::Raised { alert, notify } => {
                log::info!("alert raised: {} - {}", alert.title, alert.message);
                if notify && settings.notifications_enabled {
                    if let Err(err) = app
                        .notification()
                        .builder()
                        .title(format!("SysPulse: {}", alert.title))
                        .body(alert.message.clone())
                        .show()
                    {
                        log::warn!("failed to show notification: {err}");
                    }
                }
                let _ = app.emit(ALERT_RAISED_EVENT, &alert);
            }
            AlertTransition::Resolved(alert) => {
                log::info!("alert resolved: {}", alert.title);
                let _ = app.emit(ALERT_RESOLVED_EVENT, &alert);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::telemetry::{
        CpuMetrics, DiskMetrics, MemoryMetrics, NetworkMetrics, ProcessQuery, SystemInfo,
    };

    fn sample_snapshot(cpu: f32, mem: f32, disk: f32, ts: u64) -> TelemetrySnapshot {
        TelemetrySnapshot {
            seq: 1,
            timestamp: ts,
            interval_ms: 1_000,
            collect_ms: 4.0,
            system: SystemInfo {
                hostname: "test-host".into(),
                os_name: "TestOS".into(),
                os_version: "1.0".into(),
                long_os_version: "TestOS 1.0".into(),
                kernel_version: "1.0".into(),
                arch: "x86_64".into(),
                uptime_secs: 100,
            },
            cpu: CpuMetrics {
                usage: cpu,
                peak_core: cpu,
                per_core: vec![cpu],
                brand: "Test CPU".into(),
                vendor: "Test".into(),
                frequency_mhz: 3200,
                logical_cores: 8,
                physical_cores: Some(4),
                load_average: None,
            },
            memory: MemoryMetrics {
                total: 16_000,
                used: 8_000,
                available: 8_000,
                usage_percent: mem,
                swap_total: 0,
                swap_used: 0,
                swap_percent: 0.0,
            },
            disks: vec![DiskMetrics {
                name: "System".into(),
                mount_point: "C:\\".into(),
                file_system: "NTFS".into(),
                kind: "SSD".into(),
                total: 1_000,
                used: 500,
                available: 500,
                usage_percent: disk,
                is_removable: false,
                is_read_only: false,
                is_primary: true,
            }],
            network: NetworkMetrics {
                rx_per_sec: 0.0,
                tx_per_sec: 0.0,
                total_rx: 0,
                total_tx: 0,
                interfaces: Vec::new(),
            },
            temperatures: Vec::new(),
            processes: Vec::new(),
            process_count: 0,
            process_query: ProcessQuery::default(),
            active_alerts: Vec::new(),
        }
    }

    #[test]
    fn enforces_sustained_duration_and_hysteresis() {
        let mut engine = AlertEngine::default();
        let settings = Settings::default(); // CPU >= 85% for 5s, hysteresis 3%
        let t0 = Instant::now();

        assert!(engine.evaluate(&sample_snapshot(90.0, 40.0, 40.0, 1_000), &settings, t0).is_empty());
        assert!(engine.evaluate(&sample_snapshot(90.0, 40.0, 40.0, 4_000), &settings, t0 + Duration::from_secs(3)).is_empty());

        let raised = engine.evaluate(&sample_snapshot(91.0, 40.0, 40.0, 6_000), &settings, t0 + Duration::from_secs(5));
        assert_eq!(raised.len(), 1);
        assert!(matches!(&raised[0], AlertTransition::Raised { notify: true, .. }));
        assert_eq!(engine.active_alerts().len(), 1);

        // Drops to 83.5% (below 85%, but inside 3% hysteresis band) -> still active.
        assert!(engine.evaluate(&sample_snapshot(83.5, 40.0, 40.0, 7_000), &settings, t0 + Duration::from_secs(6)).is_empty());
        assert_eq!(engine.active_alerts().len(), 1);

        // Drops below 82% -> resolved.
        let resolved = engine.evaluate(&sample_snapshot(80.0, 40.0, 40.0, 8_000), &settings, t0 + Duration::from_secs(7));
        assert!(matches!(resolved.as_slice(), [AlertTransition::Resolved(_)]));
        assert!(engine.active_alerts().is_empty());
    }

    #[test]
    fn throttles_repeat_os_notifications_within_cooldown_window() {
        let mut engine = AlertEngine::default();
        let mut settings = Settings::default();
        settings.cpu.duration_secs = 0;
        settings.notification_cooldown_secs = 300;
        let t0 = Instant::now();

        let first = engine.evaluate(&sample_snapshot(90.0, 30.0, 30.0, 1_000), &settings, t0);
        assert!(matches!(first.as_slice(), [AlertTransition::Raised { notify: true, .. }]));

        // Resolve below hysteresis
        let _ = engine.evaluate(&sample_snapshot(50.0, 30.0, 30.0, 2_000), &settings, t0 + Duration::from_secs(10));

        // Breach again 20s later (inside 300s cooldown): alert banner raises, OS toast suppressed
        let second = engine.evaluate(&sample_snapshot(92.0, 30.0, 30.0, 21_000), &settings, t0 + Duration::from_secs(20));
        assert!(matches!(second.as_slice(), [AlertTransition::Raised { notify: false, .. }]));
    }

    #[test]
    fn resolves_disk_alert_when_volume_is_unmounted() {
        let mut engine = AlertEngine::default();
        let settings = Settings::default(); // Disk >= 90% for 0s
        let t0 = Instant::now();

        let raised = engine.evaluate(&sample_snapshot(20.0, 30.0, 95.0, 1_000), &settings, t0);
        assert_eq!(raised.len(), 1);
        assert_eq!(engine.active_alerts().len(), 1);

        let mut unplugged = sample_snapshot(20.0, 30.0, 0.0, 2_000);
        unplugged.disks.clear();
        let resolved = engine.evaluate(&unplugged, &settings, t0 + Duration::from_secs(1));
        assert!(matches!(resolved.as_slice(), [AlertTransition::Resolved(_)]));
        assert!(engine.active_alerts().is_empty());
    }
}