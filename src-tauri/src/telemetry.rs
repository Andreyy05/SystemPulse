//! Telemetry engine: data types, the `sysinfo`-backed collector and the async
//! polling loop that feeds the ring buffer, alert engine, tray and frontend.
//!
//! Threading model: the loop runs on Tauri's tokio runtime. Each tick moves the
//! `Collector` into `spawn_blocking` (sysinfo calls are synchronous and process
//! enumeration can take tens of ms), so neither the UI thread nor the async
//! executor is ever blocked.

use std::{
    collections::HashSet,
    sync::{atomic::Ordering, Arc},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sysinfo::{
    Components, CpuRefreshKind, Disks, MemoryRefreshKind, Networks, Pid, ProcessRefreshKind,
    ProcessesToUpdate, RefreshKind, System, MINIMUM_CPU_UPDATE_INTERVAL,
};
use tauri::{AppHandle, Emitter};

use crate::{
    alerts::{self, Alert, AlertEngine},
    state::AppState,
    tray,
};

pub const TELEMETRY_EVENT: &str = "telemetry-tick";
pub const TOP_PROCESS_COUNT: usize = 10;
const DISK_REFRESH_EVERY: Duration = Duration::from_secs(2);
const SENSOR_REFRESH_EVERY: Duration = Duration::from_secs(3);

/// Pseudo / virtual filesystems that never represent user storage.
const IGNORED_FILESYSTEMS: &[&str] = &[
    "squashfs", "tmpfs", "devtmpfs", "overlay", "proc", "sysfs", "ramfs", "efivarfs", "autofs",
    "devfs", "nullfs", "fuse.snapfuse", "cgroup", "cgroup2", "tracefs", "debugfs",
];

// ---------------------------------------------------------------------------
// Wire types (mirrored in src/lib/types.ts)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetrySnapshot {
    pub seq: u64,
    /// Unix epoch milliseconds.
    pub timestamp: u64,
    pub interval_ms: u64,
    /// Time the collector spent gathering this sample.
    pub collect_ms: f32,
    pub system: SystemInfo,
    pub cpu: CpuMetrics,
    pub memory: MemoryMetrics,
    pub disks: Vec<DiskMetrics>,
    pub network: NetworkMetrics,
    pub temperatures: Vec<TemperatureSensor>,
    pub processes: Vec<ProcessInfo>,
    pub process_count: usize,
    pub process_query: ProcessQuery,
    pub active_alerts: Vec<Alert>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub hostname: String,
    pub os_name: String,
    pub os_version: String,
    pub long_os_version: String,
    pub kernel_version: String,
    pub arch: String,
    pub uptime_secs: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuMetrics {
    pub usage: f32,
    pub peak_core: f32,
    pub per_core: Vec<f32>,
    pub brand: String,
    pub vendor: String,
    pub frequency_mhz: u64,
    pub logical_cores: usize,
    pub physical_cores: Option<usize>,
    /// `None` on platforms without a load average (Windows).
    pub load_average: Option<LoadAverage>,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadAverage {
    pub one: f64,
    pub five: f64,
    pub fifteen: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryMetrics {
    pub total: u64,
    pub used: u64,
    pub available: u64,
    pub usage_percent: f32,
    pub swap_total: u64,
    pub swap_used: u64,
    pub swap_percent: f32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskMetrics {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub kind: String,
    pub total: u64,
    pub used: u64,
    pub available: u64,
    pub usage_percent: f32,
    pub is_removable: bool,
    pub is_read_only: bool,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkMetrics {
    pub rx_per_sec: f64,
    pub tx_per_sec: f64,
    pub total_rx: u64,
    pub total_tx: u64,
    pub interfaces: Vec<NetworkInterface>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterface {
    pub name: String,
    pub mac: String,
    pub rx_per_sec: f64,
    pub tx_per_sec: f64,
    pub total_rx: u64,
    pub total_tx: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SensorKind {
    Cpu,
    Gpu,
    Storage,
    Other,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TemperatureSensor {
    pub label: String,
    pub kind: SensorKind,
    pub celsius: f32,
    pub max: Option<f32>,
    pub critical: Option<f32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    /// Normalised to 0-100 % of the whole machine (not per core).
    pub cpu_usage: f32,
    pub memory_bytes: u64,
    pub status: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProcessSort {
    #[default]
    Cpu,
    Memory,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessQuery {
    pub sort_by: ProcessSort,
    /// Case-insensitive name substring or exact PID; applied before the top-N cut.
    pub filter: String,
}

/// Compact sample stored in the 60-entry ring buffer.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub timestamp: u64,
    pub cpu: f32,
    pub memory: f32,
    pub swap: f32,
    pub primary_disk: f32,
    pub rx_per_sec: f64,
    pub tx_per_sec: f64,
}

impl From<&TelemetrySnapshot> for HistoryPoint {
    fn from(s: &TelemetrySnapshot) -> Self {
        Self {
            timestamp: s.timestamp,
            cpu: s.cpu.usage,
            memory: s.memory.usage_percent,
            swap: s.memory.swap_percent,
            primary_disk: s.disks.iter().find(|d| d.is_primary).map_or(0.0, |d| d.usage_percent),
            rx_per_sec: s.network.rx_per_sec,
            tx_per_sec: s.network.tx_per_sec,
        }
    }
}

// ---------------------------------------------------------------------------
// Collector
// ---------------------------------------------------------------------------

struct StaticInfo {
    hostname: String,
    os_name: String,
    os_version: String,
    long_os_version: String,
    kernel_version: String,
    brand: String,
    vendor: String,
    physical_cores: Option<usize>,
}

pub struct Collector {
    sys: System,
    disks: Option<Disks>,
    networks: Option<Networks>,
    components: Option<Components>,
    info: StaticInfo,
    seq: u64,
    last_net_refresh: Instant,
    next_disk_refresh: Instant,
    next_sensor_refresh: Instant,
    cached_disks: Vec<DiskMetrics>,
    cached_temps: Vec<TemperatureSensor>,
    primary_mount: Option<String>,
}

fn unknown(r: Result<String, sysinfo::Error>) -> String {
    r.ok().filter(|s| !s.trim().is_empty()).unwrap_or_else(|| "Unknown".into())
}

fn percent(part: u64, total: u64) -> f32 {
    if total == 0 { 0.0 } else { ((part as f64 / total as f64) * 100.0) as f32 }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn process_refresh_kind() -> ProcessRefreshKind {
    ProcessRefreshKind::nothing().with_cpu().with_memory()
}

impl Collector {
    /// Creates the collector and primes CPU counters (usage is a delta, so two
    /// samples separated by `MINIMUM_CPU_UPDATE_INTERVAL` are required).
    /// Blocking - call from `spawn_blocking`.
    pub fn new() -> anyhow::Result<Self> {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        )?;
        sys.refresh_processes_specifics(ProcessesToUpdate::All, true, process_refresh_kind());

        let disks = Disks::new_with_refreshed_list()
            .map_err(|e| log::warn!("disk metrics unavailable: {e}"))
            .ok();
        let networks = Networks::new_with_refreshed_list()
            .map_err(|e| log::warn!("network metrics unavailable: {e}"))
            .ok();
        let components = Components::new_with_refreshed_list()
            .map_err(|e| log::info!("temperature sensors unavailable: {e}"))
            .ok();

        let first_cpu = sys.cpus().first();
        let info = StaticInfo {
            hostname: unknown(System::host_name()),
            os_name: unknown(System::name()),
            os_version: unknown(System::os_version()),
            long_os_version: unknown(System::long_os_version()),
            kernel_version: unknown(System::kernel_version()),
            brand: first_cpu.map(|c| c.brand().trim().to_string()).unwrap_or_default(),
            vendor: first_cpu.map(|c| c.vendor_id().trim().to_string()).unwrap_or_default(),
            physical_cores: System::physical_core_count().ok(),
        };

        let primary_mount = if cfg!(windows) {
            std::env::var("SystemDrive").ok().map(|d| format!("{}\\", d.trim_end_matches('\\')))
        } else {
            Some("/".to_string())
        };

        std::thread::sleep(MINIMUM_CPU_UPDATE_INTERVAL.max(Duration::from_millis(250)));
        sys.refresh_cpu_all();
        sys.refresh_processes_specifics(ProcessesToUpdate::All, true, process_refresh_kind());

        let now = Instant::now();
        Ok(Self {
            sys,
            disks,
            networks,
            components,
            info,
            seq: 0,
            last_net_refresh: now,
            next_disk_refresh: now,
            next_sensor_refresh: now,
            cached_disks: Vec::new(),
            cached_temps: Vec::new(),
            primary_mount,
        })
    }

    /// Collects one full sample. Blocking.
    pub fn collect(&mut self, query: &ProcessQuery, interval_ms: u64) -> TelemetrySnapshot {
        let started = Instant::now();
        self.seq += 1;

        self.sys.refresh_cpu_all();
        self.sys.refresh_memory();
        self.sys.refresh_processes_specifics(ProcessesToUpdate::All, true, process_refresh_kind());

        let now = Instant::now();
        if now >= self.next_disk_refresh {
            self.cached_disks = self.collect_disks();
            self.next_disk_refresh = now + DISK_REFRESH_EVERY;
        }
        if now >= self.next_sensor_refresh {
            self.cached_temps = self.collect_temperatures();
            self.next_sensor_refresh = now + SENSOR_REFRESH_EVERY;
        }

        let cpu = self.collect_cpu();
        let memory = self.collect_memory();
        let network = self.collect_network();
        let (processes, process_count) = self.collect_processes(query, cpu.logical_cores);

        TelemetrySnapshot {
            seq: self.seq,
            timestamp: now_ms(),
            interval_ms,
            collect_ms: started.elapsed().as_secs_f32() * 1000.0,
            system: SystemInfo {
                hostname: self.info.hostname.clone(),
                os_name: self.info.os_name.clone(),
                os_version: self.info.os_version.clone(),
                long_os_version: self.info.long_os_version.clone(),
                kernel_version: self.info.kernel_version.clone(),
                arch: std::env::consts::ARCH.to_string(),
                uptime_secs: System::uptime().unwrap_or(0),
            },
            cpu,
            memory,
            disks: self.cached_disks.clone(),
            network,
            temperatures: self.cached_temps.clone(),
            processes,
            process_count,
            process_query: query.clone(),
            active_alerts: Vec::new(),
        }
    }

    fn collect_cpu(&self) -> CpuMetrics {
        let cpus = self.sys.cpus();
        let frequency_mhz = if cpus.is_empty() {
            0
        } else {
            cpus.iter().map(|c| c.frequency()).sum::<u64>() / cpus.len() as u64
        };
        let load_average = System::load_average()
            .ok()
            .filter(|l| l.one > 0.0 || l.five > 0.0 || l.fifteen > 0.0)
            .map(|l| LoadAverage { one: l.one, five: l.five, fifteen: l.fifteen });

        let per_core: Vec<f32> = cpus.iter().map(|c| c.usage().clamp(0.0, 100.0)).collect();
        let peak_core = per_core.iter().copied().fold(0.0_f32, f32::max);
        CpuMetrics {
            usage: self.sys.global_cpu_usage().clamp(0.0, 100.0),
            peak_core,
            per_core,
            brand: self.info.brand.clone(),
            vendor: self.info.vendor.clone(),
            frequency_mhz,
            logical_cores: cpus.len(),
            physical_cores: self.info.physical_cores,
            load_average,
        }
    }

    fn collect_memory(&self) -> MemoryMetrics {
        let total = self.sys.total_memory();
        let available = self.sys.available_memory();
        // `total - available` matches what Task Manager / Activity Monitor report.
        let used = total.saturating_sub(available);
        let swap_total = self.sys.total_swap();
        let swap_used = self.sys.used_swap();
        MemoryMetrics {
            total,
            used,
            available,
            usage_percent: percent(used, total),
            swap_total,
            swap_used,
            swap_percent: percent(swap_used, swap_total),
        }
    }

    fn collect_disks(&mut self) -> Vec<DiskMetrics> {
        let Some(disks) = self.disks.as_mut() else { return Vec::new() };
        disks.refresh(true);

        let mut seen = HashSet::new();
        let mut out: Vec<DiskMetrics> = disks
            .iter()
            .filter_map(|disk| {
                let mount_point = disk.mount_point().to_string_lossy().to_string();
                let file_system = disk.file_system().to_string_lossy().to_string();
                let total = disk.total_space();
                if total == 0
                    || IGNORED_FILESYSTEMS.contains(&file_system.to_lowercase().as_str())
                    || mount_point.starts_with("/System/Volumes/")
                    || mount_point.starts_with("/snap/")
                    || !seen.insert(mount_point.clone())
                {
                    return None;
                }
                let available = disk.available_space().min(total);
                let used = total - available;
                let raw_name = disk.name().to_string_lossy().trim().to_string();
                Some(DiskMetrics {
                    name: if raw_name.is_empty() { mount_point.clone() } else { raw_name },
                    mount_point,
                    file_system,
                    kind: disk.kind().to_string(),
                    total,
                    used,
                    available,
                    usage_percent: percent(used, total),
                    is_removable: disk.is_removable(),
                    is_read_only: disk.is_read_only(),
                    is_primary: false,
                })
            })
            .collect();

        let primary_idx = self
            .primary_mount
            .as_deref()
            .and_then(|m| out.iter().position(|d| d.mount_point.eq_ignore_ascii_case(m)))
            .or_else(|| {
                out.iter().enumerate().max_by_key(|(_, d)| d.total).map(|(i, _)| i)
            });
        if let Some(i) = primary_idx {
            out[i].is_primary = true;
        }
        // Primary first, then by mount point for a stable UI order.
        out.sort_by(|a, b| b.is_primary.cmp(&a.is_primary).then(a.mount_point.cmp(&b.mount_point)));
        out
    }

    fn collect_network(&mut self) -> NetworkMetrics {
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_net_refresh).as_secs_f64().max(0.001);
        self.last_net_refresh = now;

        let Some(networks) = self.networks.as_mut() else {
            return NetworkMetrics { rx_per_sec: 0.0, tx_per_sec: 0.0, total_rx: 0, total_tx: 0, interfaces: Vec::new() };
        };
        networks.refresh(true);

        let mut interfaces: Vec<NetworkInterface> = networks
            .iter()
            .filter_map(|(name, data)| {
                let name = name.to_string_lossy().to_string();
                let lower = name.to_lowercase();
                let is_loopback = lower == "lo" || lower.starts_with("lo0") || lower.contains("loopback");
                let total_rx = data.total_received();
                let total_tx = data.total_transmitted();
                if is_loopback || total_rx + total_tx == 0 {
                    return None;
                }
                Some(NetworkInterface {
                    name,
                    mac: data.mac_address().to_string(),
                    // `received()` / `transmitted()` are deltas since the previous refresh.
                    rx_per_sec: data.received() as f64 / elapsed,
                    tx_per_sec: data.transmitted() as f64 / elapsed,
                    total_rx,
                    total_tx,
                })
            })
            .collect();

        interfaces.sort_by(|a, b| {
            (b.rx_per_sec + b.tx_per_sec)
                .total_cmp(&(a.rx_per_sec + a.tx_per_sec))
                .then((b.total_rx + b.total_tx).cmp(&(a.total_rx + a.total_tx)))
        });

        NetworkMetrics {
            rx_per_sec: interfaces.iter().map(|i| i.rx_per_sec).sum(),
            tx_per_sec: interfaces.iter().map(|i| i.tx_per_sec).sum(),
            total_rx: interfaces.iter().map(|i| i.total_rx).sum(),
            total_tx: interfaces.iter().map(|i| i.total_tx).sum(),
            interfaces,
        }
    }

    fn collect_temperatures(&mut self) -> Vec<TemperatureSensor> {
        let Some(components) = self.components.as_mut() else { return Vec::new() };
        components.refresh(true);

        let mut sensors: Vec<TemperatureSensor> = components
            .iter()
            .filter_map(|c| {
                // Missing / bogus readings are common (VMs, Windows without admin).
                let celsius = c.temperature().filter(|t| t.is_finite() && *t > 0.0 && *t < 150.0)?;
                let label = c.label().trim().to_string();
                Some(TemperatureSensor {
                    kind: classify_sensor(&label),
                    label,
                    celsius,
                    max: c.max().filter(|t| t.is_finite() && *t > 0.0),
                    critical: c.critical().filter(|t| t.is_finite() && *t > 0.0),
                })
            })
            .collect();
        sensors.sort_by(|a, b| {
            sensor_rank(a.kind).cmp(&sensor_rank(b.kind)).then(a.label.cmp(&b.label))
        });
        sensors
    }

    fn collect_processes(&self, query: &ProcessQuery, logical_cores: usize) -> (Vec<ProcessInfo>, usize) {
        let cores = logical_cores.max(1) as f32;
        let filter = query.filter.trim().to_lowercase();
        let filter_pid = filter.parse::<u32>().ok();
        let processes = self.sys.processes();

        let mut list: Vec<ProcessInfo> = processes
            .iter()
            // PID 0 is the idle task on Windows ("System Idle Process") - it would
            // always top the CPU list.
            .filter(|(pid, _)| pid.as_u32() != 0)
            .filter_map(|(pid, p)| {
                let name = p.name().to_string_lossy().to_string();
                if !filter.is_empty()
                    && filter_pid != Some(pid.as_u32())
                    && !name.to_lowercase().contains(&filter)
                {
                    return None;
                }
                Some(ProcessInfo {
                    pid: pid.as_u32(),
                    name,
                    cpu_usage: (p.cpu_usage() / cores).clamp(0.0, 100.0),
                    memory_bytes: p.memory(),
                    status: p.status().to_string(),
                })
            })
            .collect();

        match query.sort_by {
            ProcessSort::Cpu => list.sort_by(|a, b| {
                b.cpu_usage.total_cmp(&a.cpu_usage).then(b.memory_bytes.cmp(&a.memory_bytes))
            }),
            ProcessSort::Memory => list.sort_by(|a, b| {
                b.memory_bytes.cmp(&a.memory_bytes).then(b.cpu_usage.total_cmp(&a.cpu_usage))
            }),
        }
        list.truncate(TOP_PROCESS_COUNT);
        (list, processes.len())
    }
}

fn classify_sensor(label: &str) -> SensorKind {
    let l = label.to_lowercase();
    if ["gpu", "nvidia", "amdgpu", "radeon", "geforce"].iter().any(|k| l.contains(k)) {
        SensorKind::Gpu
    } else if ["nvme", "ssd", "drive", "disk", "sata", "composite"].iter().any(|k| l.contains(k)) {
        SensorKind::Storage
    } else if ["cpu", "core", "package", "tctl", "tdie", "k10temp", "coretemp", "soc", "pmu tdie"]
        .iter()
        .any(|k| l.contains(k))
    {
        SensorKind::Cpu
    } else {
        SensorKind::Other
    }
}

fn sensor_rank(kind: SensorKind) -> u8 {
    match kind {
        SensorKind::Cpu => 0,
        SensorKind::Gpu => 1,
        SensorKind::Storage => 2,
        SensorKind::Other => 3,
    }
}

/// Terminates a process. Blocking. Caller is responsible for protection checks.
pub fn terminate_process(pid: u32) -> Result<(), crate::error::AppError> {
    use crate::error::AppError;
    let target = Pid::from_u32(pid);
    let mut sys = System::new()?;
    sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[target]), true, ProcessRefreshKind::nothing());
    let process = sys.process(target).ok_or(AppError::ProcessNotFound(pid))?;
    // Graceful SIGTERM where supported (Unix); Windows has no TERM, fall back to kill.
    let killed = match process.kill_with(sysinfo::Signal::Term) {
        Some(true) => true,
        _ => process.kill(),
    };
    if killed { Ok(()) } else { Err(AppError::KillFailed(pid)) }
}

// ---------------------------------------------------------------------------
// Polling loop
// ---------------------------------------------------------------------------

async fn build_collector() -> Collector {
    loop {
        match tauri::async_runtime::spawn_blocking(Collector::new).await {
            Ok(Ok(collector)) => return collector,
            Ok(Err(err)) => log::error!("failed to initialise collector: {err:#}"),
            Err(err) => log::error!("collector init task panicked: {err}"),
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

/// Spawns the background telemetry task on Tauri's tokio runtime.
pub fn spawn_collector(app: AppHandle, state: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        let mut collector = Some(build_collector().await);
        let mut engine = AlertEngine::default();

        loop {
            let tick_started = tokio::time::Instant::now();
            let interval_ms = state.interval_ms.load(Ordering::Relaxed);

            if !state.paused.load(Ordering::Relaxed) {
                let query = state.process_query();
                let Some(mut c) = collector.take() else {
                    collector = Some(build_collector().await);
                    continue;
                };
                let joined = tauri::async_runtime::spawn_blocking(move || {
                    let snapshot = c.collect(&query, interval_ms);
                    (c, snapshot)
                })
                .await;

                match joined {
                    Ok((c, mut snapshot)) => {
                        collector = Some(c);

                        let settings = state.settings.read().await.clone();
                        let transitions = engine.evaluate(&snapshot, &settings, Instant::now());
                        snapshot.active_alerts = engine.active_alerts();
                        alerts::dispatch(&app, &settings, transitions);

                        state.push_history(HistoryPoint::from(&snapshot)).await;
                        tray::update_readout(&app, &snapshot, &settings);
                        if let Err(err) = app.emit(TELEMETRY_EVENT, &snapshot) {
                            log::warn!("failed to emit telemetry: {err}");
                        }
                        *state.latest.write().await = Some(snapshot);
                    }
                    Err(err) => {
                        // The collector panicked inside spawn_blocking; rebuild it next tick.
                        log::error!("telemetry collection panicked: {err}");
                    }
                }
            }

            let deadline = tick_started + Duration::from_millis(interval_ms);
            tokio::select! {
                _ = tokio::time::sleep_until(deadline) => {}
                _ = state.wake.notified() => {}
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_hardware_sensor_labels_accurately() {
        assert_eq!(classify_sensor("CPU Package"), SensorKind::Cpu);
        assert_eq!(classify_sensor("k10temp Tctl"), SensorKind::Cpu);
        assert_eq!(classify_sensor("NVIDIA GeForce RTX 4070"), SensorKind::Gpu);
        assert_eq!(classify_sensor("amdgpu edge"), SensorKind::Gpu);
        assert_eq!(classify_sensor("NVMe Composite"), SensorKind::Storage);
        assert_eq!(classify_sensor("ACPI Thermal Zone"), SensorKind::Other);
    }

    #[test]
    fn handles_zero_denominator_in_percent() {
        assert_eq!(percent(0, 0), 0.0);
        assert_eq!(percent(512, 1024), 50.0);
    }
}