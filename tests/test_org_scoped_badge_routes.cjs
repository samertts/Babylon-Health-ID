const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("src/index.js", "utf8");
const requestList = source.match(/if\(path===\"\/api\/admin\/requests\"&&method===\"GET\"\)\s*\{([\s\S]*?)\n  \}/);
assert.ok(requestList, "admin request list route must exist");
assert.match(requestList[1], /WITH RECURSIVE allowed_units/);
assert.match(requestList[1], /permission_key='requests\.read'/);
assert.match(requestList[1], /e\.org_unit_id IN \(SELECT id FROM allowed_units\)/);

const scopedRoutes = [
  ["badge condition update", /conditionMatch&&method===\"POST\"[\s\S]*?hasScopedPermission\(env,user,\"badges\.condition\",current\.org_unit_id\)/],
  ["replacement request", /replacementMatch&&method===\"POST\"[\s\S]*?hasScopedPermission\(env,user,\"requests\.review\",original\.org_unit_id\)/],
  ["request review", /review&&method===\"POST\"[\s\S]*?hasScopedPermission\(env,user,\"requests\.review\",target\.org_unit_id\)/],
  ["print status transition", /printedMatch&&method===\"POST\"[\s\S]*?hasScopedPermission\(env,user,\"requests\.print\",existing\.org_unit_id\)/],
  ["badge card preview", /cardMatch&&method===\"GET\"[\s\S]*?hasScopedPermission\(env,user,\"requests\.print\",row\.org_unit_id\)/],
  ["employee portrait", /photoMatch&&method===\"GET\"[\s\S]*?hasScopedPermission\(env,user,\"requests\.read\",row\.org_unit_id\)/]
];
for (const [label, pattern] of scopedRoutes) {
  assert.match(source, pattern, label + " must enforce the employee's organizational scope");
}

console.log("Organization-scoped badge authorization contract tests passed.");
