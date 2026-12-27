const $ = (id) => document.getElementById(id),
  say = (s) => ($("notice").textContent = s),
  esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");

let graph = new Map(
  Object.entries({
    "src/App.tsx": [
      "src/router.ts",
      "src/theme.ts",
      "src/store.ts",
      "src/Canvas.tsx",
      "src/Header.tsx",
      "src/Sidebar.tsx",
    ],
    "src/main.tsx": ["src/App.tsx", "src/theme.ts"],
    "tests/App.test.tsx": ["src/App.tsx"],
    "src/Preview.tsx": ["src/App.tsx", "src/Header.tsx"],
    "src/store.ts": ["src/cache.ts"],
    "src/Header.tsx": ["src/theme.ts"],
    "src/Canvas.tsx": ["src/store.ts"],
    "src/Sidebar.tsx": ["src/router.ts"],
  }),
);
for (let deps of graph.values())
  for (let d of deps) if (!graph.has(d)) graph.set(d, []);
let current = "src/App.tsx",
  paths;
function button(p) {
  return `<button data-id="${paths.indexOf(p)}">${esc(p)}</button>`;
}
function search() {
  let q = $("q").value.toLowerCase();
  $("results").innerHTML = q
    ? paths
        .filter((p) => p.toLowerCase().includes(q))
        .slice(0, 50)
        .map(button)
        .join("") || "No matches"
    : "";
}
function render(p) {
  paths = [...graph.keys()];
  current = p;
  let deps = graph.get(p),
    back = paths.filter((f) => graph.get(f).includes(p)),
    neighbors = [...new Set([...deps, ...back])]
      .filter((x) => x !== p)
      .slice(0, 16);
  $("summary").textContent =
    paths.length +
    " files · " +
    [...graph.values()].reduce((s, d) => s + d.length, 0) +
    " edges";
  let lines = "",
    nodes = "";
  function node(f, x, y, col, center = false) {
    let name = f.split("/").pop(),
      w = center ? 172 : 132;
    nodes += `<g tabindex="0" role="button" data-id="${paths.indexOf(f)}" transform="translate(${x} ${y})"><title>${esc(f)}</title><rect x="${-w / 2}" y="-21" width="${w}" height="42" rx="10" fill="${center ? col : "#131d30"}" stroke="${col}"/><text text-anchor="middle" y="5" fill="${center ? "#0c101a" : col}" font-family="monospace" font-size="14">${esc(name.length > 14 ? name.slice(0, 7) + "…" + name.slice(-6) : name)}</text></g>`;
  }
  neighbors.forEach((f, i) => {
    let side = i % 2 ? 1 : -1,
      count = Math.ceil((neighbors.length - (i % 2)) / 2),
      y =
        270 +
        (Math.floor(i / 2) - (count - 1) / 2) *
          Math.min(100, 440 / Math.max(1, count - 1)),
      x = 410 + side * (282 - 0.0009 * (y - 270) ** 2),
      col = deps.includes(f) ? "#79ebd0" : "#c2a4ff";
    lines += `<path d="M410 270 C${410 + side * 170} 270 ${x - side * 150} ${y} ${x} ${y}" stroke="${col}" opacity=".72" stroke-width="2" fill="none"/>`;
    node(f, x, y, col);
  });
  node(p, 410, 270, "#a8bbff", true);
  $("map").innerHTML = lines + nodes;
  $("detail").innerHTML =
    `<h2 style="margin:20px 0;overflow-wrap:anywhere">${esc(p)}</h2><div class=scroll><div class=tag style="color:#79ebd0">Imports · ${deps.length}</div>${deps.map(button).join("")}<div class=tag style="color:#c2a4ff;margin-top:20px">Used by · ${back.length}</div>${back.map(button).join("")}</div>`;
  search();
  say(
    neighbors.length === 16
      ? "Map limited to 16 neighbors. See sidebar for all edges."
      : "Select a file to explore its direct connections.",
  );
}
function choose(e) {
  let b = e.target.closest("[data-id]");
  if (b) {
    $("q").value = "";
    render(paths[+b.dataset.id]);
  }
}
$("map").onclick = $("detail").onclick = $("results").onclick = choose;
$("map").onkeydown = (e) => {
  if (e.key === "Enter") choose(e);
};
$("q").oninput = search;
function resolve(path, spec, map) {
  let parts = path.split("/");
  parts.pop();
  for (let s of spec.split("/")) {
    if (s === "..") {
      if (!parts.length) return;
      parts.pop();
    } else if (s && s !== ".") parts.push(s);
  }
  let base = parts.join("/"),
    ext = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
  for (let f of [
    base,
    ...ext.map((e) => base + e),
    ...ext.map((e) => base + "/index" + e),
    ...ext.map((e) => base.replace(/\.jsx?$/, "") + e),
  ])
    if (map.has(f)) return f;
}
$("folder").onchange = async (e) => {
  let files = [...e.target.files].filter(
    (f) =>
      /\.[cm]?[jt]sx?$/.test(f.name) &&
      !/(^|\/)(node_modules|dist|build|coverage|\.next|\.git)\//.test(
        f.webkitRelativePath,
      ),
  );
  if (
    !files.length ||
    files.length > 3000 ||
    files.reduce((n, f) => n + f.size, 0) > 30000000
  )
    return say("Choose a folder with 1–3000 JS/TS files up to 30 MB combined.");
  say("Reading local imports…");
  let names = files.map((f) =>
      f.webkitRelativePath.split("/").slice(1).join("/"),
    ),
    map = new Map(names.map((n) => [n, []]));
  for (let [i, file] of files.entries()) {
    let src = await file.text(),
      deps = new Set();
    for (let [, spec] of src.matchAll(
      /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"](\.{1,2}\/[^'"\n]+)['"]/g,
    )) {
      let d = resolve(names[i], spec, map);
      if (d) deps.add(d);
    }
    map.set(names[i], [...deps]);
  }
  graph = map;
  $("q").value = "";
  $("mode").textContent =
    "Local / " + files[0].webkitRelativePath.split("/")[0];
  render(names.sort((a, b) => map.get(b).length - map.get(a).length)[0]);
};
render(current);
