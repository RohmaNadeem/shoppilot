import { ImageOff, Loader2, Star } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useApp } from "../lib/app";
import { STATUS, money } from "../lib/format";

export function Spinner({ className = "" }) {
  return <Loader2 className={`animate-spin text-ink-faint ${className}`} size={22} aria-label="Loading" />;
}

export function PageLoading() {
  return (
    <div className="grid place-items-center py-32">
      <Spinner />
    </div>
  );
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="panel grid place-items-center text-center px-6 py-14">
      {Icon && (
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-canvas">
          <Icon size={22} className="text-ink-soft" />
        </div>
      )}
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-md text-sm text-ink-soft">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{children}</p>;
}

export function Stars({ value = 0, count, size = 13 }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-soft">
      <span className="inline-flex" aria-label={`${value} out of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} size={size} className={i <= Math.round(value) ? "fill-amber-400 text-amber-400" : "text-zinc-300"} />
        ))}
      </span>
      {count !== undefined && <span>({count})</span>}
    </span>
  );
}

export function Price({ price, compare, size = "base" }) {
  const big = size === "lg";
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={`whitespace-nowrap font-display font-bold ${big ? "text-3xl" : "text-[15px]"}`}>{money(price)}</span>
      {compare > price && (
        <span className={`whitespace-nowrap text-ink-faint line-through ${big ? "text-base" : "text-xs"}`}>{money(compare)}</span>
      )}
    </span>
  );
}

export function StatusChip({ status }) {
  const s = STATUS[status] || { label: status, tone: "bg-zinc-100" };
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}

export function ProductImage({ src, alt, className = "" }) {
  if (!src)
    return (
      <div className={`grid place-items-center bg-canvas text-ink-faint ${className}`}>
        <ImageOff size={26} />
      </div>
    );
  return <img src={src} alt={alt} loading="lazy" className={`object-cover ${className}`} />;
}

export function SectionHead({ title, to, linkText = "View all" }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="text-xl sm:text-2xl font-bold">{title}</h2>
      {to && (
        <Link to={to} className="text-sm font-semibold text-ink-soft hover:text-ink">
          {linkText}
        </Link>
      )}
    </div>
  );
}

export function RequireAuth({ children }) {
  const { session, ready } = useApp();
  const loc = useLocation();
  if (!ready) return <PageLoading />;
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return children;
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id}
          className={`pointer-events-auto rounded-full px-5 py-2.5 text-sm font-medium shadow-lg ${t.tone === "error" ? "bg-red-600 text-white" : "bg-ink text-white"}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide = false }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`panel max-h-[90vh] w-full overflow-y-auto p-6 ${wide ? "max-w-3xl" : "max-w-lg"}`}
        onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-xl font-bold">{title}</h2>
          <button className="btn btn-quiet btn-sm -mr-2" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}
