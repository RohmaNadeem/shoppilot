import { CheckCircle2, Package } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Empty, PageLoading, ProductImage, StatusChip } from "../components/ui";
import { useApi } from "../lib/app";
import { money, shortDate } from "../lib/format";

const TABS = [["", "All"], ["pending", "Pending"], ["confirmed", "Confirmed"], ["shipped", "Shipped"], ["delivered", "Delivered"], ["cancelled", "Cancelled"]];

export default function Orders() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState("");
  const { data, loading } = useApi(`/me/orders?status=${status}`, [status]);
  const placed = params.get("placed")?.split(",").filter(Boolean) || [];

  return (
    <div className="container-x max-w-4xl py-8">
      {placed.length > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl bg-leaf-50 p-5 text-leaf-600">
          <CheckCircle2 className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Thank you, your order{placed.length > 1 ? "s were" : " was"} placed.</p>
            <p className="text-sm">Order number{placed.length > 1 ? "s" : ""}: {placed.join(", ")}. Keep cash ready for delivery.</p>
          </div>
        </div>
      )}
      <h1 className="text-3xl font-bold">My orders</h1>
      <div className="rail mt-5 flex gap-2 overflow-x-auto">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setStatus(k)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${status === k ? "bg-ink text-white" : "bg-white ring-1 ring-line"}`}>{l}</button>
        ))}
      </div>
      <div className="mt-5 space-y-3">
        {loading ? <PageLoading /> : !data?.length ? (
          <Empty icon={Package} title="No orders here" action={<Link to="/" className="btn btn-dark">Start shopping</Link>}>Orders you place, on the site or through the assistant, show up here.</Empty>
        ) : data.map((o) => (
          <Link key={o.number} to={`/account/orders/${o.number}`} className="block rounded-2xl bg-white p-4 ring-1 ring-line hover:ring-ink sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><b>{o.number}</b> <span className="text-ink-soft">from {o.shop.name}, {shortDate(o.created_at)}</span></p>
              <div className="flex items-center gap-2">{o.source === "ai_agent" && <span className="chip bg-ai-50 text-ai-700">Placed by AI</span>}<StatusChip status={o.status} /></div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-4">
              <div className="flex -space-x-2">{o.items.slice(0, 5).map((i, n) => <ProductImage key={n} src={i.image_url} alt={i.name} className="h-12 w-12 rounded-lg ring-2 ring-white" />)}</div>
              <p className="text-right text-sm"><span className="block text-ink-soft">{o.items.reduce((n, i) => n + i.quantity, 0)} items</span><b>{money(o.total)}</b></p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
