import { Store } from "lucide-react";
import { Link } from "react-router-dom";
import { Empty, PageLoading } from "../components/ui";
import { useApi } from "../lib/app";

export default function Shops() {
  const { data, loading } = useApi("/shops");
  if (loading) return <PageLoading />;
  return (
    <div className="container-x py-8">
      <h1 className="text-3xl font-bold">All shops</h1>
      <p className="mt-1 text-sm text-ink-soft">{data?.length || 0} independent shops</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data || []).map((s) => (
          <Link key={s.id} to={`/s/${s.slug}`} className="flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-line hover:ring-ink">
            <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-ink font-display text-2xl font-bold text-white">
              {s.logo_url ? <img src={s.logo_url} alt="" className="h-full w-full object-cover" /> : s.name.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{s.name}</span>
              <span className="block truncate text-sm text-ink-soft">{s.tagline || s.city || "Independent shop"}</span>
              <span className="mt-1 block text-xs font-semibold text-ink-soft">{s.product_count} products</span>
            </span>
          </Link>
        ))}
      </div>
      {!data?.length && <Empty icon={Store} title="No shops yet" action={<Link to="/seller" className="btn btn-ember">Open the first shop</Link>} />}
    </div>
  );
}
