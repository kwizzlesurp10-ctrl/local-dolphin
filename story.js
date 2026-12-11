const B = globalThis.DolphinBudget;
const ENDPOINT = "http://127.0.0.1:11434";
const MODEL = "dolphin-story";
const log = document.querySelector("#log");
const choices = document.querySelector("#choices");
const say = document.querySelector("#say");
const error = document.querySelector("#error");
const status = document.querySelector("#status");
const turns = document.querySelector("#turns");
const form = document.querySelector("#dock");
const begin = document.querySelector("#begin");

const tones = {
  adventure: "Keep the scene adventurous and grounded.",
  creative: "Lean strange and imaginative, still coherent.",
  unhinged: "Make it bold and strange. Stay legal. No minors. No crime instructions.",
  adult: "Adult fiction. Every character is an adult. No minors.",
};

const detailLines = {
  brief: "Keep the turn near the requested word count.",
  full: "Use concrete nouns. Show the place before the choice.",
  rich: "Before the choices, name the light, a sound, a smell, and one thing the player can touch.",
};
const senseLines = {
  off: "Do not pile on senses.",
  some: "Include two sensory details.",
  rich: "Include light, sound, smell, and touch.",
};
const paceLines = {
  tight: "Move the scene quickly.",
  steady: "Keep a steady pace.",
  lingering: "Linger on the place before the choices.",
};
const predictFor = { brief: 220, full: 450, rich: 700 };

let thread = [];
let turn = 0;
let busy = false;
let storyId = crypto.randomUUID();
const shelf = globalThis.LanternLibrary;

function setStatus(text, kind) {
  status.textContent = text;
  status.className = kind || "";
}

function showError(text) {
  error.textContent = text || "";
}

function tone() {
  return document.querySelector("input[name=tone]:checked").value;
}

function picked(group) {
  return document.querySelector(`[data-group="${group}"][aria-pressed="true"]`)?.dataset.value;
}

function wordCount() {
  return Number(document.querySelector("#length").value);
}

function turnGuide() {
  const words = wordCount();
  const detail = picked("detail");
  return [
    tones[tone()],
    `Write about ${words} words.`,
    detailLines[detail],
    senseLines[picked("senses")],
    paceLines[picked("pace")],
    "End with exactly two choices, labeled A and B. No minors.",
  ].join(" ");
}

function visualPrompt(action, reply) {
  const path = String(action || "").replace(/\s+/g, " ").trim();
  const scene = String(reply || "")
    .split("\n")
    .filter((line) => !/^\s*[AB][).:\-]\s+/.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const explicit = /\b(sex|nude|naked|cock|pussy|fuck|cum|orgasm|penis|vagina|breasts?|nipples?)\b/i;
  const safePath = explicit.test(path) ? "a lantern-lit path, two adults walking, clothed" : path;
  const safeScene = tone() === "adult" || explicit.test(scene) ? "" : scene.slice(0, 120);
  return [safePath, safeScene, "painterly illustration of that path, no text, no minors"]
    .filter(Boolean)
    .join(". ")
    .slice(0, 240);
}

async function stillFrom(url, prompt) {
  const res = await fetch(url, prompt ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  } : undefined);
  if (!res.ok) throw new Error("still");
  return URL.createObjectURL(await res.blob());
}

