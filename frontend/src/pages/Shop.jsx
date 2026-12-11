import { Copy, FileText, MapPin, Search, Sparkles, Store, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ProductGrid } from "../components/ProductCard";
import { Empty, PageLoading, Stars } from "../components/ui";
import { useApi, useApp } from "../lib/app";
import { money } from "../lib/format";

export default function Shop() {
  const { slug } = useParams();
  const { data: s, loading, error } = useApi(`/shops/${slug}`, [slug]);
  const { setChatShop, openChat, toast } = useApp();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("");
  const [tab, setTab] = useState("products");
  const params = new URLSearchParams({ shop: slug, page_size: "48", q: query, category: cat });
  const products = useApi(`/products?${params.toString()}`, [slug, query, cat]);

  useEffect(() => {
    if (s) setChatShop({ slug: s.slug, name: s.name });
    return () => setChatShop(null);
  }, [s, setChatShop]);

  if (loading) return <PageLoading />;
  if (error || !s) return <div className="container-x py-16"><Empty icon={Store} title="Shop not found">This shop may be closed.</Empty></div>;

  return (
    <div>
      <div className="h-40 bg-gradient-to-br from-ember-500 to-ai-500 sm:h-56">
        {s.banner_url && <img src={s.banner_url} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="container-x">
        <div className="-mt-12 flex flex-col gap-5 rounded-3xl bg-white p-5 ring-1 ring-line sm:flex-row sm:items-end sm:p-7">
          <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border-4 border-white bg-ink font-display text-3xl font-bold text-white shadow-md sm:-mt-16">
            {s.logo_url ? <img src={s.logo_url} alt="" className="h-full w-full object-cover" /> : s.name.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-3xl font-extrabold">{s.name}</h1>
            {s.tagline && <p className="mt-1 text-ink-soft">{s.tagline}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
              {s.city && <span className="inline-flex items-center gap-1"><MapPin size={14} /> {s.city}</span>}
              <span>{s.product_count} products</span>
              {s.rating_count > 0 && <Stars value={s.rating_avg} count={s.rating_count} />}
              <span className="inline-flex items-center gap-1"><Truck size={14} /> {s.shipping_fee ? money(s.shipping_fee) : "Free delivery"}{s.free_shipping_over > 0 && `, free over ${money(s.free_shipping_over)}`}</span>
            </div>
          </div>
          <button className="btn btn-ai" onClick={() => openChat()}><Sparkles size={16} /> Ask {s.name}</button>
        </div>

        {s.vouchers.length > 0 && (
          <div className="rail mt-5 flex gap-3 overflow-x-auto">
            {s.vouchers.map((v) => (
              <button key={v.code} onClick={() => { navigator.clipboard?.writeText(v.code); toast(`Copied ${v.code}. Paste it in your cart.`); }}
                className="flex shrink-0 items-center gap-4 rounded-2xl border-2 border-dashed border-ember-500 bg-ember-50 px-4 py-3 text-left">
                <span>
                  <span className="block font-display text-xl font-extrabold text-ember-600">{v.percent}% off</span>
                  <span className="block text-xs text-ink-soft">{v.min_order ? `On orders over ${money(v.min_order)}` : "No minimum order"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-mono text-sm font-bold">{v.code} <Copy size={13} /></span>
              </button>
            ))}
          </div>
        )}

        <div className="mt-8 flex gap-1 border-b border-line">
          {[["products", "Products"], ["about", "About and policies"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-3 text-sm font-semibold ${tab === k ? "border-ink" : "border-transparent text-ink-soft"}`}>{l}</button>
          ))}
        </div>

        {tab === "products" ? (
          <div className="py-6">
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <form onSubmit={(e) => { e.preventDefault(); setQuery(q); }} className="relative w-full sm:w-72">
                <Search size={15} className="absolute left-3.5 top-3 text-ink-faint" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search in ${s.name}`} className="field h-10 rounded-full pl-9" />
              </form>
              {["", ...s.categories].map((c) => (
                <button key={c || "all"} onClick={() => setCat(c)} className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${cat === c ? "bg-ink text-white" : "bg-white ring-1 ring-line"}`}>{c || "All"}</button>
              ))}
            </div>
            {products.loading ? <PageLoading /> : products.data?.items.length ? <ProductGrid items={products.data.items} /> :
              <Empty icon={Store} title="No products here yet">{query || cat ? "Try another search." : "This shop is still adding products."}</Empty>}
          </div>
        ) : (
          <div className="grid gap-6 py-8 lg:grid-cols-[1.4fr_1fr]">
            <div className="panel p-6">
              <h2 className="text-xl font-bold">About {s.name}</h2>
              <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-ink-soft">{s.description || "This shop has not written an introduction yet."}</p>
              <div className="mt-5 space-y-1 text-sm">
                {s.contact_email && <p>Email: <a className="font-semibold underline" href={`mailto:${s.contact_email}`}>{s.contact_email}</a></p>}
                {s.contact_phone && <p>Phone: <b>{s.contact_phone}</b></p>}
              </div>
            </div>
            <div className="panel p-6">
              <h2 className="text-xl font-bold">Policies</h2>
              <p className="mt-1 text-sm text-ink-soft">The assistant answers questions from these documents only.</p>
              {s.policies.length ? (
                <ul className="mt-4 space-y-2">
                  {s.policies.map((d) => (
                    <li key={d}>
                      <button onClick={() => openChat(`Summarise the key points of "${d}" for me.`, true)} className="flex w-full items-center gap-3 rounded-xl bg-canvas px-3 py-2.5 text-left text-sm hover:bg-ai-50">
                        <FileText size={16} className="text-ai-600" /> <span className="flex-1 truncate">{d}</span><span className="text-xs font-semibold text-ai-600">Ask</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-soft">This shop has not uploaded its own policies, so the{" "}
                  <button className="font-semibold text-ai-600 underline" onClick={() => openChat("What are the ShopPilot minimum return rules?", true)}>ShopPilot minimum return rules</button> apply.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
