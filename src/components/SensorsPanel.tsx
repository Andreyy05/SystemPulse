import { memo } from "react";
import { Thermometer } from "lucide-react";
import { Empty, Panel } from "./Panel";
import type { SensorKind, TemperatureSensor } from "../lib/types";
import { cx, STATUS_STYLES, statusFor } from "../lib/format";

const KIND_BADGE: Record<SensorKind, string> = {
  cpu: "CPU",
  gpu: "GPU",
  storage: "NVMe",
  other: "SYS",
};

export const SensorsPanel = memo(function SensorsPanel({ sensors }: { sensors: TemperatureSensor[] }) {
  return (
    <Panel
      title="Thermal Sensors"
      icon={<Thermometer />}
      actions={
        <span className="metric text-[11px] text-zinc-600">
          {sensors.length > 0 ? `${sensors.length} active` : "unavailable"}
        </span>
      }
    >
      {sensors.length === 0 ? (
        <Empty>
          <div className="max-w-xs space-y-1">
            <div className="text-zinc-500">No hardware temperature sensors reported</div>
            <div className="text-[11px] text-zinc-600">
              Some platforms or virtual machines restrict thermal zones without elevated privileges.
            </div>
          </div>
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {sensors.map((sensor, idx) => {
            const critLimit = sensor.critical ?? 90;
            const st = STATUS_STYLES[statusFor(sensor.celsius, critLimit, 15)];
            const ceiling = sensor.critical ?? 105;
            const pct = Math.min(Math.max((sensor.celsius / ceiling) * 100, 0), 100);
            return (
              <li
                key={`${sensor.label}-${idx}`}
                className="rounded-lg border border-line bg-base/60 px-3 py-2.5"
              >
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                    {KIND_BADGE[sensor.kind]}
                  </span>
                  <span className="truncate text-zinc-300" title={sensor.label}>
                    {sensor.label}
                  </span>
                  <span className={cx("metric ml-auto font-semibold", st.text)}>
                    {sensor.celsius.toFixed(1)}°C
                  </span>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-800/80">
                  <div
                    className={cx("h-full rounded-full transition-[width] duration-500", st.bg)}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {(sensor.max !== null || sensor.critical !== null) && (
                  <div className="metric mt-1 flex justify-between text-[10px] text-zinc-600">
                    <span>{sensor.max !== null ? `peak ${sensor.max.toFixed(0)}°C` : ""}</span>
                    <span>{sensor.critical !== null ? `crit ${sensor.critical.toFixed(0)}°C` : ""}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
});