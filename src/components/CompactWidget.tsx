import { useMemo, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChartArea,
  Cpu,
  Gauge,
  HardDrive,
  Layers,
  LayoutGrid,
  MemoryStick,
  Network,
} from "lucide-react";
import { AlertBanners } from "./AlertBanners";
import { MiniKpi } from "./MiniKpi";
import { HostStatusStrip } from "./HostStatusStrip";
import { TopProcessesMini } from "./TopProcessesMini";
import { WidgetFooter } from "./WidgetFooter";
import { AreaChart, type Series } from "./AreaChart";
import { CpuBreakdown } from "./CpuBreakdown";
import { DisksPanel } from "./DisksPanel";
import { SensorsPanel } from "./SensorsPanel";
import { NetworkPanel } from "./NetworkPanel";
import { ProcessTable } from "./ProcessTable";
import { Panel } from "./Panel";
import type { ToastKind } from "./ToastHost";
import { seriesStats } from "../lib/chart";
import type {
  Alert,
  CollectorState,
  DiskMetrics,
  TelemetrySnapshot,
  WindowState,
} from "../lib/types";
import { cx, formatBytes, formatMhz, formatRate, type Status } from "../lib/format";

export type WidgetTab = "overview" | "charts" | "processes" | "storage";
export const WIDGET_TAB_IDS: WidgetTab[] = ["overview", "charts", "processes", "storage"];

const TABS: Array<{ id: WidgetTab; label: string; icon: ReactNode }> = [
  { id: "overview", label: "Overview", icon: <LayoutGrid className="h-3.5 w-3.5" /> },
  { id: "charts", label: "Charts", icon: <ChartArea className="h-3.5 w-3.5" /> },
  { id: "processes", label: "Processes", icon: <Layers className="h-3.5 w-3.5" /> },
  { id: "storage", label: "Storage", icon: <HardDrive className="h-3.5 w-3.5" /> },
];

interface Props {
  tab: WidgetTab;
  onTabChange: (tab: WidgetTab) => void;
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

export function CompactWidget({
  tab,
  onTabChange,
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
  const windowSeconds = Math.round((capacity * collector.intervalMs) / 1000);
  const topSensor = latest?.temperatures[0] ?? null;
  const cpuStats = useMemo(() => seriesStats(seriesData.cpu), [seriesData.cpu]);
  const memStats = useMemo(() => seriesStats(seriesData.memory), [seriesData.memory]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line bg-base/80 px-3 py-2">
        <div className="grid grid-cols-4 gap-1 rounded-lg border border-line bg-card p-0.5" role="tablist">
          {TABS.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              title={`${t.label} (Press ${idx + 1})`}
              aria-selected={tab === t.id}
              onClick={() => onTabChange(t.id)}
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

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <AlertBanners alerts={visibleAlerts} onDismiss={onDismissAlert} />

        {tab === "overview" && (
          <>
            <HostStatusStrip
              system={latest?.system ?? null}
              intervalMs={collector.intervalMs}
              onInterval={onInterval}
            />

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
                onClick={() => onTabChange("charts")}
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
                onClick={() => onTabChange("charts")}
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
                onClick={() => onTabChange("storage")}
                sub={primaryDisk ? `${formatBytes(primaryDisk.available)} free` : "No volume"}
              />

              <MiniKpi
                label="Network"
                icon={<Network />}
                value={formatRate(latest?.network.rxPerSec ?? 0)}
                status="ok"
                sparkColor="#22D3EE"
                spark={seriesData.netCombined}
                slots={capacity}
                onClick={() => onTabChange("storage")}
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

            <TopProcessesMini
              processes={latest?.processes ?? []}
              totalCount={latest?.processCount ?? 0}
              onOpenProcesses={() => onTabChange("processes")}
            />
          </>
        )}

        {tab === "charts" && (
          <>
            <Panel
              title="CPU Load"
              icon={<Gauge />}
              actions={
                <span className="metric text-[10.5px] text-zinc-500">
                  avg {cpuStats.avg.toFixed(0)}% · peak {cpuStats.peak.toFixed(0)}% · {windowSeconds}s
                </span>
              }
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
              actions={
                <span className="metric text-[10.5px] text-zinc-500">
                  peak {memStats.peak.toFixed(0)}% · {windowSeconds}s
                </span>
              }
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

      <WidgetFooter
        topSensor={topSensor}
        cpuBrand={latest?.cpu.brand ?? ""}
        shortcut={windowState.shortcut}
      />
    </div>
  );
}