import { BookOpen, LayoutGrid, LifeBuoy, Menu, Package, Receipt, Settings, ShoppingBag, Sparkles, Star, TicketPercent, X } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { PageLoading } from "../components/ui";
import { useApi, useApp } from "../lib/app";
import Onboarding from "./Onboarding";

const ShopContext = createContext(null);
export const useShop = () => useContext(ShopContext);

const NAV = [
  ["/seller", "Overview", LayoutGrid, true],
  ["/seller/products", "Products", Package],
  ["/seller/orders", "Orders", Receipt],
  ["/seller/vouchers", "Vouchers", TicketPercent],
  ["/seller/knowledge", "Knowledge base", BookOpen],
  ["/seller/tickets", "Support tickets", LifeBuoy],
  ["/seller/reviews", "Reviews", Star],
  ["/seller/settings", "Shop settings", Settings],
];

export default function SellerLayout() {
  const shop = useApi("/seller/shop");
  const { refreshMe } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);

  if (shop.loading) return <PageLoading />;
  if (shop.status === 404 || (!shop.data && shop.error)) {
    return <Onboarding onCreated={async () => { await refreshMe(); shop.reload(); }} />;
  }
  const s = shop.data;
  const link = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${isActive ? "bg-ink text-white" : "text-ink-soft hover:bg-canvas hover:text-ink"}`;

  return (
    <ShopContext.Provider value={{ shop: s, reloadShop: shop.reload }}>
      <div className="container-x flex gap-6 py-6">
        <aside className={`${open ? "fixed inset-0 z-50 block bg-black/30 p-4" : "hidden"} lg:static lg:block lg:w-60 lg:shrink-0 lg:bg-transparent lg:p-0`} onClick={() => setOpen(false)}>
          <div className="panel h-full w-72 overflow-y-auto p-3 lg:sticky lg:top-28 lg:h-auto lg:w-auto" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-canvas p-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink font-display font-bold text-white">
                {s.logo_url ? <img src={s.logo_url} alt="" className="h-full w-full object-cover" /> : s.name.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{s.name}</span>
                <Link to={`/s/${s.slug}`} className="text-xs text-ink-soft underline">View my shop</Link>
              </span>
            </div>
            <nav className="space-y-0.5">
              {NAV.map(([to, label, Icon, end]) => (
                <NavLink key={to} to={to} end={end} className={link}><Icon size={17} /> {label}</NavLink>
              ))}
            </nav>
            <NavLink to="/seller/assistant" className={({ isActive }) => `mt-3 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold ${isActive ? "bg-ai-600 text-white" : "bg-ai-50 text-ai-700 hover:bg-ai-100"}`}>
              <Sparkles size={17} /> Operations assistant
            </NavLink>
            <Link to="/" className="mt-3 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-soft hover:bg-canvas"><ShoppingBag size={17} /> Back to shopping</Link>
          </div>
          <button className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white lg:hidden" aria-label="Close menu"><X size={18} /></button>
        </aside>
        <main className="min-w-0 flex-1">
          <button className="btn btn-ghost btn-sm mb-4 lg:hidden" onClick={() => setOpen(true)}><Menu size={15} /> Seller menu</button>
          <Outlet />
        </main>
      </div>
    </ShopContext.Provider>
  );
}

export function PageTitle({ title, sub, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-ink-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
