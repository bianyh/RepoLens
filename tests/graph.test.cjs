const { test } = require("node:test"),
  assert = require("node:assert/strict");
const G = require("../graph"),
  S = require("../sources");
const analyze = (files) =>
  G.analyze(Object.entries(files).map(([path, text]) => ({ path, text })));
test("AST ignores comments and strings, distinguishes re-exports and type edges", () => {
  const g = analyze({
    "src/main.ts": `// import fake from './fake'
const example="require('./fake')"
import type {View} from './types.js'
export {run} from './run'
import('./async')
require('./ui')`,
    "src/fake.js": "",
    "src/types.ts": "export type View=number",
    "src/run/index.ts": "export const run=1",
    "src/async.ts": "",
    "src/ui.tsx": "export default ()=><div/>",
  });
  assert.deepEqual(g.nodes[0].out, [2, 3, 4, 5]);
  assert.deepEqual(
    g.nodes[0].refs.map((r) => r.kind),
    ["type", "export", "dynamic", "require"],
  );
  assert.equal(g.nodes[0].refs[0].line, 3);
  assert.equal(g.edges, 4);
});
test("aliases, local packages and same-file calls", () => {
  const g = analyze({
    "tsconfig.json":
      '{ // test\n "compilerOptions":{"baseUrl":".","paths":{"@/*":["src/*"],},}}',
    "packages/a/package.json": '{"name":"@lib/a","source":"entry.ts"}',
    "app.ts":
      "import {a} from '@lib/a'; import b from '@/models/b'; function draw(){start()} const start=()=>{}",
    "src/models/b.ts": "export default 1",
    "packages/a/entry.ts": "export const a=1",
  });
  assert.deepEqual(g.nodes[0].out, [2, 1]);
  assert.equal(g.nodes[0].calls[0].scope, "draw");
});
test("Python imports ignore docstrings and follow from imports across packages", () => {
  const g = analyze({
    "src/lib/main.py":
      '"""import imaginary"""\nfrom . import helper\nfrom lib.types import A\nimport sys\nclass Example:\n    def display(self): return helper()',
    "src/lib/helper.py": "",
    "src/lib/types.py": "class A: pass",
  });
  assert.deepEqual(g.nodes[0].out, [1, 2]);
  assert.equal(g.external, 1);
  assert.deepEqual(
    g.nodes[0].symbols.map((s) => s.name),
    ["Example", "display"],
  );
});
test("Go resolves module packages and Rust resolves mod files", () => {
  const g = analyze({
    "go.mod": "module example.dev/test",
    "cmd/main.go":
      'package main\nimport (\n "example.dev/test/log"\n)\nfunc main() {}',
    "log/core.go": "package log",
    "src/main.rs": "mod core;\nfn main(){}",
    "src/core/mod.rs": "mod types;",
    "src/core/types.rs": "pub fn name(){}",
  });
  assert.deepEqual(
    g.nodes.map((n) => n.out),
    [[1], [], [3], [4], []],
  );
});
test("finds actual cycle witnesses, shortest paths, reverse impact and disconnected files", () => {
  const g = analyze({
    "main.js": "import './a';import './b'",
    "a.js": "import './b'",
    "b.js": "import './a';import './c'",
    "c.js": "",
    "solo.ts": "",
  });
  assert.equal(g.loops.length, 1);
  assert.deepEqual(G.cyclePath(g, 1), [1, 2, 1]);
  assert.deepEqual(G.route(g, 0, 3), [0, 2, 3]);
  assert.deepEqual(G.route(g, 3, 4), []);
  assert.deepEqual(G.walk(g, 3, "in").queue.sort(), [0, 1, 2, 3]);
  assert.match(G.md(g), /1 cyclic group/);
  assert.match(G.mermaid(g), /f0 --> f1/);
});
test("a malformed module does not erase valid results elsewhere", () => {
  const g = analyze({ "test.js": "export {", "next.js": "import './missing'" });
  assert.ok(g.nodes[0].warning);
  assert.equal(g.missing, 1);
  assert.equal(S.accept("node_modules/test/index.js"), false);
  assert.equal(S.accept(".env"), false);
});
test("iterative cycle search handles a deep chain", () => {
  const nodes = Array.from({ length: 3000 }, (_, id) => ({
    id,
    in: [(id + 2999) % 3000],
    out: [(id + 1) % 3000],
  }));
  assert.equal(G.cycles(nodes)[0].length, 3000);
});
test("HTML assets and CSS imports link to the local dependency graph", () => {
  const g = analyze({
    "index.html":
      '<!-- <script src="skip.js"></script> --><script src="app.js" data-files="ui.js"></script><link href="styles/main.css?v=1" rel="stylesheet">',
    "app.js": "",
    "ui.js": "",
    "skip.js": "",
    "styles/main.css": '@import url("type.css")',
    "styles/type.css": "",
  });
  assert.deepEqual(g.nodes[0].out, [1, 2, 4]);
  assert.deepEqual(g.nodes[4].out, [5]);
});
test("keeps direction and line evidence on paths and reverse walks", () => {
  const g = analyze({
    "index.ts": "// entry\nimport './a'",
    "a.ts": "import './b'",
    "b.ts": "import './a'",
  });
  assert.deepEqual(
    G.witness(g, [2, 1, 0], "in").map((s) => [s.from, s.to, s.line]),
    [
      [1, 2, 1],
      [0, 1, 2],
    ],
  );
  assert.match(G.explain(g, 0, 2), /index.ts:2/);
  assert.match(G.impact(g, 2), /2 reachable importers/);
  assert.match(G.explain(g, 2, 0), /No resolved import path/);
  assert.match(G.impact(g, 0), /0 reachable importers/);
});
test("CLI produces reviewable evidence and supports a cycle exit status", () => {
  const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
  const { tmpdir } = require("node:os"),
    { join } = require("node:path");
  const { spawnSync } = require("node:child_process");
  const temp = mkdtempSync(join(tmpdir(), "repo-lens-"));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [join(__dirname, "../tools/lens.cjs"), temp, ...args],
      { encoding: "utf8" },
    );
  try {
    writeFileSync(join(temp, "main.js"), "import './one'");
    writeFileSync(join(temp, "one.js"), "import './two'");
    writeFileSync(join(temp, "two.js"), "import './one'");
    assert.equal(run("--fail-on-cycles").status, 2);
    assert.match(run("--path", "main.js", "two.js").stdout, /2 hops/);
    assert.match(run("--impact", "two.js").stdout, /main.js:1/);
    assert.equal(run("--path", "missing").status, 1);
    assert.equal(run("--impact", "absent").status, 1);
    assert.equal(JSON.parse(run("--json").stdout).edges, 3);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