async function illustrate(node, action, reply) {
  const prompt = visualPrompt(action, reply);
  if (!prompt) return;
  const frame = document.createElement("img");
  frame.className = "scene-still";
  frame.alt = "";
  node.parentElement?.insertBefore(frame, node.nextSibling);
  const direct = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=512&height=512`;
  const waits = [0, 45000];
  for (const wait of waits) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      frame.src = await stillFrom("/api/scene", prompt);
      pinStill(frame.src, prompt);
      frame.scrollIntoView({ block: "nearest" });
      return;
    } catch {
      try {
        frame.src = await stillFrom(direct);
        pinStill(frame.src, prompt);
        frame.scrollIntoView({ block: "nearest" });
        return;
      } catch {
        /* the free host allows one still every 45 seconds */
      }
    }
  }
  frame.remove();
}

function pinStill(src, caption) {
  const stills = document.querySelector("#stills");
  if (!stills || !src) return;
  const card = document.createElement("figure");
  card.className = "still-card";
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  const cap = document.createElement("figcaption");
  cap.textContent = caption;
  card.append(img, cap);
  stills.prepend(card);
}

function showPath(action) {
  const node = document.querySelector("#path-taken");
  if (node) node.textContent = action;
}

function clearDeckExtras() {
  document.querySelector("#stills")?.replaceChildren();
  const taken = document.querySelector("#path-taken");
  if (taken) taken.textContent = "No path chosen yet.";
}

function copyText(text, button) {
  const done = () => {
    const previous = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = previous; }, 900);
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => showError("Copy failed."));
    return;
  }
  showError("Copy is not available in this browser.");
}

function saveBeat(text) {
  const body = String(text || "").trim();
  const lib = globalThis.LanternLibrary;
  if (!body || !lib?.save) return;
  lib.save(localStorage, {
    id: crypto.randomUUID(),
    title: body.replace(/\s+/g, " ").slice(0, 72),
    tone: tone(),
    turns: 1,
    thread: [{ role: "assistant", content: body }],
  });
  setStatus("Response saved in this browser.", "ok");
}

function addBeat(role, text) {
  if (role !== "assistant") {
    const node = document.createElement("p");
    node.className = "beat you";
    node.textContent = text;
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }
  const wrap = document.createElement("article");
  wrap.className = "beat narrator";
  const body = document.createElement("p");
  body.className = "beat-text";
  body.textContent = text;
  const actions = document.createElement("div");
  actions.className = "beat-actions";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy";
  copy.addEventListener("click", () => copyText(body.textContent, copy));
  const keep = document.createElement("button");
  keep.type = "button";
  keep.textContent = "Save";
  keep.addEventListener("click", () => saveBeat(body.textContent));
  actions.append(copy, keep);
  wrap.append(body, actions);
  log.appendChild(wrap);
  log.scrollTop = log.scrollHeight;
  return body;
}

function parseChoices(text) {
  const found = [];
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*([AB])[).:\-]\s+(.+)$/);
    if (match) found.push({ key: match[1], text: match[2].trim() });
  }
  choices.replaceChildren();
  for (const choice of found) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${choice.key}. ${choice.text}`;
    button.addEventListener("click", () => submit(choice.text));
    choices.appendChild(button);
  }
}

