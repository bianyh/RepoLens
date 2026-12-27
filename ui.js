// Small browser utilities shared by the static views. No network or storage.
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const zh =
  params.get("lang") === "zh" ||
  (!params.has("lang") && navigator.language.startsWith("zh"));
const t = (english, chinese) => (zh ? chinese : english);
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const fmt = (value) => Number(value).toLocaleString("en-US");
const compact = (value) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const icons = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  git: "M9 21v-3c0-.9.4-1.6 1-2-3.2-.4-6-1.7-6-6 0-1.4.4-2.5 1.3-3.5C5 5.6 5 4.5 5.3 3 7 3 8.4 4 9 4.5a14 14 0 0 1 6 0C16 3.7 17 3 18.7 3c.4 1.6.4 2.5 0 3.5A5 5 0 0 1 20 10c0 4.3-2.8 5.6-6 6 .6.4 1 1.1 1 2v3M9 19c-4 1-4-2-6-3",
  out: "M6 18 18 6M7 6h11v11",
  help: "M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2c-1.5 1-2 1.3-2 2.8m0 3v.2",
  x: "M6 6l12 12M18 6 6 18",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  upload: "M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5",
  folder: "M2 6V4h7l3 3h10v13H2z M2 10h20",
  play: "M6 3l14 9-14 9z",
  pause: "M8 4v16M16 4v16",
  back: "M19 5 9 12l10 7zM5 5v14",
  next: "M5 5l10 7-10 7zM19 5v14",
  reset: "M3 12a9 9 0 1 1 3 7M3 4v8h7",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  left: "M14 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  arrow: "M3 12h17m-7-7 7 7-7 7",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  file: "M5 3h10l4 5v13H5zM14 3v6h5M9 13h6m-6 4h4",
  link: "M9 15l6-6M10 6l2-2a5.6 5.6 0 0 1 8 8l-2 2M14 18l-2 2a5.6 5.6 0 0 1-8-8l2-2",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  camera: "M3 7h5l2-3h4l2 3h5v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  eye: "M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  terminal: "M4 5l7 7-7 7m9 0h7",
  clock: "M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M12 6v6l4 2",
  sliders: "M3 7h6m4 0h8M3 17h11m4 0h3M9 4v6h4V4zM14 14v6h4v-6z",
  pin: "M6 3h12l-2 8 4 4H4l4-4zM12 15v6",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3",
  bookmark: "M5 3h14v18l-7-5-7 5z",
  check: "M4 13l5 5L20 6",
  edit: "m5 15 11-11 4 4-11 11-6 2zM14 6l4 4",
  branch:
    "M7 3v12a4 4 0 0 0 8 0v-2M7 10q11 0 11-5M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  film: "M3 4h18v16H3zM7 4v16M17 4v16M3 10h4m10 0h4M3 15h4m10 0h4",
};
function icon(name, size = 17) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[name] +
    '"/></svg>'
  );
}
function translate(root = document) {
  root
    .querySelectorAll("[data-icon]")
    .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
  if (zh) {
    root
      .querySelectorAll("[data-zh]")
      .forEach((el) => (el.textContent = el.dataset.zh));
    root
      .querySelectorAll("[data-ph]")
      .forEach((el) => (el.placeholder = el.dataset.ph));
  }
}
document.documentElement.lang = t("en", "zh-CN");
translate();
$("lang").textContent = t("中文", "EN");
$("lang").onclick = () => {
  if (
    !confirm(
      t(
        "Changing language reloads the page and resets the current view. Continue?",
        "切换语言会刷新页面并重置当前视图。继续吗？",
      ),
    )
  )
    return;
  const url = new URL(location.href);
  url.searchParams.set("lang", t("zh", "en"));
  location.href = url.href;
};
if (zh) document.querySelector(".gallery").href += "?lang=zh";
function guide(...items) {
  $("guide-content").innerHTML = items
    .map(
      ([heading, desc]) =>
        "<h3>" + esc(heading) + "</h3><p>" + esc(desc) + "</p>",
    )
    .join("");
}
$("help").onclick = () => $("guide").showModal();
document.addEventListener("click", (e) => {
  const close = e.target.closest("[data-close]");
  if (close) close.closest("dialog").close();
});
function typing(e) {
  return (
    e.target.matches("input,textarea,select,[contenteditable=true]") ||
    !!document.querySelector("dialog[open]") ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey
  );
}
document.addEventListener("keydown", (e) => {
  if (!typing(e) && e.key === "?") $("guide").showModal();
});
function say(message) {
  $("notice").textContent = message;
}
let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  const el = $("toast");
  el.textContent = message;
  el.hidden = false;
  toastTimer = setTimeout(() => (el.hidden = true), 4600);
}
function save(blob, name) {
  if (!blob) throw Error(t("Export failed.", "导出失败。"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function copyText(str) {
  try {
    await navigator.clipboard.writeText(str);
    toast(t("Copied to clipboard", "已复制到剪贴板"));
  } catch {
    prompt(t("Copy this text", "复制以下内容"), str);
  }
}
function fileDrop(label, select) {
  document.body.dataset.drop = label;
  window.addEventListener("dragover", (e) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      document.body.classList.add("drag");
    }
  });
  window.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) document.body.classList.remove("drag");
  });
  window.addEventListener("drop", (e) => {
    e.preventDefault();
    document.body.classList.remove("drag");
    if (e.dataTransfer.files.length) select([...e.dataTransfer.files]);
  });
}

// Loading in order keeps classic scripts usable over file:// as well as HTTPS.
// Preloads run in parallel. Retry only the file that the browser failed to fetch.
async function startView(files) {
  const status = $("loading");
  const main = $("main");
  main.inert = true;
  for (const src of files) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ok = await new Promise((resolve) => {
        const el = document.createElement("script");
        el.onload = () => resolve(true);
        el.onerror = () => {
          el.remove();
          resolve(false);
        };
        el.src = src + (attempt ? "?retry=" + attempt : "");
        document.body.appendChild(el);
      });
      if (ok) break;
      if (attempt === 2) {
        status.firstElementChild.textContent =
          t("Could not load ", "无法加载 ") + src + " · ";
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  status.hidden = true;
  main.inert = false;
  document.dispatchEvent(new Event("appready"));
}
if (document.currentScript?.dataset.files)
  startView(document.currentScript.dataset.files.split(" "));
