// Daraz-style review: tap 1 to 5 stars, see what the rating means, then write a comment.
import { Star } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { ErrorNote, Modal, ProductImage } from "./ui";

const LABELS = ["Tap a star to rate", "Very poor", "Poor", "Okay", "Good", "Excellent"];

export function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div>
      {/* Real radio buttons (hidden) keep it usable with the keyboard: arrow keys change the rating. */}
      <fieldset className="flex gap-1.5" onMouseLeave={() => setHover(0)}>
        <legend className="sr-only">Your rating</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded-lg p-0.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ai-500"
            onMouseEnter={() => setHover(n)}>
            <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
            <span className="sr-only">{n} star{n > 1 ? "s" : ""}, {LABELS[n]}</span>
            <Star size={38} strokeWidth={1.6}
              className={`transition-transform ${n <= shown ? "fill-amber-400 text-amber-400" : "text-zinc-300"} ${n === hover ? "scale-110" : ""}`} />
          </label>
        ))}
      </fieldset>
      <p className={`mt-1 text-sm font-semibold ${shown ? "text-amber-600" : "text-ink-soft"}`} aria-live="polite">{LABELS[shown]}</p>
    </div>
  );
}

export default function ReviewForm({ product, existing, onClose, onDone }) {
  const [rating, setRating] = useState(existing?.rating || 0);
  const [comment, setComment] = useState(existing?.comment || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!rating) return setError("Tap a star to choose your rating.");
    setBusy(true);
    setError("");
    try {
      await api("/me/reviews", { method: "POST", body: { product_id: product.id, rating, comment } });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={existing ? "Edit your review" : "Rate this product"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <div className="flex items-center gap-3 rounded-2xl bg-canvas p-3">
          <ProductImage src={product.image} alt="" className="h-14 w-14 shrink-0 rounded-xl" />
          <p className="text-sm font-semibold">{product.name}</p>
        </div>
        <div>
          <p className="label">How many stars do you give it?</p>
          <StarPicker value={rating} onChange={setRating} />
        </div>
        <div>
          <label className="label" htmlFor="review-comment">Your review (optional)</label>
          <textarea id="review-comment" rows={4} maxLength={1000} className="field"
            placeholder="How was the quality, size and delivery? Your review helps other buyers."
            value={comment} onChange={(e) => setComment(e.target.value)} />
          <p className="hint">{comment.length}/1000</p>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-ember w-full" disabled={busy}>{busy ? "Posting" : existing ? "Update review" : "Post review"}</button>
      </form>
    </Modal>
  );
}
