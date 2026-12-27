// Anonymous GitHub imports. Retry transient network failures, never rate limits.
async function github(path, signal) {
  let response;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    if (signal?.aborted) throw new Error("Canceled");
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 15000);
    try {
      response = await fetch("https://api.github.com/" + path, {
        signal: ctrl.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (response.ok) return await response.json();
      if (response.status < 500) break;
    } catch {
      if (signal?.aborted || attempt)
        throw Error(
          t(
            "GitHub is unreachable. Check your connection or import a local file.",
            "无法访问 GitHub，请检查连接或导入本地文件。",
          ),
        );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
  if ([403, 429].includes(response.status)) {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    throw Error(
      t(
        "GitHub access limited. Retry later or import a local file.",
        "GitHub 请求受限。请稍后重试，或导入本地文件。",
      ) +
        (reset ? " (" + new Date(reset * 1000).toLocaleTimeString() + ")" : ""),
    );
  }
  if (response.status === 404)
    throw Error(t("No public result at this address.", "未找到公开数据。"));
  if (response.status === 409)
    throw Error(t("This repository has no commits.", "这个仓库还没有提交。"));
  throw Error(
    t("GitHub request failed", "GitHub 请求失败") + " · " + response.status,
  );
}
