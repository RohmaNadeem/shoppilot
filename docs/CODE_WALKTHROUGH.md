# Code walkthrough

Read this before the demo so you can explain every part. Each section says what the thing is, an everyday comparison, and where the code is.

## 1. The request path

**What it is:** every click in the React app calls the FastAPI server under `/api/...`. The server checks who you are, reads or changes the database, and answers with JSON.
**Comparison:** the React app is the shop counter, FastAPI is the staff room behind it, Supabase is the store room.
**Code:** `frontend/src/lib/api.js` adds the login token to every call. `backend/app/main.py` connects the routers.

## 2. Login (Supabase Auth + JWT)

**What a JWT is:** a small signed text the browser receives after signing in. It says "this is user X" and carries Supabase's signature.
**Comparison:** a wristband at an event. Staff only check that the stamp is real; they do not call the ticket office every time.
**Flow:** the React app signs in with `supabase.auth.signInWithPassword` (`pages/Auth.jsx`). Supabase returns a JWT. Every API call sends it as `Authorization: Bearer ...`. The server checks the signature in `backend/app/auth.py`:
- new projects: Supabase's public keys (JWKS), algorithm ES256 or RS256
- old projects: the shared secret, HS256

`backend/app/deps.py` turns the token into a `Profile` row (created on the first call) and finds the user's shop.

## 3. Data isolation

**Rule:** the user id comes only from the checked token, and the shop only from `Shop.owner_id == user.id`. Ids in the request body are never trusted.
**Comparison:** a hotel key card that only opens your own room, no matter which door number you type.
**Code:** every seller route uses `get_my_shop` and filters by `shop.id` (`routers/seller.py`). Every customer route filters by `user.id` (`routers/customer.py`). Asking for someone else's order returns 404, the same as "not found", so nothing leaks.
**Extra layer:** `database.py` turns on Row Level Security for every table, so Supabase's public REST API cannot read them.
**Proof:** `tests/test_auth_and_isolation.py`.

## 4. Database tables (`backend/app/models.py`)

- `profiles` (one per user), `shops` (one per seller), `products` + `product_images`
- `cart_items`, `cart_vouchers`, `wishlist_items`, `addresses`
- `orders` + `order_items` + `order_events` (the timeline). One checkout with 3 shops makes 3 orders that share a `checkout_id`
- `discount_codes`, `reviews`, `tickets`
- `documents` + `doc_chunks` (the RAG vector store)
- `conversations` + `messages` (chat history with tool traces)

## 5. Business rules (`backend/app/services/commerce.py`)

Cart, vouchers, delivery fee, checkout, cancelling and order status all live here. Both the website routes and the AI tools call these functions, so the AI cannot skip a rule.
- **Stock race safety:** `_reserve_stock` runs one SQL statement, `UPDATE products SET stock = stock - q WHERE id = ? AND stock >= q`. If two people buy the last item at the same moment, only one update succeeds.
- **Status rules:** `NEXT_STATUS` lists allowed moves: pending → confirmed → shipped → delivered, cancel only before shipping. Cancelling puts stock back. Delivered marks cash as collected.

## 6. Images (`backend/app/storage.py`)

**What Supabase Storage is:** a file store with public links, like a public Google Drive folder.
The seller uploads a photo to our server, the server checks the first bytes of the file to confirm it is really an image, then stores it at `shops/<shop id>/<random name>.jpg` using the secret key. A product may only use photos from its own shop folder.

## 7. The agent loop (`backend/app/agents/base.py`)

**What function calling is:** we send the LLM a list of tools (name, description, arguments). Instead of answering, the LLM can reply "call `search_products` with `{query: 'hoodie'}`".
**Comparison:** a manager with a phone. The manager decides who to call and what to ask; the staff (our Python functions) do the actual work and report back.
**Loop:** send messages + tools → if the model asks for tools, run them and add the results to the messages → repeat (max 8 steps) → when the model answers in text, that is the reply. Every tool call is saved into `ctx.trace`, which the chat shows as "What the assistant did".
**ToolContext:** carries the database session, the user and the shop. The LLM never sees or chooses them.

## 8. The agents (`backend/app/agents/orchestrator.py`)

- **Router:** one quick call to the small model with no tools. Answers "shopping" or "support".
- **Shopping:** searches, adds to cart, applies vouchers, places orders. Has `ask_support_agent` to hand policy questions to Support.
- **Support:** answers policies only from RAG, checks and cancels orders, opens tickets.
- **Operations:** the seller's assistant with 16 tools. Has `ask_copywriter`.
- **Copywriter:** no tools, writes descriptions only from the product's facts.

**Delegation:** `ask_support_agent` and `ask_copywriter` call `ctx.delegate(...)`, which runs a whole second agent and returns its answer as the tool result. That is agent-to-agent communication.
**Confirmation:** `place_order` and `cancel_order` first run with `confirm=false` and return a preview. The prompt only allows `confirm=true` after the customer says yes.

## 9. RAG (`backend/app/rag.py`)

**What an embedding is:** a list of 384 numbers that represents the meaning of a text. Texts with similar meaning get similar lists.
**Comparison:** giving every paragraph a GPS location on a "map of meaning". A question lands somewhere on the map, and we pick the paragraphs closest to it.
**Steps:**
1. `extract_text`: read PDF, TXT, MD or CSV.
2. `chunk_text`: cut into pieces of about 700 characters, keeping paragraphs together, repeating the last 120 characters at the start of the next piece so facts are not cut in half.
3. `get_embedder().embed`: `BAAI/bge-small-en-v1.5` through fastembed (small, runs on CPU).
4. Store each chunk and its vector in `doc_chunks` (pgvector column in Supabase).
5. `retrieve`: embed the question, ask Postgres for the 5 nearest chunks with `embedding <=> question` (cosine distance), only from this shop and the help centre, then drop anything below similarity 0.45.

**Why it does not make things up:** if nothing passes the threshold, the tool returns `found: false` with an instruction not to answer from general knowledge, and the Support prompt says to offer a ticket.

## 10. Frontend (`frontend/src`)

- `lib/app.jsx`: app-wide state (config from `/api/config`, Supabase session, profile, cart count, wishlist, chat drawer).
- `components/ChatPanel.jsx`: the chat used by both assistants. Shows product cards the agent found and the tool receipt. After a reply with `cart_changed`, the cart badge refreshes.
- `components/ChatDrawer.jsx`: the floating "Ask AI" button. On shop and product pages it sends `shop_slug`, so the backend scopes the agent to that shop.
- `pages/`: customer pages. `seller/`: Seller Center (loaded only when opened).
- `public/manifest.webmanifest` + `public/sw.js`: make the site installable on a phone (PWA).

## 11. Tests (`backend/tests`)

Run offline: SQLite instead of Postgres, keyword embeddings instead of the model, fake login tokens signed with a test secret, and `FakeLLM`, which returns scripted tool calls. The tools, database rules and agent loop that run are the real ones.
