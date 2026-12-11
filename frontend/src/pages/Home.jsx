import { ArrowUp, Banknote, MessageSquareText, ShieldCheck, Sparkles, Store, Truck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ProductRail } from "../components/ProductCard";
import { Empty, PageLoading, Price, ProductImage, SectionHead } from "../components/ui";
import { useApi, useApp } from "../lib/app";

const PROMPTS = [
  "A gift under Rs. 3,000 for my sister",
  "Compare wireless earbuds",
  "Do you have black hoodies in size M?",
];

function Hero({ picks }) {
  const { openChat } = useApp();
  const [q, setQ] = useState("");
  const ask = (text) => text.trim() && openChat(text.trim(), true);
  const tilt = ["-4deg", "3deg", "-2deg", "4deg"];
  const spots = [
    "left-[0%] top-[4%] w-[44%]",
    "right-[0%] top-0 w-[40%]",
    "left-[8%] bottom-0 w-[40%]",
    "right-[4%] bottom-[-2%] w-[40%]",
  ];

  return (
    <section className="container-x pt-6 sm:pt-10">
      <div className="relative overflow-hidden rounded-[28px] bg-white ring-1 ring-line">
        <div className="pointer-events-none absolute -right-10 -top-24 hidden h-[420px] w-[420px] rounded-full bg-ember-500/90 lg:block" aria-hidden />
        <div className="relative grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.05fr_1fr] lg:p-14">
          <div className="flex flex-col justify-center">
            <p className="mb-4 inline-flex w-fit items-center gap-2 rounded-full bg-ai-50 px-3 py-1 text-[13px] font-semibold text-ai-700">
              <Sparkles size={14} /> AI shopping assistant
            </p>
            <h1 className="text-[40px] font-extrabold leading-[1.02] sm:text-[58px]">
              Say what you need. We'll find it in every shop.
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-7 text-ink-soft">
              The assistant searches real stock, answers from each shop's own policies, applies vouchers
              and places a cash on delivery order when you say yes.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="mt-7 max-w-xl">
              <label className="sr-only" htmlFor="hero-ask">Ask the assistant</label>
              <div className="flex items-center gap-2 rounded-2xl border-2 border-ink bg-white p-1.5 pl-4 shadow-[6px_6px_0_0_var(--color-ink)]">
                <input id="hero-ask" value={q} onChange={(e) => setQ(e.target.value)}
                  placeholder="e.g. running shoes under Rs. 8,000 in size 42"
                  className="min-w-0 flex-1 bg-transparent py-2 text-[15px] focus:outline-none" />
                <button className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ai-500 text-white hover:bg-ai-600" aria-label="Ask">
                  <ArrowUp size={19} />
                </button>
              </div>
            </form>
            <div className="mt-4 flex flex-wrap gap-2">
              {PROMPTS.map((p) => (
                <button key={p} onClick={() => ask(p)} className="rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-soft hover:border-ink hover:text-ink">
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="relative min-h-[340px] sm:min-h-[420px]">
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ember-500/90 lg:hidden" aria-hidden />
            {picks.length === 0 ? (
              <div className="absolute inset-0 grid place-items-center">
                <div className="max-w-xs rounded-3xl bg-white/95 p-6 text-center shadow-xl ring-1 ring-line">
                  <Store className="mx-auto mb-3 text-ember-500" />
                  <p className="font-display text-lg font-bold">The first shops are opening</p>
                  <p className="mt-1 text-sm text-ink-soft">Open your shop now and your products appear here.</p>
                  <Link to="/seller" className="btn btn-dark btn-sm mt-4">Open a shop</Link>
                </div>
              </div>
            ) : (
              picks.slice(0, 4).map((p, i) => (
                <Link key={p.id} to={`/p/${p.id}`} style={{ "--r": tilt[i], animationDelay: `${120 + i * 110}ms` }}
                  className={`settle absolute ${spots[i]} rounded-2xl bg-white p-2 shadow-[0_18px_40px_-18px_rgba(24,24,27,0.45)] ring-1 ring-line hover:z-10 hover:ring-ink`}>
                  <ProductImage src={p.image} alt={p.name} className="aspect-[4/3] w-full rounded-xl" />
                  <div className="px-1 pb-1 pt-2">
                    <p className="truncate text-[13px] font-semibold">{p.name}</p>
                    <div className="flex items-center justify-between gap-2">
                      <Price price={p.price} compare={p.compare_at_price} />
                      <span className="hidden truncate text-[11px] text-ink-soft sm:inline">{p.shop.name}</span>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Promises() {
  const items = [
    { icon: Banknote, title: "Cash on delivery", text: "Pay the courier when it arrives" },
    { icon: MessageSquareText, title: "Answers from real policies", text: "No guessing about returns or delivery" },
    { icon: Truck, title: "One cart, many shops", text: "Each shop ships its own order" },
    { icon: ShieldCheck, title: "You confirm every order", text: "The AI asks before it buys" },
  ];
  return (
    <section className="container-x mt-6">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line lg:grid-cols-4">
        {items.map(({ icon: Icon, title, text }) => (
          <div key={title} className="flex items-start gap-3 bg-white p-4 sm:p-5">
            <Icon size={20} className="mt-0.5 shrink-0 text-ember-500" />
            <div>
              <p className="text-sm font-semibold">{title}</p>
              <p className="text-xs text-ink-soft">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Categories({ cats }) {
  const shown = cats.filter((c) => c.count > 0);
  if (!shown.length) return null;
  return (
    <section className="container-x mt-14">
      <SectionHead title="Shop by category" />
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {shown.map((c) => (
          <Link key={c.name} to={`/search?category=${encodeURIComponent(c.name)}`}
            className="group overflow-hidden rounded-2xl bg-white ring-1 ring-line hover:ring-ink">
            <ProductImage src={c.image} alt="" className="aspect-square w-full transition-transform duration-500 group-hover:scale-105" />
            <div className="px-3 py-2.5">
              <p className="truncate text-sm font-semibold">{c.name}</p>
              <p className="text-xs text-ink-soft">{c.count} product{c.count === 1 ? "" : "s"}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Shops({ shops }) {
  if (!shops.length) return null;
  return (
    <section className="container-x mt-14">
      <SectionHead title="Shops on ShopPilot" to="/shops" />
      <div className="rail -mx-4 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {shops.map((s) => (
          <Link key={s.id} to={`/s/${s.slug}`} className="w-60 shrink-0 overflow-hidden rounded-2xl bg-white ring-1 ring-line hover:ring-ink">
            <div className="h-20 bg-gradient-to-br from-ember-100 to-ai-100">
              {s.banner_url && <img src={s.banner_url} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="-mt-7 px-4 pb-4">
              <div className="grid h-14 w-14 place-items-center overflow-hidden rounded-2xl border-4 border-white bg-ink font-display text-xl font-bold text-white">
                {s.logo_url ? <img src={s.logo_url} alt="" className="h-full w-full object-cover" /> : s.name.slice(0, 1)}
              </div>
              <p className="mt-2 truncate font-semibold">{s.name}</p>
              <p className="truncate text-xs text-ink-soft">{s.tagline || s.city || "Independent shop"}</p>
              <p className="mt-2 text-xs font-semibold text-ink-soft">{s.product_count} products</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const home = useApi("/home");
  const cats = useApi("/categories");
  if (home.loading) return <PageLoading />;
  const d = home.data || { deals: [], new_arrivals: [], best_sellers: [], top_rated: [], shops: [], stats: {} };
  const picks = [...d.best_sellers, ...d.new_arrivals].filter((p) => p.image)
    .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);

  return (
    <div>
      <Hero picks={picks} />
      <Promises />
      <Categories cats={cats.data || []} />
      {d.deals.length > 0 && (
        <section className="container-x mt-14">
          <SectionHead title="Deals right now" to="/search?sort=price_asc" />
          <ProductRail items={d.deals} />
        </section>
      )}
      {d.new_arrivals.length > 0 && (
        <section className="container-x mt-14">
          <SectionHead title="New arrivals" to="/search?sort=new" />
          <ProductRail items={d.new_arrivals} />
        </section>
      )}
      <Shops shops={d.shops} />
      {d.best_sellers.length > 0 && (
        <section className="container-x mt-14">
          <SectionHead title="Best sellers" to="/search?sort=popular" />
          <ProductRail items={d.best_sellers} />
        </section>
      )}
      {d.stats.products === 0 && (
        <section className="container-x mt-14">
          <Empty icon={Store} title="No products yet"
            action={<Link to="/seller" className="btn btn-ember">Open your shop</Link>}>
            ShopPilot is brand new. Sellers who open a shop now are the first ones customers see.
          </Empty>
        </section>
      )}
      <section className="container-x mt-16">
        <div className="grid items-center gap-6 overflow-hidden rounded-[28px] bg-ink p-8 text-white sm:p-12 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <h2 className="text-3xl font-extrabold sm:text-4xl">Sell on ShopPilot</h2>
            <p className="mt-3 max-w-lg text-white/70">
              Open a shop in two minutes. Upload your policies once and your AI assistant answers customers
              all day, while the operations assistant handles orders, stock and vouchers with you.
            </p>
          </div>
          <div className="flex gap-3 lg:justify-end">
            <Link to="/seller" className="btn btn-ember">Open your shop</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
