import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { api, inTauri, on, toAppError } from "../lib/api";
import type { CollectorState, HistoryPoint, Settings, TelemetrySnapshot } from "../lib/types";

const DEFAULT_CAPACITY = 60;

function toPoint(s: TelemetrySnapshot): HistoryPoint {
  return {
    timestamp: s.timestamp,
    cpu: s.cpu.usage,
    memory: s.memory.usagePercent,
    swap: s.memory.swapPercent,
    primaryDisk: s.disks.find((d) => d.isPrimary)?.usagePercent ?? 0,
    rxPerSec: s.network.rxPerSec,
    txPerSec: s.network.txPerSec,
  };
}

/** Merges the backend ring buffer with ticks received while it was loading. */
function mergeHistory(base: HistoryPoint[], live: HistoryPoint[], capacity: number): HistoryPoint[] {
  const lastTs = base.length ? base[base.length - 1].timestamp : 0;
  return [...base, ...live.filter((p) => p.timestamp > lastTs)].slice(-capacity);
}

export interface TelemetryState {
  latest: TelemetrySnapshot | null;
  history: HistoryPoint[];
  capacity: number;
  collector: CollectorState;
  settings: Settings | null;
  error: string | null;
  available: boolean;
  setPaused: (paused: boolean) => Promise<void>;
  setIntervalMs: (ms: number) => Promise<void>;
  saveSettings: (s: Settings) => Promise<Settings>;
  resetSettings: () => Promise<Settings>;
}

/**
 * Subscribes to `telemetry-tick` events (push, no polling) and hydrates charts
 * from `get_initial_history` so they are full the moment the window opens.
 * The listener is registered *before* the history request so no tick is lost.
 */
export function useTelemetry(): TelemetryState {
  const available = inTauri();
  const [latest, setLatest] = useState<TelemetrySnapshot | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [capacity, setCapacity] = useState(DEFAULT_CAPACITY);
  const [collector, setCollector] = useState<CollectorState>({ paused: false, intervalMs: 1000 });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const capacityRef = useRef(DEFAULT_CAPACITY);

  useEffect(() => {
    if (!available) return;
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];
    const track = (p: Promise<UnlistenFn>) =>
      p.then((un) => (disposed ? un() : unlisteners.push(un)));

    (async () => {
      try {
        await Promise.all([
          track(
            on.tick((snap) => {
              setLatest(snap);
              setHistory((h) => [...h, toPoint(snap)].slice(-capacityRef.current));
              setCollector((c) => (c.intervalMs === snap.intervalMs ? c : { ...c, intervalMs: snap.intervalMs }));
            }),
          ),
          track(on.collectorState(setCollector)),
        ]);
        const [init, cfg] = await Promise.all([api.getInitialHistory(), api.getSettings()]);
        if (disposed) return;
        capacityRef.current = init.capacity;
        setCapacity(init.capacity);
        setHistory((live) => mergeHistory(init.history, live, init.capacity));
        setLatest((cur) => cur ?? init.latest);
        setCollector(init.collector);
        setSettings(cfg);
      } catch (err) {
        if (!disposed) setError(toAppError(err).message);
      }
    })();

    return () => {
      disposed = true;
      unlisteners.forEach((un) => un());
    };
  }, [available]);

  const setPaused = useCallback(async (paused: boolean) => {
    setCollector(await api.setPaused(paused));
  }, []);

  const setIntervalMs = useCallback(async (ms: number) => {
    setCollector(await api.setRefreshInterval(ms));
    setSettings((s) => (s ? { ...s, refreshIntervalMs: ms } : s));
  }, []);

  const saveSettings = useCallback(async (s: Settings) => {
    const saved = await api.updateSettings(s);
    setSettings(saved);
    setCollector((c) => ({ ...c, intervalMs: saved.refreshIntervalMs }));
    return saved;
  }, []);

  const resetSettings = useCallback(async () => {
    const saved = await api.resetSettings();
    setSettings(saved);
    setCollector((c) => ({ ...c, intervalMs: saved.refreshIntervalMs }));
    return saved;
  }, []);

  return { latest, history, capacity, collector, settings, error, available, setPaused, setIntervalMs, saveSettings, resetSettings };
}