# ShopPilot

**A multi-shop marketplace (like Daraz) where AI agents sell, support and run operations, using each shop's own data.**

**Who it is for:** small online sellers in Pakistan (Instagram and home businesses) and the customers who buy from them.
**The pain:** sellers lose hours answering the same questions (returns, delivery, sizes, "where is my order?"), checking stock by hand and typing orders. Generic chatbots make things up. ShopPilot's agents answer only from each shop's documents and place real orders against real stock.

| | |
|---|---|
| Live app | https://3-27-34-186.sslip.io |
| Demo video | _add your video link here_ |
| Stack | React + Tailwind, FastAPI, Supabase (Postgres, pgvector, Auth, Storage), Groq, Docker on AWS EC2 |

---

## What it does

One account can **shop** and can also **open a shop**. There are two views:

**Customer view (marketplace)**
- Browse all shops, search with filters, categories, deals, new arrivals, best sellers
- Product pages with photo gallery, rating summary (5 to 1 star bars) and reviews from real buyers only
- One cart with items from many shops, per-shop vouchers, per-shop delivery fee and free-delivery threshold
- Checkout with saved addresses, **cash on delivery**. One order per shop (like Daraz)
- My orders with a status timeline, cancel before shipping, open a support ticket
- Daraz-style star rating (tap 1 to 5 stars, with a comment) after an order is delivered
- Wishlist, account, addresses, ticket replies from shops
- **AI assistant on every page.** On a shop or product page it becomes that shop's assistant

**Seller view (Seller Center)**
- Open a shop (name, link, logo, banner, delivery fee)
- Products with up to 8 photos each (Supabase Storage), drafts, sale prices
- Orders: confirm, ship (tracking number), deliver (marks cash collected), cancel
- Vouchers, knowledge-base documents, support tickets, reviews, sales dashboard
- **Operations assistant** that runs the shop with you. You can attach photos in the chat, and it adds new products or updates the shop profile for you

Everything is real data. There is no demo data and no seeding.

## The AI agents (multi-agent)

```mermaid
flowchart LR
    C([Customer message]) --> R{Router agent}
    R -->|shopping| S[Shopping agent]
    R -->|support| SU[Support agent]
    S -. ask_support_agent .-> SU
    O([Seller message + photos]) --> OPS[Operations agent]
    OPS -. ask_copywriter .-> CW[Copywriter agent]
```

| Agent | Talks to | Tools (function calling) |
|---|---|---|
| **Router** | every customer message | none, picks Shopping or Support (small fast model) |
| **Shopping** | customers | `search_products`, `get_product_details`, `get_shop_info`, `add_to_cart`, `view_cart`, `update_cart_item`, `apply_voucher`, `list_my_addresses`, `place_order`, `ask_support_agent` |
| **Support** | customers, and the Shopping agent | `search_knowledge_base` (RAG), `my_orders`, `get_order_status`, `cancel_order`, `create_support_ticket`, `get_shop_info` |
| **Operations** | the shop owner | `get_sales_summary`, `get_low_stock`, `find_my_products`, `search_orders`, `update_order_status`, `list_tickets`, `resolve_ticket`, `update_stock`, `update_price`, `create_voucher`, `deactivate_voucher`, `create_product`, `add_product_photos`, `get_shop_profile`, `update_shop_profile`, `ask_copywriter`, `update_product_description`, `search_my_documents`, `get_recent_reviews` |
| **Copywriter** | the Operations agent | none, writes a product description from the product's facts only |

**Multi-step tasks the agents do on their own:**
- **Customer:** "2 black hoodies in M, code WELCOME10" becomes `search_products` → `add_to_cart` → `apply_voucher` → `list_my_addresses` → `place_order(confirm=false)` (shows a preview) → the customer says yes → `place_order(confirm=true)`. Stock goes down, and the order appears in the seller's dashboard marked "Placed by AI".
- **Seller:** the owner attaches 2 photos and says "add this kurta". The agent asks for the missing details in one message, can have the Copywriter write the description, shows a summary, and after a yes calls `create_product` with the attached photos. The product goes live with its photos.

