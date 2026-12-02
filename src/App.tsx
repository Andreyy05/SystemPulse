import { useCallback, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  Monitor,
  Network,
} from "lucide-react";
import { useTelemetry } from "./hooks/useTelemetry";
import { Header } from "./components/Header";
import { CompactWidget } from "./components/CompactWidget";
import { AlertBanners } from "./components/AlertBanners";
import { KpiCard } from "./components/KpiCard";
import { Panel } from "./components/Panel";
import { AreaChart, type Series } from "./components/AreaChart";
import { CpuBreakdown } from "./components/CpuBreakdown";
import { DisksPanel } from "./components/DisksPanel";
import { SensorsPanel } from "./components/SensorsPanel";
import { NetworkPanel } from "./components/NetworkPanel";
import { ProcessTable } from "./components/ProcessTable";
import { SettingsModal } from "./components/SettingsModal";
import { ToastHost, type ToastItem, type ToastKind } from "./components/ToastHost";
import { toAppError } from "./lib/api";
import type { Alert, Settings } from "./lib/types";
import {
  formatBytes,
  formatMhz,
  formatPercent,
  formatRate,
  STATUS_STYLES,
  statusFor,
  type Status,
} from "./lib/format";

const alertKey = (a: Alert) => `${a.id}@${a.raisedAt}`;

