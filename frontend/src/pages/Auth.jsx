// Sign up, sign in, forgot password and reset password, all handled by Supabase Auth.
import { MailCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Logo } from "../components/Header";
import { ErrorNote, PageLoading } from "../components/ui";
import { useApp } from "../lib/app";

function Shell({ title, sub, children }) {
  return (
    <div className="grid min-h-[calc(100vh-140px)] place-items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="panel p-7 sm:p-8">
          <h1 className="text-2xl font-bold">{title}</h1>
          {sub && <p className="mt-1 text-sm text-ink-soft">{sub}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

function useSafeNext() {
  const [params] = useSearchParams();
  const next = params.get("next") || "/";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

function NotConfigured() {
  return <ErrorNote>Sign in is not configured on this server yet (SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are missing).</ErrorNote>;
}

export function Login() {
  const { supabase, session, ready } = useApp();
  const next = useSafeNext();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  if (!ready) return <PageLoading />;
  if (session) return <Navigate to={next} replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) setError(err.message === "Email not confirmed" ? "Please confirm your email first. Check your inbox for the link." : err.message);
    else nav(next, { replace: true });
  }

  return (
    <Shell title="Welcome back" sub="Sign in to shop, track orders and manage your shop.">
      {!supabase ? <NotConfigured /> : (
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" required autoComplete="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div>
            <div className="flex justify-between"><label className="label" htmlFor="pw">Password</label><Link to="/forgot-password" className="text-xs font-semibold text-ink-soft hover:text-ink">Forgot password?</Link></div>
            <input id="pw" type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-dark w-full" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
          <p className="text-center text-sm text-ink-soft">New to ShopPilot? <Link to={`/signup?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline">Create an account</Link></p>
        </form>
      )}
    </Shell>
  );
}

export function Signup() {
  const { supabase, session, ready } = useApp();
  const next = useSafeNext();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ready) return <PageLoading />;
  if (session) return <Navigate to={next} replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error: err } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: { data: { full_name: form.name }, emailRedirectTo: `${window.location.origin}${next}` },
    });
    setBusy(false);
    if (err) setError(err.message);
    else if (!data.session) setSent(true); // email confirmation is on: wait for the link
  }

  if (sent)
    return (
      <Shell title="Check your email">
        <div className="flex gap-3 text-sm text-ink-soft"><MailCheck className="shrink-0 text-leaf-600" /> We sent a confirmation link to <b className="text-ink">{form.email}</b>. Open it to activate your account, then you are signed in.</div>
      </Shell>
    );

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <Shell title="Create your account" sub="One account to shop from every store, and to open your own.">
      {!supabase ? <NotConfigured /> : (
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="name">Full name</label><input id="name" required autoComplete="name" className="field" value={form.name} onChange={set("name")} /></div>
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" required autoComplete="email" className="field" value={form.email} onChange={set("email")} /></div>
          <div><label className="label" htmlFor="pw">Password</label><input id="pw" type="password" required minLength={8} autoComplete="new-password" className="field" value={form.password} onChange={set("password")} /><p className="hint">At least 8 characters.</p></div>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-dark w-full" disabled={busy}>{busy ? "Creating account" : "Create account"}</button>
          <p className="text-center text-sm text-ink-soft">Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline">Sign in</Link></p>
        </form>
      )}
    </Shell>
  );
}

export function ForgotPassword() {
  const { supabase, ready } = useApp();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  if (!ready) return <PageLoading />;
  async function submit(e) {
    e.preventDefault();
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    if (err) setError(err.message);
    else setSent(true);
  }
  return (
    <Shell title="Reset your password" sub="We will email you a link to choose a new password.">
      {sent ? <p className="text-sm text-ink-soft">If an account exists for <b>{email}</b>, the reset link is on its way.</p> : (
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-dark w-full">Send reset link</button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPassword() {
  const { supabase, session, ready } = useApp();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const nav = useNavigate();
  useEffect(() => { if (done) setTimeout(() => nav("/"), 1500); }, [done, nav]);
  if (!ready) return <PageLoading />;
  async function submit(e) {
    e.preventDefault();
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) setError(err.message);
    else setDone(true);
  }
  return (
    <Shell title="Choose a new password">
      {!session ? <ErrorNote>This reset link has expired. Ask for a new one from the sign in page.</ErrorNote> : done ? <p className="text-sm text-leaf-600">Password updated. Taking you home.</p> : (
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="pw">New password</label><input id="pw" type="password" minLength={8} required className="field" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-dark w-full">Update password</button>
        </form>
      )}
    </Shell>
  );
}
