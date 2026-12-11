import { ChevronDown, Heart, LogOut, Menu, Package, Search, ShoppingBag, Store, User, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../lib/app";

export function Logo({ className = "" }) {
  return (
    <Link to="/" className={`flex items-center gap-2 font-display text-[22px] font-extrabold tracking-tight ${className}`}>
      <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-ember-500 text-white">
        <ShoppingBag size={17} strokeWidth={2.5} />
      </span>
      ShopPilot
    </Link>
  );
}

function AccountMenu() {
  const { me, signOut } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const name = me?.full_name || me?.email?.split("@")[0] || "Account";
  const item = "flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-canvas";
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex h-10 items-center gap-2 rounded-full pl-1 pr-3 hover:bg-canvas">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-sm font-bold text-white">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="hidden max-w-[110px] truncate text-sm font-semibold lg:block">{name}</span>
        <ChevronDown size={15} className="hidden lg:block" />
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-60 rounded-2xl border border-line bg-white p-2 shadow-xl" onClick={() => setOpen(false)}>
          <Link to="/account/orders" className={item}><Package size={16} /> My orders</Link>
          <Link to="/account/wishlist" className={item}><Heart size={16} /> Wishlist</Link>
          <Link to="/account" className={item}><User size={16} /> Account and addresses</Link>
          <div className="my-1 border-t border-line" />
          <Link to="/seller" className={item}><Store size={16} /> {me?.shop ? "Seller Center" : "Open a shop"}</Link>
          <button className={`${item} w-full text-left`} onClick={async () => { await signOut(); nav("/"); }}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const { config, session, cartCount } = useApp();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => setMenu(false), [loc.pathname]);
  useEffect(() => { if (loc.pathname === "/search") setQ(params.get("q") || ""); }, [loc.pathname, params]);

  function submit(e) {
    e.preventDefault();
    nav(`/search?q=${encodeURIComponent(q.trim())}`);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="bg-ink text-[12.5px] text-white/85">
        <div className="container-x flex h-8 items-center justify-center gap-6 sm:justify-between">
          <span>Cash on delivery across Pakistan</span>
          <span className="hidden sm:inline">Every shop's policies are answered by its AI assistant</span>
          <Link to="/seller" className="hidden font-semibold text-white sm:inline">Sell on ShopPilot</Link>
        </div>
      </div>

      <div className="container-x flex h-[68px] items-center gap-3 sm:gap-6">
        <button className="btn btn-quiet h-10 w-10 px-0 md:hidden" onClick={() => setMenu((m) => !m)} aria-label="Menu">
          {menu ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Logo />
        <form onSubmit={submit} className="hidden flex-1 md:block" role="search">
          <label className="relative block">
            <span className="sr-only">Search products</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products, brands and shops"
              className="h-11 w-full rounded-full border border-line bg-canvas pl-5 pr-12 text-sm focus:border-ink focus:bg-white focus:outline-none" />
            <button className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full bg-ember-500 text-white hover:bg-ember-600" aria-label="Search">
              <Search size={17} />
            </button>
          </label>
        </form>
        <nav className="ml-auto flex items-center gap-1">
          {session && (
            <Link to="/account/wishlist" className="btn btn-quiet hidden h-10 w-10 px-0 sm:inline-flex" aria-label="Wishlist">
              <Heart size={20} />
            </Link>
          )}
          <Link to="/cart" className="btn btn-quiet relative h-10 w-10 px-0" aria-label={`Cart, ${cartCount} items`}>
            <ShoppingBag size={20} />
            {cartCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-ember-500 px-1 text-[11px] font-bold text-white">
                {cartCount}
              </span>
            )}
          </Link>
          {session ? <AccountMenu /> : (
            <>
              <Link to="/login" className="btn btn-quiet btn-sm hidden sm:inline-flex">Sign in</Link>
              <Link to="/signup" className="btn btn-dark btn-sm">Sign up</Link>
            </>
          )}
        </nav>
      </div>

      <form onSubmit={submit} className="container-x pb-3 md:hidden" role="search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ShopPilot"
          className="h-10 w-full rounded-full border border-line bg-canvas px-4 text-sm focus:border-ink focus:outline-none" />
      </form>

      <div className={`border-t border-line ${menu ? "block" : "hidden"} md:block`}>
        <div className="container-x rail flex flex-col gap-1 overflow-x-auto py-2 md:flex-row md:items-center md:gap-1 md:py-1.5">
          <NavLink to="/shops" className="whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold hover:bg-canvas">All shops</NavLink>
          {(config?.categories || []).map((c) => (
            <NavLink key={c} to={`/search?category=${encodeURIComponent(c)}`}
              className="whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] text-ink-soft hover:bg-canvas hover:text-ink">
              {c}
            </NavLink>
          ))}
        </div>
      </div>
    </header>
  );
}
