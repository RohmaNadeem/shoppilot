import { Heart, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { Price, ProductImage, Stars } from "./ui";

export default function ProductCard({ p, compact = false }) {
  const { session, wishIds, toggleWish, refreshCart, toast } = useApp();
  const nav = useNavigate();
  const saved = wishIds.has(p.id);

  async function quickAdd(e) {
    e.preventDefault();
    if (!session) return nav(`/login?next=/p/${p.id}`);
    try {
      await api("/me/cart/items", { method: "POST", body: { product_id: p.id, quantity: 1 } });
      refreshCart();
      toast(`Added ${p.name} to your cart`);
    } catch (err) {
      toast(err.message, "error");
    }
  }

  async function wish(e) {
    e.preventDefault();
    if (!session) return nav(`/login?next=/p/${p.id}`);
    toggleWish(p.id).catch((err) => toast(err.message, "error"));
  }

  return (
    <Link to={`/p/${p.id}`} className="group block rounded-2xl bg-white p-2 ring-1 ring-line transition-shadow hover:shadow-[0_8px_30px_-12px_rgba(24,24,27,0.25)]">
      <div className="relative overflow-hidden rounded-xl bg-canvas">
        <ProductImage src={p.image} alt={p.name} className={`w-full ${compact ? "aspect-square" : "aspect-[4/5]"} transition-transform duration-500 group-hover:scale-[1.03]`} />
        {p.discount_percent > 0 && (
          <span className="absolute left-2 top-2 chip bg-ember-500 text-white">-{p.discount_percent}%</span>
        )}
        {!p.in_stock && <span className="absolute left-2 top-2 chip bg-ink text-white">Sold out</span>}
        <button onClick={wish} aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
          className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-ink shadow-sm hover:bg-white">
          <Heart size={15} className={saved ? "fill-ember-500 text-ember-500" : ""} />
        </button>
      </div>
      <div className="px-1.5 pb-1.5 pt-3">
        <p className="truncate text-xs text-ink-soft">{p.shop?.name}</p>
        <h3 className="mt-0.5 line-clamp-2 min-h-[2.5rem] font-sans text-sm font-semibold leading-5 tracking-normal">
          {p.name}{p.variant ? <span className="font-normal text-ink-soft"> · {p.variant}</span> : null}
        </h3>
        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <Price price={p.price} compare={p.compare_at_price} />
            <div className="mt-1 h-4">{p.rating_count > 0 && <Stars value={p.rating_avg} count={p.rating_count} size={11} />}</div>
          </div>
          {p.in_stock && (
            <button onClick={quickAdd} aria-label={`Add ${p.name} to cart`}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-white hover:bg-ember-500">
              <Plus size={17} />
            </button>
          )}
        </div>
      </div>
    </Link>
  );
}

export function ProductRail({ items }) {
  return (
    <div className="rail -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      {items.map((p) => (
        <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-[23%] lg:w-[18.6%]">
          <ProductCard p={p} />
        </div>
      ))}
    </div>
  );
}

export function ProductGrid({ items }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {items.map((p) => <ProductCard key={p.id} p={p} />)}
    </div>
  );
}
