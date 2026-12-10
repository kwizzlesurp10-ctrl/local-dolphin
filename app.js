const MAX = 502;
const sentence = document.querySelector("#sentence");
const count = document.querySelector("#count");
const form = document.querySelector("#ask");
const reply = document.querySelector("#reply");
const error = document.querySelector("#error");
const status = document.querySelector("#status");
const send = document.querySelector("#send");

const prefixes = {
  direct: (text) => text,
  creative: (text) => `Write a short creative piece from this one sentence: ${text}`,
  unhinged: (text) => `Write a bold fictional take on this sentence. Stay legal. No minors. No crime instructions. Sentence: ${text}`,
  adult: (text) => `Adult fiction for readers 18 or older. Every character is an adult. No minors. Sentence: ${text}`,
};

const BRIDGE = "http://127.0.0.1:8787";

function pageTargets(text) {
  const found = text.match(/https?:\/\/[^\s]+|(?:wss?:\/\/)[^\s]+|(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi) || [];
  const pages = [];
  for (const item of found) {
    if (/^wss?:/i.test(item)) continue;
    const url = /^https?:/i.test(item) ? item : `https://${item}`;
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) continue;
      if (["localhost", "127.0.0.1", "0.0.0.0"].includes(parsed.hostname)) continue;
      pages.push(parsed.toString());
    } catch {
      /* skip a token that only looks like a host */
    }
  }
  return pages;
}

async function bridge(body) {
  const res = await fetch(`${BRIDGE}/api/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Bridge HTTP ${res.status}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Bridge refused the command");
  return data.result;
}

async function readPage(url) {
  const opened = await bridge({ cmd: "tabs", args: { action: "new", url } });
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const page = await bridge({ cmd: "markdown", args: { mode: "page" }, tabId: opened.id });
  return String(page.markdown || "").replace(/\s+/g, " ").trim().slice(0, 700);
}

function mode() {
  return document.querySelector("input[name=mode]:checked").value;
}

function showError(message) {
  error.hidden = !message;
  error.textContent = message || "";
}

function setStatus(message, kind) {
  status.textContent = message;
  status.className = `status ${kind || ""}`;
}

sentence.addEventListener("input", () => {
  count.textContent = `${sentence.value.length} / ${MAX}`;
});

document.querySelector("#ping").addEventListener("click", async () => {
  showError("");
  const base = document.querySelector("#endpoint").value.replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/version`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    setStatus(`Ollama ${data.version} on this machine.`, "ok");
  } catch (err) {
    setStatus("Cannot reach Ollama from this page.", "bad");
    showError(`${err.message}. The page must be opened on the machine running Ollama, and OLLAMA_ORIGINS must allow this site.`);
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("");
  const text = sentence.value.trim();
  if (!text) return;
  if (text.length > MAX) {
    showError(`Sentence is ${text.length} characters. The limit is ${MAX}.`);
    return;
  }
  if (mode() === "adult" && !document.querySelector("#adult-ok").checked) {
    showError("Adult mode stays off until you confirm you are 18 or older.");
    return;
  }
  const base = document.querySelector("#endpoint").value.replace(/\/$/, "");
  const model = document.querySelector("#model").value.trim() || "dolphin-local";
  const live = document.querySelector("#live").checked;
  const pages = pageTargets(text);
  if (/wss?:\/\//i.test(text) && !pages.length) {
    showError("That address is the local bridge, not a page. Name a site, such as google.com.");
    return;
  }
  send.disabled = true;
  reply.textContent = "";
  try {
    let prompt = prefixes[mode()](text);
    if (pages.length) {
      setStatus(`Opening ${pages[0]} in Chromium…`, "");
      const excerpt = await readPage(pages[0]);
      if (!excerpt) throw new Error("The page opened, but it had no text to send to Dolphin.");
      prompt = `The browser already opened this page. Do not say you cannot connect. Answer in plain sentences from this excerpt only. Sentence: ${text}. Excerpt: ${excerpt}`;
      setStatus("Page text is in. Asking Dolphin.", "ok");
    }
    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: live,
        keep_alive: "5m",
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!live) {
      const data = await res.json();
      reply.textContent = data.message?.content || "";
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const data = JSON.parse(line);
        reply.textContent += data.message?.content || "";
      }
    }
  } catch (err) {
    showError(err.message);
  } finally {
    send.disabled = false;
  }
});
