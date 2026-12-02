import { memo } from "react";
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  Network,
} from "lucide-react";
import { AlertBanners } from "./AlertBanners";
import { KpiCard } from "./KpiCard";
import { Panel } from "./Panel";
import { AreaChart, type Series } from "./AreaChart";
import { CpuBreakdown } from "./CpuBreakdown";
import { DisksPanel } from "./DisksPanel";
import { SensorsPanel } from "./SensorsPanel";
import { NetworkPanel } from "./NetworkPanel";
import { ProcessTable } from "./ProcessTable";
import type { ToastKind } from "./ToastHost";
import type { Alert, DiskMetrics, Settings, TelemetrySnapshot } from "../lib/types";
import { formatBytes, formatMhz, formatRate, type Status } from "../lib/format";

interface Props {
  latest: TelemetrySnapshot | null;
  capacity: number;
  windowSeconds: number;
  settings: Settings | null;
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
  onDismissAlert: (a: Alert) => void;
  onNotify: (kind: ToastKind, message: string) => void;
}

export const ExpandedDashboard = memo(function ExpandedDashboard({
  latest,
  capacity,
  windowSeconds,
  settings,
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
  onDismissAlert,
  onNotify,
}: Props) {
  return (
    <main className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col gap-4 overflow-y-auto p-5">
      <AlertBanners alerts={visibleAlerts} onDismiss={onDismissAlert} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="CPU Usage"
          icon={<Cpu />}
          value={(latest?.cpu.usage ?? 0).toFixed(1)}
          unit="%"
          status={cpuStatus}
          progress={latest?.cpu.usage ?? 0}
          spark={seriesData.cpu}
          sparkMax={100}
          slots={capacity}
          detail={
            latest
              ? `${latest.cpu.physicalCores ?? latest.cpu.logicalCores} cores · ${formatMhz(latest.cpu.frequencyMhz)} · peak ${latest.cpu.peakCore.toFixed(0)}%`
              : "—"
          }
          footer={latest?.cpu.brand || "Processor"}
        />

        <KpiCard
          label="Memory"
          icon={<MemoryStick />}
          value={(latest?.memory.usagePercent ?? 0).toFixed(1)}
          unit="%"
          status={memStatus}
          progress={latest?.memory.usagePercent ?? 0}
          spark={seriesData.memory}
          sparkMax={100}
          slots={capacity}
          detail={
            latest
              ? `${formatBytes(latest.memory.used)} / ${formatBytes(latest.memory.total)}`
              : "—"
          }
          footer={
            latest
              ? latest.memory.swapTotal > 0
                ? `Swap ${formatBytes(latest.memory.swapUsed)} / ${formatBytes(latest.memory.swapTotal)} (${latest.memory.swapPercent.toFixed(0)}%)`
                : `${formatBytes(latest.memory.available)} available`
              : "—"
          }
        />

        <KpiCard
          label={primaryDisk ? `Primary Disk (${primaryDisk.mountPoint})` : "Primary Disk"}
          icon={<HardDrive />}
          value={(primaryDisk?.usagePercent ?? 0).toFixed(1)}
          unit="%"
          status={diskStatus}
          progress={primaryDisk?.usagePercent ?? 0}
          spark={seriesData.disk}
          sparkMax={100}
          slots={capacity}
          detail={
            primaryDisk
              ? `${formatBytes(primaryDisk.used)} / ${formatBytes(primaryDisk.total)}`
              : "No disk detected"
          }
          footer={
            primaryDisk
              ? `${formatBytes(primaryDisk.available)} free · ${primaryDisk.fileSystem} (${primaryDisk.kind})`
              : "—"
          }
        />

        <KpiCard
          label="Network Throughput"
          icon={<Network />}
          value={formatRate(latest?.network.rxPerSec ?? 0)}
          status="ok"
          sparkColor="#22D3EE"
          spark={seriesData.netCombined}
          slots={capacity}
          detail={
            <span className="metric inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <ArrowDown className="h-3 w-3" />
                {formatRate(latest?.network.rxPerSec ?? 0)}
              </span>
              <span className="inline-flex items-center gap-1 text-cyan-400">
                <ArrowUp className="h-3 w-3" />
                {formatRate(latest?.network.txPerSec ?? 0)}
              </span>
            </span>
          }
          footer={
            latest
              ? `Total ↓ ${formatBytes(latest.network.totalRx)} · ↑ ${formatBytes(latest.network.totalTx)}`
              : "—"
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title="CPU Load History"
          icon={<Gauge />}
          actions={
            <div className="metric flex items-center gap-3 text-[11px] text-zinc-500">
              {settings?.cpu.enabled && (
                <span className="text-rose-400/80">alert ≥ {cpuThreshold}%</span>
              )}
              <span>{windowSeconds}s window</span>
            </div>
          }
        >
          <AreaChart
            series={cpuChartSeries}
            timestamps={seriesData.timestamps}
            slots={capacity}
            max={100}
            height={176}
            threshold={settings?.cpu.enabled ? cpuThreshold : undefined}
          />
          {latest && <CpuBreakdown cpu={latest.cpu} threshold={cpuThreshold} />}
        </Panel>

        <Panel
          title="Memory & Swap History"
          icon={<MemoryStick />}
          actions={
            <div className="metric flex items-center gap-3 text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1 text-sky-400">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                RAM
              </span>
              {latest && latest.memory.swapTotal > 0 && (
                <span className="inline-flex items-center gap-1 text-violet-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                  Swap
                </span>
              )}
              <span>{windowSeconds}s window</span>
            </div>
          }
        >
          <AreaChart
            series={memChartSeries}
            timestamps={seriesData.timestamps}
            slots={capacity}
            max={100}
            height={176}
            threshold={settings?.memory.enabled ? memThreshold : undefined}
          />
          {latest && (
            <div className="metric mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-[11px] sm:grid-cols-4">
              <div className="rounded border border-line/80 bg-base/70 px-2.5 py-1.5">
                <div className="text-zinc-600">Used RAM</div>
                <div className="text-zinc-200">{formatBytes(latest.memory.used)}</div>
              </div>
              <div className="rounded border border-line/80 bg-base/70 px-2.5 py-1.5">
                <div className="text-zinc-600">Available</div>
                <div className="text-zinc-200">{formatBytes(latest.memory.available)}</div>
              </div>
              <div className="rounded border border-line/80 bg-base/70 px-2.5 py-1.5">
                <div className="text-zinc-600">Total RAM</div>
                <div className="text-zinc-200">{formatBytes(latest.memory.total)}</div>
              </div>
              <div className="rounded border border-line/80 bg-base/70 px-2.5 py-1.5">
                <div className="text-zinc-600">Swap Used</div>
                <div className="text-zinc-200">
                  {latest.memory.swapTotal > 0
                    ? `${formatBytes(latest.memory.swapUsed)} (${latest.memory.swapPercent.toFixed(0)}%)`
                    : "Disabled"}
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="flex flex-col gap-4 xl:col-span-5">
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
        </div>

        <div className="xl:col-span-7">
          <ProcessTable
            processes={latest?.processes ?? []}
            totalCount={latest?.processCount ?? 0}
            cpuThreshold={cpuThreshold}
            onNotify={onNotify}
          />
        </div>
      </div>
    </main>
  );
});