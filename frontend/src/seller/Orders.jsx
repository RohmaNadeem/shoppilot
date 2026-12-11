import { Receipt, Search } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Empty, ErrorNote, Modal, PageLoading, ProductImage, StatusChip } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { dateTime, money } from "../lib/format";
import { PageTitle } from "./SellerLayout";

const NEXT = {
  pending: [["confirmed", "Confirm order"], ["cancelled", "Cancel"]],
  confirmed: [["shipped", "Mark as shipped"], ["cancelled", "Cancel"]],
  shipped: [["delivered", "Mark as delivered (cash collected)"]],
};

function OrderModal({ order, onClose, onChanged }) {
  const { toast } = useApp();
  const [tracking, setTracking] = useState(order.tracking_number || "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  async function move(status) {
    setError("");
    try {
      const o = await api(`/seller/orders/${order.number}`, { method: "PATCH", body: { status, tracking_number: tracking, note } });
      toast(`Order ${o.number} is now ${o.status}`);
      onChanged(o);
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal open wide title={`Order ${order.number}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 text-sm"><StatusChip status={order.status} /><span className="text-ink-soft">{dateTime(order.created_at)}</span>{order.source === "ai_agent" && <span className="chip bg-ai-50 text-ai-700">Placed by AI</span>}</div>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div className="space-y-3">
          {order.items.map((i, n) => (
            <div key={n} className="flex gap-3 text-sm"><ProductImage src={i.image_url} alt="" className="h-14 w-14 rounded-lg" /><div><p className="font-semibold">{i.name}</p><p className="text-ink-soft">{i.quantity} x {money(i.unit_price)}</p></div></div>
          ))}
          <dl className="space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
            {order.discount_amount > 0 && <div className="flex justify-between"><dt className="text-ink-soft">Voucher {order.discount_code}</dt><dd>-{money(order.discount_amount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-ink-soft">Delivery</dt><dd>{money(order.shipping_fee)}</dd></div>
            <div className="flex justify-between font-bold"><dt>Collect in cash</dt><dd>{money(order.total)}</dd></div>
          </dl>
        </div>
        <div className="space-y-1 rounded-xl bg-canvas p-4 text-sm">
          <p className="font-semibold">{order.customer_name}</p>
          <p>{order.customer_phone}</p>
          <p className="text-ink-soft">{order.customer_email}</p>
          <p className="pt-2">{order.shipping_address}</p>
          {order.note && <p className="pt-2"><b>Note:</b> {order.note}</p>}
          <p className="pt-2">Payment: <b>{order.payment_status === "paid" ? "Cash collected" : "Cash on delivery, unpaid"}</b></p>
        </div>
      </div>
      {NEXT[order.status] && (
        <div className="mt-6 space-y-3 border-t border-line pt-5">
          {order.status === "confirmed" && <div><label className="label" htmlFor="trk">Tracking number (optional)</label><input id="trk" className="field" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. TCS 1234567890" /></div>}
          <div><label className="label" htmlFor="nt">Note for the customer (optional)</label><input id="nt" className="field" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex flex-wrap gap-2">
            {NEXT[order.status].map(([s, label]) => <button key={s} onClick={() => move(s)} className={`btn btn-sm ${s === "cancelled" ? "btn-ghost" : "btn-dark"}`}>{label}</button>)}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") || "";
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const { data, loading, reload } = useApi(`/seller/orders?status=${status}&q=${encodeURIComponent(query)}`, [status, query]);
  const [open, setOpen] = useState(null);
  return (
    <div>
      <PageTitle title="Orders" sub="Confirm, ship and deliver. Customers see every step." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[["", "All"], ["pending", "Pending"], ["confirmed", "Confirmed"], ["shipped", "Shipped"], ["delivered", "Delivered"], ["cancelled", "Cancelled"]].map(([k, l]) => (
          <button key={k} onClick={() => setParams(k ? { status: k } : {})} className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${status === k ? "bg-ink text-white" : "bg-white ring-1 ring-line"}`}>{l}</button>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); setQuery(q); }} className="relative ml-auto w-full sm:w-64">
          <Search size={15} className="absolute left-3.5 top-3 text-ink-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Order number or name" className="field h-10 rounded-full pl-9" />
        </form>
      </div>
      {loading ? <PageLoading /> : !data.length ? <Empty icon={Receipt} title="No orders here">New orders appear here as soon as a customer checks out.</Empty> : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-ink-soft"><th className="px-4 py-3 font-semibold">Order</th><th className="px-4 py-3 font-semibold">Customer</th><th className="px-4 py-3 font-semibold">Items</th><th className="px-4 py-3 font-semibold">Total</th><th className="px-4 py-3 font-semibold">Status</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.map((o) => (
                <tr key={o.number} onClick={() => setOpen(o)} className="cursor-pointer hover:bg-canvas/60">
                  <td className="px-4 py-3"><button className="font-semibold underline-offset-2 hover:underline" onClick={() => setOpen(o)}>{o.number}</button><span className="block text-xs text-ink-soft">{dateTime(o.created_at)}</span></td>
                  <td className="px-4 py-3">{o.customer_name}<span className="block text-xs text-ink-soft">{o.customer_phone}</span></td>
                  <td className="px-4 py-3">{o.items.reduce((n, i) => n + i.quantity, 0)}</td>
                  <td className="px-4 py-3 font-semibold">{money(o.total)}</td>
                  <td className="px-4 py-3"><div className="flex items-center gap-1.5"><StatusChip status={o.status} />{o.source === "ai_agent" && <span className="chip bg-ai-50 text-ai-700">AI</span>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <OrderModal order={open} onClose={() => setOpen(null)} onChanged={(o) => { setOpen(o); reload(); }} />}
    </div>
  );
}
