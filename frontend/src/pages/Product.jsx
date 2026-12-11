import { Heart, Minus, PackageX, Plus, ShieldCheck, Sparkles, Store, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ProductRail } from "../components/ProductCard";
import Markdown from "../components/Markdown";
import { Empty, PageLoading, Price, ProductImage, Stars } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { money, shortDate } from "../lib/format";

export default function Product() {
  const { id } = useParams();
  const { data: p, loading, error } = useApi(`/products/${id}`, [id]);
  const { session, refreshCart, toast, wishIds, toggleWish, openChat, setChatShop } = useApp();
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("details");
  const nav = useNavigate();

  useEffect(() => { setImg(0); setQty(1); }, [id]);
  useEffect(() => {
    if (p) setChatShop({ slug: p.shop.slug, name: p.shop.name });
    return () => setChatShop(null);
  }, [p, setChatShop]);

  if (loading) return <PageLoading />;
  if (error || !p) return <div className="container-x py-16"><Empty icon={PackageX} title="Product not found">It may have been removed by the shop.</Empty></div>;

  const shop = p.shop;
  const images = p.images.length ? p.images : [{ url: "" }];

  async function add(buyNow) {
    if (!session) return nav(`/login?next=/p/${p.id}`);
    setBusy(true);
    try {
      await api("/me/cart/items", { method: "POST", body: { product_id: p.id, quantity: qty } });
      await refreshCart();
      if (buyNow) nav("/cart");
      else toast(`Added ${qty} x ${p.name} to your cart`);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container-x py-8">
      <nav className="mb-5 text-[13px] text-ink-soft">
        <Link to="/" className="hover:text-ink">Home</Link> / <Link to={`/search?category=${encodeURIComponent(p.category)}`} className="hover:text-ink">{p.category}</Link> / <span className="text-ink">{p.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          {images.length > 1 && (
            <div className="rail flex gap-2 overflow-x-auto sm:flex-col">
              {images.map((im, i) => (
                <button key={i} onClick={() => setImg(i)} aria-label={`Photo ${i + 1}`}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl ring-2 ${i === img ? "ring-ink" : "ring-transparent"}`}>
                  <ProductImage src={im.url} alt="" className="h-full w-full" />
                </button>
              ))}
            </div>
          )}
          <div className="relative flex-1 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
            <ProductImage src={images[img].url} alt={p.name} className="aspect-square w-full" />
            {p.discount_percent > 0 && <span className="chip absolute left-4 top-4 bg-ember-500 px-3 py-1 text-sm text-white">-{p.discount_percent}%</span>}
          </div>
        </div>

        <div>
          <Link to={`/s/${shop.slug}`} className="text-sm font-semibold text-ember-600 hover:underline">{shop.name}</Link>
          <h1 className="mt-1 text-3xl font-bold leading-tight sm:text-4xl">{p.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
            {p.variant && <span>Variant: <b className="text-ink">{p.variant}</b></span>}
            {p.brand && <span>Brand: <b className="text-ink">{p.brand}</b></span>}
            {p.rating_count > 0 ? <Stars value={p.rating_avg} count={p.rating_count} /> : <span>No reviews yet</span>}
            {p.sold_count > 0 && <span>{p.sold_count} sold</span>}
          </div>

          <div className="mt-6"><Price price={p.price} compare={p.compare_at_price} size="lg" /></div>
          <p className={`mt-2 text-sm font-semibold ${p.stock > 5 ? "text-leaf-600" : p.stock > 0 ? "text-amber-700" : "text-red-600"}`}>
            {p.stock > 5 ? "In stock" : p.stock > 0 ? `Only ${p.stock} left` : "Sold out"}
          </p>

          {p.stock > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div className="flex h-11 items-center rounded-full border border-line bg-white">
                <button className="grid h-11 w-11 place-items-center" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Less"><Minus size={16} /></button>
                <span className="w-8 text-center font-semibold" aria-live="polite">{qty}</span>
                <button className="grid h-11 w-11 place-items-center" onClick={() => setQty((q) => Math.min(Math.min(10, p.stock), q + 1))} aria-label="More"><Plus size={16} /></button>
              </div>
              <button className="btn btn-ghost" disabled={busy} onClick={() => add(false)}>Add to cart</button>
              <button className="btn btn-ember" disabled={busy} onClick={() => add(true)}>Buy now</button>
              <button className="btn btn-quiet h-11 w-11 px-0" aria-label="Save to wishlist"
                onClick={() => (session ? toggleWish(p.id) : nav(`/login?next=/p/${p.id}`))}>
                <Heart size={19} className={wishIds.has(p.id) ? "fill-ember-500 text-ember-500" : ""} />
              </button>
            </div>
          )}

          <button onClick={() => openChat(`Tell me more about "${p.name}" (product ${p.id}). Is it a good choice, and what is the return policy?`, true)}
            className="mt-5 flex w-full items-center gap-3 rounded-2xl border border-ai-100 bg-ai-50 p-4 text-left hover:border-ai-500">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ai-500 text-white"><Sparkles size={18} /></span>
            <span>
              <span className="block text-sm font-semibold text-ai-700">Ask the assistant about this product</span>
              <span className="block text-xs text-ink-soft">Sizes, returns, delivery and alternatives, answered from {shop.name}'s documents</span>
            </span>
          </button>

          <div className="mt-5 grid gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line sm:grid-cols-2">
            <div className="flex gap-3 bg-white p-4">
              <Truck size={19} className="shrink-0 text-ember-500" />
              <p className="text-sm">
                <b>Delivery {shop.shipping_fee ? money(shop.shipping_fee) : "free"}</b>
                {shop.free_shipping_over > 0 && <span className="block text-xs text-ink-soft">Free on {shop.name} orders over {money(shop.free_shipping_over)}</span>}
              </p>
            </div>
            <div className="flex gap-3 bg-white p-4">
              <ShieldCheck size={19} className="shrink-0 text-ember-500" />
              <p className="text-sm"><b>Cash on delivery</b><span className="block text-xs text-ink-soft">Pay when the parcel arrives</span></p>
            </div>
          </div>

          <Link to={`/s/${shop.slug}`} className="mt-5 flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line hover:ring-ink">
            <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink font-display text-lg font-bold text-white">
              {shop.logo_url ? <img src={shop.logo_url} alt="" className="h-full w-full object-cover" /> : shop.name.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{shop.name}</span>
              <span className="block truncate text-xs text-ink-soft">{shop.tagline || shop.city}</span>
            </span>
            <span className="btn btn-ghost btn-sm"><Store size={14} /> Visit shop</span>
          </Link>
        </div>
      </div>

      <div className="mt-12">
        <div className="flex gap-1 border-b border-line">
          {[["details", "Description"], ["reviews", `Reviews (${p.rating_count})`]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-4 py-3 text-sm font-semibold ${tab === k ? "border-ink" : "border-transparent text-ink-soft"}`}>{l}</button>
          ))}
        </div>
        <div className="max-w-3xl py-6">
          {tab === "details" ? (
            <div className="text-[15px] leading-7 text-ink-soft"><Markdown text={p.description || "The shop has not added a description yet."} /></div>
          ) : p.reviews.length === 0 ? (
            <p className="text-sm text-ink-soft">No reviews yet. Customers can review a product after it is delivered.</p>
          ) : (
            <ul className="space-y-5">
              {p.reviews.map((r) => (
                <li key={r.id} className="border-b border-line pb-5">
                  <div className="flex items-center gap-3"><Stars value={r.rating} /><span className="text-sm font-semibold">{r.author_name}</span><span className="text-xs text-ink-faint">{shortDate(r.created_at)}</span></div>
                  {r.comment && <p className="mt-2 text-sm leading-6">{r.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {p.more_from_shop.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-4 text-xl font-bold">More from {shop.name}</h2>
          <ProductRail items={p.more_from_shop} />
        </section>
      )}
      {p.related.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-bold">Similar products</h2>
          <ProductRail items={p.related} />
        </section>
      )}
    </div>
  );
}
