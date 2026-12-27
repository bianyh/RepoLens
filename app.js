let direction = "out",
  graph,
  callGraph,
  filterSymbol = -1,
  selected = 0,
  view = "project",
  tab = "links",
  trail = [],
  context = "",
  shown = [],
  tour = [],
  chapter = 0,
  historyStack = [],
  texts = new Map(),
  controller = null;
const map = DependencyMap.create($("map"), (i) => choose(i));
const color = (id) =>
  DependencyMap.palette[graph.nodes[id].color % DependencyMap.palette.length];
function name(id) {
  return graph.nodes[id].path.split("/").at(-1);
}
const link = (
  id,
  suffix = "",
) => `<button class="file" data-id="${id}" title="${esc(graph.nodes[id].path)}">
 <span class="point" style="background:${color(id)}"></span><span class="grow clamp">${esc(name(id))}<small class="clamp">${esc(graph.nodes[id].path)}</small></span>
 <small>${esc(suffix)}</small>${icon("right", 13)}</button>`;
function outline(title, body) {
  return `<h3 class="eyebrow">${esc(title)}</h3>${body || "<p>—</p>"}`;
}
function overview() {
  const files = graph.nodes.length,
    importers = graph.nodes[selected].in.length;
  const data = [
    [t("Source files", "源码文件"), files],
    [t("Local imports", "内部依赖"), graph.edges],
    [t("Entry candidates", "潜在入口"), graph.entries.length],
    [t("Cyclic groups", "循环组"), graph.loops.length],
    [t("Direct importers", "直接引用方"), importers],
  ];
  $("counts").innerHTML = data
    .map(
      ([key, val]) =>
        `<div><strong>${fmt(val)}</strong><small>${key}</small></div>`,
    )
    .join("");
}
function renderMap() {
  const n = graph.nodes[selected];
  let subset = [],
    center = false,
    desc = "";
  if (view === "calls") {
    const node = callGraph.nodes[selected];
    subset = [selected, ...node.in, ...node.out];
    center = true;
    desc = t("Direct calls between files", "跨文件直接调用");
  } else if (view === "focus") {
    subset = [selected, ...n.out, ...n.in];
    center = true;
    desc = t("Direct imports and importers", "一层双向引用");
  } else if (view === "impact") {
    subset = Graph.walk(graph, selected, "in").queue;
    center = true;
    desc = t("Potentially affected files", "可能受影响的文件");
  } else if (view === "cycle") {
    subset = n.cycle >= 0 ? graph.loops[n.cycle] : graph.loops.flat();
    desc = t("Mutually reachable files", "互相可达的文件");
  } else if (view === "path") {
    subset = trail;
    desc = context;
  } else {
    subset = graph.rank;
    desc = t("Most connected files", "按连接数排列");
  }
  const all = [...new Set(subset)];
  shown = [...new Set([selected, ...all])].slice(0, 160);
  if (view === "path" && all.length > 160) shown = all.slice(0, 160);
  map.update(
    view === "calls" ? callGraph : graph,
    shown,
    selected,
    center,
    view === "path" ? trail : [],
  );
  for (const b of $("views").children)
    b.classList.toggle("active", b.dataset.view === view);
  $("route").classList.toggle("active", view === "path");
  $("hint").textContent = desc;
  $("legend").innerHTML =
    view === "calls"
      ? `<small><i style="background:#7ee7cc"></i> ${t("Calls", "调用目标")}</small><small><i style="background:#cab2ff"></i> ${t("Called by", "调用方")}</small>`
      : `<small><i style="background:#7ee7cc"></i> ${t("Imports", "引用")}</small><small><i style="background:#cab2ff"></i> ${t("Used by", "被引用")}</small><small><i style="background:#fa8f91"></i> ${t("Cycle", "循环")}</small>` +
        (view === "path"
          ? `<small><i style="background:#ffe4a1"></i> ${t("Path", "路径")}</small>`
          : "");
  $("visible").textContent =
    fmt(shown.length) +
    " / " +
    fmt(all.length) +
    t(" visible · drag to move, scroll to zoom", " 可见 · 拖动视图，滚轮缩放");
}
function evidence(step) {
  const { from, to, line, kind, spec } = step;
  const description =
    graph.nodes[from].path + ":" + line + " → " + graph.nodes[to].path;
  return `<button data-proof="${from}" data-line="${line}" class="proof" title="${esc(description)}"><strong>${esc(name(from))} · L${line} ↗</strong><span>${esc(kind)} ${esc(spec)}</span></button>`;
}
function trace(steps) {
  const proof = Graph.witness(
    graph,
    steps,
    view === "path" ? direction : "out",
  );
  return steps
    .map(
      (id, i) => link(id, "#" + (i + 1)) + (proof[i] ? evidence(proof[i]) : ""),
    )
    .join("");
}
function callCard({ from, index }, incoming) {
  const site = graph.nodes[from].calls[index],
    other = incoming ? from : site.target;
  const label = `${site.scope || t("module", "模块")} → ${site.name}`;
  const source =
    graph.nodes[other].path + ":" + (incoming ? site.line : site.at);
  return `<button class="file callLink" data-site="${index}" data-from="${from}" title="${esc(label + " · " + source)}">
    <span class="point" style="background:${color(other)}"></span>
    <span class="grow clamp">${esc(label)}<small class="clamp">${esc(source)}</small></span>${icon("right", 14)}</button>`;
}
function siteList(list, incoming) {
  return (
    list
      .slice(0, 150)
      .map((x) => callCard(x, incoming))
      .join("") +
    (list.length > 150
      ? "<small>" +
        t(
          "First 150 sites. Export the full list below.",
          "显示前 150 处，可在下方导出完整列表。",
        ) +
        "</small>"
      : "")
  );
}
function symbolPanel(n) {
  const selectedDef = n.symbols[filterSymbol];
  const counts = new Map();
  for (const { from, index } of n.callers) {
    const c = graph.nodes[from].calls[index],
      key = c.definition + "\0" + c.at;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const definitions = n.symbols
    .slice(0, 600)
    .map((s, idx) => {
      const total = counts.get(s.name + "\0" + s.line);
      const filter = total
        ? `<button class="mini" data-callers="${idx}" aria-pressed="${filterSymbol === idx}">${total} ${t(total === 1 ? "site" : "sites", "处")} ↘</button>`
        : "";
      return `<div class="hop"><button class="file" data-line="${s.line}"><span class="grow clamp">${esc(s.name)}</span><small>${s.kind} · L${s.line}</small></button>${filter}</div>`;
    })
    .join("");
  const incoming = Graph.callers(
    graph,
    n.id,
    selectedDef?.name,
    selectedDef?.line,
  );
  const outgoing = n.calls.map((_, index) => ({ from: n.id, index }));
  const heading =
    t("Called from", "调用方") +
    (selectedDef ? " · " + selectedDef.name : "") +
    " · " +
    fmt(incoming.length);
  const download = `<button class="mini" id="callDownload">${t("Call report ↓", "调用报告 ↓")}</button>`;
  let html = outline(t("Declared here", "文件内定义"), definitions);
  if (n.symbols.length > 600)
    html +=
      "<small>" +
      t("Showing the first 600 symbols.", "展示前 600 个符号。") +
      "</small>";
  html += `<div id="filteredSites">${outline(heading, siteList(incoming, true))}</div>`;
  if (selectedDef)
    html += `<div class="row callTools"><button class="mini" data-callers="-1">${t("All symbols", "全部符号")}</button>${download}</div>`;
  else
    html +=
      outline(
        t("Calls from this file", "本文件调用") + " · " + fmt(outgoing.length),
        siteList(outgoing, false),
      ) + (outgoing.length ? download : "");
  html +=
    '<p class="callNote">' +
    t(
      "Static matches for JS, TS, JSX and Python. Select a site to inspect the source. Dynamic calls may be missing.",
      "仅静态匹配 JS、TS、JSX 和 Python。点击调用记录查看依据，动态分派可能缺失。",
    ) +
    "</p>";
  return html;
}
function inspectSite(from, index) {
  const c = graph.nodes[from].calls[index];
  const proof = [
    {
      file: from,
      line: c.line,
      label:
        c.kind === "jsx"
          ? t("Component", "组件引用")
          : c.kind === "new"
            ? t("Constructor", "构造调用")
            : t("Call site", "调用位置"),
    },
    ...c.via.map((step, i) => ({
      ...step,
      label: i ? t("Re-export", "转导出") : t("Import", "导入"),
    })),
    { file: c.target, line: c.at, label: t("Definition", "定义") },
  ];
  $("callName").textContent = (c.scope || t("module", "模块")) + " → " + c.name;
  $("proofTrail").innerHTML = proof
    .map(({ file, line, label }) => {
      const path = graph.nodes[file].path,
        source = texts.get(path).split("\n")[line - 1]?.trim() || "…";
      return `<button class="sourceStep" data-line="${line}" data-proof="${file}">
      <span class="eyebrow">${esc(label)}</span>
      <strong>${esc(path)} · L${line} ↗</strong>
      <code>${esc(source.slice(0, 500))}${source.length > 500 ? "…" : ""}</code></button>`;
    })
    .join("");
  function open(id, definition) {
    $("siteInfo").close();
    tab = "symbols";
    choose(id);
    if (definition) {
      filterSymbol = graph.nodes[id].symbols.findIndex(
        (s) => s.name === c.definition && s.line === c.at,
      );
      details();
    }
    $("fileName").scrollIntoView({ block: "nearest" });
  }
  $("visitDefinition").onclick = () => open(c.target, true);
  $("visitCaller").onclick = () => open(from, false);
  $("siteInfo").showModal();
}
$("proofTrail").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) readCode(+b.dataset.line, +b.dataset.proof);
};

