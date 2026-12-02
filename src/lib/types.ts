// Wire types mirrored 1:1 from src-tauri/src/{telemetry,alerts,config,state}.rs
// (serde `rename_all = "camelCase"`). Keep both sides in sync.

export type WindowMode = "compact" | "expanded";

export interface WindowState {
  mode: WindowMode;
  alwaysOnTop: boolean;
  hideOnBlur: boolean;
  shortcut: string;
}

export interface TelemetrySnapshot {
  seq: number;
  /** Unix epoch milliseconds */
  timestamp: number;
  intervalMs: number;
  collectMs: number;
  system: SystemInfo;
  cpu: CpuMetrics;
  memory: MemoryMetrics;
  disks: DiskMetrics[];
  network: NetworkMetrics;
  temperatures: TemperatureSensor[];
  processes: ProcessInfo[];
  processCount: number;
  processQuery: ProcessQuery;
  activeAlerts: Alert[];
}

export interface SystemInfo {
  hostname: string;
  osName: string;
  osVersion: string;
  longOsVersion: string;
  kernelVersion: string;
  arch: string;
  uptimeSecs: number;
}

export interface LoadAverage {
  one: number;
  five: number;
  fifteen: number;
}

export interface CpuMetrics {
  usage: number;
  peakCore: number;
  perCore: number[];
  brand: string;
  vendor: string;
  frequencyMhz: number;
  logicalCores: number;
  physicalCores: number | null;
  loadAverage: LoadAverage | null;
}

export interface MemoryMetrics {
  total: number;
  used: number;
  available: number;
  usagePercent: number;
  swapTotal: number;
  swapUsed: number;
  swapPercent: number;
}

export interface DiskMetrics {
  name: string;
  mountPoint: string;
  fileSystem: string;
  kind: string;
  total: number;
  used: number;
  available: number;
  usagePercent: number;
  isRemovable: boolean;
  isReadOnly: boolean;
  isPrimary: boolean;
}

export interface NetworkInterface {
  name: string;
  mac: string;
  rxPerSec: number;
  txPerSec: number;
  totalRx: number;
  totalTx: number;
}

export interface NetworkMetrics {
  rxPerSec: number;
  txPerSec: number;
  totalRx: number;
  totalTx: number;
  interfaces: NetworkInterface[];
}

export type SensorKind = "cpu" | "gpu" | "storage" | "other";

export interface TemperatureSensor {
  label: string;
  kind: SensorKind;
  celsius: number;
  max: number | null;
  critical: number | null;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  /** 0-100 % of the whole machine */
  cpuUsage: number;
  memoryBytes: number;
  status: string;
}

export type ProcessSort = "cpu" | "memory";

export interface ProcessQuery {
  sortBy: ProcessSort;
  filter: string;
}

export interface HistoryPoint {
  timestamp: number;
  cpu: number;
  memory: number;
  swap: number;
  primaryDisk: number;
  rxPerSec: number;
  txPerSec: number;
}

export type AlertKind = "cpu" | "memory" | "disk";
export type Severity = "warning" | "critical";

export interface Alert {
  id: string;
  kind: AlertKind;
  severity: Severity;
  title: string;
  message: string;
  value: number;
  threshold: number;
  raisedAt: number;
}

export interface CollectorState {
  paused: boolean;
  intervalMs: number;
}

export interface InitialHistory {
  history: HistoryPoint[];
  latest: TelemetrySnapshot | null;
  capacity: number;
  collector: CollectorState;
  window: WindowState;
}

export interface Threshold {
  enabled: boolean;
  percent: number;
  durationSecs: number;
}

export interface Settings {
  cpu: Threshold;
  memory: Threshold;
  disk: Threshold;
  notificationsEnabled: boolean;
  notificationCooldownSecs: number;
  closeToTray: boolean;
  hideOnBlur: boolean;
  alwaysOnTop: boolean;
  launchAtStartup: boolean;
  windowMode: WindowMode;
  refreshIntervalMs: number;
}

/** Serialized form of the Rust `AppError`. */
export interface AppError {
  code: string;
  message: string;
}

export const REFRESH_INTERVALS = [500, 1000, 2000] as const;
export type RefreshInterval = (typeof REFRESH_INTERVALS)[number];