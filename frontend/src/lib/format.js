let currency = "PKR";

export function setCurrency(code) {
  currency = code || "PKR";
}

export function money(amount) {
  const n = Number(amount || 0);
  const digits = Number.isInteger(n) ? 0 : 2;
  return `${currency === "PKR" ? "Rs." : currency} ${n.toLocaleString("en-PK", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
}

export function shortDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function dateTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export const STATUS = {
  pending: { label: "Pending", tone: "bg-amber-100 text-amber-800" },
  confirmed: { label: "Confirmed", tone: "bg-sky-100 text-sky-800" },
  shipped: { label: "Shipped", tone: "bg-ai-100 text-ai-700" },
  delivered: { label: "Delivered", tone: "bg-leaf-50 text-leaf-600" },
  cancelled: { label: "Cancelled", tone: "bg-zinc-100 text-zinc-600" },
};
