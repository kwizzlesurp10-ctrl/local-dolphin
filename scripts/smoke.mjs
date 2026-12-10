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

console.log(`ok budget=${total} excerpt_chars=${capped.length}`);
