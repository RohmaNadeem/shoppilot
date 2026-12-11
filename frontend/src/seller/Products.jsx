import { ArrowLeft, ImagePlus, Package, Plus, Search, Star, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Empty, ErrorNote, PageLoading, ProductImage, Spinner } from "../components/ui";
import { api, uploadImage } from "../lib/api";
import { useApi, useApp } from "../lib/app";
import { money } from "../lib/format";
import { PageTitle } from "./SellerLayout";

export function ProductList() {
  const [q, setQ] = useState("");
  const { data, loading } = useApi("/seller/products");
  const items = (data || []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <PageTitle title="Products" sub={`${data?.length || 0} products in your shop`}
        action={<Link to="/seller/products/new" className="btn btn-ember btn-sm"><Plus size={15} /> Add product</Link>} />
      <div className="relative mb-4 max-w-sm">
        <Search size={15} className="absolute left-3.5 top-3 text-ink-faint" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your products" className="field h-10 rounded-full pl-9" />
      </div>
      {loading ? <PageLoading /> : !data.length ? (
        <Empty icon={Package} title="Add your first product" action={<Link to="/seller/products/new" className="btn btn-ember">Add product</Link>}>
          Products need at least one photo to go live on the marketplace.
        </Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-ink-soft">
              <th className="px-4 py-3 font-semibold">Product</th><th className="px-4 py-3 font-semibold">Price</th><th className="px-4 py-3 font-semibold">Stock</th><th className="px-4 py-3 font-semibold">Sold</th><th className="px-4 py-3 font-semibold">Status</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {items.map((p) => (
                <tr key={p.id} className="hover:bg-canvas/60">
                  <td className="px-4 py-3">
                    <Link to={`/seller/products/${p.id}`} className="flex items-center gap-3">
                      <ProductImage src={p.image} alt="" className="h-12 w-12 shrink-0 rounded-lg" />
                      <span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span><span className="block text-xs text-ink-soft">{p.category}{p.variant && `, ${p.variant}`}</span></span>
                    </Link>
                  </td>
                  <td className="px-4 py-3">{money(p.price)}{p.compare_at_price > 0 && <span className="block text-xs text-ink-faint line-through">{money(p.compare_at_price)}</span>}</td>
                  <td className={`px-4 py-3 font-semibold ${p.stock === 0 ? "text-red-600" : p.stock <= 5 ? "text-amber-700" : ""}`}>{p.stock}</td>
                  <td className="px-4 py-3">{p.sold_count}</td>
                  <td className="px-4 py-3"><span className={`chip ${p.is_active ? "bg-leaf-50 text-leaf-600" : "bg-zinc-100 text-zinc-600"}`}>{p.is_active ? "Live" : "Draft"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Photos({ images, setImages }) {
  const { toast } = useApp();
  const [uploading, setUploading] = useState(0);
  const input = useRef(null);
  async function addFiles(files) {
    const list = Array.from(files).slice(0, 8 - images.length);
    setUploading(list.length);
    for (const f of list) {
      try {
        const up = await uploadImage(f);
        setImages((imgs) => [...imgs, up]);
      } catch (e) {
        toast(`${f.name}: ${e.message}`, "error");
      }
      setUploading((n) => n - 1);
    }
  }
  return (
    <div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {images.map((img, i) => (
          <div key={img.path} className="group relative overflow-hidden rounded-xl ring-1 ring-line">
            <img src={img.url} alt={`Photo ${i + 1}`} className="aspect-square w-full object-cover" />
            {i === 0 && <span className="chip absolute left-1.5 top-1.5 bg-ink text-white">Main</span>}
            <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              {i > 0 ? <button type="button" onClick={() => setImages((imgs) => [img, ...imgs.filter((x) => x !== img)])} className="grid h-7 w-7 place-items-center rounded-full bg-white" aria-label="Make main photo"><Star size={13} /></button> : <span />}
              <button type="button" onClick={() => setImages((imgs) => imgs.filter((x) => x !== img))} className="grid h-7 w-7 place-items-center rounded-full bg-white text-red-600" aria-label="Remove photo"><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
        {Array.from({ length: uploading }).map((_, i) => <div key={i} className="grid aspect-square place-items-center rounded-xl bg-canvas"><Spinner /></div>)}
        {images.length + uploading < 8 && (
          <button type="button" onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
            className="grid aspect-square place-items-center rounded-xl border-2 border-dashed border-line text-ink-soft hover:border-ink hover:text-ink">
            <span className="flex flex-col items-center gap-1 text-xs font-semibold"><ImagePlus size={22} /> Add photos</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <p className="hint">Up to 8 photos, JPG, PNG or WEBP, 5 MB each. The first photo is shown in search.</p>
    </div>
  );
}

const EMPTY = { name: "", variant: "", brand: "", category: "", description: "", tags: "", sku: "", price: "", compare_at_price: "", stock: "", is_active: true, images: [] };

export function ProductForm() {
  const { id } = useParams();
  const isNew = !id || id === "new";
  const { config, toast } = useApp();
  const existing = useApi(isNew ? null : `/seller/products/${id}`, [id]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    const p = existing.data;
    if (p) setForm({ ...EMPTY, ...p, compare_at_price: p.compare_at_price || "", images: p.images.map(({ url, path }) => ({ url, path })) });
  }, [existing.data]);

  if (!isNew && existing.loading) return <PageLoading />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = { ...form, price: Number(form.price), compare_at_price: Number(form.compare_at_price || 0), stock: Number(form.stock || 0) };
    ["id", "image", "shop", "rating_avg", "rating_count", "sold_count", "discount_percent", "in_stock", "created_at"].forEach((k) => delete body[k]);
    try {
      await api(isNew ? "/seller/products" : `/seller/products/${id}`, { method: isNew ? "POST" : "PUT", body });
      toast(form.is_active ? "Product saved and live" : "Saved as draft");
      nav("/seller/products");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this product? If it was ever ordered it will be archived instead.")) return;
    const r = await api(`/seller/products/${id}`, { method: "DELETE" });
    toast(r.archived ? "Product archived (it has orders)" : "Product deleted");
    nav("/seller/products");
  }

  return (
    <form onSubmit={save}>
      <Link to="/seller/products" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink"><ArrowLeft size={14} /> Products</Link>
      <PageTitle title={isNew ? "Add a product" : "Edit product"}
        action={<div className="flex gap-2">{!isNew && <button type="button" className="btn btn-ghost btn-sm" onClick={remove}>Delete</button>}<button className="btn btn-ember btn-sm" disabled={busy}>{busy ? "Saving" : "Save product"}</button></div>} />
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <section className="panel space-y-4 p-6">
            <div><label className="label" htmlFor="f-name">Product name</label><input id="f-name" required minLength={2} className="field" value={form.name} onChange={set("name")} placeholder="e.g. Fleece hoodie" /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="f-var">Variant (optional)</label><input id="f-var" className="field" value={form.variant} onChange={set("variant")} placeholder="e.g. Black / M" /></div>
              <div><label className="label" htmlFor="f-brand">Brand (optional)</label><input id="f-brand" className="field" value={form.brand} onChange={set("brand")} /></div>
            </div>
            <div><label className="label" htmlFor="f-desc">Description</label><textarea id="f-desc" rows={7} className="field" value={form.description} onChange={set("description")} placeholder="Material, size, what is in the box. The AI assistant reads this to answer customers." /></div>
            <div><label className="label" htmlFor="f-tags">Search words (optional)</label><input id="f-tags" className="field" value={form.tags} onChange={set("tags")} placeholder="e.g. winter, warm, gift, cotton" /><p className="hint">Extra words customers might search for.</p></div>
          </section>
          <section className="panel p-6"><h2 className="mb-3 font-sans text-base font-semibold">Photos</h2><Photos images={form.images} setImages={(fn) => setForm((f) => ({ ...f, images: typeof fn === "function" ? fn(f.images) : fn }))} /></section>
        </div>
        <div className="space-y-5">
          <section className="panel space-y-4 p-6">
            <div><label className="label" htmlFor="f-cat">Category</label>
              <select id="f-cat" required className="field" value={form.category} onChange={set("category")}>
                <option value="">Choose a category</option>{(config?.categories || []).map((c) => <option key={c}>{c}</option>)}
              </select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="f-price">Price (Rs.)</label><input id="f-price" required type="number" min="1" step="any" className="field" value={form.price} onChange={set("price")} /></div>
              <div><label className="label" htmlFor="f-old">Old price</label><input id="f-old" type="number" min="0" step="any" className="field" value={form.compare_at_price} onChange={set("compare_at_price")} placeholder="optional" /></div>
            </div>
            <p className="hint -mt-2">Set an old price to show a sale badge.</p>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="f-stock">Stock</label><input id="f-stock" required type="number" min="0" className="field" value={form.stock} onChange={set("stock")} /></div>
              <div><label className="label" htmlFor="f-sku">SKU (optional)</label><input id="f-sku" className="field" value={form.sku} onChange={set("sku")} /></div>
            </div>
          </section>
          <section className="panel p-6">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-ember-500" checked={form.is_active} onChange={set("is_active")} />
              <span><span className="block text-sm font-semibold">Live on the marketplace</span><span className="text-xs text-ink-soft">Turn off to keep it as a draft. Live products need at least one photo.</span></span>
            </label>
          </section>
          <ErrorNote>{error}</ErrorNote>
        </div>
      </div>
    </form>
  );
}
