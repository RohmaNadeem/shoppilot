# Demo video script (about 5 minutes)

Prepare before recording, using the live site:
- Two seller accounts with a shop each (for example a clothing shop and a gadgets shop), 4 to 6 products each with real photos, one voucher (WELCOME10), and a return policy PDF uploaded to the clothing shop.
- One customer account with a saved address.
- Open the site once so Render is awake.

## 0:00 Problem (30 s)
"Small sellers in Pakistan answer the same questions all day and type orders by hand. ShopPilot is a marketplace where AI agents sell, support and run operations using each shop's own data."
Show the home page: real products, shops, categories.

## 0:30 Customer + Shopping agent (75 s)
Signed in as the customer, type into the hero box: *"I want 2 hoodies in size M under Rs. 4,000, use code WELCOME10"*.
- Product cards appear in the chat. Open **What the assistant did**: router, search_products, add_to_cart, apply_voucher, list_my_addresses, place_order (preview).
- The cart badge updates by itself.
- Reply *"yes, place it"*. The order number appears. Click it: the order page with the timeline.

## 1:45 RAG + Support agent (60 s)
Go to the clothing shop page (the assistant title changes to the shop's name). Ask:
- *"Can I return a hoodie after 20 days?"* → answer quotes the policy with the source in brackets.
- *"Do you rent kayaks?"* → "I don't have that information", offers a ticket.
- Open the receipt: search_knowledge_base with the passages found.
Then in Seller Center > Knowledge base, use **Test what the assistant will read** to show passages and similarity scores.

## 2:45 Seller Center + Operations agent (75 s)
Sign in as the clothing seller. Show the dashboard: the order placed by the AI is marked **Placed by AI**.
Open **Operations assistant** and ask:
- *"What needs my attention today?"* → chains sales summary, pending orders, low stock, tickets.
- *"Confirm order SP... and create a 15% voucher EID15 for orders over Rs. 3,000"*.
- *"Write a better description for the fleece hoodie"* → delegates to the Copywriter agent, shows the draft, saves after you approve.
Back as the customer, the order timeline now shows Confirmed.

## 4:00 SaaS and isolation (45 s)
Sign in as the gadgets seller: it sees none of the clothing shop's orders, products or documents.
Mention: Supabase Auth with email confirmation, every API call checks the token, Row Level Security on all tables, 30 automated tests including isolation tests.
Show adding a product with photos, and installing the site on a phone (Add to Home Screen).

## 4:45 Close (15 s)
Architecture diagram from the README: React, FastAPI, Supabase (Postgres + pgvector, Auth, Storage), Groq, five agents.
