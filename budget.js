const NUM_CTX = 2048;
const RESERVE = 256;
const SYSTEM_TOKENS = 70;
const OVERHEAD = 24;
const TLD = new Set(["com", "org", "net", "app", "dev", "io", "ai", "edu", "gov"]);

function estimateTokens(text) {
  if (!text) return 0;
  return Math.max(1, Math.floor((text.length + 3) / 4));
}

function capExcerpt(sentence, prefix, excerpt) {
  const used = SYSTEM_TOKENS + OVERHEAD + RESERVE + estimateTokens(prefix) + estimateTokens(sentence);
  const room = NUM_CTX - used;
  if (room < 1) return "";
  return String(excerpt || "").slice(0, room * 4);
}

function pageTargets(text) {
  const pages = [];
  const http = String(text || "").match(/https?:\/\/[^\s]+/gi) || [];
  for (const item of http) {
    try {
      const parsed = new URL(item);
      if (!["http:", "https:"].includes(parsed.protocol)) continue;
      if (["localhost", "127.0.0.1", "0.0.0.0"].includes(parsed.hostname)) continue;
      pages.push(parsed.toString());
      break;
    } catch {
      /* skip */
    }
  }
  if (pages.length) return pages;
  const bare = String(text || "").match(/(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,})(?=\s|$)/gi) || [];
  for (const raw of bare) {
    const host = raw.trim().replace(/[.,;:!?]+$/, "");
    const tld = host.split(".").pop() || "";
    if (!TLD.has(tld.toLowerCase())) continue;
    pages.push(`https://${host}`);
    break;
  }
  return pages;
}

const api = { NUM_CTX, RESERVE, SYSTEM_TOKENS, OVERHEAD, estimateTokens, capExcerpt, pageTargets };
if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof globalThis !== "undefined") globalThis.DolphinBudget = api;
