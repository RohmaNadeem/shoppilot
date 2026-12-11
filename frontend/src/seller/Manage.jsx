// Seller pages: vouchers, knowledge base, support tickets, reviews, shop settings, AI assistant.
import { BookOpen, FileText, ImagePlus, LifeBuoy, Sparkles, Star, TicketPercent, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ChatPanel from "../components/ChatPanel";
import { Empty, ErrorNote, PageLoading, Spinner, Stars } from "../components/ui";
import { api, uploadImage } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { money, shortDate } from "../lib/format";
import { PageTitle, useShop } from "./SellerLayout";

// ---------------------------------------------------------------------------- vouchers
export function Vouchers() {
  const { data, loading, reload } = useApi("/seller/vouchers");
  const { toast } = useApp();
  const [form, setForm] = useState({ code: "", percent: 10, min_order: 0, max_uses: 0, is_public: true, is_active: true });
  const [error, setError] = useState("");
  async function create(e) {
    e.preventDefault();
    setError("");
    try {
      await api("/seller/vouchers", { method: "POST", body: { ...form, percent: Number(form.percent), min_order: Number(form.min_order || 0), max_uses: Number(form.max_uses || 0) } });
      toast(`Voucher ${form.code.toUpperCase()} created`);
      setForm({ ...form, code: "" });
      reload();
    } catch (err) {
      setError(err.message);
    }
  }
  async function toggle(v, key) {
    await api(`/seller/vouchers/${v.id}`, { method: "PUT", body: { ...v, [key]: !v[key] } });
    reload();
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <div>
      <PageTitle title="Vouchers" sub="Percentage discounts for your shop. Public vouchers are shown on your shop page." />
      <form onSubmit={create} className="panel mb-5 grid items-end gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2"><label className="label" htmlFor="v-code">Code</label><input id="v-code" required minLength={3} pattern="[A-Za-z0-9_\-]+" className="field" value={form.code} onChange={set("code")} placeholder="EID20" /></div>
        <div><label className="label" htmlFor="v-pc">% off</label><input id="v-pc" required type="number" min="1" max="90" className="field" value={form.percent} onChange={set("percent")} /></div>
        <div><label className="label" htmlFor="v-min">Min order</label><input id="v-min" type="number" min="0" className="field" value={form.min_order} onChange={set("min_order")} /></div>
        <div><label className="label" htmlFor="v-max">Max uses</label><input id="v-max" type="number" min="0" className="field" value={form.max_uses} onChange={set("max_uses")} /><p className="hint">0 = unlimited</p></div>
        <button className="btn btn-ember mb-5">Create</button>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-ember-500" checked={form.is_public} onChange={set("is_public")} /> Show on my shop page</label>
        <div className="sm:col-span-2 lg:col-span-6"><ErrorNote>{error}</ErrorNote></div>
      </form>
      {loading ? <PageLoading /> : !data.length ? <Empty icon={TicketPercent} title="No vouchers yet">Create one above, or ask the operations assistant to make one for you.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((v) => (
            <div key={v.id} className={`panel p-5 ${v.is_active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between"><p className="font-mono text-lg font-bold">{v.code}</p><span className="font-display text-2xl font-extrabold text-ember-600">{v.percent}%</span></div>
              <p className="mt-1 text-sm text-ink-soft">{v.min_order ? `Min order ${money(v.min_order)}` : "No minimum"}. Used {v.used_count}{v.max_uses ? ` of ${v.max_uses}` : ""} times.</p>
              <div className="mt-4 flex gap-2">
                <button className="btn btn-ghost btn-sm" onClick={() => toggle(v, "is_active")}>{v.is_active ? "Turn off" : "Turn on"}</button>
                <button className="btn btn-quiet btn-sm" onClick={() => toggle(v, "is_public")}>{v.is_public ? "Public" : "Private"}</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------- knowledge base
export function Knowledge() {
  const { data, loading, reload } = useApi("/seller/documents");
  const { toast } = useApp();
  const [uploading, setUploading] = useState(false);
  const [question, setQuestion] = useState("");
  const [test, setTest] = useState(null);
  const input = useRef(null);

  async function upload(files) {
    setUploading(true);
    for (const f of Array.from(files)) {
      const form = new FormData();
      form.append("file", f);
      try {
        const r = await api("/seller/documents", { method: "POST", form });
        toast(`${r.filename}: ${r.chunk_count} chunks indexed`);
      } catch (e) {
        toast(`${f.name}: ${e.message}`, "error");
      }
    }
    setUploading(false);
    reload();
  }
  async function runTest(e) {
    e.preventDefault();
    setTest({ loading: true });
    setTest(await api("/seller/documents/test", { method: "POST", body: { question } }).catch((err) => ({ error: err.message })));
  }

  return (
    <div>
      <PageTitle title="Knowledge base" sub="Your policies, size guides and FAQs. The customer assistant answers only from these files and the ShopPilot help centre." />
      <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <button onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line bg-white px-6 py-10 text-center hover:border-ink">
            {uploading ? <Spinner /> : <Upload className="text-ink-soft" />}
            <span className="font-semibold">{uploading ? "Reading and indexing" : "Upload documents"}</span>
            <span className="text-sm text-ink-soft">PDF, TXT, MD or CSV, up to 10 MB. Uploading a file with the same name replaces it.</span>
          </button>
          <input ref={input} type="file" multiple hidden accept=".pdf,.txt,.md,.csv" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          {loading ? <PageLoading /> : !data.length ? (
            <Empty icon={BookOpen} title="No documents yet">Start with your return policy and delivery times. Without them, customers only get the ShopPilot minimum rules.</Empty>
          ) : (
            <ul className="panel divide-y divide-line">
              {data.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <FileText size={18} className="shrink-0 text-ai-600" />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{d.filename}</p><p className="text-xs text-ink-soft">{d.chunk_count} chunks, {d.characters.toLocaleString()} characters, {shortDate(d.created_at)}</p></div>
                  <button className="text-ink-faint hover:text-red-600" aria-label={`Delete ${d.filename}`} onClick={async () => { await api(`/seller/documents/${d.id}`, { method: "DELETE" }); reload(); }}><Trash2 size={16} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <section className="panel h-fit p-5">
          <h2 className="font-sans text-base font-semibold">Test what the assistant will read</h2>
          <p className="mt-1 text-sm text-ink-soft">Type a customer question to see which passages are retrieved and how similar they are. No AI is used for this test.</p>
          <form onSubmit={runTest} className="mt-4 flex gap-2">
            <input className="field" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Can I return a sale item?" required minLength={2} />
            <button className="btn btn-dark">Test</button>
          </form>
          {test?.loading && <div className="mt-4"><Spinner /></div>}
          {test?.error && <div className="mt-4"><ErrorNote>{test.error}</ErrorNote></div>}
          {test?.passages && (
            <div className="mt-4 space-y-3">
              <p className="text-xs text-ink-soft">Embedding model: {test.embedding}. Passages below similarity {test.threshold} are ignored.</p>
              {test.passages.length === 0 ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Nothing relevant. The assistant will say it does not know and offer a support ticket.</p> :
                test.passages.map((p, i) => (
                  <div key={i} className="rounded-xl bg-canvas p-3 text-sm">
                    <p className="mb-1 flex justify-between text-xs font-semibold"><span>{p.source}</span><span className="text-ai-600">similarity {p.score}</span></p>
                    <p className="line-clamp-6 whitespace-pre-line text-ink-soft">{p.text}</p>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- tickets
export function Tickets() {
  const [status, setStatus] = useState("open");
  const { data, loading, reload } = useApi(`/seller/tickets?status=${status}`, [status]);
  const [notes, setNotes] = useState({});
  const { toast } = useApp();
  async function resolve(t) {
    try {
      await api(`/seller/tickets/${t.id}`, { method: "PATCH", body: { resolution_note: notes[t.id] || "" } });
      toast("Ticket resolved. The customer can see your reply.");
      reload();
    } catch (e) {
      toast(e.message, "error");
    }
  }
  return (
    <div>
      <PageTitle title="Support tickets" sub="Opened by customers from their orders, or by the AI assistant when it cannot answer." />
      <div className="mb-4 flex gap-2">
        {[["open", "Open"], ["resolved", "Resolved"], ["", "All"]].map(([k, l]) => <button key={k} onClick={() => setStatus(k)} className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${status === k ? "bg-ink text-white" : "bg-white ring-1 ring-line"}`}>{l}</button>)}
      </div>
      {loading ? <PageLoading /> : !data.length ? <Empty icon={LifeBuoy} title="No tickets here">Nice and quiet.</Empty> : (
        <div className="space-y-3">
          {data.map((t) => (
            <div key={t.id} className="panel p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">#{t.id} {t.subject}</p>
                <div className="flex gap-1.5">{t.source === "ai_agent" && <span className="chip bg-ai-50 text-ai-700">Opened by AI</span>}<span className={`chip ${t.status === "open" ? "bg-amber-100 text-amber-800" : "bg-leaf-50 text-leaf-600"}`}>{t.status}</span></div>
              </div>
              <p className="mt-1 text-sm text-ink-soft">{t.customer_name || "Customer"}, {t.customer_email}{t.order_number && `, order ${t.order_number}`}, {shortDate(t.created_at)}</p>
              {t.details && <p className="mt-3 whitespace-pre-line text-sm">{t.details}</p>}
              {t.status === "open" ? (
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <input className="field" placeholder="Your reply to the customer" value={notes[t.id] || ""} onChange={(e) => setNotes({ ...notes, [t.id]: e.target.value })} />
                  <button className="btn btn-dark btn-sm h-11" disabled={(notes[t.id] || "").length < 2} onClick={() => resolve(t)}>Resolve</button>
                </div>
              ) : <p className="mt-3 rounded-xl bg-leaf-50 p-3 text-sm text-leaf-600">{t.resolution_note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- reviews
export function Reviews() {
  const { data, loading } = useApi("/seller/reviews");
  return (
    <div>
      <PageTitle title="Reviews" sub="Only customers who received the product can review it." />
      {loading ? <PageLoading /> : !data.length ? <Empty icon={Star} title="No reviews yet">Reviews appear after orders are delivered.</Empty> : (
        <ul className="panel divide-y divide-line">
          {data.map((r) => (
            <li key={r.id} className="p-5">
              <div className="flex flex-wrap items-center gap-3"><Stars value={r.rating} /><b className="text-sm">{r.product_name}</b><span className="text-xs text-ink-faint">{r.author_name}, {shortDate(r.created_at)}</span></div>
              {r.comment && <p className="mt-2 text-sm">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// -------------------------------------------------------------------------- settings
function MediaPicker({ label, url, onChange, wide }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useApp();
  async function pick(file) {
    if (!file) return;
    setBusy(true);
    try {
      onChange((await uploadImage(file)).url);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <p className="label">{label}</p>
      <button type="button" onClick={() => input.current?.click()} className={`grid place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-canvas hover:border-ink ${wide ? "h-32 w-full" : "h-28 w-28"}`}>
        {busy ? <Spinner /> : url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="text-ink-faint" />}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files[0])} />
      {url && <button type="button" className="mt-1 text-xs text-ink-soft underline" onClick={() => onChange("")}>Remove</button>}
    </div>
  );
}

export function Settings() {
  const { shop, reloadShop } = useShop();
  const { toast, refreshMe } = useApp();
  const [form, setForm] = useState(shop);
  const [error, setError] = useState("");
  useEffect(() => setForm(shop), [shop]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  async function save(e) {
    e.preventDefault();
    setError("");
    try {
      await api("/seller/shop", { method: "PATCH", body: { ...form, shipping_fee: Number(form.shipping_fee || 0), free_shipping_over: Number(form.free_shipping_over || 0) } });
      toast("Shop settings saved");
      reloadShop();
      refreshMe();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <form onSubmit={save}>
      <PageTitle title="Shop settings" sub={`Your shop link: ${window.location.host}/s/${shop.slug}`} action={<button className="btn btn-ember btn-sm">Save changes</button>} />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <section className="panel grid gap-4 p-6 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label" htmlFor="st-name">Shop name</label><input id="st-name" required className="field" value={form.name} onChange={set("name")} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="st-tag">Tagline</label><input id="st-tag" className="field" value={form.tagline} onChange={set("tagline")} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="st-desc">About your shop</label><textarea id="st-desc" rows={5} className="field" value={form.description} onChange={set("description")} /></div>
          <div><label className="label" htmlFor="st-city">City</label><input id="st-city" className="field" value={form.city} onChange={set("city")} /></div>
          <div><label className="label" htmlFor="st-phone">Contact phone</label><input id="st-phone" className="field" value={form.contact_phone} onChange={set("contact_phone")} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="st-email">Contact email</label><input id="st-email" type="email" className="field" value={form.contact_email} onChange={set("contact_email")} /></div>
          <div><label className="label" htmlFor="st-fee">Delivery fee (Rs.)</label><input id="st-fee" type="number" min="0" className="field" value={form.shipping_fee} onChange={set("shipping_fee")} /></div>
          <div><label className="label" htmlFor="st-free">Free delivery over (Rs.)</label><input id="st-free" type="number" min="0" className="field" value={form.free_shipping_over} onChange={set("free_shipping_over")} /><p className="hint">0 means never free.</p></div>
          <label className="flex items-start gap-3 sm:col-span-2"><input type="checkbox" className="mt-1 h-4 w-4 accent-ember-500" checked={form.is_open} onChange={set("is_open")} /><span><b className="block text-sm">Shop is open</b><span className="text-xs text-ink-soft">Closing hides your shop and products from customers.</span></span></label>
          <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote></div>
        </section>
        <section className="panel space-y-5 p-6">
          <MediaPicker label="Logo (square)" url={form.logo_url} onChange={(url) => setForm({ ...form, logo_url: url })} />
          <MediaPicker label="Banner (wide)" wide url={form.banner_url} onChange={(url) => setForm({ ...form, banner_url: url })} />
          <p className="text-xs text-ink-soft">Images are saved when you press Save changes.</p>
        </section>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------------- assistant
export function Assistant() {
  const { shop } = useShop();
  const [params] = useSearchParams();
  return (
    <div>
      <PageTitle title="Operations assistant" sub="It works only on your shop. Every change it makes is listed under each reply." />
      <div className="panel flex h-[calc(100vh-220px)] min-h-[520px] flex-col overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line bg-ai-50 px-5 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-ai-500 text-white"><Sparkles size={17} /></span>
          <div><p className="font-display font-bold">{shop.name} operations</p><p className="text-xs text-ink-soft">Operations agent, with a Copywriter agent for product descriptions</p></div>
        </div>
        <ChatPanel endpoint="/seller/chat" storageKey={`seller:${shop.id}`} prefill={params.get("ask") || ""} autoSend={!!params.get("ask")} allowPhotos
          intro={<>I can add products, edit your shop profile, report sales, find low stock, confirm and ship orders, change prices and stock, create vouchers, resolve tickets and write descriptions. To add a product or a new logo, attach photos with the photo button next to the message box.</>}
          suggestions={["Add a new product", "What needs my attention today?", "Update my shop profile", "Confirm all pending orders", "Create a 15% voucher EID15 for orders over Rs. 3,000"]} />
      </div>
    </div>
  );
}
