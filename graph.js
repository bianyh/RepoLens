const Graph = (() => {
  const src = typeof module !== "undefined" ? require("./sources.js") : Sources;
  // Iterative Kosaraju avoids recursion limits on long import chains.
  function cycles(nodes) {
    const seen = new Set(),
      order = [],
      groups = [];
    for (const node of nodes) {
      if (seen.has(node.id)) continue;
      const frames = [[node.id, 0]];
      seen.add(node.id);
      while (frames.length) {
        const top = frames.at(-1),
          next = nodes[top[0]].out[top[1]++];
        if (next === undefined) {
          order.push(top[0]);
          frames.pop();
        } else if (!seen.has(next)) {
          seen.add(next);
          frames.push([next, 0]);
        }
      }
    }
    seen.clear();
    for (const id of order.reverse()) {
      if (seen.has(id)) continue;
      const current = [id];
      seen.add(id);
      for (let k = 0; k < current.length; k++)
        for (const n of nodes[current[k]].in)
          if (!seen.has(n)) {
            seen.add(n);
            current.push(n);
          }
      if (current.length > 1 || nodes[id].out.includes(id))
        groups.push(current);
    }
    return groups.sort((a, b) => b.length - a.length);
  }
  function analyze(inputs, progress = () => {}) {
    if (!Array.isArray(inputs) || inputs.length > 3000)
      throw Error("Choose at most 3,000 files.");
    const nodes = [],
      byPath = new Map();
    for (const f of inputs) {
      if (!src.accept(f.path) || src.config(f.path) || byPath.has(f.path))
        continue;
      const id = nodes.length;
      if (id % 30 === 0) progress(id);
      const n = src.parse(f.path, f.text);
      const parts = n.path.split("/");
      const group =
        parts.length === 1
          ? "."
          : parts[0] === "src" && parts.length > 2
            ? "src/" + parts[1]
            : parts[0];
      nodes.push({ ...n, id, group, out: [], in: [], cycle: -1 });
      byPath.set(f.path, id);
    }
    if (!nodes.length) throw Error("No supported source files found.");
    const resolve = src.resolver(inputs, nodes);
    let edges = 0,
      external = 0,
      missing = 0;
    for (const node of nodes) {
      const links = new Set();
      for (const ref of node.refs) {
        ref.targets = [
          ...new Set(
            resolve(node, ref)
              .map((p) => byPath.get(p))
              .filter((id) => id != null),
          ),
        ];
        if (!ref.targets.length) {
          if (ref.spec.startsWith(".") || ref.kind === "mod") missing++;
          else external++;
        }
        for (const target of ref.targets) {
          if (links.has(target)) continue;
          links.add(target);
          nodes[target].in.push(node.id);
          if (++edges > 150000)
            throw Error(
              "Graph exceeds 150,000 edges. Choose a smaller folder.",
            );
        }
      }
      node.out = [...links];
    }
    const callIndex = src.linkCalls(nodes);
    const loops = cycles(nodes);
    loops.forEach((group, index) =>
      group.forEach((id) => (nodes[id].cycle = index)),
    );
    const rank = nodes
      .map((n) => n.id)
      .sort(
        (a, b) =>
          nodes[b].in.length +
          nodes[b].out.length -
          nodes[a].in.length -
          nodes[a].out.length,
      );
    const entries = rank.filter(
      (i) => !nodes[i].in.length && nodes[i].out.length > 0,
    );
    const hubs = [...rank].sort(
      (a, b) => nodes[b].in.length - nodes[a].in.length,
    );
    const start =
      entries.find((i) =>
        /(^|\/)(main|app|index|cli|server|__main__)\.[^.]+$/i.test(
          nodes[i].path,
        ),
      ) ??
      entries[0] ??
      rank[0];
    return {
      nodes,
      callIndex,
      edges,
      external,
      missing,
      loops,
      rank,
      entries,
      hubs,
      start,
    };
  }
  // Breadth-first traversal records a shortest witness path for every visited file.
  function walk(graph, start, direction = "out", depth = Infinity) {
    const prev = new Map([[start, null]]),
      distance = new Map([[start, 0]]),
      queue = [start];
    for (let k = 0; k < queue.length; k++) {
      const id = queue[k],
        level = distance.get(id);
      if (level >= depth) continue;
      const node = graph.nodes[id];
      const list =
        direction === "both" ? [...node.out, ...node.in] : node[direction];
      for (const n of list)
        if (!prev.has(n)) {
          prev.set(n, id);
          distance.set(n, level + 1);
          queue.push(n);
        }
    }
    return { queue, prev, distance };
  }
  function route(graph, from, to, direction = "out") {
    const { prev } = walk(graph, from, direction);
    if (!prev.has(to)) return [];
    const chain = [];
    for (let i = to; i != null; i = prev.get(i)) chain.push(i);
    return chain.reverse();
  }
  function cyclePath(g, start) {
    const n = g.nodes[start];
    if (n.cycle < 0) return [];
    const next = n.out.find(
      (id) => g.nodes[id].cycle === n.cycle && id !== start,
    );
    return next == null ? [start, start] : [start, ...route(g, next, start)];
  }
  function tour(g) {
    const plan = [];
    for (const id of [
      g.start,
      ...g.entries.slice(0, 3),
      ...g.hubs.slice(0, 4),
      ...walk(g, g.start).queue.slice(1, 7),
      ...g.loops.slice(0, 2).flat(),
    ]) {
      if (!plan.includes(id)) plan.push(id);
      if (plan.length === 12) break;
    }
    return plan;
  }
  function quote(s) {
    return (
      "`" +
      String(s)
        .replaceAll("`", "")
        .replace(/[\r\n]/g, " ") +
      "`"
    );
  }
  // Preserve the real source direction when walking backwards or ignoring direction.
  function witness(g, trail, direction = "out") {
    const steps = [];
    for (let k = 1; k < trail.length; k++) {
      const a = trail[k - 1],
        b = trail[k];
      let from = a,
        to = b;
      if (
        direction === "in" ||
        (direction === "both" && !g.nodes[a].out.includes(b))
      ) {
        from = b;
        to = a;
      }
      const ref = g.nodes[from].refs.find((r) => r.targets.includes(to));
      if (!ref) throw Error("No matching import for this edge.");
      steps.push({ from, to, line: ref.line, kind: ref.kind, spec: ref.spec });
    }
    return steps;
  }
  function explain(g, from, to) {
    const trail = route(g, from, to);
    if (!trail.length) return "No resolved import path.\n";
    const body = witness(g, trail).map(
      ({ from, to, line, kind, spec }, i) =>
        `${i + 1}. ${quote(g.nodes[from].path + ":" + line)} → ${quote(g.nodes[to].path)} · ${kind} ${quote(spec)}`,
    );
    return [
      "# Import path",
      "",
      quote(g.nodes[from].path) +
        " → " +
        quote(g.nodes[to].path) +
        " · " +
        (trail.length - 1) +
        (trail.length === 2 ? " hop" : " hops"),
      "",
      ...body,
      "",
    ].join("\n");
  }
  function impact(g, from) {
    const { queue, prev, distance } = walk(g, from, "in");
    const body = queue.slice(1).map((id) => {
      const step = witness(g, [id, prev.get(id)])[0];
      return `- ${distance.get(id)} · ${quote(g.nodes[id].path + ":" + step.line)} → ${quote(g.nodes[step.to].path)}`;
    });
    return [
      "# Potential impact of " + quote(g.nodes[from].path),
      "",
      body.length + " reachable importers · includes type imports",
      "",
      ...body,
      "",
    ].join("\n");
  }
  // A file map of call sites is distinct from the import graph. A call may
  // cross one or more re-exporting modules, or stay entirely within one file.
  function callView(g) {
    const nodes = g.nodes.map((n) => ({
      ...n,
      in: [...new Set(n.callers.map((c) => c.from).filter((i) => i !== n.id))],
      out: [...new Set(n.calls.map((c) => c.target).filter((i) => i !== n.id))],
      cycle: -1,
    }));
    return { nodes, rank: g.rank };
  }
  function callers(g, id, name, line) {
    return g.nodes[id].callers.filter(({ from, index }) => {
      const c = g.nodes[from].calls[index];
      return (!name || c.definition === name) && (!line || c.at === line);
    });
  }
  function callReport(g, id, symbol = "", line) {
    const n = g.nodes[id];
    if (symbol && !n.symbols.some((s) => s.name === symbol))
      throw Error("No such symbol in the chosen file.");
    const list = symbol
      ? callers(g, id, symbol, line)
      : n.calls.map((_, index) => ({ from: id, index }));
    const out = [
      (symbol ? "# Potential callers of " : "# Static calls in ") +
        quote(n.path + (symbol ? "#" + symbol : "")),
      "",
      list.length +
        " matching sites · static analysis" +
        (g.callIndex.limited ? " · call index truncated" : ""),
      "",
    ];
    for (const { from, index } of list) {
      const c = g.nodes[from].calls[index];
      const location = (id, line) => quote(g.nodes[id].path + ":" + line);
      out.push(
        `- ${location(from, c.line)} · ${quote(c.scope || "module")} → ${quote(c.name)} · ${c.kind} · ${location(c.target, c.at)} ${quote(c.definition)}`,
      );
      if (c.via.length)
        out.push(
          "  - via " + c.via.map((x) => location(x.file, x.line)).join(" → "),
        );
    }
    return out.join("\n") + "\n";
  }

  function md(g) {
    const names = (id) => quote(g.nodes[id].path);
    const out = [
      "# RepoLens architecture report",
      "",
      g.nodes.length +
        " files · " +
        g.edges +
        " local edges · " +
        g.loops.length +
        (g.loops.length === 1 ? " cyclic group" : " cyclic groups"),
      "",
      g.missing +
        " unresolved relative references · " +
        g.external +
        " other unresolved references · " +
        g.nodes.filter((n) => n.warning).length +
        " parser warnings",
      "",
      g.callIndex.count +
        " linked static call sites" +
        (g.callIndex.limited ? " · truncated" : ""),
      "",
      "## Suggested reading order",
      "",
    ];
    for (const [i, id] of tour(g).entries())
      out.push(
        `${i + 1}. ${names(id)} · ${g.nodes[id].out.length} imports · ${g.nodes[id].in.length} importers`,
      );
    out.push("", "## Cyclic groups", "");
    if (!g.loops.length) out.push("No cycles found in the resolved imports.");
    for (const group of g.loops) out.push("- " + group.map(names).join(", "));
    out.push("", "## File index", "");
    for (const n of g.nodes) {
      out.push(
        "- " +
          names(n.id) +
          " · " +
          n.lang +
          " · " +
          n.lines +
          " lines" +
          (n.warning ? " · " + n.warning : ""),
      );
      for (const id of n.out) out.push("  - " + names(id));
    }
    return out.join("\n") + "\n";
  }
  function mermaid(g, ids = g.rank.slice(0, 120)) {
    const key = new Set(ids);
    const lines = ["flowchart LR"];
    for (const id of key) {
      const safe = g.nodes[id].path.replace(/[^\p{L}\p{N}_.\/ -]/gu, "_");
      lines.push(`  f${id}["${safe}"]`);
    }
    for (const id of key)
      for (const to of g.nodes[id].out)
        if (key.has(to)) lines.push(`  f${id} --> f${to}`);
    return lines.join("\n") + "\n";
  }
  return {
    analyze,
    cycles,
    walk,
    route,
    cyclePath,
    tour,
    md,
    mermaid,
    witness,
    explain,
    impact,
    callView,
    callers,
    callReport,
  };
})();
if (typeof module !== "undefined") module.exports = Graph;
