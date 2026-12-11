import { Minus, Plus, ShoppingBag, Tag, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Empty, ErrorNote, PageLoading, ProductImage } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { money } from "../lib/format";

export default function Cart() {
  const { data: cart, loading, setData } = useApi("/me/cart");
  const { refreshCart, toast } = useApp();
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const nav = useNavigate();

  async function run(promise) {
    try {
      const next = await promise;
      setData(next.cart || next);
      refreshCart();
      return next;
    } catch (e) {
      toast(e.message, "error");
      return null;
    }
  }

  async function applyCode(e) {
    e.preventDefault();
    setCodeError("");
    try {
      const r = await api("/me/cart/vouchers", { method: "POST", body: { code } });
      setData(r.cart);
      setCode("");
      toast(`Voucher applied to ${r.applied.map((a) => a.shop).join(", ")}`);
    } catch (err) {
      setCodeError(err.message);
    }
  }

  if (loading) return <PageLoading />;
  if (!cart?.shops.length)
    return (
      <div className="container-x py-12">
        <Empty icon={ShoppingBag} title="Your cart is empty" action={<Link to="/" className="btn btn-dark">Start shopping</Link>}>
          You can also ask the assistant to find products and add them for you.
        </Empty>
      </div>
    );

  const blocked = cart.shops.some((g) => g.items.some((i) => !i.available) || g.voucher?.invalid);

  return (
    <div className="container-x py-8">
      <h1 className="text-3xl font-bold">Your cart</h1>
      <p className="mt-1 text-sm text-ink-soft">{cart.count} item{cart.count === 1 ? "" : "s"} from {cart.shops.length} shop{cart.shops.length === 1 ? "" : "s"}. Each shop ships its own order.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {cart.shops.map((g) => (
            <section key={g.shop.id} className="panel overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line bg-canvas/60 px-5 py-3">
                <Link to={`/s/${g.shop.slug}`} className="font-semibold hover:underline">{g.shop.name}</Link>
                {g.voucher && (
                  <span className={`chip ${g.voucher.invalid ? "bg-red-50 text-red-700" : "bg-ember-50 text-ember-700"}`}>
                    <Tag size={12} /> {g.voucher.code} {g.voucher.invalid ? "no longer valid" : `-${money(g.discount)}`}
                    <button aria-label="Remove voucher" onClick={() => run(api(`/me/cart/vouchers/${g.shop.id}`, { method: "DELETE" }))}><X size={12} /></button>
                  </span>
                )}
              </div>
              <ul className="divide-y divide-line">
                {g.items.map((i) => (
                  <li key={i.product_id} className="flex gap-4 p-4 sm:p-5">
                    <Link to={`/p/${i.product_id}`} className="shrink-0"><ProductImage src={i.image} alt={i.name} className="h-24 w-24 rounded-xl" /></Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/p/${i.product_id}`} className="line-clamp-2 font-semibold hover:underline">{i.name}</Link>
                      {i.variant && <p className="text-sm text-ink-soft">{i.variant}</p>}
                      {!i.available && <p className="mt-1 text-sm font-semibold text-red-600">Only {i.stock} left. Lower the quantity.</p>}
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="flex h-9 items-center rounded-full border border-line">
                          <button className="grid h-9 w-9 place-items-center" aria-label="Less" onClick={() => run(api(`/me/cart/items/${i.product_id}`, { method: "PATCH", body: { quantity: i.quantity - 1 } }))}><Minus size={14} /></button>
                          <span className="w-6 text-center text-sm font-semibold">{i.quantity}</span>
                          <button className="grid h-9 w-9 place-items-center" aria-label="More" onClick={() => run(api(`/me/cart/items/${i.product_id}`, { method: "PATCH", body: { quantity: i.quantity + 1 } }))}><Plus size={14} /></button>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold">{money(i.line_total)}</span>
                          <button aria-label={`Remove ${i.name}`} className="text-ink-faint hover:text-red-600" onClick={() => run(api(`/me/cart/items/${i.product_id}`, { method: "DELETE" }))}><Trash2 size={17} /></button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap justify-between gap-2 border-t border-line px-5 py-3 text-sm text-ink-soft">
                <span>Delivery from {g.shop.name}: <b className="text-ink">{g.shipping ? money(g.shipping) : "Free"}</b>
                  {g.free_shipping_over > 0 && g.shipping > 0 && <> (free over {money(g.free_shipping_over)})</>}</span>
                <span>Shop total: <b className="text-ink">{money(g.total)}</b></span>
              </div>
            </section>
          ))}
        </div>

        <aside className="h-fit space-y-4 lg:sticky lg:top-40">
          <form onSubmit={applyCode} className="panel p-5">
            <label className="label" htmlFor="code">Voucher code</label>
            <div className="flex gap-2">
              <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Enter a code" className="field" />
              <button className="btn btn-ghost" disabled={!code}>Apply</button>
            </div>
            <div className="mt-2"><ErrorNote>{codeError}</ErrorNote></div>
          </form>
          <div className="panel p-5">
            <h2 className="text-lg font-bold">Order summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-soft">Subtotal</dt><dd>{money(cart.subtotal)}</dd></div>
              {cart.discount > 0 && <div className="flex justify-between text-ember-600"><dt>Vouchers</dt><dd>-{money(cart.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-ink-soft">Delivery</dt><dd>{cart.shipping ? money(cart.shipping) : "Free"}</dd></div>
              <div className="flex justify-between border-t border-line pt-3 text-base font-bold"><dt>Total</dt><dd>{money(cart.total)}</dd></div>
            </dl>
            <button className="btn btn-ember mt-5 w-full" disabled={blocked} onClick={() => nav("/checkout")}>Go to checkout</button>
            {blocked && <p className="mt-2 text-xs text-red-600">Fix the items marked in red first.</p>}
            <p className="mt-3 text-center text-xs text-ink-soft">Payment: cash on delivery</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
