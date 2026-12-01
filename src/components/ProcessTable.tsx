import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Layers,
  Search,
  X,
} from "lucide-react";
import { Empty, Panel } from "./Panel";
import { ConfirmKillDialog } from "./ConfirmKillDialog";
import { useDebounced } from "../hooks/useDebounced";
import { api, inTauri, toAppError } from "../lib/api";
import type { ProcessInfo, ProcessSort } from "../lib/types";
import { cx, formatBytes, STATUS_STYLES, statusFor } from "../lib/format";
import type { ToastKind } from "./ToastHost";

type SortColumn = "cpu" | "memory" | "pid" | "name";
type SortDir = "asc" | "desc";

interface Props {
  processes: ProcessInfo[];
  totalCount: number;
  cpuThreshold: number;
  onNotify: (kind: ToastKind, message: string) => void;
}

export const ProcessTable = memo(function ProcessTable({
  processes,
  totalCount,
  cpuThreshold,
  onNotify,
}: Props) {
  const [backendSort, setBackendSort] = useState<ProcessSort>("cpu");
  const [sortCol, setSortCol] = useState<SortColumn>("cpu");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [filter, setFilter] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<ProcessInfo | null>(null);
  const debouncedFilter = useDebounced(filter, 160);

  useEffect(() => {
    if (!inTauri()) return;
    api.setProcessQuery(backendSort, debouncedFilter).catch((err) => {
      onNotify("error", toAppError(err).message);
    });
  }, [backendSort, debouncedFilter, onNotify]);

  const handleSort = (col: SortColumn) => {
    if (col === "cpu" || col === "memory") {
      setBackendSort(col);
    }
    if (sortCol === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortCol(col);
      setSortDir(col === "name" || col === "pid" ? "asc" : "desc");
    }
  };

  const selectTopMode = (mode: ProcessSort) => {
    setBackendSort(mode);
    setSortCol(mode);
    setSortDir("desc");
  };

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? processes.filter(
          (p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q),
        )
      : processes;

    const mul = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortCol) {
        case "cpu":
          return (a.cpuUsage - b.cpuUsage) * mul || b.memoryBytes - a.memoryBytes;
        case "memory":
          return (a.memoryBytes - b.memoryBytes) * mul || b.cpuUsage - a.cpuUsage;
        case "pid":
          return (a.pid - b.pid) * mul;
        case "name":
          return a.name.localeCompare(b.name) * mul;
      }
    });
  }, [processes, filter, sortCol, sortDir]);

  const handleKill = useCallback(
    async (proc: ProcessInfo) => {
      try {
        await api.killProcess(proc.pid);
        onNotify("ok", `Terminated ${proc.name} (PID ${proc.pid})`);
        setConfirmTarget(null);
      } catch (err) {
        onNotify("error", toAppError(err).message);
        setConfirmTarget(null);
      }
    },
    [onNotify],
  );

  const renderSortIcon = (col: SortColumn) => {
    if (sortCol !== col) return <ChevronsUpDown className="h-3 w-3 text-zinc-600" />;
    return sortDir === "desc" ? (
      <ChevronDown className="h-3 w-3 text-zinc-200" />
    ) : (
      <ChevronUp className="h-3 w-3 text-zinc-200" />
    );
  };

  return (
    <>
      <Panel
        title="Top Processes"
        icon={<Layers />}
        bodyClassName="p-0 flex flex-col"
        actions={
          <div className="flex items-center gap-2">
            <span className="metric hidden text-[11px] text-zinc-600 sm:inline">
              top {rows.length} of {totalCount}
            </span>
            <div className="flex rounded-lg border border-line bg-base p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => selectTopMode("cpu")}
                className={cx(
                  "rounded-md px-2 py-0.5 transition-colors",
                  backendSort === "cpu"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300",
                )}
              >
                By CPU
              </button>
              <button
                type="button"
                onClick={() => selectTopMode("memory")}
                className={cx(
                  "rounded-md px-2 py-0.5 transition-colors",
                  backendSort === "memory"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300",
                )}
              >
                By RAM
              </button>
            </div>
          </div>
        }
      >
        <div className="border-b border-line px-4 py-2.5">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter all processes by name or PID..."
              aria-label="Filter processes by name or PID"
              className="h-8 w-full rounded-lg border border-line bg-base pr-8 pl-8 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
            />
            {filter && (
              <button
                type="button"
                onClick={() => setFilter("")}
                aria-label="Clear filter"
                className="absolute right-2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-6">
            <Empty>
              {filter
                ? `No processes matching "${filter}"`
                : "Collecting process telemetry..."}
            </Empty>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] font-medium text-zinc-500">
                  <th className="w-20 py-2.5 pl-4 pr-2">
                    <button
                      type="button"
                      onClick={() => handleSort("pid")}
                      className="inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      PID {renderSortIcon("pid")}
                    </button>
                  </th>
                  <th className="py-2.5 px-2">
                    <button
                      type="button"
                      onClick={() => handleSort("name")}
                      className="inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      Process {renderSortIcon("name")}
                    </button>
                  </th>
                  <th className="w-32 py-2.5 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("cpu")}
                      className="ml-auto inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      CPU {renderSortIcon("cpu")}
                    </button>
                  </th>
                  <th className="w-28 py-2.5 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("memory")}
                      className="ml-auto inline-flex items-center gap-1 hover:text-zinc-300"
                    >
                      Memory {renderSortIcon("memory")}
                    </button>
                  </th>
                  <th className="hidden w-24 py-2.5 px-2 sm:table-cell">Status</th>
                  <th className="w-20 py-2.5 pr-4 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {rows.map((proc) => {
                  const cpuStyle = STATUS_STYLES[statusFor(proc.cpuUsage, cpuThreshold, 25)];
                  const memMb = proc.memoryBytes / (1024 * 1024);
                  return (
                    <tr
                      key={proc.pid}
                      className="group transition-colors hover:bg-white/[0.02]"
                    >
                      <td className="metric py-2.5 pl-4 pr-2 text-zinc-500">{proc.pid}</td>
                      <td className="max-w-[200px] truncate py-2.5 px-2 font-medium text-zinc-200" title={proc.name}>
                        {proc.name}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="hidden h-1 w-12 overflow-hidden rounded-full bg-zinc-800 md:block">
                            <div
                              className={cx("h-full rounded-full", cpuStyle.bg)}
                              style={{ width: `${Math.min(proc.cpuUsage, 100)}%` }}
                            />
                          </div>
                          <span className={cx("metric font-medium", proc.cpuUsage >= 50 ? cpuStyle.text : "text-zinc-200")}>
                            {proc.cpuUsage.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td
                        className="metric py-2.5 px-2 text-right text-zinc-300"
                        title={formatBytes(proc.memoryBytes)}
                      >
                        {memMb >= 1024
                          ? `${(memMb / 1024).toFixed(2)} GB`
                          : `${memMb.toFixed(1)} MB`}
                      </td>
                      <td className="hidden py-2.5 px-2 sm:table-cell">
                        <span className="inline-flex items-center rounded border border-line bg-base px-1.5 py-0.5 text-[10px] text-zinc-400">
                          {proc.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => setConfirmTarget(proc)}
                          title={`Terminate ${proc.name} (PID ${proc.pid})`}
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-base px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                        >
                          <Ban className="h-3 w-3" />
                          End
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmKillDialog
        process={confirmTarget}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleKill}
      />
    </>
  );
});