function details() {
  const n = graph.nodes[selected];
  $("fileName").textContent = name(selected);
  $("folderName").textContent = Sources.dir(n.path) || "/";
  $("summary").textContent =
    `${n.lang}  ·  ${fmt(n.lines)} ${t("lines", "行")}  ·  ${n.symbols.length} ${t(n.symbols.length === 1 ? "symbol" : "symbols", "个符号")}` +
    (n.warning ? " · " + n.warning : "");
  $("back").disabled = !historyStack.length;
  for (const b of $("tabs").children)
    b.classList.toggle("active", b.dataset.tab === tab);
  let html = "";
  if (tab === "links") {
    const out = n.out
      .map((id) => {
        const r = n.refs.find((r) => r.targets.includes(id));
        return link(id, "L" + r.line + " " + r.kind);
      })
      .join("");
    const incoming = n.in
      .map((id) =>
        link(
          id,
          "L" +
            graph.nodes[id].refs.find((r) => r.targets.includes(selected)).line,
        ),
      )
      .join("");
    const external = n.refs
      .filter((r) => !r.targets.length)
      .map(
        (r) =>
          `<button class="file" data-line="${r.line}"><span class="grow clamp">${esc(r.spec)}</span><small>L${r.line}</small></button>`,
      )
      .join("");
    html =
      outline(t("Imports", "引用") + " · " + n.out.length, out) +
      outline(t("Used by", "被引用") + " · " + n.in.length, incoming);
    if (external)
      html += outline(t("External or unresolved", "外部或未解析"), external);
  } else if (tab === "symbols") {
    html = symbolPanel(n);
  } else {
    const impact = Graph.walk(graph, selected, "in");
    const path = view === "path" ? trail : Graph.cyclePath(graph, selected);
    if (path.length)
      html = outline(
        view === "path" ? context : t("Cycle witness", "循环路径"),
        trace(path),
      );
    html += outline(
      t("Potential impact", "可能受影响") + " · " + (impact.queue.length - 1),
      impact.queue
        .slice(1)
        .map(
          (id) =>
            `<div class="hop">${link(id)}<button class="mini" data-hop="${id}">${impact.distance.get(id)} ${t(impact.distance.get(id) === 1 ? "hop" : "hops", "跳")} ↗</button></div>`,
        )
        .join(""),
    );
    html += outline(
      t("Highly reused", "高复用文件"),
      graph.hubs
        .filter((id) => graph.nodes[id].in.length > 0)
        .slice(0, 8)
        .map((id) => link(id, "× " + graph.nodes[id].in.length))
        .join(""),
    );
    if (graph.loops.length)
      html += outline(
        t("Cyclic groups", "循环组"),
        graph.loops
          .map(
            (loop, i) =>
              `<button class="file" data-loop="${i}"><span class="grow clamp">${esc(name(loop[0]))}</span><small>${loop.length} ${t("files", "个文件")}</small></button>`,
          )
          .join(""),
      );
  }
  $("details").innerHTML = html;
  $("details").scrollTop = 0;
  overview();
}
function choose(id, push = true) {
  if (id == null || !graph.nodes[id]) return;
  if (push && selected !== id) {
    historyStack.push(selected);
    if (historyStack.length > 150) historyStack.shift();
  }
  selected = id;
  filterSymbol = -1;
  $("results").hidden = true;
  $("q").value = "";
  if (
    (view === "cycle" && graph.nodes[id].cycle < 0) ||
    (view === "path" && !trail.includes(id))
  )
    view = "project";
  if (view === "project" && shown.includes(id)) map.pick(id);
  else renderMap();
  details();
}
function switchView(target) {
  if (target === "cycle" && !graph.loops.length)
    return toast(
      t("No cycles in resolved imports.", "已解析的依赖中未发现环路。"),
    );
  view = target;
  if (target === "calls") {
    tab = "symbols";
    filterSymbol = -1;
  } else if (target === "cycle") {
    tab = "trace";
    if (graph.nodes[selected].cycle < 0) {
      historyStack.push(selected);
      selected = graph.loops[0][0];
    }
  } else if (target === "impact") tab = "trace";
  else tab = "links";
  renderMap();
  details();
}
function readTour() {
  const node = graph.nodes[tour[chapter]];
  $("chapter").textContent = node.path;
  let text;
  if (!node.in.length && node.out.length)
    text = t(
      "Start here. This file imports " +
        node.out.length +
        " modules and has no resolved local importers.",
      "建议从这里开始。它引用 " +
        node.out.length +
        " 个模块，未找到其他本地文件引用它。",
    );
  else if (node.cycle >= 0)
    text = t(
      "Inspect a cycle involving " +
        graph.loops[node.cycle].length +
        " files in Trace.",
      "在「追踪」中检查涉及 " +
        graph.loops[node.cycle].length +
        " 个文件的循环。",
    );
  else if (node.in.length)
    text = t(
      node.in.length +
        " files import this module. Review its public interface before editing.",
      "有 " +
        node.in.length +
        " 个文件直接引用此模块，建议先了解它对外提供的接口。",
    );
  else
    text = t(
      "This file has no resolved imports or importers. Check its source and external references.",
      "未发现已解析的内部连接，可检查源码及外部引用。",
    );
  if (node.symbols.length)
    text +=
      " " +
      t("Look for ", "关注 ") +
      node.symbols
        .slice(0, 3)
        .map((s) => s.name)
        .join(", ") +
      ".";
  $("reading").textContent = text;
  $("step").textContent = chapter + 1 + " / " + tour.length;
}
function setup(g, inputs, title, ignored = 0, truncated = false) {
  graph = g;
  filterSymbol = -1;
  texts = new Map(inputs.map((f) => [f.path, f.text]));
  selected = graph.start;
  view = "project";
  tab = "links";
  historyStack = [];
  trail = [];
  const groups = [...new Set(graph.nodes.map((n) => n.group))].sort();
  graph.nodes.forEach((n) => (n.color = groups.indexOf(n.group)));
  callGraph = Graph.callView(graph);
  $("mode").textContent = title;
  $("results").hidden = true;
  $("q").value = "";
  tour = Graph.tour(graph);
  chapter = 0;
  readTour();
  const warning = graph.nodes.filter((n) => n.warning);
  const terms = [
    t("Linked static calls", "静态调用") +
      " · " +
      fmt(graph.callIndex.count) +
      (graph.callIndex.limited ? t(" (limited)", "（已截断）") : ""),

    t("Relative imports not resolved", "未解析相对引用") +
      " · " +
      graph.missing,
    t("External or unknown references", "其他外部或未知引用") +
      " · " +
      graph.external,
    t("Parse warnings", "解析提示") + " · " + warning.length,
    t("Oversized, unavailable or capped files", "超限、不可用或未读取的文件") +
      " · " +
      ignored,
  ];
  $("coverage").innerHTML =
    "<p>" +
    terms.join("　/　") +
    "</p><p>" +
    t(
      "Babel for JS/TS, Lezer for Python, static module patterns for Go, Rust, HTML and CSS. Type imports count. File and edge caps apply to drawing only.",
      "JS/TS 使用 Babel，Python 使用 Lezer，Go、Rust、HTML 和 CSS 使用静态模块匹配。类型导入计入依赖。图上最多显示 160 个节点和 2,000 条边。",
    ) +
    "</p>" +
    warning
      .slice(0, 30)
      .map((n) => link(n.id, n.warning))
      .join("");
  $("limits").open = false;
  if (ignored || truncated)
    toast(
      t(
        "Partial import. Check Coverage for details.",
        "项目未完整导入，请查看覆盖范围。",
      ),
    );
  say(
    (truncated
      ? t("GitHub truncated the tree. ", "GitHub 目录不完整。 ")
      : "") +
      (ignored
        ? t(ignored + " files skipped. ", ignored + " 个文件已跳过。 ")
        : "") +
      t(
        "Up to 160 nodes and 2,000 edges on canvas. Analysis covers all loaded files.",
        "画布最多显示 160 个节点与 2,000 条边。分析覆盖全部已载入文件。",
      ),
  );
  renderMap();
  details();
}
function demo() {
  const inputs = Object.entries(Sample).map(([path, text]) => ({ path, text }));
  setup(
    Graph.analyze(inputs),
    inputs,
    t("Example / Aurora Studio", "示例 / Aurora Studio"),
  );
}
function search() {
  const query = $("q").value.toLowerCase().trim(),
    results = [];
  for (const n of graph.nodes) {
    const s = query
      ? n.symbols.find((f) => f.name.toLowerCase().includes(query))
      : null;
    if (s || n.path.toLowerCase().includes(query))
      results.push(link(n.id, s ? s.name.slice(0, 16) : n.lang));
    if (results.length === 120) break;
  }
  $("results").hidden = false;
  $("results").innerHTML =
    results.join("") || "<p>" + t("No matching files", "没有匹配文件") + "</p>";
  if (results.length === 120)
    $("results").innerHTML +=
      "<small>" +
      t("Showing 120. Refine your search.", "显示前 120 项，请缩小范围。") +
      "</small>";
}
function readCode(line = 1, id = selected) {
  const path = graph.nodes[id].path;
  $("codeName").textContent = path;
  const content = texts.get(path).split("\n"),
    start = Math.max(0, line - 150);
  $("source").innerHTML = content
    .slice(start, start + 1000)
    .map(
      (text, i) =>
        `<span class="line ${i + start + 1 === line ? "current" : ""}"><small>${i + start + 1}</small>${esc(text)}</span>`,
    )
    .join("");
  if (start + 1000 < content.length)
    $("source").innerHTML +=
      "<small>" +
      t("Preview capped at 1,000 lines.", "最多预览 1,000 行。") +
      "</small>";
  $("reader").showModal();
  $("source").querySelector(".current")?.scrollIntoView({ block: "center" });
}
$("q").oninput = search;
$("index").onclick = () => {
  if ($("results").hidden) search();
  else $("results").hidden = true;
};
$("q").onkeydown = (e) => {
  if (e.key === "Escape") $("results").hidden = true;
  if (e.key === "Enter") $("results").querySelector("button")?.click();
};
$("tabs").onclick = (e) => {
  if (e.target.dataset.tab) {
    tab = e.target.dataset.tab;
    details();
  }
};
$("views").onclick = (e) => {
  if (e.target.dataset.view) switchView(e.target.dataset.view);
};
$("code").onclick = () => readCode();
for (const id of ["details", "results", "coverage"])
  $(id).onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.id != null) choose(+b.dataset.id);
    if (b.dataset.site != null) inspectSite(+b.dataset.from, +b.dataset.site);
    if (b.dataset.callers != null) {
      filterSymbol =
        +b.dataset.callers === filterSymbol ? -1 : +b.dataset.callers;
      details();
      if (filterSymbol >= 0)
        $("details").scrollTop =
          $("filteredSites").getBoundingClientRect().top -
          $("details").getBoundingClientRect().top -
          2;
    }
    if (b.id === "callDownload") {
      const s = graph.nodes[selected].symbols[filterSymbol];
      save(
        new Blob([Graph.callReport(graph, selected, s?.name, s?.line)], {
          type: "text/markdown",
        }),
        "calls.md",
      );
    }
    if (b.dataset.line)
      readCode(
        +b.dataset.line,
        b.dataset.proof == null ? selected : +b.dataset.proof,
      );
    if (b.dataset.hop != null) {
      direction = "out";
      trail = Graph.route(graph, +b.dataset.hop, selected);
      revealTrail();
    }
    if (b.dataset.loop != null) {
      choose(graph.loops[+b.dataset.loop][0]);
      switchView("cycle");
    }
  };
