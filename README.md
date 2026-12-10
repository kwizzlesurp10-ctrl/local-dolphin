# Local Dolphin

A one-sentence desk for the Dolphin model running on this machine.

Vercel hosts the page. The page calls `http://127.0.0.1:11434` from the browser. A Vercel server cannot reach that address, so the reply only works when you open the site on the computer that is running Ollama.

## Limits

- The sentence box stops at 502 characters. The model window is 2048 tokens. A page excerpt is cut so the sentence, style, and reply reserve still fit.
- The model tag is `dolphin-local`.
- Adult mode is fiction for readers 18 or older. Every character is an adult. No minors.
- Unhinged mode is still legal fiction. It is not a crime guide.
- `story.html` is Hollow Lantern, a live text game on `dolphin-story`. The page does not call the prompt filesystem.
- Saved scenes stay in this browser only. Vercel does not store them. Download copies a text file.
- `scripts/dolphin_prompt_fs.py` is a companion tool. The pages do not call it.

## Run

Ollama must already be the system service. Do not start a second `ollama serve`.

If the browser is blocked, allow this site's origin. The server only listens on localhost, so a wide origin list does not expose the model to the internet.

```
OLLAMA_ORIGINS=*
```

A web address in the sentence is opened by the local PandaForge bridge at `http://127.0.0.1:8787`, then the tab is closed. Dolphin never connects. If that bridge is down, the page says so and does not ask the model. `ws://localhost:8787/ext` is the bridge, not a page. This desk only works on the machine running Ollama.