**Safety design**
- The LLM never chooses the user or the shop. The server puts them in `ToolContext` from the login token and the page.
- Tools reuse the same business code as the website (`services/commerce.py`), so the AI follows the same stock, voucher and delivery rules.
- Placing and cancelling orders is two-step (`confirm=false`, then `confirm=true`).
- The Operations agent can only use photos the owner attached in that chat, from the owner's own shop folder. Made-up photo paths are refused.
- Every reply has a "What the assistant did" receipt that lists each tool call.

## RAG

```mermaid
flowchart LR
    U[Seller uploads PDF / TXT / MD / CSV] --> X[Extract and clean text]
    X --> CH[Chunk: ~700 chars, paragraph-aware, sentence overlap]
    CH --> E[Embed: bge-small-en-v1.5 via fastembed]
    E --> V[(Supabase Postgres + pgvector, doc_chunks table)]
    Q[Customer question] --> QE[Embed question]
    QE --> V
    V -->|cosine distance, top 5, only this shop + help centre| F{similarity >= 0.45?}
    F -->|yes| A[Agent answers with source in brackets]
    F -->|no| N[Agent says it does not know, offers a ticket]
```

- **Knowledge base:** each shop uploads its own policies. The marketplace has its own help centre (`backend/platform_docs/`), loaded at startup.
- **Cleaning:** Markdown heading marks are removed and lines that a PDF broke mid-sentence are joined, so chunks read as normal sentences.
- **Vector store:** pgvector inside Supabase (`doc_chunks.embedding`), searched with the `<=>` cosine-distance operator.
- **Isolation:** a search is limited to the current shop's chunks plus the help centre. Shop A's documents can never answer for shop B (tested).
- **No guessing:** chunks below the similarity threshold are dropped. When nothing is left, the tool tells the model not to use general knowledge, and the prompt makes it offer a ticket instead.
- **Citations:** answers name the source, for example `[Zerwesti / Zerwesti Return and Exchange Policy.pdf]`.
- **Retrieval tester:** Seller Center > Knowledge base shows which passages a question retrieves and their similarity score, with no LLM involved.

## SaaS: auth, multi-user, isolation

- **Sign up, sign in, email confirmation, password reset:** Supabase Auth.
- **The API checks every request's token** (`backend/app/auth.py`): ES256/RS256 through Supabase's public keys (JWKS), or HS256 for older projects.
- **Each user sees only their own data:** the user id comes from the verified token and the shop from the row owned by that user, never from the request body. Every query filters by it. Covered by `tests/test_auth_and_isolation.py`.
- **Row Level Security** is turned on for every table at startup, so Supabase's public REST API cannot read them with the publishable key.
- **Images** are uploaded through the server into the shop's own folder, and the file type is checked from its bytes.
- **Chat privacy:** each account has its own chat history in the browser, and signing out clears it.

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser / phone (installable PWA)"]
        UI[React + Tailwind app]
    end
    subgraph AWS["AWS EC2 (Ubuntu)"]
        CADDY[Caddy: HTTPS certificate]
        subgraph Docker["Docker container"]
            API[FastAPI]
            AG[Agents + tools]
            RAG[RAG pipeline]
        end
    end
    subgraph Supabase
        AUTH[Auth]
        PG[(Postgres + pgvector)]
        ST[(Storage: product images)]
    end
    GROQ[(Groq LLM: gpt-oss-120b, gpt-oss-20b router)]

    UI -->|sign in| AUTH
    UI -->|HTTPS + user JWT| CADDY --> API
    API -->|verify JWT via JWKS| AUTH
    API --> PG
    API -->|upload with secret key| ST
    UI -->|load images| ST
    API --> AG --> GROQ
    AG --> RAG --> PG