$("back").onclick = () => choose(historyStack.pop(), false);
$("prev").onclick = () => {
  chapter = (chapter + tour.length - 1) % tour.length;
  readTour();
};
$("next").onclick = () => {
  chapter = (chapter + 1) % tour.length;
  readTour();
};
$("visit").onclick = () => {
  choose(tour[chapter]);
  $("workspace").scrollIntoView({ block: "center" });
};
$("route").onclick = () => {
  const options = graph.nodes
    .map((n) => `<option value="${n.id}">${esc(n.path)}</option>`)
    .join("");
  $("first").innerHTML = $("last").innerHTML = options;
  $("first").value = selected;
  $("last").value = Graph.walk(graph, selected).queue.at(-1);
  $("noPath").textContent = "";
  $("finder").showModal();
};
$("pathForm").onsubmit = (e) => {
  e.preventDefault();
  const first = +$("first").value,
    last = +$("last").value;
  const chain = Graph.route(graph, first, last, $("direction").value);
  if (!chain.length) {
    $("noPath").textContent = t(
      "No path in that direction. Try Either way.",
      "该方向没有路径，请尝试忽略方向。",
    );
    return;
  }
  trail = chain;
  direction = $("direction").value;
  $("finder").close();
  revealTrail();
};
function revealTrail() {
  const chain = trail;
  context =
    t("Shortest path", "最短路径") +
    " · " +
    (chain.length - 1) +
    t(chain.length === 2 ? " hop" : " hops", " 跳");
  view = "path";
  tab = "trace";
  choose(trail[0]);
}
$("in").onclick = () => map.magnify(1.25);
$("out").onclick = () => map.magnify(0.8);
$("home").onclick = map.home;
function toggle(id) {
  const value = $(id).getAttribute("aria-pressed") !== "true";
  $(id).setAttribute("aria-pressed", value);
  return value;
}
$("names").onclick = () => map.labels(toggle("names"));
$("depth").onclick = () => {
  const active = toggle("depth");
  map.depth(active);
  $("spin").hidden = !active;
};
$("spin").onclick = () => map.spin(toggle("spin"));
$("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $("workspace").requestFullscreen();
  } catch {
    toast(t("Full screen unavailable.", "无法使用全屏。"));
  }
};
$("photo").onclick = () => $("map").toBlob((b) => save(b, "dependencies.png"));
$("report").onclick = () =>
  save(
    new Blob([Graph.md(graph)], { type: "text/markdown" }),
    "architecture.md",
  );
