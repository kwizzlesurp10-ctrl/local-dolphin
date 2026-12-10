import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const b = require("../budget.js");

const sentence = "x".repeat(502);
const prefix = `Write a short creative piece from this one sentence: ${sentence}`;
const capped = b.capExcerpt(sentence, prefix, "y".repeat(20000));
const total = b.SYSTEM_TOKENS + b.OVERHEAD + b.RESERVE
  + b.estimateTokens(prefix) + b.estimateTokens(sentence) + b.estimateTokens(capped);
assert.ok(total <= b.NUM_CTX, `budget ${total} exceeds ${b.NUM_CTX}`);
assert.ok(capped.length > 0, "excerpt was erased");

assert.deepEqual(b.pageTargets("connect to ws://localhost:8787/ext https://example.com"), ["https://example.com/"]);
assert.deepEqual(b.pageTargets("see e.g. notes"), []);
assert.deepEqual(b.pageTargets("connect to google.com"), ["https://google.com"]);
assert.deepEqual(b.pageTargets("connect to ws://localhost:8787/ext"), []);

const long = [];
for (let i = 0; i < 40; i += 1) long.push({ role: i % 2 ? "assistant" : "user", content: "word ".repeat(80) });
const fitted = b.fitMessages(long);
const fittedCost = fitted.messages.reduce((sum, message) => sum + b.estimateTokens(message.content) + 8, 0);
assert.ok(fitted.used <= b.NUM_CTX, `history ${fitted.used} exceeds ${b.NUM_CTX}`);
assert.ok(fitted.messages.length < long.length, "history was not trimmed");
assert.ok(fitted.messages.at(-1).content === long.at(-1).content, "newest turn was dropped");

console.log(`ok budget=${total} excerpt_chars=${capped.length} history=${fitted.messages.length}`);
