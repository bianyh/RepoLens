// Parse source as data. Project modules, configs and package scripts are never executed.
const Sources = (() => {
  const parser =
    typeof module !== "undefined"
      ? require("./vendor/parsers.js")
      : LensParsers;
  const extensions = [
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".py",
    ".pyi",
    ".go",
    ".rs",
    ".html",
    ".htm",
    ".css",
  ];
  const skip = new Set([
    "node_modules",
    "dist",
    "target",
    "build",
    "vendor",
    "__pycache__",
    "coverage",
    "out",
    "__MACOSX",
  ]);
  const ignored = (name) => name.startsWith(".") || skip.has(name);
  const config = (p) =>
    /(^|\/)(?:(?:js|ts)config(?:\.[\w-]+)?\.json|go\.mod|package\.json)$/.test(
      p,
    );
  function accept(path) {
    const parts = path.split("/");
    return (
      !parts.some(ignored) &&
      !/(?:\.min\.js|\.d\.ts|\.bundle\.js)$/.test(path) &&
      (config(path) || extensions.some((ext) => path.endsWith(ext)))
    );
  }
  function join(...paths) {
    const parts = [];
    for (const p of paths.join("/").split("/")) {
      if (p === "..") {
        if (!parts.length) return null;
        parts.pop();
      } else if (p && p !== ".") parts.push(p);
    }
    return parts.join("/");
  }
  const dir = (p) => p.split("/").slice(0, -1).join("/");
  const basename = (p) => p.split("/").at(-1);
  const lang = (p) =>
    /\.html?$/.test(p)
      ? "HTML"
      : p.endsWith(".css")
        ? "CSS"
        : /\.pyi?$/.test(p)
          ? "Python"
          : p.endsWith(".go")
            ? "Go"
            : p.endsWith(".rs")
              ? "Rust"
              : /\.[cm]?tsx?$/.test(p)
                ? "TypeScript"
                : "JavaScript";
  const location = (text) => {
    const starts = [0];
    for (let i = 0; i < text.length; i++)
      if (text[i] === "\n") starts.push(i + 1);
    return (pos) => {
      let lo = 0,
        hi = starts.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (starts[mid] <= pos) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
  };
  function javascript(node, source) {
    const ts = node.lang === "TypeScript",
      jsx = /\.[jt]sx$/.test(node.path) || !ts;
    const plugins = [
      "decorators-legacy",
      "importAttributes",
      "explicitResourceManagement",
    ];
    if (ts) plugins.push("typescript");
    if (jsx) plugins.push("jsx");
    const tree = parser.js(source, {
      sourceType: "unambiguous",
      plugins,
      errorRecovery: true,
      attachComment: false,
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true,
      createImportExpressions: true,
    });
    node.warning = tree.errors.length ? "Partial parse" : "";
    const stack = [[tree.program, ""]];
    while (stack.length) {
      let [n, scope] = stack.pop();
      if (!n || !n.type) continue;
      const line = n.loc?.start.line || 1;
      const add = (spec, kind) => {
        if (typeof spec === "string")
          node.refs.push({
            spec,
            line,
            kind,
            column: n.loc?.start.column ?? 0,
          });
      };
      switch (n.type) {
        case "ImportDeclaration":
          add(n.source.value, n.importKind === "type" ? "type" : "import");
          break;
        case "ExportAllDeclaration":
        case "ExportNamedDeclaration":
          add(n.source?.value, "export");
          break;
        case "TSExternalModuleReference":
          add(n.expression?.value, "require");
          break;
        case "TSImportType":
          add(n.argument?.value, "type");
          break;
        case "ImportExpression":
          add(n.source?.value, "dynamic");
          break;
        case "CallExpression":
        case "OptionalCallExpression": {
          if (n.callee.type === "Identifier" && n.callee.name === "require")
            add(n.arguments[0]?.value, "require");
          else if (n.callee.type === "Import")
            add(n.arguments[0]?.value, "dynamic");
          else if (n.callee.type === "Identifier")
            node.calls.push({ name: n.callee.name, line, scope });
          break;
        }
        case "ClassDeclaration":
        case "FunctionDeclaration":
        case "ClassMethod":
        case "ObjectMethod":
        case "TSInterfaceDeclaration":
        case "TSTypeAliasDeclaration":
        case "VariableDeclarator": {
          if (
            n.type === "VariableDeclarator" &&
            !["ArrowFunctionExpression", "FunctionExpression"].includes(
              n.init?.type,
            )
          )
            break;
          const name = n.id?.name ?? n.key?.name;
          if (name) {
            const kind =
              n.type === "ClassDeclaration"
                ? "class"
                : n.type.startsWith("TS")
                  ? "type"
                  : "function";
            node.symbols.push({ name, line, kind });
            scope = name;
          }
          break;
        }
      }
      for (const [key, v] of Object.entries(n)) {
        if (["loc", "extra", "comments", "errors", "tokens"].includes(key))
          continue;
        if (Array.isArray(v)) {
          for (const child of v) if (child?.type) stack.push([child, scope]);
        } else if (v?.type) stack.push([v, scope]);
      }
    }
  }
  function python(node, source) {
    const tree = parser.python.parse(source),
      at = location(source),
      scopes = [];
    tree.iterate({
      enter(n) {
        const line = at(n.from);
        if (n.type.isError) node.warning = "Partial parse";
        if (n.name === "FunctionDefinition" || n.name === "ClassDefinition") {
          const nameNode = n.node.getChild("VariableName");
          const name = nameNode
            ? source.slice(nameNode.from, nameNode.to)
            : "?";
          scopes.push(name);
          node.symbols.push({
            name,
            line,
            kind: n.name === "ClassDefinition" ? "class" : "function",
          });
        }
        if (n.name === "CallExpression") {
          const callee = n.node.firstChild;
          if (callee?.name === "VariableName")
            node.calls.push({
              name: source.slice(callee.from, callee.to),
              line,
              scope: scopes.at(-1) || "",
            });
        }
        if (n.name !== "ImportStatement") return;
        const text = source
          .slice(n.from, n.to)
          .replace(/#[^\n]*/g, "")
          .replace(/[\\()\n]/g, " ")
          .trim();
        const from = text.match(/^from\s+([.\w]+)\s+import\s+(.+)$/u);
        const names = (from ? from[2] : text.replace(/^import\s+/, ""))
          .split(",")
          .map((s) => s.trim().split(/\s+/)[0])
          .filter(Boolean);
        if (from) node.refs.push({ kind: "from", spec: from[1], names, line });
        else
          names.forEach((spec) =>
            node.refs.push({ kind: "import", spec, line }),
          );
      },
      leave(n) {
        if (n.name === "FunctionDefinition" || n.name === "ClassDefinition")
          scopes.pop();
      },
    });
  }
  function native(node, source) {
    const text = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) =>
        m.replace(/[^\n]/g, " "),
      ),
      at = location(text);
    if (node.lang === "Go") {
      for (const group of text.matchAll(
        /^\s*import\s+(?:\(([^)]*)\)|([^\n;]+))/gm,
      )) {
        for (const match of group[0].matchAll(/["`]([^"`\n]+)["`]/g))
          node.refs.push({
            spec: match[1],
            kind: "package",
            line: at(group.index + match.index),
          });
      }
      for (const m of text.matchAll(/^\s*func\s+(?:\([^)]+\)\s*)?(\w+)/gm))
        node.symbols.push({
          name: m[1],
          line: at(m.index + m[0].indexOf("func")),
          kind: "function",
        });
    } else {
      for (const m of text.matchAll(
        /^[ \t]*(?:pub(?:\([^)]+\))?\s+)?(?:mod\s+(\w+)\s*;|use\s+((?:crate|super|self)::[\w:]+))/gm,
      )) {
        node.refs.push({
          spec: m[1] || m[2],
          kind: m[1] ? "mod" : "use",
          line: at(m.index),
        });
      }
      for (const m of text.matchAll(
        /^[ \t]*(?:pub(?:\([^)]+\))?\s+)?(?:async\s+)?fn\s+(\w+)/gm,
      ))
        node.symbols.push({ name: m[1], line: at(m.index), kind: "function" });
    }
  }
  function web(node, text) {
    const line = location(text);
    const strip = (m) => m.replace(/[^\n]/g, " ");
    const local = (spec, kind, i) => {
      if (!spec || /^(?:[a-z]+:|\/\/|#)/i.test(spec)) return;
      const target = spec.split(/[?#]/)[0];
      if (!/\.(?:[cm]?[tj]sx?|css|html?)$/i.test(target)) return;
      node.refs.push({ kind, line: line(i), spec: target });
    };
    if (node.lang === "HTML") {
      const source = text.replace(/<!--[\s\S]*?-->/g, strip);
      for (const m of source.matchAll(/<(script|link|iframe)\b([^>]+)>/gi)) {
        const spec = m[2].match(
          /\b(?:src|href)\s*=\s*(?:["']([^"']+)["']|([^\s>]+))/i,
        );
        if (spec) local(spec[1] || spec[2], m[1], m.index);
        const preload = m[2].match(/\bdata-files\s*=\s*["']([^"']+)["']/i);
        if (preload)
          for (const part of preload[1].split(/\s+/))
            local(part, "script", m.index);
      }
    } else {
      const source = text.replace(/\/\*[\s\S]*?\*\//g, strip);
      for (const m of source.matchAll(
        /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi,
      ))
        local(m[1], "style", m.index);
    }
  }
  function parse(path, text) {
    const node = {
      path,
      lang: lang(path),
      size: text.length,
      lines: text.split("\n").length,
      refs: [],
      symbols: [],
      calls: [],
      warning: "",
    };
    try {
      if (node.lang === "HTML" || node.lang === "CSS") web(node, text);
      else if (node.lang === "Python") python(node, text);
      else if (["Go", "Rust"].includes(node.lang)) native(node, text);
      else javascript(node, text);
    } catch {
      node.warning = "Unable to parse";
    }
    node.refs.sort(
      (a, b) => a.line - b.line || (a.column ?? 0) - (b.column ?? 0),
    );
    node.symbols.sort((a, b) => a.line - b.line);
    const declared = new Set(node.symbols.map((s) => s.name));
    node.calls = node.calls
      .filter((c) => declared.has(c.name))
      .sort((a, b) => a.line - b.line);
    return node;
  }
  function resolver(inputs, nodes) {
    const paths = new Set(nodes.map((n) => n.path));
    const aliases = new Map(),
      packages = new Map(),
      modules = [],
      goFiles = new Map();
    for (const node of nodes)
      if (node.lang === "Go" && !node.path.endsWith("_test.go")) {
        const folder = dir(node.path);
        if (!goFiles.has(folder)) goFiles.set(folder, []);
        goFiles.get(folder).push(node.path);
      }
    const configAt = new Map();
    for (const { path, text } of inputs) {
      if (!config(path)) continue;
      const folder = dir(path);
      if (basename(path) === "go.mod") {
        const name = text.match(/^module\s+(\S+)/m)?.[1];
        if (name) modules.push({ name, folder });
        continue;
      }
      let value;
      try {
        value = parser.config(text, [], { allowTrailingComma: true });
      } catch {
        continue;
      }
      if (!value || typeof value !== "object") continue;
      if (basename(path) === "package.json") {
        if (typeof value.name === "string")
          packages.set(value.name, {
            folder,
            entries: [
              value.source,
              value.module,
              value.main,
              "src/index",
              "index",
            ].filter((p) => typeof p === "string"),
          });
        continue;
      }
      const opts = value.compilerOptions;
      if (!opts || typeof opts !== "object") continue;
      const base =
        join(folder, typeof opts.baseUrl === "string" ? opts.baseUrl : "") ??
        folder;
      if (!configAt.has(folder)) configAt.set(folder, []);
      configAt.get(folder).push({
        base,
        useBase: typeof opts.baseUrl === "string",
        paths: Object.entries(opts.paths || {}).filter(([, v]) =>
          Array.isArray(v),
        ),
      });
    }
    const nearest = (folder) => {
      if (aliases.has(folder)) return aliases.get(folder);
      const result =
        configAt.get(folder) ?? (folder ? nearest(dir(folder)) : []);
      aliases.set(folder, result);
      return result;
    };
    function js(path) {
      if (path == null) return;
      if (paths.has(path)) return path;
      let stem = path.replace(/\.[cm]?jsx?$/, "");
      for (const prefix of [path, stem, path + "/index"]) {
        for (const ext of extensions.slice(0, 8))
          if (paths.has(prefix + ext)) return prefix + ext;
      }
    }
    function ts(path, spec) {
      const folder = dir(path),
        s = spec.replace(/[?#].*$/, "");
      if (s.startsWith(".")) return js(join(folder, s));
      for (const cfg of nearest(folder)) {
        for (const [key, targets] of cfg.paths) {
          const [prefix, suffix] = key.split("*");
          if (
            suffix == null
              ? s !== key
              : !s.startsWith(prefix) || !s.endsWith(suffix)
          )
            continue;
          const wild = s.slice(prefix.length, s.length - (suffix?.length || 0));
          for (const target of targets) {
            if (typeof target !== "string") continue;
            const found = js(
              join(
                cfg.base,
                target.replace("*", () => wild),
              ),
            );
            if (found) return found;
          }
        }
        if (cfg.useBase) {
          const found = js(join(cfg.base, s));
          if (found) return found;
        }
      }
      const packageName = s
        .split("/")
        .slice(0, s.startsWith("@") ? 2 : 1)
        .join("/");
      const pkg = packages.get(packageName);
      if (pkg) {
        const sub = s.slice(packageName.length + 1);
        for (const entry of sub ? [sub, "src/" + sub] : pkg.entries) {
          const found = js(join(pkg.folder, entry));
          if (found) return found;
        }
      }
    }
    function py(path, ref) {
      const relative = ref.spec.match(/^\.+/)?.[0].length || 0;
      const module = ref.spec.slice(relative).split(".").join("/");
      const bases = relative
        ? [join(dir(path), "../".repeat(relative - 1))]
        : ["", "src", dir(path)];
      const lookup = (base) =>
        [
          base + ".py",
          base + "/__init__.py",
          base + ".pyi",
          base + "/__init__.pyi",
        ].find((p) => paths.has(p));
      for (const base of bases) {
        if (base === null) continue;
        const root = join(base, module);
        if (root === null) continue;
        const found = [root ? lookup(root) : lookup("")].filter(Boolean);
        for (const name of ref.names ?? []) {
          const file = lookup(join(root, name));
          if (file) found.push(file);
        }
        if (found.length) return found;
      }
      return [];
    }
    function rust(path, ref) {
      let base = dir(path),
        parts = ref.spec.split("::").filter(Boolean);
      if (ref.kind === "mod") {
        if (!/^(mod|lib|main)\.rs$/.test(basename(path)))
          base = path.slice(0, -3);
      } else if (parts[0] === "crate") {
        const src = path.lastIndexOf("src/");
        base = src >= 0 ? path.slice(0, src + 3) : "";
        parts.shift();
      } else if (parts[0] === "self") {
        parts.shift();
        if (!/^(mod|main|lib)\.rs$/.test(basename(path)))
          base = path.slice(0, -3);
      } else if (parts[0] === "super") {
        if (!/^(mod|main|lib)\.rs$/.test(basename(path)))
          base = path.slice(0, -3);
        while (parts[0] === "super") {
          base = dir(base);
          parts.shift();
        }
      }
      while (parts.length) {
        const candidate = join(base, ...parts);
        for (const p of [candidate + ".rs", candidate + "/mod.rs"])
          if (paths.has(p)) return [p];
        parts.pop();
      }
      return [];
    }
    modules.sort((a, b) => b.name.length - a.name.length);
    return (node, ref) => {
      if (node.lang === "HTML" || node.lang === "CSS") {
        const target = ref.spec.startsWith("/")
          ? join(ref.spec)
          : join(dir(node.path), ref.spec);
        return paths.has(target) ? [target] : [];
      }
      if (node.lang === "Python") return py(node.path, ref);
      if (node.lang === "Go") {
        const mod = modules.find(
          ({ name }) => ref.spec === name || ref.spec.startsWith(name + "/"),
        );
        return mod
          ? goFiles.get(join(mod.folder, ref.spec.slice(mod.name.length))) || []
          : [];
      }
      if (node.lang === "Rust") return rust(node.path, ref);
      return [ts(node.path, ref.spec)].filter(Boolean);
    };
  }
  return { config, ignored, accept, join, dir, lang, parse, resolver };
})();
if (typeof module !== "undefined") module.exports = Sources;
