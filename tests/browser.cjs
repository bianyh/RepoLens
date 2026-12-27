const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const engine = process.env.BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(engine))
  throw Error("Unknown BROWSER");
const driver = require("playwright-core")[engine];
const file = (name, raw) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(raw),
});
async function check(run) {
  const browser = await driver.launch({
    executablePath:
      process.env.BROWSER_PATH ||
      (engine === "chromium" ? process.env.CHROME : undefined),
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1360, height: 900 },
      locale: "en-US",
    });
    const errors = [];
    p.setDefaultTimeout(15000);
    p.on("pageerror", (err) => errors.push(String(err)));
    const url =
      process.env.TEST_URL ||
      pathToFileURL(path.resolve(__dirname, "../index.html")).href;
    await p.goto(url);
    await p.evaluate(() => document.fonts.ready);
    const download = async (selector) => {
      const [d] = await Promise.all([
        p.waitForEvent("download"),
        p.click(selector),
      ]);
      return require("node:fs").readFileSync(await d.path());
    };
    await run(p, download);
    for (const width of [1280, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 850 });
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
        "horizontal overflow at " + width,
      );
    }
    assert.deepEqual(errors, []);
    console.log(engine + " browser checks passed");
  } finally {
    await browser.close();
  }
}

check(async (p, download) => {
  const { zipSync, strToU8 } = require("../vendor/fflate.js");
  const fs = require("node:fs");
  const { tmpdir } = require("node:os");
  await p.waitForSelector('#fileName:has-text("main.ts")');
  await p.click("[data-view=cycle]");
  assert.match(await p.innerText("#details"), /Cycle witness/i);
  await p.click("#details .proof");
  assert.match(await p.innerText("#source .current"), /import/);
  await p.keyboard.press("Escape");
  await p.click("#depth");
  await p.click("#spin");
  await p.click("#in");
  await p.click("#home");
  await p.click("#route");
  await p.click("#pathForm .cta");
  await p.waitForSelector('#hint:has-text("Shortest path")');
  await p.fill("#q", "mount");
  await p.click("#results button:first-child");
  assert.match(await p.innerText("#fileName"), /App.tsx/);
  await p.click("[data-tab=symbols]");
  await p.click("#details button");
  assert.match(await p.innerText("#source"), /function mount/);
  await p.keyboard.press("Escape");
  await p.click("[data-view=calls]");
  await p.click("#details [data-callers]");
  const callReport = (await download("#callDownload")).toString();
  assert.match(callReport, /main\.ts:6/);
  assert.match(callReport, /App\.tsx:8/);
  await p.click("#filteredSites [data-site]");
  assert.match(await p.innerText("#callName"), /main → mount/);
  assert.equal(await p.locator("#proofTrail button").count(), 3);
  await p.click("#proofTrail button:nth-child(2)");
  assert.match(await p.innerText("#source .current"), /import \{ mount \}/);
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 320, height: 730 });
  assert.ok(
    await p
      .locator("#siteInfo")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await p.click("#visitCaller");
  assert.match(await p.innerText("#fileName"), /main.ts/);
  await p.setViewportSize({ width: 1360, height: 900 });
  await p.click('#details [data-site]:has-text("mount")');
  await p.click("#visitDefinition");
  assert.match(await p.innerText("#fileName"), /App.tsx/);
  assert.equal(await p.locator("#filteredSites button").count(), 1);
  const linked = zipSync({
    "project/main.ts": strToU8("import { go } from './api'\ngo()"),
    "project/api.ts": strToU8("export {run as go} from './core'"),
    "project/core.ts": strToU8("export function run(){}"),
  });
  await p.setInputFiles("#archive", file("linked.zip", linked));
  await p.waitForSelector('#mode:has-text("project")');
  await p.click("[data-view=calls]");
  await p.click("#details [data-site]");
  assert.equal(await p.locator("#proofTrail button").count(), 4);
  assert.match(await p.innerText("#proofTrail"), /as go/);
  await p.click("#visitDefinition");
  assert.match(await p.innerText("#fileName"), /core.ts/);
  assert.match((await download("#mermaid")).toString(), /f\d+ --> f\d+/);

  const contents = zipSync({
    "tiny/main.ts": strToU8("import './core'"),
    "tiny/core.ts": strToU8("import './theme'"),
    "tiny/theme.ts": strToU8('export const color="red"'),
  });
  await p.setInputFiles("#archive", file("tiny.zip", contents));
  await p.waitForSelector('#fileName:has-text("main.ts")');
  assert.match(await p.innerText("#counts"), /3\s*Source files/i);
  await p.fill("#q", "theme");
  await p.click("#results button");
  await p.click("[data-view=impact]");
  assert.match(await p.innerText("#details"), /2 hops/i);
  await p.click('#details [data-hop]:has-text("2 hops")');
  assert.equal(await p.locator(".proof").count(), 2);
  assert.match((await download("#mermaid")).toString(), /f0 --> f1/);
  assert.match(
    (await download("#report")).toString(),
    /3 files · 2 local edges/,
  );
  assert.ok((await download("#photo")).length > 1000);
  const root = fs.mkdtempSync(path.join(tmpdir(), "graph-"));
  try {
    fs.writeFileSync(path.join(root, "alpha.py"), "from . import beta");
    fs.writeFileSync(path.join(root, "beta.py"), "def fn(): return 1");
    await p.setInputFiles("#folder", root);
    await p.waitForSelector('#fileName:has-text("alpha.py")');
    assert.match(await p.innerText("#details"), /beta.py/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (!process.env.REAL_GITHUB) {
    await p.route("https://api.github.com/**", (r) =>
      r.fulfill({
        json: { tree: [{ type: "blob", path: "entry.ts", size: 20 }] },
      }),
    );
    await p.route("https://raw.githubusercontent.com/**", (r) =>
      r.fulfill({ body: "export const ok=true" }),
    );
  }
  p.on("dialog", (d) => d.accept());
  await p.click("#git");
  await p.fill("#repo", "bianyh/RepoCinema");
  await p.click("#remote button");
  await p.waitForSelector('#mode:has-text("bianyh/RepoCinema")', {
    timeout: 60000,
  });
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