export default function App() {
  const {
    latest,
    history,
    capacity,
    collector,
    windowState,
    settings,
    error,
    available,
    setPaused,
    setIntervalMs,
    setWindowMode,
    setAlwaysOnTop,
    saveSettings,
    resetSettings,
  } = useTelemetry();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(() => new Set());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);

  const pushToast = useCallback((kind: ToastKind, message: string) => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleTogglePause = useCallback(async () => {
    try {
      await setPaused(!collector.paused);
    } catch (err) {
      pushToast("error", toAppError(err).message);
    }
  }, [collector.paused, setPaused, pushToast]);

  const handleInterval = useCallback(
    async (ms: number) => {
      try {
        await setIntervalMs(ms);
      } catch (err) {
        pushToast("error", toAppError(err).message);
      }
    },
    [setIntervalMs, pushToast],
  );

  const handleToggleMode = useCallback(async () => {
    const next = windowState.mode === "compact" ? "expanded" : "compact";
    try {
      await setWindowMode(next);
    } catch (err) {
      pushToast("error", toAppError(err).message);
    }
  }, [windowState.mode, setWindowMode, pushToast]);

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const next = !windowState.alwaysOnTop;
    try {
      await setAlwaysOnTop(next);
      pushToast("info", next ? "Pinned always-on-top" : "Unpinned window");
    } catch (err) {
      pushToast("error", toAppError(err).message);
    }
  }, [windowState.alwaysOnTop, setAlwaysOnTop, pushToast]);

  const handleSaveSettings = useCallback(
    async (next: Settings) => {
      const saved = await saveSettings(next);
      pushToast("ok", "Preferences saved");
      return saved;
    },
    [saveSettings, pushToast],
  );

  const handleResetSettings = useCallback(async () => {
    const fresh = await resetSettings();
    pushToast("info", "Restored default preferences");
    return fresh;
  }, [resetSettings, pushToast]);

  const handleDismissAlert = useCallback((a: Alert) => {
    setDismissedAlerts((prev) => {
      const next = new Set(prev);
      next.add(alertKey(a));
      return next;
    });
  }, []);

  const cpuThreshold = settings?.cpu.percent ?? 85;
  const memThreshold = settings?.memory.percent ?? 90;
  const diskThreshold = settings?.disk.percent ?? 90;

  const visibleAlerts = useMemo(
    () => (latest?.activeAlerts ?? []).filter((a) => !dismissedAlerts.has(alertKey(a))),
    [latest?.activeAlerts, dismissedAlerts],
  );

  const seriesData = useMemo(() => {
    const timestamps: number[] = [];
    const cpu: number[] = [];
    const memory: number[] = [];
    const swap: number[] = [];
    const disk: number[] = [];
    const netCombined: number[] = [];
    for (const pt of history) {
      timestamps.push(pt.timestamp);
      cpu.push(pt.cpu);
      memory.push(pt.memory);
      swap.push(pt.swap);
      disk.push(pt.primaryDisk);
      netCombined.push(pt.rxPerSec + pt.txPerSec);
    }
    return { timestamps, cpu, memory, swap, disk, netCombined };
  }, [history]);

  const cpuStatus = statusFor(latest?.cpu.usage ?? 0, cpuThreshold, 20);
  const memStatus = statusFor(latest?.memory.usagePercent ?? 0, memThreshold, 20);
  const primaryDisk = useMemo(
    () => latest?.disks.find((d) => d.isPrimary) ?? latest?.disks[0] ?? null,
    [latest?.disks],
  );
  const diskStatus = statusFor(primaryDisk?.usagePercent ?? 0, diskThreshold, 15);

  const overallStatus: Status = useMemo(() => {
    if ((latest?.activeAlerts.length ?? 0) > 0 || cpuStatus === "crit" || memStatus === "crit") {
      return "crit";
    }
    if (cpuStatus === "warn" || memStatus === "warn") return "warn";
    return "ok";
  }, [latest?.activeAlerts.length, cpuStatus, memStatus]);

  const cpuChartSeries = useMemo<Series[]>(
    () => [
      {
        key: "cpu",
        label: "CPU Usage",
        color: STATUS_STYLES[cpuStatus].stroke,
        values: seriesData.cpu,
        format: (v) => formatPercent(v),
      },
    ],
    [seriesData.cpu, cpuStatus],
  );

  const memChartSeries = useMemo<Series[]>(
    () => [
      {
        key: "ram",
        label: "RAM",
        color: "#38BDF8",
        values: seriesData.memory,
        format: (v) => formatPercent(v),
      },
      ...(latest && latest.memory.swapTotal > 0
        ? [
            {
              key: "swap",
              label: "Swap",
              color: "#A78BFA",
              values: seriesData.swap,
              area: false,
              format: (v: number) => formatPercent(v),
            },
          ]
        : []),
    ],
    [seriesData.memory, seriesData.swap, latest],
  );

  const windowSeconds = Math.round((capacity * collector.intervalMs) / 1000);

  return (
    <div className="flex h-full flex-col border border-line bg-base text-zinc-200">
      <Header
        system={latest?.system ?? null}
        collector={collector}
        windowState={windowState}
        overallStatus={overallStatus}
        alertCount={latest?.activeAlerts.length ?? 0}
        collectMs={latest?.collectMs ?? null}
        onTogglePause={handleTogglePause}
        onInterval={handleInterval}
        onToggleMode={handleToggleMode}
        onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {!available && (
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] px-3 py-2 text-[11px] text-amber-200">
          <Monitor className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>
            Browser preview — run{" "}
            <code className="rounded bg-black/40 px-1 py-0.5 font-mono">npm run tauri dev</code>{" "}
            for native telemetry.
          </span>
        </div>
      )}

      {error && (
        <div className="mx-3 mt-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          Telemetry error: {error}
        </div>
      )}

      {!latest && available ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="flex items-center gap-2.5 text-xs text-zinc-500">
            <Activity className="h-4 w-4 animate-pulse text-emerald-400" />
            <span>Priming hardware counters...</span>
          </div>
        </div>
      ) : windowState.mode === "compact" ? (
        <CompactWidget
          latest={latest}
          capacity={capacity}
          collector={collector}
          windowState={windowState}
          visibleAlerts={visibleAlerts}
          primaryDisk={primaryDisk}
          cpuStatus={cpuStatus}
          memStatus={memStatus}
          diskStatus={diskStatus}
          cpuThreshold={cpuThreshold}
          memThreshold={memThreshold}
          diskThreshold={diskThreshold}
          seriesData={seriesData}
          cpuChartSeries={cpuChartSeries}
          memChartSeries={memChartSeries}
          onInterval={handleInterval}
          onDismissAlert={handleDismissAlert}
          onNotify={pushToast}
        />
      ) : (
        <main className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col gap-4 overflow-y-auto p-5">
          <AlertBanners alerts={visibleAlerts} onDismiss={handleDismissAlert} />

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
                  ? `${latest.cpu.physicalCores ?? latest.cpu.logicalCores} cores · ${formatMhz(latest.cpu.frequencyMhz)}`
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
                onNotify={pushToast}
              />
            </div>
          </div>
        </main>
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        shortcut={windowState.shortcut}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onReset={handleResetSettings}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}