import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useSelection } from "../state/selection";
import { exportPR } from "../export/api";

const tabs = [
  { to: "/canvas", label: "Canvas" },
  { to: "/design-system", label: "Design System" },
];

type Status = { kind: "idle" } | { kind: "busy" } | { kind: "done"; message: string; href?: string } | { kind: "error"; message: string };

function ExportControls() {
  const { selectedSpecId } = useSelection();
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  if (!selectedSpecId) {
    return <span className="text-[11px] text-(--color-ink-400)">Select a frame to export it</span>;
  }

  async function handlePR() {
    setStatus({ kind: "busy" });
    const result = await exportPR(selectedSpecId!);
    if (!result.ok) {
      setStatus({ kind: "error", message: result.error });
    } else if (result.stage === "pr-opened") {
      setStatus({ kind: "done", message: "PR opened", href: result.url });
    } else {
      setStatus({ kind: "done", message: result.message });
    }
  }

  return (
    <div className="flex items-center gap-2">
      {status.kind === "done" && (
        <span className="text-[11px] text-(--color-ink-600) max-w-72 truncate">
          {status.href ? (
            <a href={status.href} target="_blank" rel="noreferrer" className="text-(--color-accent-aqua) underline">
              {status.message}
            </a>
          ) : (
            status.message
          )}
        </span>
      )}
      {status.kind === "error" && (
        <span className="text-[11px] text-red-500 max-w-72 truncate">{status.message}</span>
      )}
      {status.kind === "busy" && <span className="text-[11px] text-(--color-ink-400)">Opening PR…</span>}

      <button
        onClick={handlePR}
        disabled={status.kind === "busy"}
        className="text-[13px] font-semibold text-white bg-(--color-ink-900) px-3 py-1.5 rounded-(--radius-btn) disabled:opacity-50"
      >
        Open PR
      </button>
    </div>
  );
}

export function TopBar() {
  const location = useLocation();

  return (
    <header className="h-12 shrink-0 border-b border-(--color-hairline) bg-(--color-surface) flex items-center justify-between px-3">
      <div className="flex items-center gap-2">
        <div className="size-6 rounded-md bg-(--color-ink-900)" aria-hidden />
        <span className="text-[15px] font-semibold text-(--color-ink-900) leading-tight">
          Design Canvas
        </span>
      </div>

      <nav className="flex items-center gap-1 rounded-full bg-(--color-ink-100) p-1">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              [
                "px-3 py-1 rounded-full text-[13px] font-medium transition-colors",
                isActive
                  ? "bg-(--color-surface) text-(--color-ink-900) shadow-(--shadow-small)"
                  : "text-(--color-ink-600) hover:text-(--color-ink-900)",
              ].join(" ")
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      <div className="flex items-center gap-2 min-w-40 justify-end">
        {location.pathname === "/canvas" && <ExportControls />}
      </div>
    </header>
  );
}
