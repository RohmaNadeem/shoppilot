import { BookOpen, Package, Sparkles } from "lucide-react";
import { useState } from "react";
import { ErrorNote } from "../components/ui";
import { api } from "../lib/api";
import { useApp } from "../lib/app";

const slugify = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export default function Onboarding({ onCreated }) {
  const { toast } = useApp();
  const [form, setForm] = useState({ name: "", slug: "", tagline: "", city: "", contact_phone: "", shipping_fee: 200, free_shipping_over: 0 });
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value, ...(k === "name" && !slugTouched ? { slug: slugify(e.target.value) } : {}) }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/seller/shop", { method: "POST", body: { ...form, shipping_fee: Number(form.shipping_fee || 0), free_shipping_over: Number(form.free_shipping_over || 0) } });
      toast("Your shop is open");
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    [Package, "Add products with photos", "Customers see them on the marketplace right away."],
    [BookOpen, "Upload your policies", "Returns, delivery and size guides become the AI's knowledge."],
    [Sparkles, "Let the assistants work", "One answers customers, one helps you run orders and stock."],
  ];

  return (
    <div className="container-x grid gap-8 py-10 lg:grid-cols-[1fr_1.1fr]">
      <div className="lg:pt-6">
        <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">Open your shop on ShopPilot</h1>
        <p className="mt-4 max-w-md text-ink-soft">Free to open. Customers pay cash on delivery, and you ship your own orders.</p>
        <ol className="mt-8 space-y-5">
          {steps.map(([Icon, t, d], i) => (
            <li key={t} className="flex gap-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white ring-1 ring-line"><Icon size={18} /></span>
              <div><p className="font-semibold">{i + 1}. {t}</p><p className="text-sm text-ink-soft">{d}</p></div>
            </li>
          ))}
        </ol>
      </div>
      <form onSubmit={submit} className="panel grid gap-4 p-6 sm:grid-cols-2 sm:p-8">
        <div className="sm:col-span-2"><label className="label" htmlFor="s-name">Shop name</label><input id="s-name" required minLength={2} className="field" value={form.name} onChange={set("name")} /></div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="s-slug">Shop link</label>
          <div className="flex items-center rounded-xl border border-line bg-canvas pl-3.5 text-sm text-ink-soft focus-within:border-ink">
            <span className="whitespace-nowrap">{window.location.host}/s/</span>
            <input id="s-slug" required minLength={3} className="h-11 min-w-0 flex-1 rounded-r-xl bg-white px-2 text-ink focus:outline-none" value={form.slug}
              onChange={(e) => { setSlugTouched(true); setForm({ ...form, slug: slugify(e.target.value) }); }} />
          </div>
          <p className="hint">This cannot be changed later.</p>
        </div>
        <div className="sm:col-span-2"><label className="label" htmlFor="s-tag">One line about your shop</label><input id="s-tag" className="field" placeholder="e.g. Handmade leather bags from Lahore" value={form.tagline} onChange={set("tagline")} /></div>
        <div><label className="label" htmlFor="s-city">City</label><input id="s-city" className="field" value={form.city} onChange={set("city")} /></div>
        <div><label className="label" htmlFor="s-phone">Contact phone</label><input id="s-phone" className="field" value={form.contact_phone} onChange={set("contact_phone")} /></div>
        <div><label className="label" htmlFor="s-fee">Delivery fee (Rs.)</label><input id="s-fee" type="number" min="0" className="field" value={form.shipping_fee} onChange={set("shipping_fee")} /></div>
        <div><label className="label" htmlFor="s-free">Free delivery over (Rs.)</label><input id="s-free" type="number" min="0" className="field" value={form.free_shipping_over} onChange={set("free_shipping_over")} /><p className="hint">0 means never free.</p></div>
        <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote></div>
        <div className="sm:col-span-2"><button className="btn btn-ember w-full" disabled={busy}>{busy ? "Opening your shop" : "Open my shop"}</button></div>
      </form>
    </div>
  );
}
