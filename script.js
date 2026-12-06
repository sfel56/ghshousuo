/* GitHub 仓库搜索器 - ES5 兼容版本
   兼容低级浏览器内核（Via / X Browser 等旧版 Android WebView）：
   - 不使用 async/await、箭头函数、模板字符串、Map/Set
   - fetch 不存在时自动降级 XMLHttpRequest
   - URLSearchParams 不存在时降级手写 querystring
   - 提供 Element.closest / String.padStart / Object.assign 的兜底实现 */

(function () {
  "use strict";

  var GITHUB_API = "https://api.github.com/search/repositories";
  var PER_PAGE = 30;
  var MAX_PAGE_DISPLAY = 5;

  /* ---------------- 兼容性兜底 ---------------- */

  // Element.closest 兜底（Chromium < 41）
  if (window.Element && !Element.prototype.closest) {
    Element.prototype.closest = function (selector) {
      var el = this;
      while (el && el.nodeType === 1) {
        if (el.matches(selector)) return el;
        el = el.parentElement || el.parentNode;
      }
      return null;
    };
  }

  // Element.matches 兜底
  if (window.Element && !Element.prototype.matches) {
    Element.prototype.matches =
      Element.prototype.webkitMatchesSelector ||
      Element.prototype.msMatchesSelector ||
      function (selector) {
        var list = (this.document || this.ownerDocument).querySelectorAll(selector);
        for (var i = 0; i < list.length; i++) {
          if (list[i] === this) return true;
        }
        return false;
      };
  }

  // String.prototype.padStart 兜底（Chromium < 57）
  if (!String.prototype.padStart) {
    String.prototype.padStart = function (targetLength, padString) {
      var s = String(this);
      padString = padString === undefined ? " " : String(padString);
      while (s.length < targetLength) {
        s = padString.slice(0, targetLength - s.length) + s;
      }
      return s;
    };
  }

  // Object.assign 兜底
  if (typeof Object.assign !== "function") {
    Object.assign = function (target) {
      for (var i = 1; i < arguments.length; i++) {
        var src = arguments[i];
        if (src) {
          for (var key in src) {
            if (Object.prototype.hasOwnProperty.call(src, key)) target[key] = src[key];
          }
        }
      }
      return target;
    };
  }

  // 手写 querystring 生成（替代 URLSearchParams 的使用场景）
  function buildQueryString(params) {
    var parts = [];
    for (var key in params) {
      if (Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined && params[key] !== null) {
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(params[key]));
      }
    }
    return parts.join("&");
  }

  // 从 URL 中读取查询参数（替代 URLSearchParams）
  function getQueryParam(name) {
    var search = window.location.search.replace(/^\?/, "");
    if (!search) return null;
    var pairs = search.split("&");
    for (var i = 0; i < pairs.length; i++) {
      var kv = pairs[i].split("=");
      if (decodeURIComponent(kv[0] || "") === name) {
        return decodeURIComponent((kv[1] || "").replace(/\+/g, " "));
      }
    }
    return null;
  }

  // fetch 兜底：用 XMLHttpRequest 模拟 fetch 的最小接口
  function xhrFetch(url) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.setRequestHeader("Accept", "application/vnd.github+json");
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          headers: {
            get: function (name) {
              return xhr.getResponseHeader(name);
            },
          },
          json: function () {
            return Promise.resolve(JSON.parse(xhr.responseText));
          },
        });
      };
      xhr.onerror = function () {
        reject(new Error("网络请求失败，请检查网络连接"));
      };
      xhr.send();
    });
  }

  var doFetch = typeof window.fetch === "function"
    ? function (url) { return window.fetch(url, { headers: { Accept: "application/vnd.github+json" } }); }
    : xhrFetch;

  /* ---------------- 元素引用 ---------------- */

  var els = {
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

  var state = {
    query: "",
    page: 1,
    total: 0,
    loading: false,
  };

  var LANG_COLORS = {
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

  /* ---------------- 工具函数 ---------------- */

  function buildQuery() {
    var keyword = els.input.value.trim();
    var lang = els.language.value;
    var parts = [];
    if (keyword) parts.push(keyword);
    if (lang) parts.push("language:" + lang);
    return parts.join(" ");
  }

  function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function formatNumber(n) {
    n = Number(n) || 0;
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
    return String(n);
  }

  function timeAgo(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    var diff = Date.now() - date.getTime();
    var day = Math.floor(diff / 86400000);
    if (day < 1) return "今天更新";
    if (day < 30) return day + " 天前更新";
    if (day < 365) return Math.floor(day / 30) + " 个月前更新";
    return Math.floor(day / 365) + " 年前更新";
  }

  function formatRetry(seconds) {
    var n = Number(seconds);
    if (isFinite(n) && n > 0) return Math.ceil(n);
    return "几";
  }

  function formatBytes(bytes) {
    if (!bytes) return "—";
    var units = ["B", "KB", "MB", "GB"];
    var i = 0;
    var n = bytes;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i++;
    }
    return n.toFixed(n >= 10 || i === 0 ? 0 : 1) + " " + units[i];
  }

  function formatReleaseDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  /* ---------------- 状态渲染 ---------------- */

  function setLoading(loading) {
    state.loading = loading;
    els.btn.disabled = loading;
    if (loading) {
      els.btn.className = "search-btn loading";
    } else {
      els.btn.className = "search-btn";
    }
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

  function renderSkeletons() {
    var html = "";
    for (var i = 0; i < 6; i++) {
      html += '<div class="skeleton skeleton-card"></div>';
    }
    els.results.innerHTML = html;
  }

  /* ---------------- 搜索 ---------------- */

  function search(resetPage) {
    if (resetPage) state.page = 1;
    var q = buildQuery();
    if (!q) {
      showError("请输入搜索关键词或选择语言");
      return;
    }

    state.query = q;
    setLoading(true);
    hideStates();

    var params = {
      q: q,
      per_page: PER_PAGE,
      page: state.page,
    };
    if (els.sort.value !== "best-match") {
      params.sort = els.sort.value;
      params.order = els.order.value;
    }

    var url = GITHUB_API + "?" + buildQueryString(params);

    doFetch(url)
      .then(function (res) {
        if (res.status === 403) {
          var retry = res.headers.get("Retry-After") || res.headers.get("X-RateLimit-Reset");
          showError(retry
            ? "请求频率受限，请稍后再试（约 " + formatRetry(retry) + " 秒后恢复）"
            : "GitHub API 请求频率受限，请稍后再试");
          return;
        }
        if (!res.ok) {
          return res.json().then(function (errBody) {
            var detail = errBody && errBody.message ? errBody.message : "";
            showError("请求失败（HTTP " + res.status + "）" + (detail ? "：" + detail : ""));
          }).catch(function () {
            showError("请求失败（HTTP " + res.status + "）");
          });
        }
        return res.json().then(function (data) {
          state.total = data.total_count || 0;
          renderResults(data.items || []);
          renderPagination();
        });
      })
      .catch(function (err) {
        showError("网络错误：" + (err && err.message ? err.message : "未知错误"));
      })
      .then(function () {
        setLoading(false);
      });
  }

  /* ---------------- 结果渲染 ---------------- */

  function renderResults(items) {
    if (items.length === 0) {
      els.results.innerHTML = "";
      els.empty.hidden = false;
      els.count.innerHTML = "未找到与 <strong>" + escapeHtml(state.query) + "</strong> 相关的仓库";
      els.pagination.hidden = true;
      return;
    }

    var shownFrom = (state.page - 1) * PER_PAGE + 1;
    var shownTo = Math.min(state.page * PER_PAGE, state.total);

    els.count.innerHTML =
      "找到约 <strong>" + formatNumber(state.total) + "</strong> 个仓库 · 显示第 " +
      shownFrom + "-" + shownTo + " 个";
    els.empty.hidden = true;

    var html = "";
    for (var i = 0; i < items.length; i++) {
      html += renderCard(items[i]);
    }
    els.results.innerHTML = html;
  }

  function renderCard(repo) {
    var desc = repo.description
      ? escapeHtml(repo.description)
      : "<span class='empty'>暂无描述</span>";

    var topics = "";
    if (repo.topics && repo.topics.length) {
      var topicHtml = "";
      var maxTopics = Math.min(repo.topics.length, 5);
      for (var t = 0; t < maxTopics; t++) {
        topicHtml += '<span class="topic">' + escapeHtml(repo.topics[t]) + "</span>";
      }
      topics = '<div class="card-topics">' + topicHtml + "</div>";
    }

    var langColor = LANG_COLORS[repo.language] || "#8b949e";
    var lang = repo.language
      ? '<span class="stat"><span class="lang-dot" style="background:' + langColor + '"></span><span class="lang-name">' + escapeHtml(repo.language) + "</span></span>"
      : "";

    var license = repo.license && repo.license.spdx_id
      ? '<span class="stat">' + escapeHtml(repo.license.spdx_id) + "</span>"
      : "";

    var owner = repo.owner || {};
    var avatarFallback =
      " onerror=\"this.style.visibility='hidden'\"";

    return (
      '<article class="card" data-owner="' + escapeHtml(owner.login || "") + '" data-repo="' + escapeHtml(repo.name || "") + '">' +
        '<div class="card-header">' +
          '<img class="card-avatar" src="' + (owner.avatar_url || "") + '" alt="" loading="lazy"' + avatarFallback + " />" +
          '<div class="card-titles">' +
            '<h3 class="card-title"><a href="' + repo.html_url + '" target="_blank" rel="noopener">' + escapeHtml(repo.name) + "</a></h3>" +
            '<div class="card-owner">由 <a href="' + owner.html_url + '" target="_blank" rel="noopener">' + escapeHtml(owner.login || "") + "</a> 维护</div>" +
          "</div>" +
        "</div>" +
        '<p class="card-desc">' + desc + "</p>" +
        topics +
        '<div class="card-footer">' +
          '<span class="stat">' +
            '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M8 .25a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L8 12.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L.818 6.374a.75.75 0 01.416-1.28l4.21-.611L7.327.668A.75.75 0 018 .25z"/></svg>' +
            '<span class="star-count">' + formatNumber(repo.stargazers_count) + "</span>" +
          "</span>" +
          '<span class="stat">' +
            '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75v-.878a2.25 2.25 0 111.5 0v.878a2.25 2.25 0 01-2.25 2.25h-4.5a2.25 2.25 0 01-2.25-2.25v-.878a2.25 2.25 0 111.5 0zM5 3.25a.75.75 0 10-1.5 0 .75.75 0 001.5 0zm6.75.75a.75.75 0 100-1.5.75.75 0 000 1.5z"/></svg>' +
            formatNumber(repo.forks_count) +
          "</span>" +
          lang +
          license +
          '<span class="updated">' + timeAgo(repo.updated_at) + "</span>" +
        "</div>" +
        '<button class="releases-btn" data-action="toggle-releases" aria-expanded="false">' +
          '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M2.5 7.775V2.75a.25.25 0 01.25-.25h5.025a.25.25 0 01.177.073l6.25 6.25a.25.25 0 010 .354l-5.025 5.025a.25.25 0 01-.354 0l-6.25-6.25a.25.25 0 01-.073-.177zm-1-.574C1.3 7.29 1 7.74 1 8.25v5.025c0 .414.336.75.75.75h5.025a.25.25 0 00.177-.073l.5-.5a.75.75 0 00-1.06-1.06l-.293.293H2.5V8.39l.293-.293a.75.75 0 00-1.06-1.06l-.233.233z M5 3.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z"/></svg>' +
          '<span class="releases-btn-text">发布版本</span>' +
          '<svg class="releases-btn-chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M12.78 5.22a.75.75 0 00-1.06 0L8 8.94 4.28 5.22a.75.75 0 00-1.06 1.06l4.25 4.25a.75.75 0 001.06 0l4.25-4.25a.75.75 0 000-1.06z"/></svg>' +
        "</button>" +
        '<div class="release-panel" hidden></div>' +
      "</article>"
    );
  }

  function renderPagination() {
    var totalPages = Math.min(Math.ceil(state.total / PER_PAGE), MAX_PAGE_DISPLAY);
    if (totalPages <= 1) {
      els.pagination.hidden = true;
      return;
    }

    els.pagination.hidden = false;
    els.pagination.innerHTML =
      '<button class="page-btn" id="prev-btn"' + (state.page <= 1 ? " disabled" : "") + ">上一页</button>" +
      '<span class="page-info">' + state.page + " / " + totalPages + "</span>" +
      '<button class="page-btn" id="next-btn"' + (state.page >= totalPages ? " disabled" : "") + ">下一页</button>";

    function scrollToTop() {
      if ("scrollBehavior" in document.documentElement.style) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        window.scrollTo(0, 0);
      }
    }

    document.getElementById("prev-btn").addEventListener("click", function () {
      if (state.page > 1) {
        state.page--;
        search(false);
        scrollToTop();
      }
    });
    document.getElementById("next-btn").addEventListener("click", function () {
      if (state.page < totalPages) {
        state.page++;
        search(false);
        scrollToTop();
      }
    });
  }

  /* ---------------- Releases 功能 ---------------- */

  var releasesCache = {};
  var toastTimer = null;

  function cacheGet(key) { return Object.prototype.hasOwnProperty.call(releasesCache, key) ? releasesCache[key] : undefined; }
  function cacheSet(key, value) { releasesCache[key] = value; }

  function fetchReleases(owner, repo) {
    var url = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo) + "/releases?per_page=6";
    return doFetch(url).then(function (res) {
      if (res.status === 404) return { releases: [], error: "该仓库暂无发布版本" };
      if (res.status === 403) return { releases: [], error: "请求频率受限，请稍后再试" };
      if (res.status === 451) return { releases: [], error: "该仓库因法律原因不可访问" };
      if (!res.ok) return { releases: [], error: "加载失败（HTTP " + res.status + "）" };
      return res.json().then(function (data) {
        return { releases: data, error: null };
      });
    });
  }

  function renderReleaseLoading(panel) {
    var item =
      '<div class="release-skeleton">' +
        '<div class="skeleton release-skel-title"></div>' +
        '<div class="skeleton release-skel-asset"></div>' +
        '<div class="skeleton release-skel-asset"></div>' +
      "</div>";
    panel.innerHTML = '<div class="release-inner">' + item + item + "</div>";
  }

  function renderAssetRow(name, meta, url, isDownloadable) {
    return (
      '<div class="asset-row">' +
        '<div class="asset-info">' +
          '<span class="asset-name">' + escapeHtml(name) + "</span>" +
          '<span class="asset-meta">' + escapeHtml(meta) + "</span>" +
        "</div>" +
        '<div class="asset-actions">' +
          '<a class="asset-btn download-btn" href="' + url + '" target="_blank" rel="noopener">' +
            '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M7.47 10.78a.75.75 0 001.06 0l3-3a.75.75 0 00-1.06-1.06L8.75 8.44V1.75a.75.75 0 00-1.5 0v6.69L5.03 6.72a.75.75 0 00-1.06 1.06l3.5 1z M3 12.75a.75.75 0 000 1.5h10a.75.75 0 000-1.5H3z"/></svg>' +
            "下载</a>" +
          '<button class="asset-btn copy-btn" data-action="copy-link" data-url="' + url + '">复制</button>' +
        "</div>" +
      "</div>"
    );
  }

  function renderReleases(panel, releases, error) {
    if (error) {
      panel.innerHTML = '<div class="release-inner"><div class="release-empty">' + escapeHtml(error) + "</div></div>";
      return;
    }

    if (!releases || releases.length === 0) {
      panel.innerHTML = '<div class="release-inner"><div class="release-empty">该仓库暂无发布版本</div></div>';
      return;
    }

    var html = "";
    for (var i = 0; i < releases.length; i++) {
      var release = releases[i];
      var isLatest = i === 0 && !release.prerelease;
      var name = release.name || release.tag_name || "";
      var date = formatReleaseDate(release.published_at);
      var assets = release.assets || [];

      var assetsHtml = "";
      if (assets.length === 0) {
        assetsHtml = renderAssetRow("Source code (zip)", "源码压缩包", release.zipball_url);
      } else {
        for (var a = 0; a < assets.length; a++) {
          var asset = assets[a];
          var meta = formatBytes(asset.size) + " · " + (asset.download_count ? formatNumber(asset.download_count) : "0") + " 次下载";
          assetsHtml += renderAssetRow(asset.name, meta, asset.browser_download_url);
        }
      }

      html +=
        '<div class="release-item' + (release.prerelease ? " is-prerelease" : "") + '">' +
          '<div class="release-head">' +
            '<div class="release-head-left">' +
              (isLatest ? '<span class="release-badge latest">Latest</span>' : "") +
              (release.prerelease ? '<span class="release-badge pre">Pre-release</span>' : "") +
              '<a class="release-tag" href="' + release.html_url + '" target="_blank" rel="noopener">' + escapeHtml(name) + "</a>" +
            "</div>" +
            '<span class="release-date">' + date + "</span>" +
          "</div>" +
          '<div class="release-assets">' + assetsHtml + "</div>" +
        "</div>";
    }

    panel.innerHTML = '<div class="release-inner">' + html + "</div>";
  }

  function toggleReleases(card) {
    var btn = card.querySelector('[data-action="toggle-releases"]');
    var panel = card.querySelector(".release-panel");
    var owner = card.getAttribute("data-owner");
    var repo = card.getAttribute("data-repo");
    var key = owner + "/" + repo;

    var isOpen = !panel.hidden;
    if (isOpen) {
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.className = "releases-btn";
      return;
    }

    panel.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    btn.className = "releases-btn is-open";

    var cached = cacheGet(key);
    if (cached) {
      renderReleases(panel, cached.releases, cached.error);
      return;
    }

    renderReleaseLoading(panel);
    fetchReleases(owner, repo).then(function (result) {
      cacheSet(key, result);
      renderReleases(panel, result.releases, result.error);
    });
  }

  /* ---------------- 剪贴板 / Toast ---------------- */

  function copyToClipboard(text) {
    // 优先使用兼容性最好的 execCommand 方案，Clipboard API 作为增强
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {}
    document.body.removeChild(ta);
    if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(text); } catch (_) {}
    }
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.className = "toast show";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.className = "toast";
    }, 2000);
  }

  function handleCopy(btn) {
    var url = btn.getAttribute("data-url");
    if (!url) return;
    var original = btn.textContent;
    btn.className = "asset-btn copy-btn copied";
    btn.textContent = "已复制";
    copyToClipboard(url);
    showToast("下载链接已复制到剪贴板");
    setTimeout(function () {
      btn.className = "asset-btn copy-btn";
      btn.textContent = original;
    }, 1400);
  }

  /* ---------------- 事件绑定 ---------------- */

  els.form.addEventListener("submit", function (e) {
    e.preventDefault();
    renderSkeletons();
    search(true);
  });

  els.language.addEventListener("change", function () {
    if (state.query || els.input.value.trim()) {
      renderSkeletons();
      search(true);
    }
  });

  els.sort.addEventListener("change", function () {
    if (state.query) {
      renderSkeletons();
      search(true);
    }
  });

  els.order.addEventListener("change", function () {
    if (state.query && els.sort.value !== "best-match") {
      renderSkeletons();
      search(true);
    }
  });

  // 事件委托：Promise 在部分老内核需要存在的检查
  els.results.addEventListener("click", function (e) {
    var toggleBtn = e.target && e.target.closest ? e.target.closest('[data-action="toggle-releases"]') : null;
    if (toggleBtn) {
      var card = toggleBtn.closest(".card");
      if (card) toggleReleases(card);
      return;
    }
    var copyBtn = e.target && e.target.closest ? e.target.closest('[data-action="copy-link"]') : null;
    if (copyBtn) {
      if (e.preventDefault) e.preventDefault();
      handleCopy(copyBtn);
    }
  });

  /* ---------------- 初始化 ---------------- */

  var q = getQueryParam("q");
  if (q) {
    els.input.value = q;
    renderSkeletons();
    search(true);
  }

  showEmpty();
})();
