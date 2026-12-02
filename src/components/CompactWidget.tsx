import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChartArea,
  Clock,
  Cpu,
  Gauge,
  HardDrive,
  Keyboard,
  Layers,
  LayoutGrid,
  MemoryStick,
  Network,
  Thermometer,
} from "lucide-react";
import { AlertBanners } from "./AlertBanners";
import { Sparkline } from "./Sparkline";
import { AreaChart, type Series } from "./AreaChart";
import { CpuBreakdown } from "./CpuBreakdown";
import { DisksPanel } from "./DisksPanel";
import { SensorsPanel } from "./SensorsPanel";
import { NetworkPanel } from "./NetworkPanel";
import { ProcessTable } from "./ProcessTable";
import { Panel } from "./Panel";
import type { ToastKind } from "./ToastHost";
import {
  REFRESH_INTERVALS,
  type Alert,
  type CollectorState,
  type DiskMetrics,
  type TelemetrySnapshot,
  type WindowState,
} from "../lib/types";
import {
  cx,
  formatBytes,
  formatMhz,
  formatRate,
  formatUptime,
  STATUS_STYLES,
  type Status,
} from "../lib/format";

export type WidgetTab = "overview" | "charts" | "processes" | "storage";

interface MiniKpiProps {
  label: string;
  icon: ReactNode;
  value: string;
  unit?: string;
  sub: ReactNode;
  status: Status;
  spark: number[];
  sparkMax?: number;
  sparkColor?: string;
  slots: number;
  progress?: number;
  onClick?: () => void;
}

function MiniKpi({
  label,
  icon,
  value,
  unit,
  sub,
  status,
  spark,
  sparkMax,
  sparkColor,
  slots,
  progress,
  onClick,
}: MiniKpiProps) {
  const s = STATUS_STYLES[status];
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-col rounded-xl border border-line bg-card p-3 text-left transition-colors hover:border-zinc-700"
    >
      <div className="flex w-full items-center gap-1.5 text-[11px] text-zinc-400">
        <span className="text-zinc-500 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
        <span className="truncate font-medium">{label}</span>
        <span className={cx("ml-auto h-1.5 w-1.5 shrink-0 rounded-full", s.dot)} />
      </div>
      <div className="mt-2 flex items-baseline gap-0.5">
        <span className={cx("metric text-xl leading-none font-semibold tracking-tight", s.text)}>
          {value}
        </span>
        {unit && <span className="metric text-xs text-zinc-500">{unit}</span>}
      </div>
      <div className="mt-1 w-full truncate text-[10.5px] text-zinc-500">{sub}</div>
      {progress !== undefined && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-800/80">
          <div
            className={cx("h-full rounded-full transition-[width] duration-500", s.bg)}
            style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }}
          />
        </div>
      )}
      <div className="-mx-0.5 mt-2 w-full">
        <Sparkline values={spark} slots={slots} max={sparkMax} color={sparkColor ?? s.stroke} height={28} />
      </div>
    </button>
  );
}

interface Props {
  latest: TelemetrySnapshot | null;
  capacity: number;
  collector: CollectorState;
  windowState: WindowState;
  visibleAlerts: Alert[];
  primaryDisk: DiskMetrics | null;
  cpuStatus: Status;
  memStatus: Status;
  diskStatus: Status;
  cpuThreshold: number;
  memThreshold: number;
  diskThreshold: number;
  seriesData: {
    timestamps: number[];
    cpu: number[];
    memory: number[];
    swap: number[];
    disk: number[];
    netCombined: number[];
  };
  cpuChartSeries: Series[];
  memChartSeries: Series[];
  onInterval: (ms: number) => void;
  onDismissAlert: (a: Alert) => void;
  onNotify: (kind: ToastKind, message: string) => void;
}

const TABS: Array<{ id: WidgetTab; label: string; icon: ReactNode }> = [
  { id: "overview", label: "Overview", icon: <LayoutGrid className="h-3.5 w-3.5" /> },
  { id: "charts", label: "Charts", icon: <ChartArea className="h-3.5 w-3.5" /> },
  { id: "processes", label: "Processes", icon: <Layers className="h-3.5 w-3.5" /> },
  { id: "storage", label: "Storage", icon: <HardDrive className="h-3.5 w-3.5" /> },
];

