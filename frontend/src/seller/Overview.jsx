import { AlertTriangle, ArrowRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageLoading, StatusChip } from "../components/ui";
import { useApi } from "../lib/app";
import { money } from "../lib/format";
import { PageTitle, useShop } from "./SellerLayout";

function RevenueChart({ series }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(...series.map((d) => d.revenue), 1);
  const H = 160;
  const w = 100 / series.length;
  return (
    <div className="relative">
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label="Revenue per day">
        {series.map((d, i) => {
          const h = (d.revenue / max) * (H - 8);
          return (
            <rect key={d.date} x={i * w + w * 0.18} width={w * 0.64} y={H - Math.max(h, d.revenue ? 2 : 1)} height={Math.max(h, d.revenue ? 2 : 1)} rx="0.6"
              className={hover === i ? "fill-ember-600" : d.revenue ? "fill-ember-500" : "fill-line"}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
          );
        })}
      </svg>
      <div className="mt-2 flex justify-between text-[11px] text-ink-faint">
        <span>{series[0]?.date.slice(5)}</span><span>{series[series.length - 1]?.date.slice(5)}</span>
      </div>
      {hover !== null && (
        <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded-lg bg-ink px-3 py-1.5 text-xs text-white">
          {series[hover].date}: {money(series[hover].revenue)}, {series[hover].orders} order{series[hover].orders === 1 ? "" : "s"}
        </div>
      )}
    </div>
  );
}

export default function Overview() {
  const { shop } = useShop();
  const [days, setDays] = useState(30);
  const { data: s, loading } = useApi(`/seller/stats?days=${days}`, [days]);
  const nav = useNavigate();
  if (loading || !s) return <PageLoading />;

  const tiles = [
    ["Revenue", money(s.revenue), `last ${days} days, excluding cancelled`],
    ["Orders", s.orders, `${s.ai_orders} placed through the AI assistant`],
    ["Average order", money(s.avg_order_value), `${s.cancelled} cancelled`],
    ["Waiting to confirm", s.status_counts.pending || 0, "pending orders"],
  ];

  return (
    <div>
      <PageTitle title={`Hello, ${shop.name}`} sub="Here is how your shop is doing."
        action={
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="field h-9 w-auto rounded-full text-[13px]" aria-label="Period">
            <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
          </select>
        } />

      <button onClick={() => nav("/seller/assistant?ask=What needs my attention today?")}
        className="mb-6 flex w-full items-center gap-4 rounded-2xl bg-ai-500 p-5 text-left text-white hover:bg-ai-600">
        <Sparkles className="shrink-0" />
        <span className="flex-1"><b className="block">Ask: "What needs my attention today?"</b><span className="text-sm text-white/80">The operations assistant checks orders, stock and tickets for you.</span></span>
        <ArrowRight />
      </button>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="panel p-5">
            <p className="text-sm text-ink-soft">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold sm:text-3xl">{value}</p>
            <p className="mt-1 text-xs text-ink-faint">{sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <section className="panel p-5">
          <h2 className="font-sans text-base font-semibold">Revenue per day</h2>
          <div className="mt-4">{s.orders ? <RevenueChart series={s.series} /> : <p className="py-14 text-center text-sm text-ink-soft">No orders in this period yet.</p>}</div>
        </section>
        <section className="panel p-5">
          <h2 className="font-sans text-base font-semibold">Orders by status</h2>
          <ul className="mt-4 space-y-2">
            {["pending", "confirmed", "shipped", "delivered", "cancelled"].map((k) => (
              <li key={k}><Link to={`/seller/orders?status=${k}`} className="flex items-center justify-between rounded-xl px-2 py-1.5 hover:bg-canvas"><StatusChip status={k} /><b>{s.status_counts[k] || 0}</b></Link></li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="font-sans text-base font-semibold">Top products</h2>
          {s.top_products.length ? (
            <ul className="mt-3 divide-y divide-line">
              {s.top_products.map((t) => <li key={t.name} className="flex justify-between gap-3 py-2.5 text-sm"><span className="truncate">{t.name}</span><span className="shrink-0 text-ink-soft">{t.quantity} sold, <b className="text-ink">{money(t.revenue)}</b></span></li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-ink-soft">Your best sellers will show here.</p>}
        </section>
        <section className="panel p-5">
          <h2 className="flex items-center gap-2 font-sans text-base font-semibold"><AlertTriangle size={16} className="text-amber-600" /> Low stock (5 or less)</h2>
          {s.low_stock.length ? (
            <ul className="mt-3 divide-y divide-line">
              {s.low_stock.map((p) => <li key={p.id} className="flex justify-between py-2.5 text-sm"><Link to={`/seller/products/${p.id}`} className="truncate hover:underline">{p.name}{p.variant && `, ${p.variant}`}</Link><b className={p.stock === 0 ? "text-red-600" : ""}>{p.stock}</b></li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-ink-soft">{s.product_count ? "Everything is well stocked." : <>No products yet. <Link to="/seller/products/new" className="font-semibold underline">Add your first product</Link></>}</p>}
          {s.open_tickets > 0 && <Link to="/seller/tickets" className="mt-4 block rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{s.open_tickets} open support ticket{s.open_tickets > 1 ? "s" : ""} waiting for you</Link>}
        </section>
      </div>
    </div>
  );
}
