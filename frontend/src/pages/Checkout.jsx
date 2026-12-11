import { Banknote, CheckCircle2, MapPin, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import AddressForm from "../components/AddressForm";
import { ErrorNote, PageLoading, ProductImage } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { money } from "../lib/format";

export default function Checkout() {
  const cart = useApi("/me/cart");
  const addresses = useApi("/me/addresses");
  const { refreshCart } = useApp();
  const [addressId, setAddressId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    if (addresses.data?.length && !addressId) setAddressId(addresses.data[0].id);
  }, [addresses.data, addressId]);

  if (cart.loading || addresses.loading) return <PageLoading />;
  if (!cart.data?.shops.length) return <Navigate to="/cart" replace />;

  async function place() {
    setBusy(true);
    setError("");
    try {
      const r = await api("/me/checkout", { method: "POST", body: { address_id: addressId, note } });
      await refreshCart();
      nav(`/account/orders?placed=${r.orders.map((o) => o.number).join(",")}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const c = cart.data;
  return (
    <div className="container-x py-8">
      <h1 className="text-3xl font-bold">Checkout</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <section className="panel p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold"><MapPin size={18} /> Delivery address</h2>
            {addresses.data.length > 0 && !adding && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {addresses.data.map((a) => (
                  <label key={a.id} className={`cursor-pointer rounded-2xl border-2 p-4 text-sm ${addressId === a.id ? "border-ink" : "border-line"}`}>
                    <input type="radio" name="address" className="sr-only" checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
                    <span className="flex items-center justify-between font-semibold">{a.full_name}<span className="chip bg-canvas">{a.label}</span></span>
                    <span className="mt-1 block text-ink-soft">{a.one_line}</span>
                    <span className="block text-ink-soft">{a.phone}</span>
                  </label>
                ))}
                <button onClick={() => setAdding(true)} className="grid min-h-24 place-items-center rounded-2xl border-2 border-dashed border-line text-sm font-semibold text-ink-soft hover:border-ink hover:text-ink">
                  <span className="flex items-center gap-2"><Plus size={16} /> New address</span>
                </button>
              </div>
            )}
            {(adding || addresses.data.length === 0) && (
              <div className="mt-4">
                <AddressForm onSaved={async (a) => { await addresses.reload(); setAddressId(a.id); setAdding(false); }}
                  onCancel={addresses.data.length ? () => setAdding(false) : null} />
              </div>
            )}
          </section>

          <section className="panel p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold"><Banknote size={18} /> Payment</h2>
            <div className="mt-4 flex items-center gap-3 rounded-2xl border-2 border-ink p-4">
              <CheckCircle2 className="text-leaf-600" size={20} />
              <div><p className="font-semibold">Cash on delivery</p><p className="text-sm text-ink-soft">Pay {money(c.total)} in cash to the courier. Each shop's parcel is paid separately.</p></div>
            </div>
          </section>

          <section className="panel p-5 sm:p-6">
            <label className="label" htmlFor="note">Note for the shops (optional)</label>
            <textarea id="note" rows={2} maxLength={500} className="field" placeholder="e.g. Please call before delivery" value={note} onChange={(e) => setNote(e.target.value)} />
          </section>
        </div>

        <aside className="h-fit space-y-4 lg:sticky lg:top-40">
          <div className="panel p-5">
            <h2 className="text-lg font-bold">{c.shops.length} order{c.shops.length > 1 ? "s" : ""} will be placed</h2>
            <div className="mt-4 space-y-4">
              {c.shops.map((g) => (
                <div key={g.shop.id} className="rounded-xl bg-canvas p-3">
                  <p className="text-sm font-semibold">{g.shop.name}</p>
                  <div className="mt-2 flex -space-x-2">
                    {g.items.slice(0, 5).map((i) => <ProductImage key={i.product_id} src={i.image} alt={i.name} className="h-10 w-10 rounded-lg ring-2 ring-canvas" />)}
                  </div>
                  <p className="mt-2 flex justify-between text-sm"><span className="text-ink-soft">{g.items.reduce((n, i) => n + i.quantity, 0)} items{g.discount > 0 && `, voucher -${money(g.discount)}`}, delivery {g.shipping ? money(g.shipping) : "free"}</span><b>{money(g.total)}</b></p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between border-t border-line pt-4 text-lg font-bold"><span>Total</span><span>{money(c.total)}</span></div>
            <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>
            <button className="btn btn-ember mt-4 w-full" disabled={!addressId || busy || adding} onClick={place}>{busy ? "Placing order" : "Place order"}</button>
            <Link to="/cart" className="mt-3 block text-center text-sm text-ink-soft hover:text-ink">Back to cart</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
