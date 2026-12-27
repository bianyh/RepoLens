// Folder, ZIP and remote sources produce the same path + text input list.
const Importer = (() => {
  function check(count, bytes) {
    if (count > 3000 || bytes > 40_000_000)
      throw Error(
        t(
          "Choose up to 3,000 files totaling 40 MB.",
          "请选择不超过 3,000 个文件，合计 40 MB 以内。",
        ),
      );
  }
  async function folder(files) {
    if (!files.length) throw Error(t("No files selected.", "未选择文件。"));
    const title = files[0].webkitRelativePath.split("/")[0];
    const inputs = [];
    let ignored = 0,
      size = 0;
    for (const file of files) {
      const path = file.webkitRelativePath.split("/").slice(1).join("/");
      if (!Sources.accept(path)) continue;
      if (file.size > 1e6) {
        ignored++;
        continue;
      }
      size += file.size;
      check(inputs.length + 1, size);
      inputs.push({ path, text: await file.text() });
    }
    return { title, inputs, ignored };
  }
  async function zip(file) {
    if (!file || file.size > 40e6)
      throw Error(
        t("Choose one ZIP up to 40 MB.", "请选择一份 40 MB 以内的 ZIP。"),
      );
    let bytes = 0,
      count = 0,
      ignored = 0;
    const entries = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (entry) => {
        const { name, originalSize } = entry;
        if (
          name.startsWith("/") ||
          name.includes("\\") ||
          name.includes("\0") ||
          name.split("/").includes("..") ||
          !Sources.accept(name)
        )
          return false;
        if (originalSize > 1e6) {
          ignored++;
          return false;
        }
        bytes += originalSize;
        check(++count, bytes);
        return true;
      },
    });
    const paths = Object.keys(entries);
    const root = paths[0]?.split("/")[0];
    const strip = root && paths.every((p) => p.startsWith(root + "/"));
    const inputs = paths.map((p) => ({
      path: strip ? p.slice(root.length + 1) : p,
      text: fflate.strFromU8(entries[p]),
    }));
    return { title: strip ? root : file.name, inputs, ignored };
  }
  async function remote(input, signal, progress) {
    const repo = input
      .trim()
      .replace(/^https:\/\/github\.com\//i, "")
      .replace(/\/$/, "")
      .replace(/\.git$/, "");
    if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/\.\.?$/.test(repo))
      throw Error(t("Enter owner/repository.", "请输入 所有者/仓库名。"));
    const tree = await github(
      "repos/" + repo + "/git/trees/HEAD?recursive=1",
      signal,
    );
    const all = tree.tree.filter(
      (f) => f.type === "blob" && f.mode !== "120000" && Sources.accept(f.path),
    );
    const candidates = all
      .filter((f) => f.size <= 1e6)
      .sort((a, b) => priority(b.path) - priority(a.path));
    const take = [];
    let bytes = 0;
    for (const file of candidates) {
      if (take.length >= 120 || bytes + file.size > 12e6) break;
      take.push(file);
      bytes += file.size;
    }
    if (!take.length)
      throw Error(t("No supported files found.", "没有可分析的源码。"));
    if (
      !confirm(
        t(
          `Read ${take.length} of ${all.length} matching files from raw.githubusercontent.com? Use a ZIP for full coverage of larger projects.`,
          `从 raw.githubusercontent.com 读取 ${all.length} 个匹配文件中的 ${take.length} 个？更大的项目建议使用 ZIP。`,
        ),
      )
    )
      throw Error(t("Canceled.", "已取消。"));
    const inputs = [];
    let done = 0,
      next = 0;
    async function lane() {
      while (next < take.length && !signal.aborted) {
        const index = next++,
          file = take[index];
        const url =
          "https://raw.githubusercontent.com/" +
          repo +
          "/HEAD/" +
          file.path.split("/").map(encodeURIComponent).join("/");
        for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
          try {
            const res = await fetch(url, {
              credentials: "omit",
              signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
            });
            if (!res.ok) break;
            const data = await res.arrayBuffer();
            if (data.byteLength <= 1e6)
              inputs[index] = {
                path: file.path,
                text: new TextDecoder().decode(data),
              };
            break;
          } catch {
            /* one retry on a temporary network outage */
          }
        }
        progress(++done, take.length);
      }
    }
    await Promise.all(Array.from({ length: 5 }, () => lane()));
    if (signal.aborted) throw Error(t("Canceled.", "已取消。"));
    const valid = inputs.filter(Boolean);
    if (!valid.length)
      throw Error(
        t(
          "Could not download source files. Try a ZIP.",
          "未能读取源文件，请使用 ZIP。",
        ),
      );
    check(
      valid.length,
      valid.reduce((sum, e) => sum + e.text.length, 0),
    );
    return {
      title: repo,
      inputs: valid,
      ignored: all.length - valid.length,
      truncated: tree.truncated,
    };
  }
  function priority(path) {
    return Sources.config(path)
      ? 4
      : /^(?:src|lib|app)\//.test(path)
        ? 3
        : /^(?:tests?|docs?|examples?)\//.test(path)
          ? 0
          : 1;
  }
  function analyze(files, progress, signal) {
    if (location.protocol === "file:" || !window.Worker)
      return Promise.resolve(Graph.analyze(files, progress));
    return new Promise((resolve, reject) => {
      const w = new Worker("worker.js");
      const stop = () => {
        w.terminate();
        signal.removeEventListener("abort", cancel);
      };
      const cancel = () => {
        stop();
        reject(Error(t("Canceled", "已取消")));
      };
      signal.addEventListener("abort", cancel, { once: true });
      w.onmessage = ({ data }) => {
        if ("index" in data) {
          progress(data.index);
          return;
        }
        stop();
        if (data.error) reject(Error(data.error));
        else resolve(data.graph);
      };
      w.onerror = (e) => {
        e.preventDefault();
        stop();
        try {
          resolve(Graph.analyze(files, progress));
        } catch (error) {
          reject(error);
        }
      };
      w.postMessage(files);
    });
  }
  return { folder, zip, remote, analyze };
})();
