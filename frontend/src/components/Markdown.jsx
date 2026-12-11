// Tiny, safe Markdown renderer for assistant replies: paragraphs, bullet and numbered lists,
// tables, **bold**, `code` and [links](/path). It builds React elements, so no raw HTML is ever injected.
import { Fragment } from "react";
import { Link } from "react-router-dom";

function inline(text, keyBase) {
  const parts = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) parts.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) parts.push(<code key={key} className="rounded bg-black/5 px-1 py-0.5 text-[0.92em]">{tok.slice(1, -1)}</code>);
    else {
      const [, label, href] = tok.match(/\[([^\]]+)\]\(([^)]+)\)/);
      parts.push(href.startsWith("/")
        ? <Link key={key} to={href} className="font-semibold underline">{label}</Link>
        : <a key={key} href={href} target="_blank" rel="noreferrer" className="font-semibold underline">{label}</a>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export default function Markdown({ text }) {
  const blocks = [];
  let list = null;
  const flush = () => {
    if (list) blocks.push(list);
    list = null;
  };
  (text || "").split("\n").forEach((raw) => {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) {
      // A table row like "| a | b |". The "|---|---|" line under the header is skipped.
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) return;
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (!list || list.type !== "table") {
        flush();
        list = { type: "table", items: [] };
      }
      list.items.push(cells);
      return;
    }
    const bullet = line.match(/^\s*[-*•]\s+(.*)/);
    const num = line.match(/^\s*\d+[.)]\s+(.*)/);
    if (bullet || num) {
      const type = bullet ? "ul" : "ol";
      if (!list || list.type !== type) {
        flush();
        list = { type, items: [] };
      }
      list.items.push((bullet || num)[1]);
    } else if (!line.trim()) {
      flush();
    } else {
      flush();
      blocks.push({ type: "p", text: line.replace(/^#+\s*/, "") });
    }
  });
  flush();
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        if (b.type === "p") return <p key={i}>{inline(b.text, i)}</p>;
        if (b.type === "table") {
          const [head, ...rows] = b.items;
          return (
            <div key={i} className="overflow-x-auto rounded-xl border border-line bg-white">
              <table className="w-full text-left text-[13px]">
                <thead><tr className="border-b border-line">{head.map((c, j) => <th key={j} className="px-3 py-2 font-semibold">{inline(c, `${i}-h${j}`)}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className="px-3 py-2 align-top">{inline(c, `${i}-${k}-${j}`)}</td>)}</tr>)}
                </tbody>
              </table>
            </div>
          );
        }
        const Tag = b.type;
        return (
          <Tag key={i} className={`space-y-1 pl-5 ${Tag === "ul" ? "list-disc" : "list-decimal"}`}>
            {b.items.map((it, j) => <li key={j}><Fragment>{inline(it, `${i}-${j}`)}</Fragment></li>)}
          </Tag>
        );
      })}
    </div>
  );
}
