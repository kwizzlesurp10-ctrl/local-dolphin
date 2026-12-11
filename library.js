const KEY = "hollow-lantern-library";
const LIMIT = 40;

function read(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(storage, list) {
  storage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
  return list.slice(0, LIMIT);
}

function titleFrom(thread) {
  const narrator = (thread || []).find((message) => message.role === "assistant" && String(message.content || "").trim());
  const text = String(narrator?.content || "Untitled lantern").replace(/\s+/g, " ").trim();
  return text.slice(0, 72);
}

function save(storage, entry) {
  const next = {
    id: entry.id,
    title: entry.title || titleFrom(entry.thread),
    tone: entry.tone || "adventure",
    turns: entry.turns || 0,
    savedAt: entry.savedAt || new Date().toISOString(),
    thread: entry.thread || [],
  };
  const list = read(storage).filter((item) => item.id !== next.id);
  list.unshift(next);
  return write(storage, list);
}

function remove(storage, id) {
  return write(storage, read(storage).filter((item) => item.id !== id));
}

function toText(entry) {
  return (entry.thread || []).map((message) => {
    const who = message.role === "user" ? "You" : "Narrator";
    return `${who}: ${message.content}`;
  }).join("\n\n");
}

const lanternApi = { KEY, read, save, remove, titleFrom, toText };
try {
  if (typeof module !== "undefined" && module && module.exports) module.exports = lanternApi;
} catch {
  /* a page hook may define module without a usable exports object */
}
if (typeof globalThis !== "undefined") globalThis.LanternLibrary = lanternApi;