export function CompactWidget({
  latest,
  capacity,
  collector,
  windowState,
  visibleAlerts,
  primaryDisk,
  cpuStatus,
  memStatus,
  diskStatus,
  cpuThreshold,
  memThreshold,
  diskThreshold,
  seriesData,
  cpuChartSeries,
  memChartSeries,
  onInterval,
  onDismissAlert,
  onNotify,
}: Props) {
  const [tab, setTab] = useState<WidgetTab>("overview");
  const windowSeconds = Math.round((capacity * collector.intervalMs) / 1000);
  const topSensor = latest?.temperatures[0] ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Segmented Tab Strip */}
      <div className="border-b border-line bg-base/80 px-3 py-2">
        <div className="grid grid-cols-4 gap-1 rounded-lg border border-line bg-card p-0.5" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cx(
                "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-medium transition-colors",
                tab === t.id
                  ? "bg-zinc-800 text-zinc-100 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-300",
              )}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <AlertBanners alerts={visibleAlerts} onDismiss={onDismissAlert} />

        {tab === "overview" && (
          <>
            {/* Host + Uptime + Sampling Cadence Strip */}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[11px]">
              <div className="flex min-w-0 items-center gap-2 text-zinc-400">
                <span className="truncate">
                  {latest ? `${latest.system.osName} ${latest.system.osVersion}` : "System"}
                </span>
                {latest && (
                  <span className="metric inline-flex items-center gap-1 text-zinc-500">
                    <Clock className="h-3 w-3" />
                    {formatUptime(latest.system.uptimeSecs)}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 rounded-md border border-line bg-base p-0.5">
                {REFRESH_INTERVALS.map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => onInterval(ms)}
                    className={cx(
                      "metric rounded px-1.5 py-0.5 text-[10px] transition-colors",
                      collector.intervalMs === ms
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-500 hover:text-zinc-300",
                    )}
                  >
                    {ms < 1000 ? `${ms}ms` : `${ms / 1000}s`}
                  </button>
                ))}
              </div>
            </div>

            {/* 2x2 Compact KPI Cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <MiniKpi
                label="CPU"
                icon={<Cpu />}
                value={(latest?.cpu.usage ?? 0).toFixed(1)}
                unit="%"
                status={cpuStatus}
                progress={latest?.cpu.usage ?? 0}
                spark={seriesData.cpu}
                sparkMax={100}
                slots={capacity}
                onClick={() => setTab("charts")}
                sub={
                  latest
                    ? `${latest.cpu.physicalCores ?? latest.cpu.logicalCores}C · ${formatMhz(latest.cpu.frequencyMhz)}`
                    : "—"
                }
              />

              <MiniKpi
                label="Memory"
                icon={<MemoryStick />}
                value={(latest?.memory.usagePercent ?? 0).toFixed(1)}
                unit="%"
                status={memStatus}
                progress={latest?.memory.usagePercent ?? 0}
                spark={seriesData.memory}
                sparkMax={100}
                slots={capacity}
                onClick={() => setTab("charts")}
                sub={
                  latest
                    ? `${formatBytes(latest.memory.used)} / ${formatBytes(latest.memory.total)}`
                    : "—"
                }
              />

              <MiniKpi
                label={primaryDisk ? `Disk (${primaryDisk.mountPoint})` : "Disk"}
                icon={<HardDrive />}
                value={(primaryDisk?.usagePercent ?? 0).toFixed(1)}
                unit="%"
                status={diskStatus}
                progress={primaryDisk?.usagePercent ?? 0}
                spark={seriesData.disk}
                sparkMax={100}
                slots={capacity}
                onClick={() => setTab("storage")}
                sub={
                  primaryDisk
                    ? `${formatBytes(primaryDisk.available)} free`
                    : "No volume"
                }
              />

              <MiniKpi
                label="Network"
                icon={<Network />}
                value={formatRate(latest?.network.rxPerSec ?? 0)}
                status="ok"
                sparkColor="#22D3EE"
                spark={seriesData.netCombined}
                slots={capacity}
                onClick={() => setTab("storage")}
                sub={
                  <span className="metric inline-flex items-center gap-2">
                    <span className="inline-flex items-center gap-0.5 text-emerald-400">
                      <ArrowDown className="h-2.5 w-2.5" />
                      {formatRate(latest?.network.rxPerSec ?? 0)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-cyan-400">
                      <ArrowUp className="h-2.5 w-2.5" />
                      {formatRate(latest?.network.txPerSec ?? 0)}
                    </span>
                  </span>
                }
              />
            </div>

            {/* Top Resource Consumers Quick Card */}
            <div className="rounded-xl border border-line bg-card">
              <div className="flex items-center justify-between border-b border-line px-3 py-2">
                <span className="text-[11.5px] font-medium text-zinc-300">Top Active Processes</span>
                <button
                  type="button"
                  onClick={() => setTab("processes")}
                  className="text-[11px] text-emerald-400 hover:text-emerald-300"
                >
                  Manage ({latest?.processCount ?? 0}) →
                </button>
              </div>
              <ul className="divide-y divide-line/60 text-xs">
                {(latest?.processes.slice(0, 4) ?? []).map((p) => (
                  <li key={p.pid} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="truncate font-medium text-zinc-200" title={p.name}>
                      {p.name}
                    </span>
                    <span className="metric ml-auto shrink-0 text-[11px] text-zinc-400">
                      {p.cpuUsage.toFixed(1)}%
                    </span>
                    <span className="metric w-16 shrink-0 text-right text-[11px] text-zinc-500">
                      {formatBytes(p.memoryBytes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {tab === "charts" && (
          <>
            <Panel
              title="CPU Load"
              icon={<Gauge />}
              actions={<span className="metric text-[10.5px] text-zinc-500">{windowSeconds}s</span>}
            >
              <AreaChart
                series={cpuChartSeries}
                timestamps={seriesData.timestamps}
                slots={capacity}
                max={100}
                height={132}
                threshold={cpuThreshold}
              />
              {latest && <CpuBreakdown cpu={latest.cpu} threshold={cpuThreshold} compact />}
            </Panel>

            <Panel
              title="Memory & Swap"
              icon={<MemoryStick />}
              actions={<span className="metric text-[10.5px] text-zinc-500">{windowSeconds}s</span>}
            >
              <AreaChart
                series={memChartSeries}
                timestamps={seriesData.timestamps}
                slots={capacity}
                max={100}
                height={132}
                threshold={memThreshold}
              />
              {latest && (
                <div className="metric mt-2.5 grid grid-cols-2 gap-2 border-t border-line pt-2.5 text-[10.5px]">
                  <div className="rounded border border-line/80 bg-base/70 px-2 py-1">
                    <span className="text-zinc-600">Used: </span>
                    <span className="text-zinc-200">{formatBytes(latest.memory.used)}</span>
                  </div>
                  <div className="rounded border border-line/80 bg-base/70 px-2 py-1">
                    <span className="text-zinc-600">Free: </span>
                    <span className="text-zinc-200">{formatBytes(latest.memory.available)}</span>
                  </div>
                </div>
              )}
            </Panel>
          </>
        )}

        {tab === "processes" && (
          <ProcessTable
            processes={latest?.processes ?? []}
            totalCount={latest?.processCount ?? 0}
            cpuThreshold={cpuThreshold}
            compact
            onNotify={onNotify}
          />
        )}

        {tab === "storage" && (
          <>
            <DisksPanel disks={latest?.disks ?? []} threshold={diskThreshold} />
            <SensorsPanel sensors={latest?.temperatures ?? []} />
            <NetworkPanel
              network={
                latest?.network ?? {
                  rxPerSec: 0,
                  txPerSec: 0,
                  totalRx: 0,
                  totalTx: 0,
                  interfaces: [],
                }
              }
            />
          </>
        )}
      </div>

      {/* Compact Footer Strip */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line bg-base/90 px-3 text-[10.5px] text-zinc-500">
        <div className="flex items-center gap-2">
          {topSensor ? (
            <span className="metric inline-flex items-center gap-1 text-zinc-400">
              <Thermometer className="h-3 w-3 text-emerald-400" />
              {topSensor.celsius.toFixed(0)}°C
            </span>
          ) : (
            <span className="truncate">{latest?.cpu.brand || "Tray Resident"}</span>
          )}
        </div>
        <span className="metric inline-flex items-center gap-1 text-zinc-500">
          <Keyboard className="h-3 w-3" />
          {windowState.shortcut}
        </span>
      </footer>
    </div>
  );
}