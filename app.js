let direction = "out",
  graph,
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
  if (view === "focus") {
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
  map.update(graph, shown, selected, center, view === "path" ? trail : []);
  for (const b of $("views").children)
    b.classList.toggle("active", b.dataset.view === view);
  $("route").classList.toggle("active", view === "path");
  $("hint").textContent = desc;
  $("legend").innerHTML =
    `<small><i style="background:#7ee7cc"></i> ${t("Imports", "引用")}</small><small><i style="background:#cab2ff"></i> ${t("Used by", "被引用")}</small><small><i style="background:#fa8f91"></i> ${t("Cycle", "循环")}</small>` +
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
    html = outline(
      t("Declared here", "文件内定义"),
      n.symbols
        .map(
          (s) =>
            `<button class="file" data-line="${s.line}"><span class="grow clamp">${esc(s.name)}</span><small>${s.kind} · L${s.line}</small></button>`,
        )
        .join(""),
    );
    html += outline(
      t("Possible local calls", "可能的本地调用"),
      n.calls
        .map(
          (s) =>
            `<button class="file" data-line="${s.line}"><span class="grow clamp">${esc(s.scope || "module")} → ${esc(s.name)}</span><small>L${s.line}</small></button>`,
        )
        .join(""),
    );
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
  if (target === "cycle") {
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
  texts = new Map(inputs.map((f) => [f.path, f.text]));
  selected = graph.start;
  view = "project";
  tab = "links";
  historyStack = [];
  trail = [];
  const groups = [...new Set(graph.nodes.map((n) => n.group))].sort();
  graph.nodes.forEach((n) => (n.color = groups.indexOf(n.group)));
  $("mode").textContent = title;
  $("results").hidden = true;
  $("q").value = "";
  tour = Graph.tour(graph);
  chapter = 0;
  readTour();
  const warning = graph.nodes.filter((n) => n.warning);
  const terms = [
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
    new Blob([Graph.mermaid(graph, shown)], { type: "text/plain" }),
    "dependencies.mmd",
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
document.fonts.ready.then(map.draw);
if (params.get("repo")) {
  $("repo").value = params.get("repo").slice(0, 200);
  $("githubModal").showModal();
}
