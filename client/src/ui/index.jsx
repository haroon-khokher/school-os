import { useEffect } from "react";
import { IconClose } from "../components/Icons";

const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  red: "bg-rose-50 text-rose-700 ring-rose-600/15",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/15",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/10",
};

export function Badge({ tone = "slate", children }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]}`}>{children}</span>;
}

const STATUS_TONE = { paid: "green", partial: "amber", unpaid: "red", overdue: "red", matched: "green", review: "amber", unmatched: "red", sent: "green", failed: "red", disabled: "slate" };
export const StatusBadge = ({ status }) => <Badge tone={STATUS_TONE[status] || "slate"}>{status}</Badge>;

export function Card({ title, action, children, className = "" }) {
  return (
    <section className={`rounded-2xl border border-slate-200/70 bg-white p-5 shadow-xs ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-800">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const BUTTON_TONES = {
  primary: "bg-[#2563EB] text-white hover:bg-blue-700 disabled:bg-blue-300",
  secondary: "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:text-slate-300",
  danger: "bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-300",
  ghost: "text-slate-600 hover:bg-slate-100",
};

export function Button({ tone = "primary", className = "", loading = false, children, ...props }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed ${BUTTON_TONES[tone]} ${className}`}
    >
      {loading && <Spinner size={4} />}
      {children}
    </button>
  );
}

export function Spinner({ size = 5 }) {
  const dimension = size === 4 ? "h-4 w-4" : "h-5 w-5";
  return <span className={`inline-block ${dimension} animate-spin rounded-full border-2 border-current border-t-transparent`} aria-label="Loading" />;
}

export const Loading = ({ label = "Loading..." }) => (
  <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500"><Spinner /> {label}</div>
);

export const EmptyState = ({ title = "Nothing here yet", hint }) => (
  <div className="py-14 text-center">
    <p className="text-sm font-semibold text-slate-700">{title}</p>
    {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
  </div>
);

export function ErrorState({ error, onRetry }) {
  const message = error?.response?.data?.error?.message || error?.message || "Could not load this data";
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
      <p className="font-semibold">Something went wrong</p>
      <p className="mt-1">{message}</p>
      {onRetry && <Button tone="secondary" className="mt-3" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** Renders loading / error / empty states, then the children render-prop with the data. */
export function QueryBoundary({ query, isEmpty, empty, children }) {
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (isEmpty?.(query.data)) return empty || <EmptyState />;
  return children(query.data);
}

export function Field({ label, error, hint, children }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-medium text-rose-600">{error}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50";

export const Input = (props) => <input {...props} className={`${inputClass} ${props.className || ""}`} />;
export const Select = ({ children, ...props }) => <select {...props} className={`${inputClass} ${props.className || ""}`}>{children}</select>;

export function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={onClose}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl ${wide ? "max-w-3xl" : "max-w-lg"}`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close"><IconClose className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.pages <= 1) return null;
  const { page, pages, total } = pagination;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
      <span>{total.toLocaleString()} records - page {page} of {pages}</span>
      <div className="flex gap-2">
        <Button tone="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button tone="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

/** Responsive table: scrolls sideways on phones instead of breaking the layout. */
export function Table({ columns, rows, rowKey = (r) => r._id, onRowClick }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/70">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>{columns.map((c) => <th key={c.header} className={`px-4 py-3 font-semibold ${c.align === "right" ? "text-right" : ""}`}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={onRowClick ? "cursor-pointer hover:bg-slate-50" : ""}>
              {columns.map((c) => <td key={c.header} className={`px-4 py-3 text-slate-700 ${c.align === "right" ? "text-right tabular-nums" : ""}`}>{c.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatCard({ label, value, hint, tone = "bg-white" }) {
  return (
    <div className={`rounded-2xl border border-slate-200/70 p-5 shadow-xs ${tone}`}>
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-800">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

export function Notice({ tone = "blue", children }) {
  const styles = { blue: "bg-blue-50 text-blue-800 border-blue-200", green: "bg-emerald-50 text-emerald-800 border-emerald-200", red: "bg-rose-50 text-rose-700 border-rose-200", amber: "bg-amber-50 text-amber-800 border-amber-200" };
  return <div className={`rounded-xl border px-4 py-3 text-sm ${styles[tone]}`}>{children}</div>;
}
