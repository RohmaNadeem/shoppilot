import { Link } from "react-router-dom";
import { useApp } from "../lib/app";
import { Logo } from "./Header";

export default function Footer() {
  const { config } = useApp();
  const link = "block py-1 text-sm text-white/70 hover:text-white";
  return (
    <footer className="mt-20 bg-ink text-white">
      <div className="container-x grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo className="text-white [&_span]:bg-ember-500" />
          <p className="mt-4 max-w-xs text-sm leading-6 text-white/70">
            Independent shops in one place, with an AI assistant that finds products, answers from each shop's
            own policies and places orders for you.
          </p>
        </div>
        <div>
          <h4 className="mb-3 font-sans text-sm font-semibold">Shop</h4>
          <Link to="/shops" className={link}>All shops</Link>
          {(config?.categories || []).slice(0, 5).map((c) => (
            <Link key={c} to={`/search?category=${encodeURIComponent(c)}`} className={link}>{c}</Link>
          ))}
        </div>
        <div>
          <h4 className="mb-3 font-sans text-sm font-semibold">Your account</h4>
          <Link to="/account/orders" className={link}>My orders</Link>
          <Link to="/account/wishlist" className={link}>Wishlist</Link>
          <Link to="/account" className={link}>Addresses and support tickets</Link>
        </div>
        <div>
          <h4 className="mb-3 font-sans text-sm font-semibold">Sell</h4>
          <Link to="/seller" className={link}>Open your shop</Link>
          <Link to="/seller" className={link}>Seller Center</Link>
          <p className="mt-3 text-sm text-white/50">Payments: cash on delivery</p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex h-14 items-center justify-between text-xs text-white/50">
          <span>© {new Date().getFullYear()} ShopPilot</span>
          <span>Built with FastAPI, Supabase and Groq</span>
        </div>
      </div>
    </footer>
  );
}
