const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("src/index.js", "utf8");
const start = source.indexOf("function baghdadToday(");
const end = source.indexOf("\n}", start);
assert.ok(start >= 0 && end > start, "baghdadToday helper must exist");

const context = {};
vm.runInNewContext(
  source.slice(start, end + 2) + "\nglobalThis.__baghdadToday = baghdadToday;",
  context
);

assert.equal(
  context.__baghdadToday(new Date("2026-12-30T20:59:59.000Z")),
  "2026-12-30",
  "23:59 Baghdad must still be the UTC calendar day"
);
assert.equal(
  context.__baghdadToday(new Date("2026-12-30T21:00:00.000Z")),
  "2026-12-31",
  "00:00 Baghdad must advance the local date while UTC is still on the prior day"
);
assert.equal(
  context.__baghdadToday(new Date("2026-12-31T00:00:00.000Z")),
  "2026-12-31",
  "03:00 Baghdad must remain on the new local date"
);

process.stdout.write("Baghdad local-date boundary checks passed.\n");
