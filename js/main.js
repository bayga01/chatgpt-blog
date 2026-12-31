/* ============================================================
   聚合平台-chatGPT · 交互脚本
   功能：深色模式 / 移动端菜单 / 滚动揭示动画 / 数字计数
        / 文章分类筛选 / 搜索过滤 / 文章详情渲染 / 目录生成
   ============================================================ */
(function () {
  "use strict";

  /* ============================================================
     数据加载层
     优先从 data/posts.json 读取（Decap CMS 后台管理的单一数据源），
     失败时回退到内联 posts-data.js，保证本地双击打开也能预览。
     ============================================================ */
  // 让正文里的外部链接在新标签页打开，避免用户点出去就离开本站；
  // 已有 target 的不重复处理，页内锚点（#xxx）保持原窗口跳转。
  function externalizeLinks(html) {
    if (!html) return html;
    html = html.replace(/<a\s+[^>]*href=["']([^"']*)["'][^>]*>/gi, function (tag, href) {
      if (/^\s*#/.test(href)) return tag;                       // 页内锚点，跳过
      if (/\btarget\s*=/.test(tag)) return tag;                 // 已指定 target，跳过
      return tag.replace(/\s*>$/, ' target="_blank" rel="noopener noreferrer">');
    });
    // 正文图片懒加载：滚动到附近才加载，避免一次性下载全部大图拖慢首屏。
    // 已有 loading 属性的不重复处理。
    html = html.replace(/<img\s+[^>]*>/gi, function (tag) {
      if (/\bloading\s*=/.test(tag)) return tag;
      return tag.replace(/\s*>$/, ' loading="lazy" decoding="async">');
    });
    return html;
  }

  // marked v12（CommonMark）规定：加粗结束符 ** 后面若紧跟"词字符"（中文/字母/数字），
  // 会被判定为无法闭合，导致 **文字**中文 原样显示星号。
  // 这里在闭合 ** 后补一个空格使其合法，保证 **注重隐私保护：**在... 能正常渲染为加粗。
  // 仅作用于 Markdown 正文，老文章的纯 HTML 内容不受影响。
  function normalizeBold(text) {
    if (!text || typeof text !== "string") return text;
    // 1) 加粗+链接：后台编辑器常生成 **[文字](url)**，marked v12 下开闭 ** 都不合法，
    //    会原样显示成星号。转成标准写法 [**文字**](url)，让加粗落在链接文字上。
    text = text.replace(/\*\*\[([^\]\n]*)\]\(([^\)\n]*)\)\*\*/g, function (m, t, u) {
      return "[**" + t + "**](" + u + ")";
    });
    // 2) 加粗内容以中文标点结尾时（如 **提醒：**中文），CommonMark 判定闭合符
    //    不合法会原样显示成星号，这里在闭合 ** 后补一个空格使其合法。
    //    关键：用 [^*] 确保一对 ** 之间不夹带别的星号，绝不跨加粗误匹配；
    //    且只在「内容以标点结尾」时才补——普通加粗如 **服务较多**、 本来就正常，
    //    乱补空格反而会把相邻加粗拆散成星号（曾导致 可选**服务较多** 显示异常）。
    text = text.replace(/(\*\*[^*]{1,80}[：:。！？；、]\*\*)(?=[\u4e00-\u9fffA-Za-z0-9])/g, "$1 ");
    return text;
  }

  function toMap(json) {
    var map = {};
    var list = json && json.posts ? json.posts : (Array.isArray(json) ? json : []);
    list.forEach(function (p) {
      if (!p || !p.slug) return;
      // 正文：新数据为 Markdown，用 marked 渲染；已是 HTML 的直接透传
      // 注意：marked v12 的 window.marked 是对象（方法在 .parse 上），不能再判断 typeof === "function"
      var md = window.marked;
      var mdParse = md && (typeof md.parse === "function" ? md.parse.bind(md) : (typeof md === "function" ? md : null));
      var rendered;
      if (p.content != null && mdParse) {
        try { rendered = mdParse(normalizeBold(p.content)); } catch (e) { rendered = p.content; }
      } else {
        rendered = p.content || "";
      }
      p._html = externalizeLinks(rendered);
      map[p.slug] = p;
    });
    return map;
  }

  function loadPosts(done) {
    // 若环境支持 fetch，优先读取外部 JSON（线上 Cloudflare Pages 走这里）
    if (window.fetch && location.protocol !== "file:") {
      // 遵循 _headers 的 Cache-Control（边缘缓存 60 秒），不再强制绕过缓存回源
      window.fetch("data/posts.json")
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (json) { window.POSTS = toMap(json); done(); })
        .catch(function () {
          // 回退到内联数据
          if (!window.POSTS) window.POSTS = {};
          done();
        });
    } else {
      // file:// 或旧环境：使用 posts-data.js 内联数据
      if (!window.POSTS) window.POSTS = {};
      done();
    }
  }

  /* ---------- 深色模式 ---------- */
  var root = document.documentElement;
  var themeToggle = document.getElementById("themeToggle");

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    try { localStorage.setItem("cgpt-theme", theme); } catch (e) {}
  }
  // 初始主题：本地存储 > 系统偏好 > 浅色
  (function initTheme() {
    var saved;
    try { saved = localStorage.getItem("cgpt-theme"); } catch (e) {}
    if (saved) {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      applyTheme("dark");
    }
  })();

  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
    });
  }

  /* ---------- 移动端菜单 ---------- */
  var hamburger = document.getElementById("hamburger");
  if (hamburger) {
    hamburger.addEventListener("click", function () {
      var open = document.body.classList.toggle("menu-open");
      hamburger.setAttribute("aria-expanded", open ? "true" : "false");
    });
    // 点击菜单项后关闭
    var mm = document.getElementById("mobileMenu");
    if (mm) {
      mm.querySelectorAll("a").forEach(function (a) {
        a.addEventListener("click", function () {
          document.body.classList.remove("menu-open");
          hamburger.setAttribute("aria-expanded", "false");
        });
      });
    }
  }

  /* ---------- 滚动揭示动画 ---------- */
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && revealEls.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- 数字计数动画 ---------- */
  function animateCount(el) {
    var target = parseInt(el.getAttribute("data-count"), 10) || 0;
    var dur = 1200, start = null;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / dur, 1);
      var val = Math.floor((1 - Math.pow(1 - p, 3)) * target);
      el.textContent = val + (target >= 10000 ? "万+" : "+");
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = target + (target >= 10000 ? "万+" : "+");
    }
    requestAnimationFrame(step);
  }
  // 计数动画的绑定推迟到数据就绪后（见 loadPosts 回调里的 setupCounters），
  // 确保 animateCount 读到的 data-count 是真实文章数，而非 HTML 里写死的初始值。
  var countersReady = false;
  function setupCounters() {
    if (countersReady) return;
    countersReady = true;
    // statReaders 由 D1 阅读量接口单独驱动（显示为 x.xxxx 万），排除在整数计数动画之外
    var counters = document.querySelectorAll("[data-count]:not(#statReaders)");
    if ("IntersectionObserver" in window && counters.length) {
      var cio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { animateCount(en.target); cio.unobserve(en.target); }
        });
      }, { threshold: 0.5 });
      counters.forEach(function (el) { cio.observe(el); });
    } else {
      counters.forEach(function (el) { animateCount(el); });
    }
  }

  /* ---------- 文章筛选 + 搜索（首页） ---------- */
  var filters = document.getElementById("filters");
  var grid = document.getElementById("articleGrid");
  var searchInput = document.getElementById("searchInput");
  var noResults = document.getElementById("noResults");

  var pager = document.getElementById("pager");

  // 每页文章数：手机端(≤640px) 7 篇，PC/平板保持 12 篇
  function getPageSize() { return window.innerWidth <= 640 ? 7 : 12; }
  var state = { filter: "all", search: "", page: 1 };

  // 「本周精选」= 手动勾选的精选 + 最新发布的 3 篇（自动纳入，最多 6 篇）
  // 按后台发布顺序倒序：数据源里越靠后 = 越新发布的文章，倒序后最新发布的自动排第一个。
  // 用发布顺序而非「发布日期」，避免漏填/填错日期时新文章排到后面去。
  function getFeaturedKeys() {
    if (!window.POSTS) return [];
    var all = Object.keys(window.POSTS);
    var featured = all.filter(function (k) { return window.POSTS[k].featured; });
    var newest = all.slice(-3); // 最近发布的 3 篇，发文后无需手动勾选即可进精选
    var seen = {};
    var keys = [];
    all.slice().reverse().forEach(function (k) {
      if ((featured.indexOf(k) !== -1 || newest.indexOf(k) !== -1) && !seen[k]) {
        seen[k] = true;
        keys.push(k);
      }
    });
    return keys.slice(0, 6);
  }

  // 当前筛选/搜索后的文章列表（包含全部文章，按日期倒序）
  // 设为精选的文章会同时在顶部精选区和此列表展示，避免发布后"找不到文章"
  function getFiltered() {
    if (!window.POSTS) return [];
    var list = Object.keys(window.POSTS);
    list = list.filter(function (k) {
      var p = window.POSTS[k];
      var okCat = state.filter === "all" || p.category === state.filter;
      var kw = ((p.keywords || "") + " " + p.title + " " + p.category).toLowerCase();
      var okSearch = !state.search || kw.indexOf(state.search) !== -1;
      return okCat && okSearch;
    });
    list.sort(function (a, b) {
      return (window.POSTS[b].date || "").localeCompare(window.POSTS[a].date || "");
    });
    return list;
  }

  function cardHTML(k, p) {
    // 列表卡片缩略图：优先封面图片，未上传则回退 emoji
    var thumbInner = p.cover
      ? '<img class="cover-img" src="' + p.cover + '" alt="' + (p.title || '') + '" loading="lazy">'
      : '<span class="emoji">' + p.emoji + '</span>';
    return '<article class="card reveal in" data-category="' + p.category + '" data-keywords="' + ((p.keywords || "") + " " + p.title) + '">' +
        '<div class="thumb' + (p.cover ? ' has-cover' : '') + '"><span class="cat-tag">' + p.category + '</span>' + thumbInner + '</div>' +
        '<div class="body">' +
          '<div class="meta"><span>📅 ' + p.date + '</span><span>⏱ ' + p.readTime + '</span></div>' +
          '<h3><a href="post.html?slug=' + k + '" target="_blank" rel="noopener noreferrer">' + p.title + '</a></h3>' +
          '<p class="excerpt">' + p.excerpt + '</p>' +
          '<a href="post.html?slug=' + k + '" class="read" target="_blank" rel="noopener noreferrer">阅读全文 ' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>' +
        '</div></article>';
  }

  function renderGrid() {
    if (!grid) return;
    var PAGE_SIZE = getPageSize();
    var list = getFiltered();
    var total = list.length;
    var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageItems = list.slice(start, start + PAGE_SIZE);
    grid.innerHTML = pageItems.map(function (k) { return cardHTML(k, window.POSTS[k]); }).join("");
    if (noResults) noResults.style.display = total === 0 ? "block" : "none";
    renderPager(totalPages);
  }

  function renderPager(totalPages) {
    if (!pager) return;
    if (totalPages <= 1) { pager.innerHTML = ""; return; }
    var html = '<button class="page-btn" data-page="' + (state.page - 1) + '"' + (state.page === 1 ? " disabled" : "") + '>‹ 上一页</button>';
    var pages = [], maxShow = 7;
    if (totalPages <= maxShow) {
      for (var i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      var s = Math.max(2, state.page - 2);
      var e = Math.min(totalPages - 1, state.page + 2);
      if (s > 2) pages.push("...");
      for (var j = s; j <= e; j++) pages.push(j);
      if (e < totalPages - 1) pages.push("...");
      pages.push(totalPages);
    }
    pages.forEach(function (pg) {
      if (pg === "...") html += '<span class="page-ellipsis">…</span>';
      else html += '<button class="page-btn' + (pg === state.page ? " active" : "") + '" data-page="' + pg + '">' + pg + '</button>';
    });
    html += '<button class="page-btn" data-page="' + (state.page + 1) + '"' + (state.page === totalPages ? " disabled" : "") + '>下一页 ›</button>';
    pager.innerHTML = html;
  }

  if (pager) {
    pager.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-page]") : null;
      if (!btn || btn.disabled) return;
      var pg = parseInt(btn.getAttribute("data-page"), 10);
      if (!isNaN(pg)) {
        state.page = pg;
        renderGrid();
        if (grid) grid.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  if (filters) {
    filters.querySelectorAll(".chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        filters.querySelectorAll(".chip").forEach(function (c) { c.classList.remove("active"); });
        chip.classList.add("active");
        state.filter = chip.getAttribute("data-filter");
        state.page = 1;
        renderGrid();
      });
    });
  }
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      state.search = searchInput.value.trim().toLowerCase();
      state.page = 1;
      renderGrid();
    });
  }

  /* ---------- 首页渲染（发文只改 data/posts.json，后台可视化管理） ---------- */
  function renderHome() {
    if (!window.POSTS) return;
    var fks = getFeaturedKeys();
    var fc = document.getElementById("featuredContent");
    if (fc) {
      if (fks.length === 0) {
        // 没有精选文章：隐藏整个精选区
        var wrap = fc.closest(".featured");
        if (wrap) wrap.style.display = "none";
      } else {
        // 多篇精选：渲染为可横向排列的小卡片（每张左边小图 + 右边文字）
        fc.innerHTML = fks.map(function (k) {
          var p = window.POSTS[k];
          var thumb = p.cover
            ? '<img class="cover-img" src="' + p.cover + '" alt="' + (p.title || '') + '" loading="lazy">'
            : '<span class="emoji">' + p.emoji + '</span>';
          return '<a class="f-card" href="post.html?slug=' + k + '" target="_blank" rel="noopener noreferrer">' +
              '<div class="f-thumb' + (p.cover ? ' has-cover' : '') + '"><span class="cat-tag">' + p.category + '</span>' + thumb + '</div>' +
              '<div class="f-info">' +
                '<h3>' + p.title + '</h3>' +
                '<div class="f-excerpt">' + (p.excerpt || '') + '</div>' +
                '<span class="f-read">阅读全文 ' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>' +
              '</div>' +
            '</a>';
        }).join('');
      }
    }
    renderGrid(); // 渲染列表第一页（自动排除精选文章）
  }

  /* ============================================================
     阅读量：调用 D1 计数接口，sessionStorage 防止刷新重复计数
     - 同一标签页内刷新/返回不会重复 +1
     - 换标签页或关掉重开算一次新阅读（符合"进入文章"的语义）
     - 接口不可用（未绑定 D1 / 本地预览）时降级显示原阅读时长，不影响页面
     ============================================================ */
  function loadViewCount(slug, el, fallbackText) {
    if (!slug || !el) return; // 未知 slug（文章不存在兜底）不计数
    var countedKey = "cgpt_viewed_" + slug;  // 本次会话是否已计数
    var numKey = "cgpt_viewnum_" + slug;     // 缓存上次读到的数字

    // 1) 先用本地缓存的数字立即显示：二次进入几乎瞬间到位，不闪 ⏱。
    //    没有缓存时显示 "👁 ..."（图标一致），接口回来后再替换成真实数字。
    var cached = null;
    try { cached = localStorage.getItem(numKey); } catch (e) {}
    if (cached !== null && /^\d+$/.test(cached)) {
      el.textContent = "👁 " + Number(cached).toLocaleString("zh-CN");
    } else {
      el.textContent = "👁 ...";
    }

    // 2) 本次会话是否已 +1（防止同一标签页刷新重复计数）
    var counted = false;
    try { counted = sessionStorage.getItem(countedKey) === "1"; } catch (e) {}

    var opt = counted
      ? { method: "GET", cache: "no-store" }   // 已计过：只读取，不再 +1
      : { method: "POST", cache: "no-store" }; // 首次进入：+1

    var url = "api/views?slug=" + encodeURIComponent(slug);
    fetch(url, opt)
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
      .then(function (data) {
        if (!data || !data.ok || typeof data.count !== "number") throw new Error("bad data");
        el.textContent = "👁 " + data.count.toLocaleString("zh-CN");
        try { localStorage.setItem(numKey, String(data.count)); } catch (e) {} // 更新缓存
        if (!counted) { try { sessionStorage.setItem(countedKey, "1"); } catch (e) {} }
      })
      .catch(function () {
        // 接口失败：有缓存数字就保留它，只有完全没有缓存时才回退到阅读时长
        if (cached === null) el.textContent = fallbackText;
      });
  }

  /* ============================================================
     实时在线人数：统计最近 N 秒内活跃的匿名访客数
     - 每个浏览器在 localStorage 生成匿名 vid（同一人多标签页算 1 人）
     - 打开页面 + 每 60 秒心跳上报一次（POST /api/online），保持在线
     - 每 30 秒拉取在线人数（GET /api/online），首页显示、数字会随在线人数波动
     - 离开页面用 sendBeacon 通知离线；即使失败，服务端超时也会自动判定离线
     ============================================================ */
  function setupOnlineVisitors() {
    var el = document.getElementById("onlineVisitors"); // 仅首页有该元素；文章页为 null
    var vidKey = "cgpt_vid";

    // 1) 匿名访客 ID：优先复用本地已生成的，保证同一浏览器稳定
    var vid = null;
    try { vid = localStorage.getItem(vidKey); } catch (e) {}
    if (!vid || !/^[a-zA-Z0-9_-]{6,64}$/.test(vid)) {
      vid = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(vidKey, vid); } catch (e) {}
    }

    var API = "api/online";

    // 2) 上报在线（心跳）：POST { vid } -> 服务端记录最后活跃时间
    function ping() {
      var body = JSON.stringify({ vid: vid });
      if (navigator.sendBeacon) {
        // sendBeacon 更适合心跳/离开场景，不阻塞、页面关闭也能发出
        try { if (navigator.sendBeacon(API, new Blob([body], { type: "application/json" }))) return; } catch (e) {}
      }
      fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: body, cache: "no-store" })
        .catch(function () {});
    }

    // 3) 拉取在线人数并更新显示
    function refresh() {
      fetch(API, { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
        .then(function (data) {
          if (data && data.ok && typeof data.online === "number" && el) {
            el.textContent = data.online.toLocaleString("zh-CN");
          }
        })
        .catch(function () {});
    }

    // 首屏阶段不与图片、文章数据争抢连接：等 load 后启动，最多等 1.5 秒兜底
    var started = false;
    function startOnline() {
      if (started) return;
      started = true;
      ping();                       // 首次进入上报
      refresh();                    // 显示一次
      setInterval(ping, 60000);     // 每 60 秒心跳保活（服务端在线窗口设为 150 秒）
      if (el) setInterval(refresh, 30000); // 首页每 30 秒刷新显示
    }
    if (document.readyState === "complete") {
      startOnline();
    } else {
      window.addEventListener("load", startOnline, { once: true });
      setTimeout(startOnline, 1500); // 图片较多时不等 load，保证统计按时上报
    }

    // 页面隐藏/关闭时通知离线（best-effort，服务端超时兜底）
    function leave() {
      var body = JSON.stringify({ vid: vid, leave: true });
      if (navigator.sendBeacon) {
        try { navigator.sendBeacon(API, new Blob([body], { type: "application/json" })); } catch (e) {}
      }
    }
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) leave(); else ping();
    });
  }

  /* ============================================================
     首页「万读者阅读」动态化：9 万展示基数 + D1 真实累计阅读量
     - /api/views 不带 slug 时返回全站累计阅读总数
     - 显示 x.xx 万（2 位小数），保持简洁
     - 接口不可用时保留本地缓存/基数，不影响页面
     ============================================================ */
  function loadTotalReads() {
    var el = document.getElementById("statReaders");
    if (!el) return; // 非首页，跳过
    var BASE = 90000; // 展示基数：9 万（与 label「万读者阅读」对应）
    var cacheKey = "cgpt_totalreads";

    function render(total) {
      var n = Number(total);
      if (!isFinite(n) || n < 0) n = 0;
      el.textContent = ((BASE + n) / 10000).toFixed(2);
    }

    // 先用本地缓存立即显示，避免闪 0；无缓存则显示 9.0000
    var cached = null;
    try { cached = localStorage.getItem(cacheKey); } catch (e) {}
    render(cached);

    fetch("api/views", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
      .then(function (data) {
        if (!data || !data.ok || typeof data.total !== "number") throw new Error("bad data");
        render(data.total);
        try { localStorage.setItem(cacheKey, String(data.total)); } catch (e) {}
      })
      .catch(function () { /* 接口失败：保留上面的基数/缓存显示，不影响页面 */ });
  }

  /* ============================================================
     文章详情页渲染
     ============================================================ */
  function renderPost() {
    var titleEl = document.getElementById("postTitle");
    if (!titleEl || !window.POSTS) return; // 非文章页

    var slug = new URLSearchParams(window.location.search).get("slug");
    var post = slug && window.POSTS[slug];

    if (!post) {
      // 兜底：未知 slug 时给友好提示
      post = {
        title: "文章不存在或已下架",
        category: "提示", date: "—", readTime: "—", author: "编辑部",
        emoji: "🤔", excerpt: "",
        content: "<p>抱歉，没有找到这篇文章。可能链接已失效，<a href='index.html' style='color:var(--color-primary)'>返回首页</a>看看吧。</p>"
      };
      slug = null;
    }

    var siteName = "AI聚合";
    var pageUrl = "https://dianlijuhe.com/post.html?slug=" + (slug || "");
    document.title = post.title + " - " + siteName;

    // 动态更新 SEO 元信息（让不执行 JS 以外的爬虫/分享也能拿到正确信息）
    var desc = post.excerpt || post.title;
    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute("content", desc);
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", post.title + " - " + siteName);
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute("content", desc);
    var ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute("content", pageUrl);
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute("href", pageUrl);

    // 注入文章结构化数据（Article + Breadcrumb），利于 SEO / GEO 抓取
    var schemaEl = document.getElementById("articleSchema");
    if (schemaEl) {
      var schema = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": post.title,
        "description": desc,
        "datePublished": post.date || "",
        "author": { "@type": "Person", "name": post.author || "编辑部" },
        "publisher": { "@type": "Organization", "name": siteName },
        "mainEntityOfPage": { "@type": "WebPage", "@id": pageUrl },
        "inLanguage": "zh-CN"
      };
      schemaEl.textContent = JSON.stringify(schema);
    }

    titleEl.textContent = post.title;
    document.getElementById("postAuthor").textContent = post.author;
    document.getElementById("postDate").textContent = "📅 " + post.date;
    // 阅读量：由 loadViewCount 立即接管显示（缓存数字或 "👁 ..."），不再先闪阅读时长
    var readEl = document.getElementById("postRead");
    var readFallback = "⏱ " + post.readTime;
    loadViewCount(slug, readEl, readFallback);
    document.getElementById("postCat").textContent = post.category;
    document.getElementById("postAvatar").textContent = (post.author || "AI").slice(0, 1);
    // 详情页封面：有上传图片则显示图片，未上传则显示 emoji
    var coverEl = document.getElementById("postCover");
    if (coverEl) {
      if (post.cover) {
        // 有封面图：加标识类，让 CSS 按原图比例完整显示（不裁切）
        coverEl.classList.add("has-image");
        coverEl.innerHTML = '<img class="cover-img" src="' + post.cover + '" alt="' + (post.title || '') + '" fetchpriority="high">';
      } else {
        coverEl.classList.remove("has-image");
        coverEl.innerHTML = '<span class="emoji" id="postCoverEmoji">' + post.emoji + '</span>';
      }
    }

    var crumbCat = document.getElementById("crumbCat");
    var crumbTitle = document.getElementById("crumbTitle");
    crumbCat.textContent = post.category;
    crumbTitle.textContent = post.title;

    // 注入正文（Markdown 已由数据加载层渲染为 HTML）
    var contentEl = document.getElementById("postContent");
    if (contentEl) contentEl.innerHTML = post._html || post.content || "";

    // 生成目录（基于 h2/h3）
    buildTOC(contentEl);

    // 移动端：把目录搬到首图上方，方便点小标题直接跳转；
    // 电脑端目录保持在正文右侧，完全不变。
    placeTOCForMobile();

    // 相关文章（同分类，排除自己，最多 3 篇）
    buildRelated(slug, post.category);

    // 更新 URL canonical / og 友好（仅前端，不影响静态托管）
    if (slug) {
      history.replaceState(null, "", "post.html?slug=" + slug);
    }

    // 微信分享二维码（目录框底部按钮）
    setupWechatShare(pageUrl);
  }

  // 微信分享：点击按钮弹出当前文章链接的二维码，供微信扫一扫分享
  function setupWechatShare(pageUrl) {
    var btn = document.getElementById("wechatShareBtn");
    var modal = document.getElementById("wechatModal");
    var qrBox = document.getElementById("wechatQr");
    if (!btn || !modal || !qrBox) return;

    function close() { modal.hidden = true; }
    function open() {
      // 用本地二维码库生成（qrcode 由 js/vendor/qrcode.min.js 提供）
      if (typeof window.qrcode === "function" && pageUrl) {
        try {
          var qr = window.qrcode(0, "M");
          qr.addData(pageUrl);
          qr.make();
          qrBox.innerHTML = '<img src="' + qr.createDataURL(6, 2) + '" alt="文章二维码">';
        } catch (e) {
          qrBox.innerHTML = '<p>二维码生成失败，请复制链接分享</p>';
        }
      } else {
        qrBox.innerHTML = '<p>二维码组件未加载，请刷新后重试</p>';
      }
      modal.hidden = false;
    }

    btn.addEventListener("click", open);
    // 点遮罩或关闭按钮关闭
    Array.prototype.forEach.call(modal.querySelectorAll("[data-close]"), function (el) {
      el.addEventListener("click", close);
    });
    // Esc 关闭
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modal.hidden) close();
    });
  }

  // 移动端目录位置：≤980px 时移到首图上方（电脑端保持原位）
  // 用 matchMedia 监听，横竖屏/窗口缩放切换时自动归位
  function placeTOCForMobile() {
    var tocBox = document.getElementById("toc");
    var coverEl = document.getElementById("postCover");
    var layout = document.querySelector(".post-layout");
    if (!tocBox || !coverEl || !layout) return;

    var mq = window.matchMedia("(max-width: 980px)");
    function apply() {
      if (mq.matches) {
        // 移动端：插到首图容器里、首图之前
        var host = coverEl.parentElement;
        if (host && tocBox.parentElement !== host) {
          host.insertBefore(tocBox, coverEl);
        }
        tocBox.classList.add("toc-mobile");
      } else {
        // 电脑端：还原到正文右侧（article 之后）
        if (tocBox.parentElement !== layout) {
          layout.appendChild(tocBox);
        }
        tocBox.classList.remove("toc-mobile");
      }
    }
    apply();
    if (mq.addEventListener) mq.addEventListener("change", apply);
    else if (mq.addListener) mq.addListener(apply);
  }

  function buildTOC(contentEl) {
    var tocList = document.getElementById("tocList");
    var tocBox = document.getElementById("toc");
    if (!tocList) return;
    var heads = contentEl.querySelectorAll("h2, h3");
    if (!heads.length) { if (tocBox) tocBox.style.display = "none"; return; }
    tocList.innerHTML = "";
    heads.forEach(function (h, i) {
      if (!h.id) h.id = "sec-" + i;
      var a = document.createElement("a");
      a.href = "#" + h.id;
      a.textContent = h.textContent;
      if (h.tagName === "H3") a.style.paddingLeft = "24px";
      a.addEventListener("click", function (e) {
        e.preventDefault();
        h.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      tocList.appendChild(a);
    });
  }

  function buildRelated(slug, category) {
    var box = document.getElementById("relatedGrid");
    if (!box || !window.POSTS) return;
    var items = Object.keys(window.POSTS)
      .filter(function (k) { return k !== slug && window.POSTS[k].category === category; })
      .slice(0, 3);
    // 不足 3 篇时，用其他分类补齐
    if (items.length < 3) {
      Object.keys(window.POSTS).forEach(function (k) {
        if (k !== slug && items.indexOf(k) === -1 && items.length < 3) items.push(k);
      });
    }
    box.innerHTML = "";
    items.forEach(function (k) {
      var p = window.POSTS[k];
      var card = document.createElement("article");
      card.className = "card";
      // 相关阅读卡片同样优先封面图片，未上传回退 emoji
      var relatedThumb = p.cover
        ? '<img class="cover-img" src="' + p.cover + '" alt="' + (p.title || '') + '" loading="lazy">'
        : '<span class="emoji">' + p.emoji + '</span>';
      card.innerHTML =
        '<div class="thumb' + (p.cover ? ' has-cover' : '') + '"><span class="cat-tag">' + p.category + '</span>' + relatedThumb + '</div>' +
        '<div class="body"><div class="meta"><span>📅 ' + p.date + '</span><span>⏱ ' + p.readTime + '</span></div>' +
        '<h3><a href="post.html?slug=' + k + '" target="_blank" rel="noopener noreferrer">' + p.title + '</a></h3>' +
        '<p class="excerpt">' + p.excerpt + '</p>' +
        '<a href="post.html?slug=' + k + '" class="read" target="_blank" rel="noopener noreferrer">阅读全文 <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a></div>';
      box.appendChild(card);
    });
  }

  /* ============================================================
     推广卡片图文轮播（仅首页）
     - 4.5 秒自动切换，鼠标悬停暂停，页面隐藏时暂停省资源
     - 小圆点可点击跳转；支持左右触摸滑动
     - 只轮播图片+文案，底部「免费体验」按钮固定不动
     ============================================================ */
  function setupPromoCarousel() {
    var root = document.getElementById("promoCarousel");
    var track = document.getElementById("promoTrack");
    var dotsBox = document.getElementById("promoDots");
    if (!root || !track || !dotsBox) return;

    var slides = track.querySelectorAll(".promo-slide");
    var total = slides.length;
    if (!total) return;
    var index = 0;
    var timer = null;
    var INTERVAL = 4500;

    // 生成圆点
    for (var i = 0; i < total; i++) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", "切换到第 " + (i + 1) + " 条");
      b.addEventListener("click", (function (n) {
        return function () { go(n); restart(); };
      })(i));
      dotsBox.appendChild(b);
    }
    var dots = dotsBox.querySelectorAll("button");

    function go(n) {
      index = (n + total) % total;
      track.style.transform = "translateX(-" + (index * 100) + "%)";
      for (var i = 0; i < dots.length; i++) {
        dots[i].classList.toggle("active", i === index);
        dots[i].setAttribute("aria-selected", i === index ? "true" : "false");
      }
    }
    function next() { go(index + 1); }
    function start() {
      if (timer) return;
      timer = setInterval(next, INTERVAL);
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function restart() { stop(); start(); }

    // 悬停暂停，离开继续
    root.addEventListener("mouseenter", stop);
    root.addEventListener("mouseleave", start);
    // 页面隐藏时暂停，回来继续
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop(); else start();
    });

    // 触摸滑动切换
    var startX = null;
    root.addEventListener("touchstart", function (e) {
      startX = e.touches[0].clientX;
    }, { passive: true });
    root.addEventListener("touchend", function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 40) { go(index + (dx < 0 ? 1 : -1)); restart(); }
      startX = null;
    }, { passive: true });

    // 尊重减少动画偏好：不自动播放，仅手动切换
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    go(0);
    if (!reduce) start();
  }

  /* ---------- 回到顶部：全站通用（首页 + 文章页） ---------- */
  function setupToTop() {
    // 已存在则不重复创建，避免脚本被引入两次时出现两个按钮
    if (document.querySelector(".to-top")) return;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "to-top";
    btn.setAttribute("aria-label", "回到顶部");
    btn.title = "回到顶部";
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    document.body.appendChild(btn);

    var ticking = false;
    function sync() {
      // 超过一屏高度才显示，首屏阅读区不受干扰
      btn.classList.toggle("show", window.scrollY > window.innerHeight);
      ticking = false;
    }
    window.addEventListener("scroll", function () {
      if (ticking) return;               // rAF 节流：滚动时不做多余计算
      ticking = true;
      window.requestAnimationFrame(sync);
    }, { passive: true });
    window.addEventListener("resize", sync, { passive: true });

    btn.addEventListener("click", function () {
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    });

    sync(); // 刷新时若已在页面中部（浏览器恢复滚动位置），立即显示
  }

  /* ---------- 启动：数据就绪后再渲染首页/详情页 ---------- */
  loadTotalReads();   // 首页「万读者阅读」：与文章数据无关，立即发起接口请求

  loadPosts(function () {
    // 文章总数改为真实数据（新增文章后自动更新，避免写死数字失真）
    var statPosts = document.getElementById("statPosts");
    if (statPosts && window.POSTS) {
      var total = Object.keys(window.POSTS).length;
      // 仅在成功读到文章时覆盖；数据为空时保留 HTML 初始值，避免显示 0+
      if (total > 0) statPosts.setAttribute("data-count", total);
    }
    // 数据就绪后再绑定计数动画，确保读到上面的真实文章数
    setupCounters();
    renderHome();   // 首页：精选 + 分页列表（非首页时内部元素为空，自动跳过）
    renderPost();   // 详情页：正文 + 目录 + 相关阅读
    setupPromoCarousel();  // 推广卡片图文轮播（仅首页有该元素，其他页自动跳过）
    setupToTop();   // 回到顶部按钮：所有页面通用
    setupOnlineVisitors(); // 实时在线人数：全站页面上报心跳，仅首页显示人数
  });
})();
