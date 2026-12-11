import { Heart, LifeBuoy, MapPin, Pencil, Trash2, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AddressForm from "../components/AddressForm";
import { ProductGrid } from "../components/ProductCard";
import { Empty, PageLoading } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { shortDate } from "../lib/format";

function Profile() {
  const { me, refreshMe, toast } = useApp();
  const [form, setForm] = useState({ full_name: "", phone: "" });
  useEffect(() => { if (me) setForm({ full_name: me.full_name || "", phone: me.phone || "" }); }, [me]);
  async function save(e) {
    e.preventDefault();
    await api("/me", { method: "PATCH", body: form });
    await refreshMe();
    toast("Profile saved");
  }
  return (
    <form onSubmit={save} className="panel grid gap-4 p-6 sm:grid-cols-2">
      <h2 className="flex items-center gap-2 text-lg font-bold sm:col-span-2"><User size={18} /> Profile</h2>
      <div><label className="label" htmlFor="p-name">Full name</label><input id="p-name" className="field" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
      <div><label className="label" htmlFor="p-phone">Phone</label><input id="p-phone" className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
      <div className="sm:col-span-2"><p className="label">Email</p><p className="text-sm text-ink-soft">{me?.email}</p></div>
      <div><button className="btn btn-dark btn-sm">Save profile</button></div>
    </form>
  );
}

function Addresses() {
  const { data, loading, reload } = useApi("/me/addresses");
  const [editing, setEditing] = useState(null); // null, "new" or an address
  if (loading) return null;
  return (
    <section className="panel p-6">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold"><MapPin size={18} /> Addresses</h2>
        {!editing && <button className="btn btn-ghost btn-sm" onClick={() => setEditing("new")}>Add address</button>}
      </div>
      {editing ? (
        <div className="mt-5"><AddressForm initial={editing === "new" ? null : editing} onSaved={() => { setEditing(null); reload(); }} onCancel={() => setEditing(null)} /></div>
      ) : data.length === 0 ? (
        <p className="mt-4 text-sm text-ink-soft">No saved addresses. Add one to check out faster, and so the assistant can order for you.</p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {data.map((a) => (
            <li key={a.id} className="rounded-2xl border border-line p-4 text-sm">
              <p className="flex items-center justify-between font-semibold">{a.full_name}<span className="chip bg-canvas">{a.is_default ? "Default" : a.label}</span></p>
              <p className="mt-1 text-ink-soft">{a.one_line}</p>
              <p className="text-ink-soft">{a.phone}</p>
              <div className="mt-3 flex gap-3">
                <button className="inline-flex items-center gap-1 text-xs font-semibold" onClick={() => setEditing(a)}><Pencil size={12} /> Edit</button>
                <button className="inline-flex items-center gap-1 text-xs font-semibold text-red-600" onClick={async () => { await api(`/me/addresses/${a.id}`, { method: "DELETE" }); reload(); }}><Trash2 size={12} /> Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Tickets() {
  const { data, loading } = useApi("/me/tickets");
  if (loading) return null;
  return (
    <section className="panel p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold"><LifeBuoy size={18} /> Support tickets</h2>
      {data.length === 0 ? <p className="mt-4 text-sm text-ink-soft">No tickets. Open one from an order page, or ask the assistant.</p> : (
        <ul className="mt-4 space-y-3">
          {data.map((t) => (
            <li key={t.id} className="rounded-2xl border border-line p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{t.subject}</p>
                <span className={`chip ${t.status === "open" ? "bg-amber-100 text-amber-800" : "bg-leaf-50 text-leaf-600"}`}>{t.status === "open" ? "Waiting for the shop" : "Resolved"}</span>
              </div>
              <p className="mt-1 text-ink-soft">{t.shop.name}{t.order_number && `, order ${t.order_number}`}, {shortDate(t.created_at)}</p>
              {t.details && <p className="mt-2">{t.details}</p>}
              {t.resolution_note && <p className="mt-3 rounded-xl bg-leaf-50 p-3 text-leaf-600"><b>Reply from {t.shop.name}:</b> {t.resolution_note}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Account() {
  const { me } = useApp();
  if (!me) return <PageLoading />;
  return (
    <div className="container-x max-w-4xl space-y-5 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Your account</h1>
        <div className="flex gap-2"><Link to="/account/orders" className="btn btn-ghost btn-sm">My orders</Link><Link to="/account/wishlist" className="btn btn-ghost btn-sm">Wishlist</Link></div>
      </div>
      <Profile />
      <Addresses />
      <Tickets />
    </div>
  );
}

export function Wishlist() {
  const { data, loading } = useApi("/me/wishlist");
  if (loading) return <PageLoading />;
  return (
    <div className="container-x py-8">
      <h1 className="mb-6 text-3xl font-bold">Wishlist</h1>
      {data.length ? <ProductGrid items={data} /> : <Empty icon={Heart} title="Nothing saved yet" action={<Link to="/" className="btn btn-dark">Browse products</Link>}>Tap the heart on any product to save it here.</Empty>}
    </div>
  );
}
