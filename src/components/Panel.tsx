import type { ReactNode } from "react";
import { cx } from "../lib/format";

interface Props {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function Panel({ title, icon, actions, children, className, bodyClassName }: Props) {
  return (
    <section className={cx("flex min-w-0 flex-col rounded-xl border border-line bg-card", className)}>
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        {icon && <span className="text-zinc-500 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
        <h2 className="text-[13px] font-medium tracking-tight text-zinc-300">{title}</h2>
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </header>
      <div className={cx("min-h-0 flex-1 p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-20 items-center justify-center text-center text-xs text-zinc-600">{children}</div>;
}