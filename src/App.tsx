import { useCallback, useMemo, useRef, useState } from "react";
import { Activity, Monitor } from "lucide-react";
import { useTelemetry } from "./hooks/useTelemetry";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { Header } from "./components/Header";
import { CompactWidget, WIDGET_TAB_IDS, type WidgetTab } from "./components/CompactWidget";
import { ExpandedDashboard } from "./components/ExpandedDashboard";
import { type Series } from "./components/AreaChart";
import { SettingsModal } from "./components/SettingsModal";
import { ToastHost, type ToastItem, type ToastKind } from "./components/ToastHost";
import { toAppError } from "./lib/api";
import type { Alert, Settings } from "./lib/types";
import { formatPercent, STATUS_STYLES, statusFor, type Status } from "./lib/format";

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
  const [widgetTab, setWidgetTab] = useState<WidgetTab>("overview");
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

  const handleRestoreAlerts = useCallback(() => {
    setDismissedAlerts(new Set());
  }, []);

  const handleDismissAlert = useCallback((a: Alert) => {
    setDismissedAlerts((prev) => {
      const next = new Set(prev);
      next.add(alertKey(a));
      return next;
    });
  }, []);

  useKeyboardShortcuts({
    disabled: settingsOpen,
    onSelectTab:
      windowState.mode === "compact"
        ? (idx) => {
            const next = WIDGET_TAB_IDS[idx];
            if (next) setWidgetTab(next);
          }
        : undefined,
    onTogglePause: handleTogglePause,
    onOpenSettings: () => setSettingsOpen(true),
    onToggleMode: handleToggleMode,
  });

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
        onRestoreAlerts={handleRestoreAlerts}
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
          tab={widgetTab}
          onTabChange={setWidgetTab}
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
        <ExpandedDashboard
          latest={latest}
          capacity={capacity}
          windowSeconds={windowSeconds}
          settings={settings}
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
          onDismissAlert={handleDismissAlert}
          onNotify={pushToast}
        />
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