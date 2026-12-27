#!/usr/bin/env node
// Build a single file using only Node. Keep scripts separate, in their normal
// order. Embed the actual font data and the original distribution notices.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { publish } = require("./serve.cjs");
const root = path.resolve(__dirname, "..");
function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n?/g, "\n");
}
function data(name, type) {
  if (!publish.has(name)) throw Error("Unknown asset " + name);
  return (
    "data:" +
    type +
    ";base64," +
    fs.readFileSync(path.join(root, name)).toString("base64")
  );
}
function inlineCss(name) {
  if (!publish.has(name)) throw Error("Unknown stylesheet");
  const css = read(name).replace(
    /url\("(assets\/[\w.-]+\.woff2)"\)/g,
    (_, file) => `url("${data(file, "font/woff2")}")`,
  );
  if (/<\/style\b/i.test(css)) throw Error("Unexpected style terminator");
  return "<style>" + css + "</style>";
}
function assemble() {
  let html = read("index.html");
  const scripts = [
    ...html.matchAll(
      /<script\s+src="ui\.js"\s+data-files="([^"]+)"\s*><\/script>/g,
    ),
  ];
  if (
    scripts.length !== 1 ||
    !html.includes("script-src 'self';") ||
    !html.includes("font-src 'self';")
  )
    throw Error("Review the new page template before building");
  const names = ["ui.js", ...scripts[0][1].split(/\s+/)];
  const sources = names.map((file) => {
    if (!publish.has(file)) throw Error("Unknown script " + file);
    const js = read(file);
    if (/<\/?script\b/i.test(js))
      throw Error("Unexpected script tag in " + file);
    return js;
  });
  sources.push(
    'document.getElementById("loading").hidden=true;document.getElementById("main").inert=false;document.dispatchEvent(new Event("appready"));',
  );
  const hashes = sources.map(
    (js) => "'sha256-" + createHash("sha256").update(js).digest("base64") + "'",
  );
  const notices = [
    "LICENSE",
    ...["assets", "vendor"].flatMap((dir) => {
      const folder = path.join(root, dir);
      return fs.existsSync(folder)
        ? fs
            .readdirSync(folder)
            .filter((f) => /-LICENSE\.txt$/.test(f))
            .sort()
            .map((f) => dir + "/" + f)
        : [];
    }),
  ]
    .map((file) => file + "\n\n" + read(file))
    .join("\n\n")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");
  html = html
    .replace("script-src 'self';", "script-src " + hashes.join(" ") + ";")
    .replace("font-src 'self';", "font-src data:;")
    .replace(/<link rel="preload" as="script" href="[^"]+"\s*\/>/g, "")
    .replace(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/>/g, (_, file) =>
      inlineCss(file),
    )
    .replaceAll(
      '"assets/icon.svg"',
      '"' + data("assets/icon.svg", "image/svg+xml") + '"',
    )
    .replace(
      scripts[0][0],
      () =>
        '<template id="distribution-notices"><pre>' +
        notices +
        "</pre></template>\n" +
        sources.map((js) => "<script>" + js + "</script>").join("\n"),
    );
  return html;
}
module.exports = { assemble };
if (require.main === module) {
  const dest = process.argv[2] || "RepoLens.html";
  try {
    if (!dest.toLowerCase().endsWith(".html") || process.argv.length > 3)
      throw Error("Usage: node tools/portable.cjs [output.html]");
    fs.writeFileSync(dest, assemble(), { flag: "wx" });
    console.log("Saved " + dest);
  } catch (err) {
    console.error(
      err.code === "EEXIST"
        ? "Output already exists. Choose a new file name."
        : err.message,
    );
    process.exitCode = 1;
  }
}