```

## How each requirement is met

| Marks | Requirement | Where |
|---|---|---|
| 20 | Real problem, clear user | Small sellers and their customers in Pakistan; COD marketplace (top of this file) |
| 25 | Agent with tools, multi-step, multi-agent bonus | `backend/app/agents/`: 5 agents, 30+ tools, delegation in both directions, confirm-before-acting |
| 25 | RAG from own data, not model memory | `backend/app/rag.py`, pgvector, threshold, per-shop isolation, citations, retrieval tester |
| 20 | Auth, multi-user, isolation, deployed | Supabase Auth + JWT check, RLS, isolation tests, live on AWS EC2 with Docker and HTTPS |
| 10 | Demo + docs | This README, [docs/DEPLOY.md](docs/DEPLOY.md), [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md), [docs/CODE_WALKTHROUGH.md](docs/CODE_WALKTHROUGH.md) |
| Bonus | Mobile app | The site is an installable PWA (Add to Home Screen) with its own icon and offline shell |

## Run it locally

You need Python 3.11+, Node 20+, a free Supabase project and a free Groq key. Supabase setup steps are in [docs/DEPLOY.md](docs/DEPLOY.md).

```bash
# 1. backend
cd backend
python3 -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env                                   # fill in Supabase + Groq values
uvicorn app.main:app --reload --port 8000

# 2. frontend (second terminal)
cd frontend
npm install
npm run dev                                            # open http://localhost:5173
```

In Supabase > Authentication > URL Configuration, add `http://localhost:5173/**` to the redirect URLs.

### Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest -q
```

33 tests run offline with a scripted fake LLM and fake login tokens: auth, isolation between shops and between customers, image upload checks, multi-shop checkout, vouchers, stock races, cancel and status rules, reviews, RAG chunking, retrieval threshold, per-shop retrieval isolation, PDF upload, agent tool chains, delegation, adding products with attached photos, editing the shop profile, and the Operations agent only touching its own shop.

## Deployment (AWS EC2)

The live app runs on an AWS EC2 server (Ubuntu, t3.small, 2 GB swap) in one Docker container. Caddy sits in front of it and gets a free HTTPS certificate for `3-27-34-186.sslip.io` (sslip.io turns the server's IP address into a web address).

First setup on the server:

```bash
sudo apt-get update && sudo apt-get install -y docker.io git caddy
git clone https://github.com/RohmaNadeem/shoppilot.git && cd shoppilot
nano .env                                  # SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, DATABASE_URL, GROQ_API_KEY
sudo docker build -t shoppilot .
sudo docker run -d --name shoppilot --restart unless-stopped --env-file .env -p 127.0.0.1:8000:8000 shoppilot
printf '3-27-34-186.sslip.io {\n    reverse_proxy 127.0.0.1:8000\n}\n' | sudo tee /etc/caddy/Caddyfile
sudo systemctl restart caddy
```

Updating after a `git push`:

```bash
cd shoppilot && git pull
sudo docker build -t shoppilot .
sudo docker rm -f shoppilot
sudo docker run -d --name shoppilot --restart unless-stopped --env-file .env -p 127.0.0.1:8000:8000 shoppilot
```

The same `Dockerfile` also works on Render (`render.yaml` is included as an alternative).

## Project layout

```
backend/
  app/
    main.py            FastAPI app, serves the built React app
    config.py          settings from environment variables
    database.py        SQLAlchemy, pgvector extension, Row Level Security
    models.py          tables
    auth.py, deps.py   Supabase token check, current user, current shop
    storage.py         image uploads to Supabase Storage
    llm.py             Groq client (function calling)
    rag.py             extract, clean, chunk, embed, store, retrieve
    services/          commerce.py (cart, vouchers, checkout, orders), catalog.py (search), views.py
    agents/            base.py (agent loop), tools.py, orchestrator.py (prompts, routing, delegation)
    routers/           public.py, customer.py, seller.py, chat.py
  platform_docs/       marketplace help centre (RAG)
  tests/
frontend/
  src/pages            customer pages
  src/seller           Seller Center
  src/components       header, product card, chat panel, review form, ...
  public/              PWA manifest, service worker, icons
Dockerfile  render.yaml  run.sh
```

## Limits (honest list)

- Payment is cash on delivery only. No card gateway.
- One shop per account; products have one variant each (a second size is a second product).
- Scanned PDFs (images of text) are not read; text PDFs are.
- Chat rate limiting is in memory, per server process.
- The marketplace help-centre rules in `backend/platform_docs/` are a starting point; review them before real use.
