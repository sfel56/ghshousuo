const GITHUB_API = "https://api.github.com/search/repositories";
const PER_PAGE = 30;
const MAX_PAGE_DISPLAY = 5;

const els = {
  form: document.getElementById("search-form"),
  input: document.getElementById("search-input"),
  btn: document.getElementById("search-btn"),
  language: document.getElementById("language-filter"),
  sort: document.getElementById("sort-filter"),
  order: document.getElementById("order-filter"),
  results: document.getElementById("results"),
  count: document.getElementById("result-count"),
  pagination: document.getElementById("pagination"),
  empty: document.getElementById("empty-state"),
  error: document.getElementById("error-state"),
  errorMsg: document.getElementById("error-message"),
  toast: document.getElementById("toast"),
};

const state = {
  query: "",
  page: 1,
  total: 0,
  loading: false,
};

const LANG_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572A5",
  Go: "#00ADD8",
  Rust: "#dea584",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  "C#": "#178600",
  PHP: "#4F5D95",
  Ruby: "#701516",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  Shell: "#89e051",
  HTML: "#e34c26",
  Vue: "#41b883",
  Dart: "#00B4AB",
  CSS: "#563d7c",
  SCSS: "#c6538c",
  VueJS: "#41b883",
};

function buildQuery() {
  const keyword = els.input.value.trim();
  const lang = els.language.value;
  const parts = [];
  if (keyword) parts.push(keyword);
  if (lang) parts.push(`language:${lang}`);
  return parts.join(" ");
}

