import { SearchX, SlidersHorizontal, Sparkles } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ProductGrid } from "../components/ProductCard";
import { Empty, PageLoading } from "../components/ui";
import { useApi, useApp } from "../lib/app";

const SORTS = [
  ["", "Best match"], ["popular", "Best selling"], ["new", "Newest"],
  ["price_asc", "Price: low to high"], ["price_desc", "Price: high to low"], ["rating", "Top rated"],
];

export default function Search() {
  const { config, openChat } = useApp();
  const [params, setParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);
  const page = Number(params.get("page") || 1);
  const query = new URLSearchParams(params);
  query.set("page_size", "24");
  const { data, loading } = useApi(`/products?${query.toString()}`);

  const set = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === "" || value === null || value === false) next.delete(key);
    else next.set(key, value);
    if (key !== "page") next.delete("page");
    setParams(next);
  };

  const q = params.get("q") || "";
  const category = params.get("category") || "";
  const title = q ? `Results for "${q}"` : category || "All products";
  const pages = data ? Math.ceil(data.total / data.page_size) : 0;

  const filters = (
    <div className="space-y-6">
      <div>
        <p className="label">Category</p>
        <div className="space-y-0.5">
          {["", ...(config?.categories || [])].map((c) => (
            <button key={c || "all"} onClick={() => set("category", c)}
              className={`block w-full rounded-lg px-2.5 py-1.5 text-left text-sm ${category === c ? "bg-ink font-semibold text-white" : "hover:bg-white"}`}>
              {c || "All categories"}
            </button>
          ))}
        </div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const next = new URLSearchParams(params);
        ["min_price", "max_price"].forEach((k) => (f.get(k) ? next.set(k, f.get(k)) : next.delete(k))); next.delete("page"); setParams(next); }}>
        <p className="label">Price (Rs.)</p>
        <div className="flex items-center gap-2">
          <input name="min_price" type="number" min="0" defaultValue={params.get("min_price") || ""} placeholder="Min" className="field h-10" />
          <input name="max_price" type="number" min="0" defaultValue={params.get("max_price") || ""} placeholder="Max" className="field h-10" />
        </div>
        <button className="btn btn-ghost btn-sm mt-2 w-full">Apply price</button>
      </form>
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={params.get("in_stock") === "true"} onChange={(e) => set("in_stock", e.target.checked ? "true" : "")} className="h-4 w-4 accent-ember-500" />
          In stock only
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={params.get("min_rating") === "4"} onChange={(e) => set("min_rating", e.target.checked ? "4" : "")} className="h-4 w-4 accent-ember-500" />
          4 stars and up
        </label>
      </div>
    </div>
  );

  return (
    <div className="container-x py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{title}</h1>
          {data && <p className="mt-1 text-sm text-ink-soft">{data.total} product{data.total === 1 ? "" : "s"}</p>}
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal size={15} /> Filters</button>
          <label className="sr-only" htmlFor="sort">Sort</label>
          <select id="sort" value={params.get("sort") || ""} onChange={(e) => set("sort", e.target.value)} className="field h-9 w-auto rounded-full pr-8 text-[13px]">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
        <aside className={`${showFilters ? "block" : "hidden"} lg:block`}>{filters}</aside>
        <div>
          {loading ? <PageLoading /> : data?.items.length ? (
            <>
              <ProductGrid items={data.items} />
              {pages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => set("page", page - 1)}>Previous</button>
                  <span className="px-3 text-sm text-ink-soft">Page {page} of {pages}</span>
                  <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => set("page", page + 1)}>Next</button>
                </div>
              )}
            </>
          ) : (
            <Empty icon={SearchX} title="Nothing matches yet"
              action={q && <button className="btn btn-ai" onClick={() => openChat(`I'm looking for ${q}. Can you suggest something close?`, true)}><Sparkles size={16} /> Ask the assistant</button>}>
              Try fewer words or another category. The assistant can also look for something similar across every shop.
            </Empty>
          )}
        </div>
      </div>
    </div>
  );
}