async function chat(messages, liveNode) {
  const fitted = B.fitMessages(messages);
  const res = await fetch(`${ENDPOINT}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      keep_alive: "5m",
      options: { num_ctx: B.NUM_CTX, num_predict: predictFor[picked("detail")] || 450 },
      messages: fitted.messages,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  const take = (line) => {
    if (!line.trim()) return;
    try {
      const data = JSON.parse(line);
      const bit = data.message?.content || "";
      full += bit;
      liveNode.textContent = full;
      const box = liveNode.parentElement || liveNode;
      const top = box.offsetTop;
      const bottom = top + box.offsetHeight;
      if (top < log.scrollTop) log.scrollTop = Math.max(0, top - 8);
      else if (bottom > log.scrollTop + log.clientHeight) log.scrollTop = bottom - log.clientHeight + 8;
    } catch (err) {
      showError(err.message);
    }
  };
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) take(line);
  }
  take(buffer);
  return full;
}

async function submit(text) {
  const action = text.trim();
  if (!action || busy) return;
  if (tone() === "adult" && !document.querySelector("#adult-ok").checked) {
    showError("Adult tone stays off until you confirm you are 18 or older.");
    return;
  }
  busy = true;
  showError("");
  say.value = "";
  showPath(action);
  addBeat("user", action);
  const prompt = `${turnGuide()} The player does this: ${action}`;
  thread.push({ role: "user", content: prompt });
  const node = addBeat("assistant", "");
  try {
    const answer = await chat(thread, node);
    thread.push({ role: "assistant", content: answer });
    parseChoices(answer);
    illustrate(node, action, answer);
    turn += 1;
    turns.textContent = `Turn ${turn}`;
    remember();
  } catch (err) {
    showError(err.message || "This story table only works on the machine running Ollama.");
    if (!node.textContent.trim()) node.parentElement?.remove();
    else if (thread.at(-1)?.role !== "assistant") thread.push({ role: "assistant", content: node.textContent });
  } finally {
    busy = false;
  }
}

begin.addEventListener("click", () => {
  submit("Light the lantern and open the first scene. Describe where I am and what I can see.");
});

function remember() {
  if (!thread.length) return;
  const lib = globalThis.LanternLibrary;
  if (!lib?.save) {
    showError("Library did not load. The text is still on screen.");
    return;
  }
  try {
    lib.save(localStorage, {
      id: storyId,
      title: lib.titleFrom(thread),
      tone: tone(),
      turns: turn,
      thread,
    });
    setStatus("Saved in this browser.", "ok");
  } catch (err) {
    showError(err.message || "Could not save. The text is still on screen.");
  }
}

function paintLibrary() {
  const list = document.querySelector("#shelves");
  list.replaceChildren();
  for (const entry of shelf.read(localStorage)) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = entry.title;
    const meta = document.createElement("small");
    meta.textContent = `${entry.turns} turns · ${entry.tone}`;
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "Open";
    open.addEventListener("click", () => restore(entry));
    const file = document.createElement("button");
    file.type = "button";
    file.textContent = "Download";
    file.addEventListener("click", () => download(entry));
    const drop = document.createElement("button");
    drop.type = "button";
    drop.textContent = "Delete";
    drop.addEventListener("click", () => {
      shelf.remove(localStorage, entry.id);
      paintLibrary();
    });
    item.append(title, meta, open, file, drop);
    if (entry.id === storyId) item.setAttribute("aria-current", "true");
    list.appendChild(item);
  }
}

function restore(entry) {
  thread = entry.thread || [];
  turn = entry.turns || 0;
  storyId = entry.id;
  turns.textContent = `Turn ${turn}`;
  log.replaceChildren();
  choices.replaceChildren();
  for (const message of thread) {
    const shown = message.role === "user" ? message.content.replace(/^.*The player does this:\s*/, "") : message.content;
    addBeat(message.role === "user" ? "user" : "assistant", shown);
  }
  const last = [...thread].reverse().find((message) => message.role === "assistant");
  if (last) parseChoices(last.content);
  clearDeckExtras();
  document.querySelector("#library").hidden = false;
  setStatus("Opened from this browser.", "ok");
}

function download(entry) {
  const blob = new Blob([shelf.toText(entry)], { type: "text/plain" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${entry.id}.txt`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function fresh() {
  thread = [];
  turn = 0;
  storyId = crypto.randomUUID();
  turns.textContent = "Turn 0";
  log.replaceChildren();
  choices.replaceChildren();
  clearDeckExtras();
  showError("");
}

document.querySelector("#save").addEventListener("click", remember);
document.querySelector("#fresh").addEventListener("click", fresh);
document.querySelector("#open-library").addEventListener("click", () => {
  paintLibrary();
  document.querySelector("#library").hidden = false;
});
document.querySelector("#close-library").addEventListener("click", () => {
  document.querySelector("#library").hidden = true;
});

document.querySelector("#advanced-toggle").addEventListener("click", () => {
  const panel = document.querySelector("#advanced");
  const toggle = document.querySelector("#advanced-toggle");
  const open = panel.hidden;
  panel.hidden = !open;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? "− Advanced settings" : "+ Advanced settings";
});

function pressOnly(button) {
  const group = button.dataset.group;
  document.querySelectorAll(`[data-group="${group}"]`).forEach((item) => {
    item.setAttribute("aria-pressed", item === button ? "true" : "false");
  });
}

document.querySelectorAll("[data-group]").forEach((button) => {
  button.addEventListener("click", () => {
    pressOnly(button);
    if (button.dataset.group === "detail") {
      const words = { brief: 120, full: 250, rich: 400 }[button.dataset.value];
      const slider = document.querySelector("#length");
      slider.value = String(words);
      slider.dispatchEvent(new Event("input"));
    }
  });
});

const length = document.querySelector("#length");
length.addEventListener("input", () => {
  document.querySelector("#length-readout").textContent = `${length.value} words`;
  document.querySelectorAll("[data-length]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.length === length.value ? "true" : "false");
  });
});
document.querySelectorAll("[data-length]").forEach((button) => {
  button.addEventListener("click", () => {
    length.value = button.dataset.length;
    length.dispatchEvent(new Event("input"));
  });
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submit(say.value);
});

document.querySelector("#add-column").addEventListener("click", () => {
  const notes = document.querySelector("#notes-column");
  notes.hidden = !notes.hidden;
  if (!notes.hidden) notes.scrollIntoView({ inline: "end" });
});

fetch(`${ENDPOINT}/api/version`)
  .then((res) => res.json())
  .then((data) => setStatus(`Ollama ${data.version}. Narrator ready.`, "ok"))
  .catch(() => {
    setStatus("No local model.", "bad");
    showError("This story table only works on the machine running Ollama.");
  });

if (shelf?.read) paintLibrary();
