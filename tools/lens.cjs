// No network or execution of analyzed source. Findings go to standard output.
const fs = require("node:fs"),
  path = require("node:path");
const Sources = require("../sources.js"),
  Graph = require("../graph.js");
function collect(root) {
  const inputs = [];
  let bytes = 0;
  function visit(prefix) {
    for (const item of fs.readdirSync(path.join(root, prefix), {
      withFileTypes: true,
    })) {
      if (Sources.ignored(item.name) || item.isSymbolicLink()) continue;
      const name = Sources.join(prefix, item.name);
      if (item.isDirectory()) visit(name);
      else if (item.isFile() && Sources.accept(name)) {
        const size = fs.statSync(path.join(root, name)).size;
        if (size > 1_000_000) {
          console.error("Skipped large file: " + name);
          continue;
        }
        bytes += size;
        if (bytes > 40_000_000 || inputs.length >= 3000)
          throw Error("Choose a smaller directory (3,000 files or 40 MB).");
        inputs.push({
          path: name,
          text: fs.readFileSync(path.join(root, name), "utf8"),
        });
      }
    }
  }
  visit("");
  return inputs;
}
function main(args) {
  if (args.includes("--help")) {
    console.log(
      "node tools/lens.cjs [folder] [--json|--mermaid|--impact file|--path from to|--calls file|--callers file symbol] [--fail-on-cycles]",
    );
    return;
  }
  const root = path.resolve(
    args[0] && !args[0].startsWith("--") ? args.shift() : ".",
  );
  const fail = args.includes("--fail-on-cycles");
  args = args.filter((arg) => arg !== "--fail-on-cycles");
  const arity = new Map([
    ["--json", 1],
    ["--mermaid", 1],
    ["--impact", 2],
    ["--calls", 2],
    ["--callers", 3],
    ["--path", 3],
  ]);
  if (args.length && args.length !== arity.get(args[0]))
    throw Error("Invalid options. Run with --help.");
  const graph = Graph.analyze(collect(root));
  const find = (arg) => {
    const id = graph.nodes.findIndex(
      (n) => n.path === Sources.join(arg.split(path.sep).join("/")),
    );
    if (id === -1) throw Error("No such source file in project: " + arg);
    return id;
  };
  if (args[0] === "--impact")
    process.stdout.write(Graph.impact(graph, find(args[1])));
  else if (args[0] === "--calls" || args[0] === "--callers")
    process.stdout.write(Graph.callReport(graph, find(args[1]), args[2]));
  else if (args[0] === "--path")
    process.stdout.write(Graph.explain(graph, find(args[1]), find(args[2])));
  else if (args.includes("--json")) console.log(JSON.stringify(graph, null, 2));
  else if (args.includes("--mermaid"))
    process.stdout.write(Graph.mermaid(graph));
  else process.stdout.write(Graph.md(graph));
  if (fail && graph.loops.length) process.exitCode = 2;
}
if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { collect };
