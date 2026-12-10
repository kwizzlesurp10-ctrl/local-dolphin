import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const lib = require("../library.js");

const mem = new Map();
const storage = {
  getItem: (key) => mem.get(key) ?? null,
  setItem: (key, value) => mem.set(key, value),
};

const entry = lib.save(storage, {
  id: "one",
  tone: "adventure",
  turns: 1,
  thread: [
    { role: "user", content: "Light the lantern." },
    { role: "assistant", content: "A low room. The wick catches.\nA. Stay\nB. Leave" },
  ],
});
assert.equal(entry[0].title.startsWith("A low room"), true);
assert.equal(lib.read(storage).length, 1);
lib.save(storage, { ...entry[0], turns: 2 });
assert.equal(lib.read(storage).length, 1);
assert.equal(lib.read(storage)[0].turns, 2);
assert.match(lib.toText(entry[0]), /Narrator: A low room/);
assert.equal(lib.remove(storage, "one").length, 0);
console.log("ok library");
