<div align="center">
  <a href="https://bianyh.github.io/RepoLens/"><img width="56" height="56" src="assets/icon.svg" alt=""></a>
  <h1>RepoLens</h1>
  <p><strong>What depends on this file? Follow every hop back to a line of code.</strong></p>
  <p><a href="https://bianyh.github.io/RepoLens/"><strong>▶ Try it in your browser</strong></a>　·　<a href="https://github.com/bianyh/RepoLens/archive/refs/heads/main.zip">Download ZIP</a>　·　<a href="https://bianyh.github.io/AgentTown/gallery/">Project gallery</a>　·　<a href="README.zh-CN.md">简体中文</a></p>
  <a href="https://bianyh.github.io/RepoLens/"><img src="demo.gif" width="100%" alt="RepoLens · interactive demo with fictional data"></a>
</div>

## Trace a change in 30 seconds

1. [Open the example](https://bianyh.github.io/RepoLens/?lang=en). Choose **Cycles**. The sample project contains a real circular import between `store.ts` and `events.ts`.
2. In **Trace**, select the line number on either edge. The source reader highlights the statement that created it.
3. Switch to **Impact**. Pick a **2 hops** button to see exactly how a distant file depends on the selected module. Check both import sites before editing.

Or [map RepoCinema on GitHub](https://bianyh.github.io/RepoLens/?repo=bianyh/RepoCinema). Confirm the tree and file download in the dialog. Change `?repo=owner/name` to offer the same shortcut in your README.

| Question | Tool |
| --- | --- |
| Where do I start? | Guided tour prioritizes entry candidates, frequently imported modules and cycles. |
| Where is a function defined? | Press `/` to look up a file or symbol. Open **Symbols** and jump to a definition. Choose **Calls** to inspect its callers and the lines that connect them. |
| Why are two modules connected? | **Find path** follows imports, importers or either direction with breadth-first search. |
| What should I show a teammate? | Save the current canvas as PNG, visible files as Mermaid or the loaded project as a Markdown report. |

Drag to pan, switch to **3D** to orbit, or hold Shift to pan in 3D. Use **+**, **−** and **0** for zoom and reset. Edges point from the importer to the imported file.

## Follow a call across files

[Trace `open → parse`](https://bianyh.github.io/RepoLens/?tour=calls). The first step shows how `workspace.ts` calls `parse`. The next shows which import binds that name. The last opens the actual declaration. Choose **Go to definition** to see a second caller in the test suite.

- **Calls** draws direct calls between files. **Symbols** includes same-file calls. Select a site count next to a declaration to filter callers, inspect their source, or download a Markdown report. A file with no resolved calls can still have imports.
- The index follows direct names, import aliases, namespace calls, JSX components, constructors, some CommonJS bindings and named re-exports. It handles Python functions, classes and simple module aliases. It drops ambiguous bindings, reassigned names and files with parser warnings.
- These are possible calls inferred from source. Dynamic dispatch, decorators, callbacks, conditional exports and runtime rebinding can change the result. The index stops after 150,000 links or 1.6 million resolution steps. **Coverage** shows when the index was cut short.

## What the graph knows

| Input | Static analysis |
| --- | --- |
| JS, TS, JSX, TSX | Babel parses literal imports, re-exports, `require`, dynamic imports and type edges. Resolution covers common tsconfig paths and local package entries. |
| Python | Lezer parses imports, classes and functions. Local packages and relative imports are matched against the loaded paths. |
| Go and Rust | Pattern-based matching for local Go module packages, Rust `mod` and common `use` paths. |
| HTML and CSS | Local scripts, links, frames and stylesheet imports. |

Cycles are strongly connected components, including self-imports. Reachability includes type imports and indicates potential impact. Runtime dispatch, conditional build rules, computed paths and some aliases can change the actual behavior. Check **Coverage** and unlinked references. Entry points are suggestions.

- **Folder or ZIP** stays in browser memory. No project code runs. Choose trusted source trees up to 3,000 supported files, 40 MB total and 1 MB per file. Hidden folders and common dependency and build directories are skipped.
- **GitHub URL** contacts GitHub for a public default branch tree, then requests up to 120 matching files or 12 MB from the raw content host with confirmation. Missing files or a truncated tree can change results.
- **Canvas** shows up to 160 nodes and 2,000 edges. Graph analysis covers all loaded files up to 150,000 unique edges. Large graphs remain navigable through search. Reports can include private paths and identifiers. Review before sharing.

## Run locally

Extract the ZIP and run the built-in local server from the project directory with Node.js 22+. It serves only app files on loopback and requires no npm install. You can also generate a self-contained `RepoLens.html` with `node tools/portable.cjs` and open it directly. The demo and local imports work offline. Public GitHub imports need a connection. Use the localhost version for worker-based parsing on larger projects.

```sh
node tools/serve.cjs
```

Open [127.0.0.1:8084](http://127.0.0.1:8084/). Press **?** for help. Switch between English and Chinese in the header.

## Use in a code review

The bundled parsers also work in Node without installing packages. Paths are relative to the chosen project root.

```sh
node tools/lens.cjs ../my-project > architecture.md
node tools/lens.cjs ../my-project --impact src/store.ts
node tools/lens.cjs ../my-project --calls src/main.ts
node tools/lens.cjs ../my-project --callers src/core/parse.ts parse
node tools/lens.cjs ../my-project --path src/main.ts src/store.ts
node tools/lens.cjs ../my-project --mermaid > graph.mmd
node tools/lens.cjs ../my-project --json > graph.json
node tools/lens.cjs ../my-project --fail-on-cycles
```

`--fail-on-cycles` exits with code 2 when cycles are found. Input errors exit with 1. CLI Mermaid output defaults to the 120 most connected files. JSON includes file, symbol and reference metadata.

<details><summary>Rebuild the optional parser bundle from source</summary>

```sh
npm install --no-save --package-lock=false esbuild@0.28.2 @babel/parser@7.29.21 @lezer/python@1.1.22 @lezer/common@1.5.7 @lezer/lr@1.4.14 @lezer/highlight@1.2.5 jsonc-parser@3.3.1
node tools/parsers.cjs
```

</details>

## Tests and contributions

Use Node.js 22+ for the tests. The browser checks use Playwright Core. The default engine is Chromium. Set `BROWSER=firefox` or `BROWSER=webkit` for another Playwright engine and `BROWSER_PATH` to specify a matching binary.

```sh
node --test tests/*.test.cjs
npm install --no-save --package-lock=false playwright-core
CHROME=/path/to/chromium node tests/browser.cjs
```

When reporting a bug, include a minimal example with fictional data, browser version and expected behavior. Please keep private files out of issues and pull requests.

## License

[MIT](LICENSE) · Self-hosted fonts distributed via Fontsource · [jetbrains-mono](assets/jetbrains-mono-LICENSE.txt) · [space-grotesk](assets/space-grotesk-LICENSE.txt)

[fflate 0.8.4](vendor/fflate-LICENSE.txt) · [Babel Parser](vendor/babel-parser-LICENSE.txt) · [Lezer Python](vendor/lezer-python-LICENSE.txt) · [common](vendor/lezer-common-LICENSE.txt) · [lr](vendor/lezer-lr-LICENSE.txt) · [highlight](vendor/lezer-highlight-LICENSE.txt) · [JSONC Parser](vendor/jsonc-parser-LICENSE.txt)
