// The chat window used by both assistants (customer and seller).
// It shows the reply, product cards the agent found, and a "what the assistant did" receipt.
import { ArrowUp, ChevronRight, ImagePlus, Sparkles, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, uploadImage } from "../lib/api";
import { useApp } from "../lib/app";
import { money } from "../lib/format";
import Markdown from "./Markdown";
import { ProductImage, Spinner } from "./ui";

const AGENT_TONE = {
  router: "bg-zinc-100 text-zinc-700",
  shopping: "bg-ember-100 text-ember-700",
  support: "bg-sky-100 text-sky-800",
  ops: "bg-ai-100 text-ai-700",
  copywriter: "bg-amber-100 text-amber-800",
};

function load(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
function save(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be unavailable (private mode); the chat still works for this page view */
  }
}

function Receipt({ trace }) {
  const [open, setOpen] = useState(false);
  const steps = trace.filter((t) => t.tool !== "route");
  if (!trace.length) return null;
  return (
    <div className="mt-2">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ai-600 hover:text-ai-700">
        <Wrench size={12} /> What the assistant did ({steps.length} step{steps.length === 1 ? "" : "s"})
        <ChevronRight size={13} className={`transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ol className="mt-2 space-y-1.5 border-l-2 border-ai-100 pl-3">
          {trace.map((t, i) => (
            <li key={i} className="text-xs leading-5">
              <span className={`chip mr-1.5 py-0 ${AGENT_TONE[t.agent] || "bg-zinc-100"}`}>{t.agent}</span>
              <code className="font-semibold">{t.tool}</code>
              {t.summary && <span className="text-ink-soft"> : {t.summary}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ProductStrip({ products }) {
  if (!products?.length) return null;
  return (
    <div className="rail -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
      {products.map((p) => (
        <Link key={p.id} to={`/p/${p.id}`} className="w-36 shrink-0 rounded-xl bg-white p-1.5 ring-1 ring-line hover:ring-ink">
          <ProductImage src={p.image} alt={p.name} className="aspect-square w-full rounded-lg" />
          <p className="mt-1.5 line-clamp-2 text-xs font-semibold leading-4">{p.name}</p>
          <p className="mt-0.5 text-xs text-ink-soft">{money(p.price)}</p>
        </Link>
      ))}
    </div>
  );
}

export default function ChatPanel({ endpoint = "/chat", shopSlug = "", storageKey, intro, suggestions = [],
  prefill = "", autoSend = false, onAfterReply, tall = false, allowPhotos = false }) {
  const { config, session, toast } = useApp();
  const [photos, setPhotos] = useState([]); // photos uploaded and waiting to be sent: [{url, path}]
  const [uploading, setUploading] = useState(0);
  const photoInput = useRef(null);
  // Each signed-in account (and guests) keeps its own chat history in this browser tab.
  const who = session?.user?.id || "guest";
  const key = `chat:${who}:${storageKey || `${endpoint}:${shopSlug || "market"}`}`;
  const saved = load(key);
  const [messages, setMessages] = useState(saved?.messages || []);
  const [sessionId, setSessionId] = useState(saved?.sessionId || "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef(null);
  const sentPrefill = useRef("");

  useEffect(() => save(key, { messages: messages.slice(-30), sessionId }), [key, messages, sessionId]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function addPhotos(files) {
    const list = Array.from(files).slice(0, 8 - photos.length);
    setUploading((n) => n + list.length);
    for (const f of list) {
      try {
        const up = await uploadImage(f);
        setPhotos((ps) => [...ps, up]);
      } catch (e) {
        toast(`${f.name}: ${e.message}`, "error");
      }
      setUploading((n) => n - 1);
    }
  }

  async function send(message) {
    const attached = message === undefined ? photos : [];
    const msg = (message ?? text).trim() || (attached.length ? "Here are the photos." : "");
    if (!msg || busy || uploading) return;
    setText("");
    setPhotos([]);
    setMessages((m) => [...m, { role: "user", content: msg, photos: attached.map((p) => p.url) }]);
    setBusy(true);
    try {
      const body = { message: msg, session_id: sessionId, shop_slug: shopSlug };
      if (attached.length) body.photos = attached.map((p) => p.path);
      const r = await api(endpoint, { method: "POST", body });
      setSessionId(r.session_id);
      setMessages((m) => [...m, { role: "assistant", content: r.reply, agent: r.agent, trace: r.trace, products: r.products, orders: r.orders }]);
      onAfterReply?.(r);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: e.message, error: true, trace: [] }]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (prefill && sentPrefill.current !== prefill) {
      sentPrefill.current = prefill;
      if (autoSend) send(prefill);
      else setText(prefill);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill, autoSend]);

  function reset() {
    setMessages([]);
    setSessionId("");
  }

  return (
    <div className={`flex min-h-0 flex-col ${tall ? "h-full" : "h-full"}`}>
      <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {!config?.ai_enabled && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
            The AI assistant is not configured on this server yet (GROQ_API_KEY is missing).
          </p>
        )}
        {messages.length === 0 && (
          <div className="pt-2">
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-ai-50 text-ai-600"><Sparkles size={19} /></div>
            <div className="text-sm leading-6 text-ink-soft">{intro}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => send(s)}
                  className="rounded-full border border-ai-100 bg-ai-50 px-3 py-1.5 text-left text-xs font-medium text-ai-700 hover:border-ai-500">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="flex max-w-[85%] flex-col items-end gap-1.5">
                {m.photos?.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {m.photos.map((u) => <img key={u} src={u} alt="Attached" className="h-20 w-20 rounded-xl object-cover ring-1 ring-line" />)}
                  </div>
                )}
                <div className="rounded-2xl rounded-br-md bg-ink px-3.5 py-2.5 text-sm text-white">{m.content}</div>
              </div>
            </div>
          ) : (
            <div key={i} className="max-w-[94%]">
              <div className={`rounded-2xl rounded-bl-md px-3.5 py-2.5 text-sm leading-6 ${m.error ? "bg-red-50 text-red-700" : "bg-canvas"}`}>
                <Markdown text={m.content} />
                {m.orders?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {m.orders.map((n) => (
                      <Link key={n} to={`/account/orders/${n}`} className="chip bg-leaf-50 py-1 text-leaf-600 underline">Order {n}</Link>
                    ))}
                  </div>
                )}
              </div>
              <ProductStrip products={m.products} />
              {m.trace && <Receipt trace={m.trace} />}
            </div>
          ),
        )}
        {busy && (
          <div className="typing flex w-16 justify-center gap-1 rounded-2xl bg-canvas px-3 py-3" aria-label="Assistant is thinking">
            <span className="h-1.5 w-1.5 rounded-full bg-ai-500" /><span className="h-1.5 w-1.5 rounded-full bg-ai-500" /><span className="h-1.5 w-1.5 rounded-full bg-ai-500" />
          </div>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="border-t border-line p-3">
        {(photos.length > 0 || uploading > 0) && (
          <div className="mb-2 flex flex-wrap gap-2">
            {photos.map((p) => (
              <div key={p.path} className="relative">
                <img src={p.url} alt="To send" className="h-16 w-16 rounded-xl object-cover ring-1 ring-line" />
                <button type="button" onClick={() => setPhotos((ps) => ps.filter((x) => x !== p))} aria-label="Remove photo"
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-white"><X size={12} /></button>
              </div>
            ))}
            {Array.from({ length: uploading }).map((_, i) => <div key={i} className="grid h-16 w-16 place-items-center rounded-xl bg-canvas"><Spinner /></div>)}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-white p-1.5 focus-within:border-ai-500">
          {allowPhotos && (
            <>
              <button type="button" onClick={() => photoInput.current?.click()} disabled={photos.length + uploading >= 8}
                aria-label="Attach photos" title="Attach photos (product photos, logo or banner)"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-soft hover:bg-canvas hover:text-ink disabled:opacity-40">
                <ImagePlus size={18} />
              </button>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden
                onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            </>
          )}
          <label className="sr-only" htmlFor={`${key}-input`}>Message</label>
          <textarea id={`${key}-input`} rows={1} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Type your message" className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm focus:outline-none" />
          <button disabled={busy || uploading > 0 || (!text.trim() && !photos.length)} aria-label="Send" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ai-500 text-white hover:bg-ai-600 disabled:opacity-40">
            <ArrowUp size={17} />
          </button>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={reset} className="mt-2 text-xs text-ink-soft hover:text-ink">Start a new conversation</button>
        )}
      </form>
    </div>
  );
}
