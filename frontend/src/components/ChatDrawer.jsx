// Floating "Ask AI" button plus the slide-over chat for customers.
// On a shop or product page, the chat talks to that shop's assistant.
import { Sparkles, X } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "../lib/app";
import ChatPanel from "./ChatPanel";

export default function ChatDrawer() {
  const { chat, openChat, closeChat, chatShop, refreshCart } = useApp();
  const loc = useLocation();
  const hidden = loc.pathname.startsWith("/seller");

  useEffect(() => {
    const esc = (e) => e.key === "Escape" && closeChat();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [closeChat]);

  if (hidden) return null;
  const shopName = chatShop?.name;
  const suggestions = shopName
    ? ["What is your return policy?", "Show me your best sellers", "How much is delivery?", "Any vouchers right now?"]
    : ["Find a warm hoodie under Rs. 4,000", "Which shops sell headphones?", "Where is my last order?", "How does cash on delivery work?"];

  return (
    <>
      {!chat.open && (
        <button onClick={() => openChat()}
          className="fixed bottom-5 right-5 z-50 flex h-14 items-center gap-2 rounded-full bg-ai-500 pl-4 pr-5 font-semibold text-white shadow-[0_12px_30px_-8px_rgba(107,78,255,0.7)] hover:bg-ai-600">
          <Sparkles size={19} /> Ask AI
        </button>
      )}
      {chat.open && (
        <div className="fixed inset-0 z-[55] bg-black/20 sm:bg-transparent sm:pointer-events-none" onMouseDown={closeChat}>
          <aside onMouseDown={(e) => e.stopPropagation()} aria-label="AI assistant"
            className="pointer-events-auto absolute bottom-0 right-0 flex h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-white shadow-2xl sm:bottom-5 sm:right-5 sm:h-[min(680px,calc(100vh-40px))] sm:w-[410px] sm:rounded-3xl">
            <div className="flex items-center gap-3 border-b border-line bg-ai-50 px-4 py-3">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-ai-500 text-white"><Sparkles size={17} /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-[15px] font-bold">{shopName ? `${shopName} assistant` : "ShopPilot assistant"}</p>
                <p className="text-xs text-ink-soft">Shopping and Support agents, answers from real shop data</p>
              </div>
              <button onClick={closeChat} className="grid h-9 w-9 place-items-center rounded-full hover:bg-white" aria-label="Close chat"><X size={18} /></button>
            </div>
            <ChatPanel
              key={chatShop?.slug || "market"}
              endpoint="/chat"
              shopSlug={chatShop?.slug || ""}
              prefill={chat.prefill}
              autoSend={chat.autoSend}
              onAfterReply={(r) => r.cart_changed && refreshCart()}
              suggestions={suggestions}
              intro={shopName
                ? <>Ask about {shopName}'s products and policies. I can add items to your cart, apply vouchers and place a cash on delivery order after you confirm.</>
                : <>Tell me what you need. I search every shop, compare options, answer policy questions from each shop's own documents, and can order for you after you confirm.</>}
            />
          </aside>
        </div>
      )}
    </>
  );
}
