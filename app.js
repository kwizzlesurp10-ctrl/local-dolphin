const MAX = 502;
const B = globalThis.DolphinBudget;
const sentence = document.querySelector("#sentence");
const count = document.querySelector("#count");
const form = document.querySelector("#ask");
const reply = document.querySelector("#reply");
const error = document.querySelector("#error");
const status = document.querySelector("#status");
const send = document.querySelector("#send");
const BRIDGE = "http://127.0.0.1:8787";

const prefixes = {
  direct: (text) => text,
  creative: (text) => `Write a short creative piece from this one sentence: ${text}`,
  unhinged: (text) => `Write a bold fictional take on this sentence. Stay legal. No minors. No crime instructions. Sentence: ${text}`,
  adult: (text) => `Adult fiction for readers 18 or older. Every character is an adult. No minors. Sentence: ${text}`,
};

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

function chatBody(model, messages, stream) {
  return {
    model,
    stream,
    keep_alive: "5m",
    options: { num_ctx: B.NUM_CTX },
    messages,
  };
}

async function bridge(body) {
  let res;
  try {
    res = await fetch(`${BRIDGE}/api/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("The local bridge at 127.0.0.1:8787 is down. Dolphin was not asked to connect.");
  }
  if (!res.ok) throw new Error("The local bridge at 127.0.0.1:8787 is down. Dolphin was not asked to connect.");
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Bridge refused the command");
  return data.result;
}

async function readPage(url) {
  const opened = await bridge({ cmd: "tabs", args: { action: "new", url } });
  const started = Date.now();
  let markdown = "";
  while (Date.now() - started < 8000) {
    const page = await bridge({ cmd: "markdown", args: { mode: "page" }, tabId: opened.id });
    markdown = String(page.markdown || "").replace(/\s+/g, " ").trim();
    if (markdown.length > 40) break;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  try {
    await bridge({ cmd: "tabs", args: { action: "close", id: opened.id } });
  } catch {
    /* excerpt already copied */
  }
  if (!markdown) throw new Error("The page did not produce text within 8 seconds. Dolphin was not asked to connect.");
  return markdown;
}

function takeChunk(line) {
  if (!line.trim()) return;
  try {
    const data = JSON.parse(line);
    reply.textContent += data.message?.content || "";
    reply.scrollIntoView({ block: "nearest" });
  } catch (err) {
    showError(err.message);
  }
}

sentence.addEventListener("input", () => {
  count.textContent = `${sentence.value.length} / ${MAX}`;
});

document.querySelector("#ping").addEventListener("click", async () => {
  showError("");
  const base = document.querySelector("#endpoint").value.replace(/\/$/, "");
  const model = document.querySelector("#model").value.trim() || "dolphin-local";
  try {
    const res = await fetch(`${base}/api/version`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...chatBody(model, [{ role: "user", content: "hi" }], false),
        options: { num_ctx: B.NUM_CTX, num_predict: 1 },
      }),
    });
    setStatus(`Ollama ${data.version} on this machine. Model warmed.`, "ok");
  } catch {
    setStatus("Cannot reach Ollama from this page.", "bad");
    showError("This desk only works on the machine running Ollama.");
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
  const pages = B.pageTargets(text);
  if (/wss?:\/\//i.test(text) && !pages.length) {
    showError("That address is the local bridge, not a page. Name a site, such as google.com.");
    return;
  }
  send.disabled = true;
  reply.textContent = "";
  try {
    const styled = prefixes[mode()](text);
    let prompt = styled;
    if (pages.length) {
      setStatus(`Opening ${pages[0]} in Chromium…`, "");
      const excerpt = B.capExcerpt(text, styled, await readPage(pages[0]));
      if (!excerpt) throw new Error("The page text does not fit beside this sentence. Dolphin was not asked.");
      prompt = `${styled}\nThe browser already opened this page. Do not say you cannot connect. Use only this excerpt: ${excerpt}`;
      setStatus("Page text is in. Asking Dolphin.", "ok");
    }
    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chatBody(model, [{ role: "user", content: prompt }], live)),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!live) {
      const data = await res.json();
      reply.textContent = data.message?.content || "";
      reply.scrollIntoView({ block: "nearest" });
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
      for (const line of lines) takeChunk(line);
    }
    takeChunk(buffer);
  } catch (err) {
    showError(err.message);
  } finally {
    send.disabled = false;
  }
});

document.querySelector("#copy-reply").addEventListener("click", () => {
  const text = reply.textContent.trim();
  const button = document.querySelector("#copy-reply");
  if (!text) return;
  const done = () => {
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy"; }, 900);
  };
  if (!navigator.clipboard?.writeText) {
    showError("Copy is not available in this browser.");
    return;
  }
  navigator.clipboard.writeText(text).then(done).catch(() => showError("Copy failed."));
});

document.querySelector("#save-reply").addEventListener("click", () => {
  const text = reply.textContent.trim();
  if (!text || !globalThis.LanternLibrary) return;
  globalThis.LanternLibrary.save(localStorage, {
    id: crypto.randomUUID(),
    title: text.replace(/\s+/g, " ").slice(0, 72),
    tone: mode(),
    turns: 1,
    thread: [{ role: "assistant", content: text }],
  });
  setStatus("Response saved in this browser.", "ok");
});