async function search(resetPage = false) {
  if (resetPage) state.page = 1;
  const q = buildQuery();
  if (!q) {
    showError("请输入搜索关键词或选择语言");
    return;
  }

  state.query = q;
  setLoading(true);
  hideStates();

  const params = new URLSearchParams({
    q,
    sort: els.sort.value,
    order: els.order.value,
    per_page: String(PER_PAGE),
    page: String(state.page),
  });

  if (els.sort.value === "best-match") {
    params.delete("sort");
    params.delete("order");
  }

  const url = `${GITHUB_API}?${params.toString()}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
    });

    if (res.status === 403) {
      const retry = res.headers.get("Retry-After") || res.headers.get("X-RateLimit-Reset");
      const msg = retry
        ? `请求频率受限，请稍后再试（约 ${formatRetry(retry)} 秒后恢复）`
        : "GitHub API 请求频率受限，请稍后再试";
      showError(msg);
      return;
    }

    if (!res.ok) {
      let detail = "";
      try {
        const errBody = await res.json();
        detail = errBody.message || "";
      } catch (_) {}
      showError(`请求失败（HTTP ${res.status}）${detail ? "：" + detail : ""}`);
      return;
    }

    const data = await res.json();
    state.total = data.total_count || 0;
    renderResults(data.items || []);
    renderPagination();
  } catch (err) {
    showError(`网络错误：${err.message}`);
  } finally {
    setLoading(false);
  }
}

function formatRetry(seconds) {
  const n = Number(seconds);
  if (Number.isFinite(n) && n > 0) return Math.ceil(n);
  return "几";
}

function setLoading(loading) {
  state.loading = loading;
  els.btn.disabled = loading;
  els.btn.classList.toggle("loading", loading);
}

function hideStates() {
  els.empty.hidden = true;
  els.error.hidden = true;
}

function showEmpty() {
  els.results.innerHTML = "";
  els.empty.hidden = false;
  els.count.textContent = "";
  els.pagination.hidden = true;
}

function showError(message) {
  els.results.innerHTML = "";
  els.error.hidden = false;
  els.empty.hidden = true;
  els.errorMsg.textContent = message;
  els.count.textContent = "";
  els.pagination.hidden = true;
}

function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function formatNumber(n) {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function timeAgo(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const day = Math.floor(diff / 86400000);
  if (day < 1) return "今天更新";
  if (day < 30) return `${day} 天前更新`;
  if (day < 365) return `${Math.floor(day / 30)} 个月前更新`;
  return `${Math.floor(day / 365)} 年前更新`;
}

function renderResults(items) {
  if (items.length === 0) {
    els.results.innerHTML = "";
    els.empty.hidden = false;
    els.count.innerHTML = `未找到与 <strong>${escapeHtml(state.query)}</strong> 相关的仓库`;
    els.pagination.hidden = true;
    return;
  }

  const shownFrom = (state.page - 1) * PER_PAGE + 1;
  const shownTo = Math.min(state.page * PER_PAGE, state.total);

  els.count.innerHTML = `找到约 <strong>${formatNumber(state.total)}</strong> 个仓库 · 显示第 ${shownFrom}-${shownTo} 个`;
  els.empty.hidden = true;

  els.results.innerHTML = items
    .map((repo) => {
      const desc = repo.description
        ? escapeHtml(repo.description)
        : "<span class='empty'>暂无描述</span>";
      const topics = (repo.topics || [])
        .slice(0, 5)
        .map((t) => `<span class="topic">${escapeHtml(t)}</span>`)
        .join("");
      const langColor = LANG_COLORS[repo.language] || "#8b949e";
      const lang = repo.language
        ? `<span class="stat"><span class="lang-dot" style="background:${langColor}"></span><span class="lang-name">${escapeHtml(repo.language)}</span></span>`
        : "";
      const license = repo.license && repo.license.spdx_id
        ? `<span class="stat">${escapeHtml(repo.license.spdx_id)}</span>`
        : "";

      return `
        <article class="card" data-owner="${escapeHtml(repo.owner.login)}" data-repo="${escapeHtml(repo.name)}">
          <div class="card-header">
            <img class="card-avatar" src="${repo.owner.avatar_url}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" />
            <div class="card-titles">
              <h3 class="card-title"><a href="${repo.html_url}" target="_blank" rel="noopener">${escapeHtml(repo.name)}</a></h3>
              <div class="card-owner">由 <a href="${repo.owner.html_url}" target="_blank" rel="noopener">${escapeHtml(repo.owner.login)}</a> 维护</div>
            </div>
          </div>
          <p class="card-desc">${desc}</p>
          ${topics ? `<div class="card-topics">${topics}</div>` : ""}
          <div class="card-footer">
            <span class="stat">
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M8 .25a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L8 12.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L.818 6.374a.75.75 0 01.416-1.28l4.21-.611L7.327.668A.75.75 0 018 .25z"/></svg>
              <span class="star-count">${formatNumber(repo.stargazers_count)}</span>
            </span>
            <span class="stat">
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75v-.878a2.25 2.25 0 111.5 0v.878a2.25 2.25 0 01-2.25 2.25h-4.5a2.25 2.25 0 01-2.25-2.25v-.878a2.25 2.25 0 111.5 0zM5 3.25a.75.75 0 10-1.5 0 .75.75 0 001.5 0zm6.75.75a.75.75 0 100-1.5.75.75 0 000 1.5z"/></svg>
              ${formatNumber(repo.forks_count)}
            </span>
            ${lang}
            ${license}
            <span class="updated">${timeAgo(repo.updated_at)}</span>
          </div>
          <button class="releases-btn" data-action="toggle-releases" aria-expanded="false">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M2.5 7.775V2.75a.25.25 0 01.25-.25h5.025a.25.25 0 01.177.073l6.25 6.25a.25.25 0 010 .354l-5.025 5.025a.25.25 0 01-.354 0l-6.25-6.25a.25.25 0 01-.073-.177zm-1-.574C1.3 7.29 1 7.74 1 8.25v5.025c0 .414.336.75.75.75h5.025a.25.25 0 00.177-.073l.5-.5a.75.75 0 00-1.06-1.06l-.293.293H2.5V8.39l.293-.293a.75.75 0 00-1.06-1.06l-.233.233z M5 3.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z"/></svg>
            <span class="releases-btn-text">发布版本</span>
            <svg class="releases-btn-chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M12.78 5.22a.75.75 0 00-1.06 0L8 8.94 4.28 5.22a.75.75 0 00-1.06 1.06l4.25 4.25a.75.75 0 001.06 0l4.25-4.25a.75.75 0 000-1.06z"/></svg>
          </button>
          <div class="release-panel" hidden></div>
        </article>
      `;
    })
    .join("");
}

function renderPagination() {
  const totalPages = Math.min(Math.ceil(state.total / PER_PAGE), MAX_PAGE_DISPLAY);
  if (totalPages <= 1) {
    els.pagination.hidden = true;
    return;
  }

  els.pagination.hidden = false;
  els.pagination.innerHTML = `
    <button class="page-btn" id="prev-btn" ${state.page <= 1 ? "disabled" : ""}>上一页</button>
    <span class="page-info">${state.page} / ${totalPages}</span>
    <button class="page-btn" id="next-btn" ${state.page >= totalPages ? "disabled" : ""}>下一页</button>
  `;

  document.getElementById("prev-btn").addEventListener("click", () => {
    if (state.page > 1) {
      state.page--;
      search();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  document.getElementById("next-btn").addEventListener("click", () => {
    if (state.page < totalPages) {
      state.page++;
      search();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
}

function renderSkeletons() {
  els.results.innerHTML = Array.from({ length: 6 })
    .map(() => '<div class="skeleton skeleton-card"></div>')
    .join("");
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  renderSkeletons();
  search(true);
});

els.language.addEventListener("change", () => {
  if (state.query || els.input.value.trim()) {
    renderSkeletons();
    search(true);
  }
});

els.sort.addEventListener("change", () => {
  if (state.query) {
    renderSkeletons();
    search(true);
  }
});

els.order.addEventListener("change", () => {
  if (state.query && els.sort.value !== "best-match") {
    renderSkeletons();
    search(true);
  }
});

const releasesCache = new Map();
let toastTimer = null;

async function fetchReleases(owner, repo) {
  const url = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=6`;
  const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (res.status === 404) return { releases: [], error: "该仓库暂无发布版本" };
  if (res.status === 403) return { releases: [], error: "请求频率受限，请稍后再试" };
  if (res.status === 451) return { releases: [], error: "该仓库因法律原因不可访问" };
  if (!res.ok) return { releases: [], error: `加载失败（HTTP ${res.status}）` };
  const data = await res.json();
  return { releases: data, error: null };
}

