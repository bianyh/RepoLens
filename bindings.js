// Resolve a deliberately small set of static call shapes. Scopes are temporary:
// only confirmed name bindings and line evidence leave the analysis worker.
const Bindings = (() => {
  const scope = (outer = null, label = "", fn = false) => ({
    outer,
    label: label || outer?.label || "",
    fn: fn || !outer,
    values: new Map(),
  });
  function define(env, name, binding = null) {
    if (name) env.values.set(name, env.values.has(name) ? null : binding);
  }
  function owner(env, name) {
    for (let s = env; s; s = s.outer) if (s.values.has(name)) return s;
  }
  const read = (env, name) => owner(env, name)?.values.get(name);
  const local = (name, line) => ({ name, line });
  const remote = (spec, name, line, extra = {}) => ({
    spec,
    name,
    line,
    ...extra,
  });
  function finish(node, root, sites, exports, stars, writes) {
    // An assignment anywhere in a scope makes a direct binding uncertain.
    for (const { env, name } of writes)
      owner(env, name)?.values.set(name, null);
    const exposed = new Map();
    for (const [name, binding] of exports) {
      const value = typeof binding === "string" ? read(root, binding) : binding;
      exposed.set(name, exposed.has(name) ? null : (value ?? null));
    }
    const candidates = [];
    for (const { env, parts, line, kind, column = 0 } of sites) {
      const binding = read(env, parts[0]);
      if (!binding || (binding.common && owner(env, "require"))) continue;
      const rest = parts.slice(1);
      if (!binding.spec && rest.length) continue;
      if (binding.prefix) {
        if (!binding.prefix.every((part, i) => rest[i] === part)) continue;
        rest.splice(0, binding.prefix.length);
      }
      if (rest.length > 1) continue;
      let target = binding;
      if (rest.length) {
        if (
          binding.name === "*" ||
          (binding.common && binding.name === "default")
        )
          target = { ...binding, name: rest[0] };
        else if (binding.python)
          target = { ...binding, name: rest[0], submodule: binding.name };
        else continue;
      }
      if (target.name === "*") continue;
      candidates.push({
        scope: env.label,
        name: parts.join("."),
        kind,
        line,
        column,
        binding: target,
      });
    }
    node.bindings = { exposed, stars, candidates };
  }
  function identifiers(pattern) {
    const result = [],
      stack = [pattern];
    while (stack.length) {
      const v = stack.pop();
      if (!v) continue;
      if (v.type === "Identifier") result.push(v.name);
      else if (v.type === "AssignmentPattern") stack.push(v.left);
      else if (v.type === "RestElement") stack.push(v.argument);
      else if (v.type === "TSParameterProperty") stack.push(v.parameter);
      else if (v.type === "ArrayPattern")
        for (const child of v.elements) stack.push(child);
      else if (v.type === "ObjectPattern")
        for (const child of v.properties)
          stack.push(child.value || child.argument);
    }
    return result;
  }
  function chain(n) {
    const parts = [];
    while (
      n &&
      [
        "MemberExpression",
        "JSXMemberExpression",
        "OptionalMemberExpression",
      ].includes(n.type) &&
      !n.computed &&
      parts.length < 10
    ) {
      if (!["Identifier", "JSXIdentifier"].includes(n.property.type)) return [];
      parts.unshift(n.property.name);
      n = n.object;
    }
    if (n?.type === "Identifier" || n?.type === "JSXIdentifier")
      return [n.name, ...parts];
    return [];
  }
  function javascript(node, program) {
    const root = scope(),
      sites = [],
      exports = [],
      stars = [],
      writes = [],
      common = [];
    const frames = [[program, root, null]];
    const callable = (n) =>
      [
        "ArrowFunctionExpression",
        "FunctionExpression",
        "FunctionDeclaration",
        "ClassDeclaration",
        "ClassExpression",
      ].includes(n?.type);
    const value = (n) => n?.name ?? n?.value;
    const required = (n) =>
      n?.type === "CallExpression" &&
      n.callee.name === "require" &&
      n.arguments[0]?.type === "StringLiteral"
        ? n.arguments[0].value
        : null;
    const functions = new Set([
      "ArrowFunctionExpression",
      "FunctionExpression",
      "FunctionDeclaration",
      "ObjectMethod",
      "ClassMethod",
      "ClassPrivateMethod",
    ]);
    const blocks = new Set([
      "BlockStatement",
      "ForStatement",
      "ForOfStatement",
      "ForInStatement",
      "SwitchStatement",
      "CatchClause",
      "StaticBlock",
      "ClassBody",
    ]);
    while (frames.length) {
      let [n, env, parent] = frames.pop();
      const line = n.loc?.start.line || 1,
        type = n.type;
      if (type === "ImportDeclaration" && n.importKind !== "type") {
        for (const s of n.specifiers) {
          if (s.importKind === "type") continue;
          const name =
            s.type === "ImportDefaultSpecifier"
              ? "default"
              : s.type === "ImportNamespaceSpecifier"
                ? "*"
                : value(s.imported);
          define(env, s.local.name, remote(n.source.value, name, line));
        }
      } else if (type === "ExportDefaultDeclaration") {
        const d = n.declaration;
        if (d.type === "Identifier" || d.id?.name)
          exports.push(["default", d.id?.name || d.name]);
        else if (callable(d)) {
          const pos = d.loc.start.line;
          exports.push(["default", local("default", pos)]);
          node.symbols.push({
            name: "default",
            line: pos,
            kind: d.type.startsWith("Class") ? "class" : "function",
          });
        } else exports.push(["default", null]);
      } else if (type === "ExportNamedDeclaration" && n.exportKind !== "type") {
        const d = n.declaration;
        if (d?.id?.name) exports.push([d.id.name, d.id.name]);
        for (const dec of d?.declarations || [])
          for (const id of identifiers(dec.id)) exports.push([id, id]);
        for (const s of n.specifiers) {
          if (s.exportKind === "type" || s.type !== "ExportSpecifier") continue;
          const name = value(s.local);
          exports.push([
            value(s.exported),
            n.source ? remote(n.source.value, name, line) : name,
          ]);
        }
      } else if (type === "ExportAllDeclaration" && n.exportKind !== "type") {
        stars.push(remote(n.source.value, "*", line));
      } else if (type === "VariableDeclarator") {
        let dest = env;
        if (parent?.kind === "var") while (!dest.fn) dest = dest.outer;
        const spec = required(n.init);
        if (spec && n.id.type === "ObjectPattern") {
          for (const prop of n.id.properties) {
            if (!prop.computed && prop.value?.type === "Identifier")
              define(
                dest,
                prop.value.name,
                remote(spec, value(prop.key), n.init.loc.start.line, {
                  common: true,
                }),
              );
            else
              for (const id of identifiers(prop.value || prop.argument))
                define(dest, id);
          }
        } else {
          for (const name of identifiers(n.id)) {
            const binding =
              n.id.type !== "Identifier"
                ? null
                : callable(n.init)
                  ? local(name, line)
                  : spec
                    ? remote(spec, "default", n.init.loc.start.line, {
                        common: true,
                      })
                    : null;
            define(dest, name, binding);
          }
        }
      } else if (
        type === "AssignmentExpression" ||
        type === "UpdateExpression"
      ) {
        for (const name of identifiers(n.left || n.argument))
          writes.push({ env, name });
        const path = chain(n.left).join(".");
        if (
          n.operator === "=" &&
          env === root &&
          /^(?:module\.exports(?:\.\w+)?|exports\.\w+)$/.test(path)
        ) {
          const key =
            path === "module.exports" ? "default" : path.split(".").at(-1);
          const add = (name, d) => {
            if (d?.type === "Identifier") common.push([name, d.name]);
            else if (callable(d) || d?.type === "ObjectMethod") {
              const def = local(name, d.loc.start.line);
              if (d.type !== "ObjectMethod")
                node.symbols.push({ ...def, kind: "function" });
              common.push([name, def]);
            }
          };
          if (key === "default" && n.right.type === "ObjectExpression") {
            for (const prop of n.right.properties)
              if (!prop.computed && prop.key)
                add(value(prop.key), prop.value || prop);
          } else add(key, n.right);
        }
      } else if (
        [
          "CallExpression",
          "OptionalCallExpression",
          "NewExpression",
          "JSXOpeningElement",
        ].includes(type)
      ) {
        const parts = chain(n.callee || n.name);
        const kind =
          type === "JSXOpeningElement"
            ? "jsx"
            : type === "NewExpression"
              ? "new"
              : "call";
        if (
          parts.length &&
          !(kind === "jsx" && parts.length === 1 && /^[a-z]/.test(parts[0]))
        )
          sites.push({ env, parts, line, kind, column: n.loc.start.column });
      }
      if (type === "FunctionDeclaration" || type === "ClassDeclaration") {
        const name = n.id?.name;
        define(env, name, local(name, line));
      }
      if (functions.has(type)) {
        const label =
          n.id?.name ||
          n.key?.name ||
          parent?.id?.name ||
          (parent?.type === "ExportDefaultDeclaration" ? "default" : "");
        env = scope(env, label, true);
        if (type === "FunctionExpression" && n.id) define(env, n.id.name);
        for (const p of n.params)
          for (const id of identifiers(p)) define(env, id);
      } else if (blocks.has(type)) {
        env = scope(env);
        if (type === "CatchClause")
          for (const id of identifiers(n.param)) define(env, id);
      }
      for (const [key, v] of Object.entries(n)) {
        if (
          [
            "loc",
            "extra",
            "errors",
            "comments",
            "tokens",
            "leadingComments",
            "innerComments",
            "trailingComments",
          ].includes(key)
        )
          continue;
        if (Array.isArray(v)) {
          for (const child of v) if (child?.type) frames.push([child, env, n]);
        } else if (v?.type) frames.push([v, env, n]);
      }
    }
    if (!root.values.has("module") && !root.values.has("exports"))
      for (const item of common) exports.push(item);
    if (root.values.has("require")) {
      for (const [name, b] of root.values)
        if (b?.common) root.values.set(name, null);
    }
    finish(node, root, sites, exports, stars, writes);
  }
  function python(node, tree, source, at) {
    const root = scope(),
      stack = [root],
      sites = [];
    const childScopes = new Set([
      "ClassDefinition",
      "FunctionDefinition",
      "LambdaExpression",
      "ArrayComprehensionExpression",
      "SetComprehensionExpression",
      "DictionaryComprehensionExpression",
      "ComprehensionExpression",
    ]);
    const text = (n) => source.slice(n.from, n.to);
    function shadow(env, v) {
      if (v.name === "VariableName") define(env, text(v));
      if (
        [
          "TupleExpression",
          "ArrayExpression",
          "ParenthesizedExpression",
        ].includes(v.name)
      ) {
        for (let item = v.firstChild; item; item = item.nextSibling)
          shadow(env, item);
      }
    }
    tree.iterate({
      enter(cursor) {
        const n = cursor.node,
          line = at(n.from),
          type = n.name;
        let env = stack.at(-1);
        if (childScopes.has(type)) {
          const id = type.endsWith("Definition")
            ? n.getChild("VariableName")
            : null;
          const name = id ? text(id) : "";
          if (name) define(env, name, local(name, line));
          if (env.classBody && type !== "ClassDefinition") env = env.outer;
          env = scope(env, name, true);
          env.classBody = type === "ClassDefinition";
          stack.push(env);
          let expect = true;
          for (
            let v = n.getChild("ParamList")?.firstChild;
            v;
            v = v.nextSibling
          ) {
            if (v.name === ",") expect = true;
            else if (expect && v.name === "VariableName") {
              define(env, text(v));
              expect = false;
            }
          }
          if (type.includes("Comprehension")) {
            let target = false;
            for (let v = n.firstChild; v; v = v.nextSibling) {
              if (v.name === "for") target = true;
              else if (v.name === "in") target = false;
              else if (target) shadow(env, v);
            }
          }
        }
        if (type === "ImportStatement") {
          const raw = text(n)
            .replace(/#[^\n]*/g, "")
            .replace(/[\\()\n]/g, " ")
            .trim();
          const from = raw.match(/^from\s+([.\w]+)\s+import\s+(.+)$/u);
          const names = (from ? from[2] : raw.replace(/^import\s+/, "")).split(
            ",",
          );
          for (const part of names) {
            const [name, alias] = part.trim().split(/\s+as\s+/);
            if (!name || name === "*") continue;
            const spec = from ? from[1] : name,
              parts = name.split(".");
            define(
              env,
              alias || (from ? name : parts[0]),
              remote(spec, from ? name : "*", line, {
                prefix: from || alias ? null : parts.slice(1),
                python: true,
              }),
            );
          }
        } else if (type === "CallExpression") {
          const callee = n.firstChild;
          if (
            !callee ||
            !["VariableName", "MemberExpression"].includes(callee.name) ||
            callee.to - callee.from > 512
          )
            return;
          const value = text(callee).replace(/\s+/g, "");
          if (
            !/^[\p{L}_][\p{L}\p{M}\p{N}_]*(\.[\p{L}_][\p{L}\p{M}\p{N}_]*)*$/u.test(
              value,
            )
          )
            return;
          sites.push({ env, parts: value.split("."), line, kind: "call" });
        } else if (
          [
            "AssignStatement",
            "UpdateStatement",
            "NamedExpression",
            "ForStatement",
            "DeleteStatement",
          ].includes(type)
        ) {
          for (let v = n.firstChild; v; v = v.nextSibling) {
            if (["AssignOp", "UpdateOp", "in"].includes(v.name)) break;
            shadow(env, v);
          }
        } else if (type === "WithStatement" || type === "TryStatement") {
          for (let v = n.firstChild; v; v = v.nextSibling)
            if (v.name === "as" && v.nextSibling) shadow(env, v.nextSibling);
        }
      },
      leave(n) {
        if (childScopes.has(n.name)) stack.pop();
      },
    });
    finish(node, root, sites, [...root.values], [], []);
  }
  // Resolve imports against the exact file edges already selected by the resolver.
  // Never search all files for an identically spelled definition.
  function link(nodes) {
    const indices = nodes.map((node) => {
      const refs = new Map();
      for (const ref of node.refs)
        if (ref.targets.length)
          refs.set(ref.line + "\0" + ref.spec, ref.targets);
      node.calls = [];
      node.callers = [];
      return refs;
    });
    let count = 0,
      limited = false,
      steps = 0;
    function follow(id, b, seen, depth = 0) {
      if (!b || depth > 18 || nodes[id].warning) return null;
      if (++steps > 1600000) {
        limited = true;
        return null;
      }
      if (!b.spec)
        return { target: id, definition: b.name, at: b.line, via: [] };
      const targets = indices[id].get(b.line + "\0" + b.spec) || [];
      if (!targets.length) return null;
      let matches = targets;
      if (b.python) {
        const leaf = b.submodule || b.spec.split(".").at(-1);
        matches = targets.filter((k) => {
          const file = nodes[k].path,
            basename = file.split("/").at(-1);
          const stem = basename.replace(/\.pyi?$/, "");
          if (!leaf) return stem === "__init__";
          return stem === "__init__"
            ? file.split("/").at(-2) === leaf
            : stem === leaf;
        });
      }
      if (matches.length !== 1) return null;
      const target = matches[0],
        dest = nodes[target].bindings;
      if (!dest || nodes[target].warning) return null;
      const key = target + "\0" + b.name;
      if (seen.has(key)) return null;
      seen.add(key);
      let answer = null;
      if (dest.exposed.has(b.name)) {
        answer = follow(target, dest.exposed.get(b.name), seen, depth + 1);
      } else if (b.name !== "default" && dest.stars.length === 1) {
        answer = follow(
          target,
          { ...dest.stars[0], name: b.name },
          seen,
          depth + 1,
        );
      }
      if (answer) answer.via.unshift({ file: id, line: b.line });
      return answer;
    }
    for (const node of nodes) {
      if (node.warning || !node.bindings) continue;
      for (const { binding, ...site } of node.bindings.candidates) {
        if (count >= 150000 || steps > 1600000) {
          limited = true;
          break;
        }
        const match = follow(node.id, binding, new Set());
        if (!match) continue;
        node.calls.push({ ...site, ...match });
        count++;
      }
      node.calls.sort((a, b) => a.line - b.line || a.column - b.column);
      node.calls.forEach((c, index) =>
        nodes[c.target].callers.push({ from: node.id, index }),
      );
    }
    for (const node of nodes) delete node.bindings;
    return { count, limited };
  }
  return { javascript, python, link };
})();
if (typeof module !== "undefined") module.exports = Bindings;
