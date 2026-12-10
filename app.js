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
  const prompt = prefixes[mode()](text);
  send.disabled = true;
  reply.textContent = "";
  try {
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