function formatBytes(bytes) {
  if (!bytes) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatReleaseDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function renderReleaseLoading(panel) {
  panel.innerHTML = `
    <div class="release-inner">
      ${Array.from({ length: 2 }).map(() => `
        <div class="release-skeleton">
          <div class="skeleton release-skel-title"></div>
          <div class="skeleton release-skel-asset"></div>
          <div class="skeleton release-skel-asset"></div>
        </div>
      `).join("")}
    </div>
  `;
}

function renderReleases(panel, releases, error) {
  if (error) {
    panel.innerHTML = `<div class="release-inner"><div class="release-empty">${escapeHtml(error)}</div></div>`;
    return;
  }

  if (!releases || releases.length === 0) {
    panel.innerHTML = `<div class="release-inner"><div class="release-empty">该仓库暂无发布版本</div></div>`;
    return;
  }

  const html = releases
    .map((release, idx) => {
      const isLatest = idx === 0 && !release.prerelease;
      const tag = escapeHtml(release.tag_name || "");
      const name = escapeHtml(release.name || release.tag_name || "");
      const date = formatReleaseDate(release.published_at);
      const url = release.html_url;
      const assets = release.assets || [];

      const isSourceOnly = assets.length === 0;
      const assetsHtml = isSourceOnly
        ? `<div class="asset-row">
            <div class="asset-info">
              <span class="asset-name">Source code (zip)</span>
              <span class="asset-meta">源码压缩包</span>
            </div>
            <div class="asset-actions">
              <a class="asset-btn download-btn" href="${release.zipball_url}" target="_blank" rel="noopener">
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M7.47 10.78a.75.75 0 001.06 0l3-3a.75.75 0 00-1.06-1.06L8.75 8.44V1.75a.75.75 0 00-1.5 0v6.69L5.03 6.72a.75.75 0 00-1.06 1.06l3.5 1z M3 12.75a.75.75 0 000 1.5h10a.75.75 0 000-1.5H3z"/></svg>
                下载
              </a>
              <button class="asset-btn copy-btn" data-action="copy-link" data-url="${release.zipball_url}">复制</button>
            </div>
          </div>`
        : assets
            .map((asset) => {
              const dl = asset.browser_download_url;
              const size = formatBytes(asset.size);
              const count = asset.download_count ? formatNumber(asset.download_count) : "0";
              return `
                <div class="asset-row">
                  <div class="asset-info">
                    <span class="asset-name">${escapeHtml(asset.name)}</span>
                    <span class="asset-meta">${size} · ${count} 次下载</span>
                  </div>
                  <div class="asset-actions">
                    <a class="asset-btn download-btn" href="${dl}" target="_blank" rel="noopener" download>
                      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M7.47 10.78a.75.75 0 001.06 0l3-3a.75.75 0 00-1.06-1.06L8.75 8.44V1.75a.75.75 0 00-1.5 0v6.69L5.03 6.72a.75.75 0 00-1.06 1.06l3.5 1z M3 12.75a.75.75 0 000 1.5h10a.75.75 0 000-1.5H3z"/></svg>
                      下载
                    </a>
                    <button class="asset-btn copy-btn" data-action="copy-link" data-url="${dl}">复制</button>
                  </div>
                </div>
              `;
            })
            .join("");

      return `
        <div class="release-item ${release.prerelease ? "is-prerelease" : ""}">
          <div class="release-head">
            <div class="release-head-left">
              ${isLatest ? '<span class="release-badge latest">Latest</span>' : ""}
              ${release.prerelease ? '<span class="release-badge pre">Pre-release</span>' : ""}
              <a class="release-tag" href="${url}" target="_blank" rel="noopener">${name}</a>
            </div>
            <span class="release-date">${date}</span>
          </div>
          <div class="release-assets">${assetsHtml}</div>
        </div>
      `;
    })
    .join("");

  panel.innerHTML = `<div class="release-inner">${html}</div>`;
}

async function toggleReleases(card) {
  const btn = card.querySelector('[data-action="toggle-releases"]');
  const panel = card.querySelector(".release-panel");
  const owner = card.dataset.owner;
  const repo = card.dataset.repo;
  const key = `${owner}/${repo}`;

  const isOpen = !panel.hidden;
  if (isOpen) {
    panel.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.classList.remove("is-open");
    return;
  }

  panel.hidden = false;
  btn.setAttribute("aria-expanded", "true");
  btn.classList.add("is-open");

  if (releasesCache.has(key)) {
    const cached = releasesCache.get(key);
    renderReleases(panel, cached.releases, cached.error);
    return;
  }

  renderReleaseLoading(panel);
  const result = await fetchReleases(owner, repo);
  releasesCache.set(key, result);
  renderReleases(panel, result.releases, result.error);
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch (_) {}
    document.body.removeChild(ta);
  }
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2000);
}

async function handleCopy(btn) {
  const url = btn.dataset.url;
  if (!url) return;
  const original = btn.textContent;
  btn.classList.add("copied");
  btn.textContent = "已复制";
  await copyToClipboard(url);
  showToast("下载链接已复制到剪贴板");
  setTimeout(() => {
    btn.classList.remove("copied");
    btn.textContent = original;
  }, 1400);
}

els.results.addEventListener("click", (e) => {
  const toggleBtn = e.target.closest('[data-action="toggle-releases"]');
  if (toggleBtn) {
    const card = toggleBtn.closest(".card");
    if (card) toggleReleases(card);
    return;
  }
  const copyBtn = e.target.closest('[data-action="copy-link"]');
  if (copyBtn) {
    e.preventDefault();
    handleCopy(copyBtn);
  }
});

const params = new URLSearchParams(window.location.search);
const q = params.get("q");
if (q) {
  els.input.value = q;
  renderSkeletons();
  search(true);
}

showEmpty();
