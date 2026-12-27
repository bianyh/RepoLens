const { test } = require("node:test");
const assert = require("node:assert/strict");
const G = require("../graph.js");
const analyze = (files) =>
  G.analyze(Object.entries(files).map(([path, text]) => ({ path, text })));
const targets = (g, idx = 0) =>
  g.nodes[idx].calls.map((c) => g.nodes[c.target].path + "#" + c.definition);
test("imports keep a trail through aliases, package exports and TS path mappings", () => {
  const g = analyze({
    "app.ts":
      "import {load as read} from '@/index'\nfunction main(){read()}\nmain()",
    "tsconfig.json": '{"compilerOptions":{"paths":{"@/*":["src/*"]}}}',
    "src/index.ts": "export {fetchData as load} from './client'",
    "src/client.ts": "// fixture\nexport const fetchData = async () => 1",
    "wrong.ts": "export function fetchData(){}",
  });
  assert.deepEqual(targets(g), ["src/client.ts#fetchData", "app.ts#main"]);
  const c = g.nodes[0].calls[0];
  assert.equal(c.scope, "main");
  assert.equal(c.name, "read");
  assert.equal(c.line, 2);
  assert.equal(c.at, 2);
  assert.deepEqual(c.via, [
    { file: 0, line: 1 },
    { file: 1, line: 1 },
  ]);
  assert.deepEqual(g.nodes[2].callers, [{ from: 0, index: 0 }]);
  assert.equal(g.nodes[3].callers.length, 0);
});
test("namespace, exported locals, default components, new and static optional calls", () => {
  const g = analyze({
    "ui.tsx":
      "import Card, * as ui from './helpers'\nnew ui.View()\nui.paint?.()\nexport function App(){return <Card/>}",
    "helpers.tsx":
      "function render(){}\nexport {render as paint}\nexport default () => <section/>\nexport class View{}",
  });
  assert.deepEqual(targets(g), [
    "helpers.tsx#View",
    "helpers.tsx#render",
    "helpers.tsx#default",
  ]);
  assert.deepEqual(
    g.nodes[0].calls.map((c) => c.kind),
    ["new", "call", "jsx"],
  );
  assert.equal(g.nodes[0].calls[2].scope, "App");
  assert.equal(g.nodes[1].symbols.find((s) => s.name === "default").line, 3);
});
test("skip parameters, hoisted local bindings, catch variables, destructuring, reassignments and computed properties", () => {
  const g = analyze({
    "entry.js": `import {run, stop} from './lib'
   function call(run){run()}
   function f(){ run(); var run }
   function g(){ run(); const run = other }
   function h({run}){run()}
   function z(...run){run()}
   {let run; run()}
   try{work()}catch(run){run()}
   run()
   stop = something; stop()
   something.run()
   data['run']()`,
    "lib.js": "export function run(){};export function stop(){}",
  });
  assert.equal(g.nodes[0].warning, "");
  assert.deepEqual(targets(g), ["lib.js#run"]);
  assert.equal(g.nodes[0].calls[0].line, 9);
});
test("type-only imports, unresolved references, malformed source and unrelated names are not calls", () => {
  const g = analyze({
    "entry.ts":
      "import type {Foo} from './lib'\nimport {type Bar} from './lib'\nimport {run} from 'outside'\nFoo();Bar();run();unrelated();",
    "lib.ts":
      "export class Foo{}; export class Bar{};export function unrelated(){}",
    "broken.ts": "import {unrelated} from './lib'; unrelated(); xxx {",
  });
  assert.equal(g.callIndex.count, 0);
  assert.ok(g.nodes[2].warning);
});
test("barrel cycles terminate, while a single export star can be followed", () => {
  const g = analyze({
    "entry.ts": "import {fn} from './a'; import {run} from './all';fn();run()",
    "a.ts": "export {fn} from './b'",
    "b.ts": "export {fn} from './a'",
    "all.ts": "export * from './lib'",
    "lib.ts": "export function run(){}",
  });
  assert.deepEqual(targets(g), ["lib.ts#run"]);
  assert.equal(g.nodes[0].calls[0].via.length, 2);
});
test("CommonJS destructuring, module object access and explicit exports", () => {
  const g = analyze({
    "index.cjs":
      "const {run:exec}=require('./tools')\nconst mod=require('./tools')\nexec()\nmod.run()\nconst start=require('./entry')\nstart()",
    "tools.cjs": "function run(){}; module.exports={run}",
    "entry.cjs": "module.exports = () => true",
  });
  assert.deepEqual(targets(g), [
    "tools.cjs#run",
    "tools.cjs#run",
    "entry.cjs#default",
  ]);
});
test("Python package re-exports, aliases, relative imports and qualified module calls", () => {
  const g = analyze({
    "pkg/use.py": `from . import core as c
from pkg import public as run
import pkg.core as service
import pkg.core
def main():
    c.work()
    run()
    service.work()
    pkg.core.work()`,
    "pkg/__init__.py": "from .core import work as public",
    "pkg/core.py": "def work(): return 1",
  });
  assert.deepEqual(targets(g), new Array(4).fill("pkg/core.py#work"));
  assert.equal(g.nodes[0].calls[1].via.length, 2);
  assert.equal(g.nodes[0].calls[0].scope, "main");
});
test("Python nested functions, local assignment, parameter and comprehension targets shadow imports", () => {
  const g = analyze({
    "main.py": `from lib import run
def one(run):
    return run()
def two():
    run()
    run = other
def three():
    def run(): return 1
    return run()
def four():
    return [run() for run in values]
run()`,
    "lib.py": "def run(): return 2",
  });
  assert.deepEqual(targets(g), ["main.py#run", "lib.py#run"]);
  assert.equal(g.nodes[0].calls[0].at, 8);
  assert.equal(g.nodes[0].calls[0].scope, "three");
});
test("large projects do not retain parser objects or source bodies in the graph", () => {
  const inputs = Array.from({ length: 700 }, (_, i) => ({
    path: "src/" + i + ".ts",
    text: "import {hello as go} from './lib'\ngo('fixture-private-value')",
  }));
  inputs.push({
    path: "src/lib.ts",
    text: "export function hello(v:string){}",
  });
  const graph = G.analyze(inputs);
  assert.equal(graph.callIndex.count, 700);
  assert.equal(graph.nodes.at(-1).callers.length, 700);
  assert.ok(!JSON.stringify(graph).includes("fixture-private-value"));
  assert.ok(graph.nodes.every((n) => !n.bindings));
});
test("call graph and command reports distinguish calls from transitive imports", (t) => {
  const files = {
    "main.ts": "import {go} from './index'\nfunction main(){go()}\nmain()",
    "index.ts": "export {run as go} from './lib'",
    "lib.ts": "export function run(){}",
  };
  const g = analyze(files),
    calls = G.callView(g);
  assert.deepEqual(g.nodes[0].out, [1]);
  assert.deepEqual(calls.nodes[0].out, [2]);
  assert.deepEqual(calls.nodes[2].in, [0]);
  assert.equal(G.callers(g, 2, "run").length, 1);
  assert.equal(G.callers(g, 2, "unknown").length, 0);
  assert.match(G.callReport(g, 2, "run"), /main\.ts:2/);
  assert.match(G.callReport(g, 2, "run"), /via .*main\.ts:1.*index\.ts:1/);
  const fs = require("node:fs"),
    path = require("node:path");
  const tmp = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "call-index-"),
  );
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files))
    fs.writeFileSync(path.join(tmp, name), text);
  function cli(...args) {
    return require("node:child_process").spawnSync(
      process.execPath,
      [path.resolve(__dirname, "../tools/lens.cjs"), tmp, ...args],
      { encoding: "utf8" },
    );
  }
  assert.equal(cli("--calls", "main.ts").stdout, G.callReport(g, 0));
  assert.equal(
    cli("--callers", "lib.ts", "run").stdout,
    G.callReport(g, 2, "run"),
  );
  assert.equal(cli("--callers", "lib.ts", "missing").status, 1);
});
test("a local require parameter or a member on a destructured function is ambiguous", () => {
  const g = analyze({
    "main.cjs":
      "function example(require){const tools=require('./tools');tools.run()}\nconst {run}=require('./tools'); run.start()",
    "tools.cjs": "exports.run=()=>0; exports.start=()=>1",
  });
  assert.equal(g.callIndex.count, 0);
});
