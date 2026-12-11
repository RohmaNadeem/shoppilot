import { LifeBuoy, PackageX, Star } from "lucide-react";
import ReviewForm from "../components/ReviewForm";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Empty, ErrorNote, Modal, PageLoading, ProductImage, StatusChip } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { dateTime, money } from "../lib/format";

const STEPS = ["pending", "confirmed", "shipped", "delivered"];

function TicketModal({ order, onClose, onDone }) {
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    try {
      await api("/me/tickets", { method: "POST", body: { order_number: order.number, subject, details } });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <Modal open title={`Get help with ${order.number}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">Your message goes to {order.shop.name}. Their reply appears under Account, Support tickets.</p>
        <div><label className="label" htmlFor="t-sub">What is the problem?</label><input id="t-sub" required minLength={3} className="field" placeholder="e.g. Wrong size delivered" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div><label className="label" htmlFor="t-det">Details</label><textarea id="t-det" rows={4} className="field" value={details} onChange={(e) => setDetails(e.target.value)} /></div>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-dark">Send to the shop</button>
      </form>
    </Modal>
  );
}

export default function OrderDetail() {
  const { number } = useParams();
  const { data: o, loading, error, reload } = useApi(`/me/orders/${number}`, [number]);
  const { toast, openChat } = useApp();
  const [reviewing, setReviewing] = useState(null); // { product, existing }
  const [ticket, setTicket] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (loading) return <PageLoading />;
  if (error || !o)
    return (
      <div className="container-x py-16">
        <Empty icon={PackageX} title="Order not found" action={<Link to="/seller/orders" className="btn btn-ghost">Go to Seller Center orders</Link>}>
          This page only shows orders you bought with this account. If a customer bought it from your shop, you'll find it in Seller Center, under Orders.
        </Empty>
      </div>
    );

  const step = STEPS.indexOf(o.status);
  async function cancel() {
    try {
      await api(`/me/orders/${o.number}/cancel`, { method: "POST", body: { reason: "Cancelled from My orders" } });
      toast("Order cancelled");
      setConfirmCancel(false);
      reload();
    } catch (e) {
      toast(e.message, "error");
    }
  }

  return (
    <div className="container-x max-w-4xl py-8">
      <Link to="/account/orders" className="text-sm text-ink-soft hover:text-ink">Back to my orders</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Order {o.number}</h1>
        <StatusChip status={o.status} />
      </div>
      <p className="mt-1 text-sm text-ink-soft">From <Link to={`/s/${o.shop.slug}`} className="font-semibold text-ink underline">{o.shop.name}</Link>, placed {dateTime(o.created_at)}{o.source === "ai_agent" && " by the AI assistant"}</p>

      {o.status !== "cancelled" && (
        <ol className="mt-6 grid grid-cols-4 gap-2">
          {STEPS.map((s, i) => (
            <li key={s}>
              <div className={`h-1.5 rounded-full ${i <= step ? "bg-ember-500" : "bg-line"}`} />
              <p className={`mt-2 text-xs font-semibold capitalize ${i <= step ? "text-ink" : "text-ink-faint"}`}>{s}</p>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-6 grid gap-5 md:grid-cols-[1.4fr_1fr]">
        <section className="panel h-fit divide-y divide-line">
          {o.items.map((i) => (
            <div key={i.product_id + i.name} className="flex gap-4 p-4">
              <Link to={`/p/${i.product_id}`}><ProductImage src={i.image_url} alt={i.name} className="h-20 w-20 rounded-xl" /></Link>
              <div className="flex-1">
                <p className="font-semibold">{i.name}</p>
                <p className="text-sm text-ink-soft">{i.quantity} x {money(i.unit_price)}</p>
                {o.status === "delivered" && (
                  <button className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-700 hover:bg-amber-100"
                    onClick={async () => {
                      const mine = await api(`/me/reviews/${i.product_id}`).catch(() => ({ review: null }));
                      setReviewing({ product: { id: i.product_id, name: i.name, image: i.image_url }, existing: mine.review });
                    }}>
                    <Star size={14} className="fill-amber-400 text-amber-400" /> {i.reviewed ? "Edit your review" : "Rate this product"}
                  </button>
                )}
              </div>
              <p className="font-semibold">{money(i.quantity * i.unit_price)}</p>
            </div>
          ))}
          <dl className="space-y-1.5 p-4 text-sm">
            <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd>{money(o.subtotal)}</dd></div>
            {o.discount_amount > 0 && <div className="flex justify-between text-ember-600"><dt>Voucher {o.discount_code}</dt><dd>-{money(o.discount_amount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-ink-soft">Delivery</dt><dd>{o.shipping_fee ? money(o.shipping_fee) : "Free"}</dd></div>
            <div className="flex justify-between pt-2 text-base font-bold"><dt>Total, cash on delivery</dt><dd>{money(o.total)}</dd></div>
          </dl>
        </section>

        <div className="space-y-5">
          <section className="panel p-5 text-sm">
            <h2 className="mb-2 font-sans text-base font-semibold">Delivery</h2>
            <p className="font-semibold">{o.customer_name}</p>
            <p className="text-ink-soft">{o.shipping_address}</p>
            <p className="text-ink-soft">{o.customer_phone}</p>
            {o.tracking_number && <p className="mt-2">Tracking: <b>{o.tracking_number}</b></p>}
            <p className="mt-2">Payment: <b>{o.payment_status === "paid" ? "Paid in cash" : "Cash on delivery"}</b></p>
          </section>
          <section className="panel p-5">
            <h2 className="mb-3 font-sans text-base font-semibold">Timeline</h2>
            <ol className="space-y-3 border-l-2 border-line pl-4">
              {o.events.slice().reverse().map((e, i) => (
                <li key={i} className="text-sm"><p className="font-semibold capitalize">{e.status}</p><p className="text-ink-soft">{e.note}</p><p className="text-xs text-ink-faint">{dateTime(e.created_at)}</p></li>
              ))}
            </ol>
          </section>
          <div className="flex flex-wrap gap-2">
            {["pending", "confirmed"].includes(o.status) && <button className="btn btn-ghost btn-sm" onClick={() => setConfirmCancel(true)}>Cancel order</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setTicket(true)}><LifeBuoy size={14} /> Need help</button>
            <button className="btn btn-ai btn-sm" onClick={() => openChat(`Where is my order ${o.number}?`, true)}>Ask the assistant</button>
          </div>
        </div>
      </div>

      <Modal open={confirmCancel} title="Cancel this order?" onClose={() => setConfirmCancel(false)}>
        <p className="text-sm text-ink-soft">{o.shop.name} will be told, and the items go back into stock. This cannot be undone.</p>
        <div className="mt-5 flex gap-2"><button className="btn btn-dark" onClick={cancel}>Yes, cancel it</button><button className="btn btn-ghost" onClick={() => setConfirmCancel(false)}>Keep my order</button></div>
      </Modal>
      {reviewing && <ReviewForm product={reviewing.product} existing={reviewing.existing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); toast("Thanks for your review"); reload(); }} />}
      {ticket && <TicketModal order={o} onClose={() => setTicket(false)} onDone={() => { setTicket(false); toast("Sent to the shop. Check Account for their reply."); }} />}
    </div>
  );
}
