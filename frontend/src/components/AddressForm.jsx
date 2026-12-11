import { useState } from "react";
import { api } from "../lib/api";
import { ErrorNote } from "./ui";

const PROVINCES = ["Sindh", "Punjab", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad Capital Territory", "Gilgit-Baltistan", "Azad Kashmir"];

export default function AddressForm({ initial, onSaved, onCancel }) {
  const [form, setForm] = useState(initial || { label: "Home", full_name: "", phone: "", line1: "", city: "", province: "Sindh", postal_code: "", is_default: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const saved = initial?.id
        ? await api(`/me/addresses/${initial.id}`, { method: "PUT", body: form })
        : await api("/me/addresses", { method: "POST", body: form });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <div><label className="label" htmlFor="a-name">Full name</label><input id="a-name" required minLength={2} className="field" value={form.full_name} onChange={set("full_name")} /></div>
      <div><label className="label" htmlFor="a-phone">Phone</label><input id="a-phone" required minLength={7} className="field" placeholder="03xx xxxxxxx" value={form.phone} onChange={set("phone")} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="a-line">Address</label><input id="a-line" required minLength={5} className="field" placeholder="House, street, area" value={form.line1} onChange={set("line1")} /></div>
      <div><label className="label" htmlFor="a-city">City</label><input id="a-city" required className="field" value={form.city} onChange={set("city")} /></div>
      <div><label className="label" htmlFor="a-prov">Province</label>
        <select id="a-prov" className="field" value={form.province} onChange={set("province")}>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></div>
      <div><label className="label" htmlFor="a-post">Postal code (optional)</label><input id="a-post" className="field" value={form.postal_code} onChange={set("postal_code")} /></div>
      <div><label className="label" htmlFor="a-label">Label</label><input id="a-label" className="field" placeholder="Home, Office" value={form.label} onChange={set("label")} /></div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-ember-500" checked={form.is_default} onChange={set("is_default")} /> Use as my default address</label>
      <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote></div>
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn btn-dark" disabled={busy}>{busy ? "Saving" : "Save address"}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
