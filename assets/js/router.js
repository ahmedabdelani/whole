let rootEl = null;
let resolveFn = null;
let renderSeq = 0;

export function currentPath() {
  const p = window.location.pathname || "/";
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
}

export function matchRoute(table, path) {
  const clean = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path || "/";
  const parts = clean.split("/").filter(Boolean);
  for (const route of table) {
    const rParts = route.path.split("/").filter(Boolean);
    if (rParts.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < rParts.length; i++) {
      if (rParts[i].startsWith(":")) {
        params[rParts[i].slice(1)] = decodeURIComponent(parts[i]);
      } else if (rParts[i] !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { route, params };
  }
  return null;
}

export function navigate(path, { replace = false } = {}) {
  const target = path || "/";
  if (replace) {
    window.history.replaceState({}, "", target);
  } else if (window.location.pathname + window.location.search !== target) {
    window.history.pushState({}, "", target);
  }
  return render();
}

export async function render() {
  if (!rootEl || !resolveFn) return;
  const seq = ++renderSeq;
  const path = currentPath();
  const node = await resolveFn(path);
  if (seq !== renderSeq || !node) return;
  rootEl.replaceChildren(node);
  if (!window.location.hash) window.scrollTo(0, 0);
}

export function startRouter({ root, resolve }) {
  rootEl = root;
  resolveFn = resolve;

  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!a || a.target === "_blank" || a.hasAttribute("download") || a.dataset.external === "true") return;
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return;
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  });

  window.addEventListener("popstate", () => {
    render();
  });

  return render();
}