$("mermaid").onclick = () =>
  save(
    new Blob([Graph.mermaid(view === "calls" ? callGraph : graph, shown)], {
      type: "text/plain",
    }),
    view === "calls" ? "calls.mmd" : "dependencies.mmd",
  );
document.addEventListener("keydown", (e) => {
  if (typing(e)) return;
  if (e.key === "/") {
    e.preventDefault();
    $("q").focus();
    search();
  }
  if (e.key === "Escape") $("results").hidden = true;
  if (e.key === "+" || e.key === "=") map.magnify(1.25);
  if (e.key === "-") map.magnify(0.8);
  if (e.key === "0") map.home();
});

async function ingest(action) {
  if (controller) return;
  controller = new AbortController();
  const { signal } = controller;
  $("status").hidden = false;
  $("message").textContent = t("Reading files…", "正在读取文件…");
  try {
    const result = await action(signal);
    if (signal.aborted) return;
    const done = (i) =>
      ($("message").textContent =
        t("Building graph ", "生成图谱 ") + i + " / " + result.inputs.length);
    const graph = await Importer.analyze(result.inputs, done, signal);
    if (!signal.aborted)
      setup(
        graph,
        result.inputs,
        result.title,
        result.ignored,
        result.truncated,
      );
  } catch (err) {
    toast(signal.aborted ? t("Import canceled", "导入已取消") : err.message);
  } finally {
    controller = null;
    $("status").hidden = true;
  }
}
$("open").onclick = () => $("folder").click();
$("folder").onchange = (e) => {
  const all = [...e.target.files];
  e.target.value = "";
  if (all.length) ingest(() => Importer.folder(all));
};
$("zip").onclick = () => $("archive").click();
$("archive").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file) ingest(() => Importer.zip(file));
};
fileDrop(t("Drop a project ZIP", "放下项目 ZIP"), (files) => {
  if (files.length === 1) ingest(() => Importer.zip(files[0]));
});
$("git").onclick = () => $("githubModal").showModal();
$("remote").onsubmit = (e) => {
  e.preventDefault();
  $("githubModal").close();
  ingest((signal) =>
    Importer.remote(
      $("repo").value,
      signal,
      (i, n) =>
        ($("message").textContent =
          t("Downloading ", "下载中 ") + i + " / " + n),
    ),
  );
};
$("cancel").onclick = () => controller?.abort();
$("demo").onclick = () => {
  controller?.abort();
  demo();
};
guide(
  [
    t("Bring your own code", "打开代码"),
    t(
      "Choose a folder or ZIP for local analysis. A GitHub URL uses the public GitHub API and downloads selected source files. No imported code executes.",
      "打开本地目录或 ZIP 进行分析。GitHub 地址使用公开接口并下载源码。不会执行被导入的代码。",
    ),
  ],
  [
    t("Read connections", "解读依赖"),
    t(
      "Arrows point from importer to dependency. Impact follows the reverse direction. Cycles are strongly connected groups. Trace shows a concrete cycle or shortest path.",
      "箭头从引用方指向依赖项。「影响范围」沿反方向查找。「循环」显示强连通组。「追踪」给出具体环路或最短路径。",
    ),
  ],
  [
    t("Move around", "导航"),
    t(
      "Search with /. Drag to pan in 2D or rotate in 3D. Hold Shift to pan in 3D. Use +, − and 0 to zoom and reset. Select a file or symbol to inspect it.",
      "按 / 搜索。拖动平移，3D 模式拖动旋转，按住 Shift 平移。+、− 和 0 缩放与复位。选择文件或符号查看详情。",
    ),
  ],
);
demo();
if (params.get("tour") === "calls" && !params.get("repo")) {
  choose(graph.nodes.find((n) => n.path === "src/core/parse.ts").id);
  switchView("calls");
  inspectSite(
    graph.nodes.find((n) => n.path === "src/core/workspace.ts").id,
    0,
  );
}
document.fonts.ready.then(map.draw);
if (params.get("repo")) {
  $("repo").value = params.get("repo").slice(0, 200);
  $("githubModal").showModal();
}
