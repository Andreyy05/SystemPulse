import { HardDrive, Lock, Usb } from "lucide-react";
import { Empty, Panel } from "./Panel";
import type { DiskMetrics } from "../lib/types";
import { cx, formatBytes, formatPercent, STATUS_STYLES, statusFor } from "../lib/format";

export function DisksPanel({ disks, threshold }: { disks: DiskMetrics[]; threshold: number }) {
  return (
    <Panel title="Storage" icon={<HardDrive />} actions={<span className="metric text-[11px] text-zinc-600">{disks.length} volumes</span>}>
      {disks.length === 0 ? (
        <Empty>No mounted volumes detected</Empty>
      ) : (
        <ul className="flex flex-col gap-4">
          {disks.map((d) => {
            const s = STATUS_STYLES[statusFor(d.usagePercent, threshold, 15)];
            return (
              <li key={d.mountPoint}>
                <div className="flex items-center gap-2 text-xs">
                  <span className="metric font-medium text-zinc-200">{d.mountPoint}</span>
                  {d.name !== d.mountPoint && <span className="truncate text-zinc-500">{d.name}</span>}
                  {d.isPrimary && <span className="rounded border border-line px-1 text-[10px] text-zinc-400">system</span>}
                  {d.isRemovable && <Usb className="h-3 w-3 text-zinc-500" aria-label="Removable" />}
                  {d.isReadOnly && <Lock className="h-3 w-3 text-zinc-500" aria-label="Read-only" />}
                  <span className={cx("metric ml-auto font-medium", s.text)}>{formatPercent(d.usagePercent)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800/80">
                  <div className={cx("h-full rounded-full transition-[width] duration-700", s.bg)} style={{ width: `${d.usagePercent}%` }} />
                </div>
                <div className="metric mt-1 flex justify-between text-[11px] text-zinc-600">
                  <span>
                    {formatBytes(d.used)} / {formatBytes(d.total)}
                  </span>
                  <span>
                    {d.fileSystem} · {d.kind} · {formatBytes(d.available)} free
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}