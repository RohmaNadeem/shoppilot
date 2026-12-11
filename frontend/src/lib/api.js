// Small helper for calling the FastAPI backend.
// It adds the Supabase login token, so the server knows who is calling.

let supabaseClient = null;

export function setSupabase(client) {
  supabaseClient = client;
}

async function token() {
  if (!supabaseClient) return null;
  const { data } = await supabaseClient.auth.getSession();
  return data.session?.access_token ?? null;
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = "GET", body, form } = {}) {
  const headers = {};
  const t = await token();
  if (t) headers.Authorization = `Bearer ${t}`;
  let payload;
  if (form) payload = form; // FormData: the browser sets the content type itself
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let message = data.detail || `Request failed (${res.status})`;
    if (Array.isArray(message)) message = message.map((d) => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join(", ");
    throw new ApiError(message, res.status);
  }
  return data;
}

export async function uploadImage(file) {
  const form = new FormData();
  form.append("file", file);
  return api("/seller/uploads", { method: "POST", form });
}
