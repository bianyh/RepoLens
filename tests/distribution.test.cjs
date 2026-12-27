const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { serve, parse, publish } = require("../tools/serve.cjs");
test("launch the extracted app on loopback with every declared asset", async () => {
  assert.equal(parse([]), 8084);
  assert.equal(parse(["--port", "0"]), 0);
  for (const args of [
    ["--port", "-1"],
    ["--port", "65536"],
    ["-p", "4"],
    ["--port"],
  ])
    assert.throws(() => parse(args));
  const srv = await serve(0);
  try {
    assert.equal(srv.address().address, "127.0.0.1");
    const base = "http://127.0.0.1:" + srv.address().port + "/";
    const home = await fetch(base + "?lang=zh");
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /RepoLens/);
    const names = html.match(/data-files="([^"]+)"/)[1].split(/\s+/);
    for (const name of [
      ...names,
      "ui.js",
      "assets/icon.svg",
      "base.css",
      "style.css",
    ])
      assert.ok(publish.has(name), name);
    for (const name of publish) {
      const res = await fetch(base + name + "?retry=1", { method: "HEAD" });
      assert.equal(res.status, 200, name);
      assert.equal(
        Number(res.headers.get("content-length")),
        fs.statSync(path.resolve(__dirname, "..", name)).size,
      );
      if (name.endsWith(".js"))
        assert.match(res.headers.get("content-type"), /javascript/);
    }
    assert.equal((await fetch(base + "README.md")).status, 404);
  } finally {
    await new Promise((done) => srv.close(done));
  }
});
test("offline HTML is reproducible and contains its fonts, scripts and notices", () => {
  const { assemble } = require("../tools/portable.cjs");
  const html = assemble();
  assert.equal(html, assemble());
  assert.doesNotMatch(
    html,
    /<link rel="(?:stylesheet|preload)"|<script\s+src=|url\("assets\//i,
  );
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /id="distribution-notices"/);
  assert.match(html, /MIT License/);
  const scripts = Array.from(
    html.matchAll(/<script>([\s\S]*?)<\/script>/g),
    (m) => m[1],
  );
  assert.ok(scripts.length >= 4);
  const policy = html.match(/script-src ([^;]+);/)[1];
  assert.deepEqual(
    policy.split(" "),
    scripts.map(
      (js) =>
        "'sha256-" +
        require("node:crypto")
          .createHash("sha256")
          .update(js)
          .digest("base64") +
        "'",
    ),
  );
});
