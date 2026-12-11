// App-wide state: settings from the server, the Supabase login session, the signed-in
// user's profile, cart count, wishlist, small pop-up messages, and the AI chat drawer.
import { createClient } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, setSupabase } from "./api";
import { setCurrency } from "./format";
// One Supabase client for the whole app (React runs effects twice in development).
let sharedClient = null;

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export function AppProvider({ children }) {
  const [config, setConfig] = useState(null);
  const [configError, setConfigError] = useState("");
  const [supabase, setSb] = useState(null);
  const [session, setSession] = useState(undefined); // undefined = still loading
  const [me, setMe] = useState(null);
  const [cartCount, setCartCount] = useState(0);
  const [wishIds, setWishIds] = useState(new Set());
  const [toasts, setToasts] = useState([]);
  const [chat, setChat] = useState({ open: false, prefill: "", autoSend: false });
  const [chatShop, setChatShop] = useState(null); // {slug, name} when the customer is on a shop's page
  const toastId = useRef(0);

  // 1. Load public settings, then connect to Supabase Auth.
  useEffect(() => {
    api("/config")
      .then((cfg) => {
        setConfig(cfg);
        setCurrency(cfg.currency);
        if (!cfg.supabase_url || !cfg.supabase_anon_key) {
          setSession(null);
          return;
        }
        sharedClient = sharedClient || createClient(cfg.supabase_url, cfg.supabase_anon_key, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        });
        const client = sharedClient;
        setSupabase(client);
        setSb(client);
        client.auth.getSession().then(({ data }) => setSession(data.session ?? null));
        client.auth.onAuthStateChange((_event, s) => setSession(s ?? null));
      })
      .catch((e) => setConfigError(e.message));
  }, []);

  const refreshMe = useCallback(async () => {
    if (!session) {
      setMe(null);
      setCartCount(0);
      setWishIds(new Set());
      return;
    }
    try {
      const [profile, cart, wish] = await Promise.all([api("/me"), api("/me/cart"), api("/me/wishlist/ids")]);
      setMe(profile);
      setCartCount(cart.count);
      setWishIds(new Set(wish));
    } catch {
      setMe(null);
    }
  }, [session]);

  useEffect(() => {
    if (session !== undefined) refreshMe();
  }, [session, refreshMe]);

  const refreshCart = useCallback(async () => {
    if (!session) return;
    const cart = await api("/me/cart").catch(() => null);
    if (cart) setCartCount(cart.count);
  }, [session]);

  const toast = useCallback((message, tone = "ok") => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const toggleWish = useCallback(
    async (productId) => {
      const res = await api(`/me/wishlist/${productId}`, { method: "POST" });
      setWishIds((prev) => {
        const next = new Set(prev);
        if (res.saved) next.add(productId);
        else next.delete(productId);
        return next;
      });
      toast(res.saved ? "Saved to your wishlist" : "Removed from your wishlist");
    },
    [toast],
  );

  const openChat = useCallback((prefill = "", autoSend = false) => setChat({ open: true, prefill, autoSend }), []);
  const closeChat = useCallback(() => setChat((c) => ({ ...c, open: false })), []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    setSession(null);
  }, [supabase]);

  const value = useMemo(
    () => ({
      config, configError, supabase, session, me, refreshMe, cartCount, refreshCart, wishIds, toggleWish,
      toasts, toast, chat, openChat, closeChat, signOut, chatShop, setChatShop,
      ready: config !== null && session !== undefined,
    }),
    [config, configError, supabase, session, me, refreshMe, cartCount, refreshCart, wishIds, toggleWish,
      toasts, toast, chat, openChat, closeChat, signOut, chatShop],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// Hook for loading data from the API with loading and error states.
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const load = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const data = await api(path);
      setState({ data, loading: false, error: "" });
    } catch (e) {
      setState({ data: null, loading: false, error: e.message, status: e.status });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load, setData: (data) => setState((s) => ({ ...s, data })) };
}
