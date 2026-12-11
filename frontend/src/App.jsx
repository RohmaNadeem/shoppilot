import { Compass } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import ChatDrawer from "./components/ChatDrawer";
import Footer from "./components/Footer";
import Header from "./components/Header";
import { Empty, ErrorNote, PageLoading, RequireAuth, Toasts } from "./components/ui";
import { useApp } from "./lib/app";
import Account, { Wishlist } from "./pages/Account";
import { ForgotPassword, Login, ResetPassword, Signup } from "./pages/Auth";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Home from "./pages/Home";
import OrderDetail from "./pages/OrderDetail";
import Orders from "./pages/Orders";
import Product from "./pages/Product";
import Search from "./pages/Search";
import Shop from "./pages/Shop";
import Shops from "./pages/Shops";

// Seller Center pages load only when a seller opens them, so shoppers download less.
const SellerLayout = lazy(() => import("./seller/SellerLayout"));
const Overview = lazy(() => import("./seller/Overview"));
const SellerOrders = lazy(() => import("./seller/Orders"));
const ProductList = lazy(() => import("./seller/Products").then((m) => ({ default: m.ProductList })));
const ProductForm = lazy(() => import("./seller/Products").then((m) => ({ default: m.ProductForm })));
const page = (name) => lazy(() => import("./seller/Manage").then((m) => ({ default: m[name] })));
const Vouchers = page("Vouchers");
const Knowledge = page("Knowledge");
const Tickets = page("Tickets");
const Reviews = page("Reviews");
const Settings = page("Settings");
const Assistant = page("Assistant");

function ScrollToTop() {
  const { pathname } = useLocation();
    useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function NotFound() {
  return (
    <div className="container-x py-16">
      <Empty icon={Compass} title="This page does not exist" action={<Link to="/" className="btn btn-dark">Go to the home page</Link>} />
    </div>
  );
}

export default function App() {
  const { ready, configError } = useApp();
  if (configError) return <div className="container-x py-20"><ErrorNote>Could not reach the ShopPilot server: {configError}</ErrorNote></div>;
  if (!ready) return <PageLoading />;
  const auth = (el) => <RequireAuth>{el}</RequireAuth>;
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollToTop />
      <Header />
      <main className="flex-1">
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<Search />} />
          <Route path="/shops" element={<Shops />} />
          <Route path="/s/:slug" element={<Shop />} />
          <Route path="/p/:id" element={<Product />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/cart" element={auth(<Cart />)} />
          <Route path="/checkout" element={auth(<Checkout />)} />
          <Route path="/account" element={auth(<Account />)} />
          <Route path="/account/orders" element={auth(<Orders />)} />
          <Route path="/account/orders/:number" element={auth(<OrderDetail />)} />
          <Route path="/account/wishlist" element={auth(<Wishlist />)} />
          <Route path="/seller" element={auth(<SellerLayout />)}>
            <Route index element={<Overview />} />
            <Route path="products" element={<ProductList />} />
            <Route path="products/new" element={<ProductForm />} />
            <Route path="products/:id" element={<ProductForm />} />
            <Route path="orders" element={<SellerOrders />} />
            <Route path="vouchers" element={<Vouchers />} />
            <Route path="knowledge" element={<Knowledge />} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="reviews" element={<Reviews />} />
            <Route path="settings" element={<Settings />} />
            <Route path="assistant" element={<Assistant />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
      <Footer />
      <ChatDrawer />
      <Toasts />
    </div>
  );
}
