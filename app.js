(function () {
  const STORAGE_KEY = "amit_tutorial_portal_v1";
  const ADMIN_SESSION_KEY = "amit_tutorial_admin_session";
  const DEFAULT_ADMIN_HASH = "1fec7401b302e76333629c9f68415b7718769e072f0613e54726143cda06d789";
  const SECTION_KEYS = [
    "onlineCenter",
    "latestJobs",
    "admitCard",
    "results",
    "tutorials",
    "importantLinks"
  ];
  const DEFAULT_VISIBLE_LIMIT = 8;

  let portalData = loadPortalData();
  let activeFilter = "all";
  let searchQuery = "";
  const expandedSections = new Set();

  let isAdminUser = false;
  let adminToken = "";
  let serverApiAvailable = false;

  // DOM Elements
  const siteNameEl = document.getElementById("siteName");
  const brandLogoEl = document.getElementById("brandLogo");
  const siteTaglineEl = document.getElementById("siteTagline");
  const tickerTextEl = document.getElementById("tickerText");
  const centerNoteTextEl = document.getElementById("centerNoteText");
  const footerBrandEl = document.getElementById("footerBrand");
  const footerContactEl = document.getElementById("footerContact");
  const liveClockEl = document.getElementById("liveClock");
  const quickTilesGrid = document.getElementById("quickTilesGrid");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const searchStatus = document.getElementById("searchStatus");
  const filterPills = document.getElementById("filterPills");

  // Modals
  const managerModal = document.getElementById("managerModal");
  const adminLoginModal = document.getElementById("adminLoginModal");
  const adminLoginForm = document.getElementById("adminLoginForm");
  const adminLoginError = document.getElementById("adminLoginError");
  const guideModal = document.getElementById("guideModal");
  const guideModalTitle = document.getElementById("guideModalTitle");
  const guideModalBody = document.getElementById("guideModalBody");
  const toastEl = document.getElementById("toast");

  // Compact pure-JS SHA-256 (works in both HTTP and file:// contexts)
  function sha256Hex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const utf8 = unescape(encodeURIComponent(String(ascii)));
    const asciiBitLength = utf8.length * 8;

    let hash = (sha256Hex.h = sha256Hex.h || []);
    let k = (sha256Hex.k = sha256Hex.k || []);
    let primeCounter = k.length;
    const isComposite = {};

    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    let padded = utf8 + "\x80";
    while ((padded.length % 64) - 56) padded += "\x00";
    for (let i = 0; i < padded.length; i++) {
      const j = padded.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    hash = hash.slice(0, 8);
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) {
        hash[i] = (hash[i] + oldHash[i]) | 0;
      }
    }

    let result = "";
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j >= 0; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  function cloneDefault() {
    const data = JSON.parse(JSON.stringify(window.AMIT_TUTORIAL_DEFAULT_DATA));
    if (!data.adminConfig) {
      data.adminConfig = { username: "admin", passwordHash: DEFAULT_ADMIN_HASH };
    }
    return data;
  }

  function loadPortalData() {
    const def = cloneDefault();
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.sections && parsed.siteInfo && Array.isArray(parsed.quickTiles)) {
          const defUpdated = def.updatedAt || 0;
          const savedUpdated = parsed.updatedAt || 0;
          if (defUpdated > savedUpdated) {
            return def;
          }
          if (!parsed.adminConfig) {
            parsed.adminConfig = def.adminConfig;
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn("Could not read saved portal data, using defaults:", err);
    }
    return def;
  }

  async function savePortalData() {
    if (!isAdminUser) return false;
    portalData.updatedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(portalData));
    } catch (err) {
      console.warn("Failed saving to localStorage:", err);
    }

    if (serverApiAvailable && adminToken) {
      try {
        const res = await fetch("/api/save-data", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-token": adminToken
          },
          body: JSON.stringify(portalData)
        });
        if (res.status === 401) {
          setAdminState(false, "");
          showToast("Admin session expired. Please login again.");
          return false;
        }
      } catch (err) {
        console.warn("Server save failed, kept in localStorage:", err);
      }
    }
    return true;
  }

  function setAdminState(loggedIn, token) {
    isAdminUser = Boolean(loggedIn);
    adminToken = loggedIn ? token || "" : "";
    document.body.classList.toggle("is-admin", isAdminUser);

    if (isAdminUser) {
      try {
        sessionStorage.setItem(
          ADMIN_SESSION_KEY,
          JSON.stringify({ isAdmin: true, token: adminToken })
        );
      } catch {}
    } else {
      try {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
      } catch {}
      closeManagerModal();
    }
    renderAll();
  }

  function requireAdmin(callbackIfBlocked) {
    if (isAdminUser) return true;
    showToast("Only Admin can add, edit, or delete links.");
    openAdminLoginModal(callbackIfBlocked);
    return false;
  }

  async function checkServerAndRestoreSession() {
    let savedSession = null;
    try {
      const raw = sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (raw) savedSession = JSON.parse(raw);
    } catch {}

    if (location.protocol.startsWith("http")) {
      try {
        const headers = {};
        if (savedSession?.token) headers["x-admin-token"] = savedSession.token;
        const res = await fetch("/api/auth-status", { headers, cache: "no-store" });
        if (res.ok) {
          serverApiAvailable = true;
          const status = await res.json();
          if (status.isAdmin && savedSession?.token) {
            setAdminState(true, savedSession.token);
            return;
          }
          setAdminState(false, "");
          return;
        }
      } catch {
        serverApiAvailable = false;
      }
    }

    if (savedSession?.isAdmin && !serverApiAvailable) {
      setAdminState(true, "");
    } else {
      setAdminState(false, "");
    }
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2600);
  }

  function fallbackCopyText(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    textarea.remove();
    return copied;
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        () => showToast("Link copied to clipboard!"),
        () => {
          if (fallbackCopyText(text)) {
            showToast("Link copied to clipboard!");
          } else {
            prompt("Copy this URL:", text);
          }
        }
      );
      return;
    }
    if (fallbackCopyText(text)) {
      showToast("Link copied to clipboard!");
    } else {
      prompt("Copy this URL:", text);
    }
  }

  function normalizeUrl(rawUrl) {
    const trimmed = (rawUrl || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("#guide:") || /^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    return "https://" + trimmed;
  }

  function titleFromUrl(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./, "");
      const pathPart = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
      return host + pathPart;
    } catch {
      return url;
    }
  }

  function generateId(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
  }

  function updateClock() {
    const now = new Date();
    const formatted = now.toLocaleString("en-IN", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
    liveClockEl.textContent = formatted;
  }

  function renderHeaderAndFooter() {
    const info = portalData.siteInfo;
    siteNameEl.textContent = info.name;
    brandLogoEl.textContent = info.shortCode || "AT";
    siteTaglineEl.textContent = info.tagline;
    tickerTextEl.textContent = info.ticker;
    centerNoteTextEl.textContent = info.centerNote;
    footerBrandEl.textContent = info.name + " — ONLINE SERVICE CENTER";
    footerContactEl.textContent = info.contactLine;
    document.title = info.name + " | Online Service Center, Sarkari Result & Study Hub";
  }

  function renderQuickTiles() {
    quickTilesGrid.innerHTML = "";
    const query = searchQuery.trim().toLowerCase();
    const tiles = portalData.quickTiles.filter((tile) => {
      if (!query) return true;
      return (
        tile.title.toLowerCase().includes(query) ||
        (tile.subtitle || "").toLowerCase().includes(query) ||
        tile.url.toLowerCase().includes(query)
      );
    });

    if (tiles.length === 0) {
      quickTilesGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No quick tiles match your search.</div>';
      return;
    }

    tiles.forEach((tile) => {
      const a = document.createElement("a");
      a.className = "quick-tile " + (tile.colorClass || "tile-blue");
      a.href = tile.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const titleSpan = document.createElement("span");
      titleSpan.textContent = tile.title;
      a.appendChild(titleSpan);

      if (tile.subtitle) {
        const sub = document.createElement("small");
        sub.textContent = tile.subtitle;
        a.appendChild(sub);
      }

      quickTilesGrid.appendChild(a);
    });
  }

  function badgeClassFor(badge) {
    const upper = (badge || "").toUpperCase();
    if (upper === "NEW") return "badge-new";
    if (upper === "LIVE") return "badge-live";
    if (upper === "HOT") return "badge-hot";
    if (upper === "GUIDE") return "badge-guide";
    return "badge-new";
  }

  function openGuideModal(item) {
    guideModalTitle.textContent = item.title;
    guideModalBody.innerHTML = "";

    if (item.note) {
      const p = document.createElement("p");
      p.style.fontWeight = "700";
      p.style.marginTop = "0";
      p.textContent = item.note;
      guideModalBody.appendChild(p);
    }

    const steps = Array.isArray(item.guideContent) ? item.guideContent : [];
    if (steps.length > 0) {
      const ol = document.createElement("ol");
      ol.className = "guide-steps";
      steps.forEach((step) => {
        const li = document.createElement("li");
        li.textContent = step;
        ol.appendChild(li);
      });
      guideModalBody.appendChild(ol);
    } else {
      const p = document.createElement("p");
      p.textContent = "No detailed notes attached yet.";
      guideModalBody.appendChild(p);
    }

    guideModal.classList.add("open");
  }

  function editLinkPrompt(item) {
    if (!requireAdmin()) return;
    const newTitle = prompt("Edit Link Title:", item.title);
    if (newTitle === null) return;
    const newUrl = prompt("Edit Link URL:", item.url);
    if (newUrl === null) return;
    const newNote = prompt("Edit Short Note (optional):", item.note || "");
    item.title = newTitle.trim() || item.title;
    item.url = normalizeUrl(newUrl) || item.url;
    item.note = (newNote || "").trim();
    savePortalData();
    renderAll();
    if (managerModal.classList.contains("open")) renderManageLinksList();
    showToast("Link updated!");
  }

  function deleteLinkItem(sectionKey, itemId) {
    if (!requireAdmin()) return;
    const items = portalData.sections[sectionKey] || [];
    const idx = items.findIndex((entry) => entry.id === itemId);
    if (idx === -1) return;
    if (!confirm(`Delete "${items[idx].title}"?`)) return;
    items.splice(idx, 1);
    savePortalData();
    renderAll();
    if (managerModal.classList.contains("open")) renderManageLinksList();
    showToast("Link deleted.");
  }

  function renderSections() {
    const query = searchQuery.trim().toLowerCase();
    let totalMatches = 0;

    SECTION_KEYS.forEach((sectionKey) => {
      const box = document.querySelector(`.portal-box[data-section="${sectionKey}"]`);
      const listEl = document.getElementById(`list-${sectionKey}`);
      const countEl = document.getElementById(`count-${sectionKey}`);
      const toggleBtn = document.querySelector(`[data-toggle-section="${sectionKey}"]`);

      const visibleByFilter = activeFilter === "all" || activeFilter === sectionKey;
      box.style.display = visibleByFilter ? "flex" : "none";

      const allItems = portalData.sections[sectionKey] || [];
      const filteredItems = allItems.filter((item) => {
        if (!query) return true;
        return (
          item.title.toLowerCase().includes(query) ||
          (item.note || "").toLowerCase().includes(query) ||
          item.url.toLowerCase().includes(query)
        );
      });

      if (visibleByFilter) {
        totalMatches += filteredItems.length;
      }

      const isExpanded = expandedSections.has(sectionKey) || Boolean(query);
      const displayedItems = isExpanded ? filteredItems : filteredItems.slice(0, DEFAULT_VISIBLE_LIMIT);

      listEl.innerHTML = "";
      if (displayedItems.length === 0) {
        const empty = document.createElement("li");
        empty.className = "empty-state";
        empty.textContent = query
          ? "No matching links found."
          : isAdminUser
          ? "No links added yet. Click '+ Paste Link' above."
          : "No links available in this category yet.";
        listEl.appendChild(empty);
      } else {
        displayedItems.forEach((item) => {
          const li = document.createElement("li");
          const mainDiv = document.createElement("div");
          mainDiv.className = "portal-item-main";

          const link = document.createElement("a");
          link.className = "portal-item-link";
          link.textContent = item.title;

          if (item.url.startsWith("#guide:")) {
            link.href = "#";
            link.addEventListener("click", (e) => {
              e.preventDefault();
              openGuideModal(item);
            });
          } else {
            link.href = item.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          }

          mainDiv.appendChild(link);

          if (item.badge) {
            const badge = document.createElement("span");
            badge.className = "badge " + badgeClassFor(item.badge);
            badge.textContent = item.badge;
            mainDiv.appendChild(badge);
          }

          if (item.note) {
            const note = document.createElement("span");
            note.className = "portal-item-note";
            note.textContent = item.note;
            mainDiv.appendChild(note);
          }

          const actions = document.createElement("div");
          actions.className = "item-actions";

          if (!item.url.startsWith("#guide:")) {
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "icon-btn";
            copyBtn.title = "Copy link URL";
            copyBtn.textContent = "Copy";
            copyBtn.addEventListener("click", () => {
              copyTextToClipboard(item.url);
            });
            actions.appendChild(copyBtn);
          }

          if (isAdminUser) {
            const editInlineBtn = document.createElement("button");
            editInlineBtn.type = "button";
            editInlineBtn.className = "icon-btn admin-only";
            editInlineBtn.title = "Edit link (Admin)";
            editInlineBtn.textContent = "Edit";
            editInlineBtn.addEventListener("click", () => editLinkPrompt(item));

            const delInlineBtn = document.createElement("button");
            delInlineBtn.type = "button";
            delInlineBtn.className = "icon-btn icon-btn-danger admin-only";
            delInlineBtn.title = "Delete link (Admin)";
            delInlineBtn.textContent = "Del";
            delInlineBtn.addEventListener("click", () => deleteLinkItem(sectionKey, item.id));

            actions.append(editInlineBtn, delInlineBtn);
          }

          li.appendChild(mainDiv);
          li.appendChild(actions);
          listEl.appendChild(li);
        });
      }

      countEl.textContent = `${filteredItems.length} link${filteredItems.length === 1 ? "" : "s"}`;

      if (filteredItems.length > DEFAULT_VISIBLE_LIMIT && !query) {
        toggleBtn.style.display = "inline-block";
        toggleBtn.textContent = isExpanded ? "Show Less" : `View All (${filteredItems.length})`;
      } else {
        toggleBtn.style.display = "none";
      }
    });

    if (query) {
      searchStatus.textContent = `Showing ${totalMatches} matching link(s) for "${searchQuery.trim()}"`;
    } else if (activeFilter !== "all") {
      searchStatus.textContent = `Filtered by category • Showing ${totalMatches} link(s)`;
    } else {
      searchStatus.textContent = "";
    }
  }

  function renderAll() {
    renderHeaderAndFooter();
    renderQuickTiles();
    renderSections();
  }

  // Admin Login Modal
  let pendingAfterLogin = null;

  function openAdminLoginModal(onSuccess) {
    pendingAfterLogin = typeof onSuccess === "function" ? onSuccess : null;
    adminLoginError.textContent = "";
    document.getElementById("adminPassword").value = "";
    adminLoginModal.classList.add("open");
    setTimeout(() => document.getElementById("adminPassword").focus(), 50);
  }

  function closeAdminLoginModal() {
    adminLoginModal.classList.remove("open");
    pendingAfterLogin = null;
  }

  adminLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    adminLoginError.textContent = "";
    const username = document.getElementById("adminUsername").value.trim();
    const password = document.getElementById("adminPassword").value;

    if (serverApiAvailable) {
      try {
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          adminLoginError.textContent = data.error || "Wrong username or password.";
          return;
        }
        setAdminState(true, data.token);
        const nextAction = pendingAfterLogin;
        closeAdminLoginModal();
        showToast("Admin Mode Unlocked!");
        if (nextAction) nextAction();
        return;
      } catch {
        // Fallback below if server disconnected
      }
    }

    const adminCfg = portalData.adminConfig || {
      username: "admin",
      passwordHash: DEFAULT_ADMIN_HASH
    };
    if (username === adminCfg.username && sha256Hex(password) === adminCfg.passwordHash) {
      setAdminState(true, "");
      const nextAction = pendingAfterLogin;
      closeAdminLoginModal();
      showToast("Admin Mode Unlocked!");
      if (nextAction) nextAction();
    } else {
      adminLoginError.textContent = "Invalid admin username or password.";
    }
  });

  async function logoutAdmin() {
    if (serverApiAvailable && adminToken) {
      try {
        await fetch("/api/logout", {
          method: "POST",
          headers: { "x-admin-token": adminToken }
        });
      } catch {}
    }
    setAdminState(false, "");
    showToast("Logged out from Admin Mode.");
  }

  // Manager Modal Helpers (Admin Only)
  function switchManagerTab(tabName) {
    document.querySelectorAll(".modal-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabName}`);
    });
    if (tabName === "manage") renderManageLinksList();
    if (tabName === "tiles") renderManageTilesList();
    if (tabName === "settings") populateSettingsForm();
  }

  function openManagerModal(tabName = "single", preselectSection = null) {
    if (!requireAdmin(() => openManagerModal(tabName, preselectSection))) return;
    if (preselectSection) {
      document.getElementById("singleSection").value = preselectSection;
      document.getElementById("bulkSection").value = preselectSection;
      document.getElementById("manageSectionSelect").value = preselectSection;
    }
    switchManagerTab(tabName);
    managerModal.classList.add("open");
  }

  function closeManagerModal() {
    managerModal.classList.remove("open");
  }

  function renderManageLinksList() {
    if (!isAdminUser) return;
    const sectionKey = document.getElementById("manageSectionSelect").value;
    const container = document.getElementById("manageLinksList");
    const items = portalData.sections[sectionKey] || [];
    container.innerHTML = "";

    if (items.length === 0) {
      container.innerHTML = '<div class="empty-state">No links in this category yet.</div>';
      return;
    }

    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "manage-row";

      const info = document.createElement("div");
      info.className = "manage-row-info";
      info.innerHTML = `
        <div class="manage-row-title">${escapeHtml(item.title)} ${item.badge ? `<span class="badge ${badgeClassFor(item.badge)}">${escapeHtml(item.badge)}</span>` : ""}</div>
        <div class="manage-row-url">${escapeHtml(item.url)}</div>
      `;

      const btns = document.createElement("div");
      btns.className = "item-actions";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "btn btn-secondary btn-sm";
      upBtn.textContent = "↑";
      upBtn.disabled = index === 0;
      upBtn.addEventListener("click", () => {
        if (!requireAdmin()) return;
        [items[index - 1], items[index]] = [items[index], items[index - 1]];
        savePortalData();
        renderAll();
        renderManageLinksList();
      });

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-secondary btn-sm";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => editLinkPrompt(item));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger btn-sm";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteLinkItem(sectionKey, item.id));

      btns.append(upBtn, editBtn, delBtn);
      row.append(info, btns);
      container.appendChild(row);
    });
  }

  function renderManageTilesList() {
    if (!isAdminUser) return;
    const container = document.getElementById("manageTilesList");
    container.innerHTML = "";
    portalData.quickTiles.forEach((tile, index) => {
      const row = document.createElement("div");
      row.className = "manage-row";
      row.innerHTML = `
        <div class="manage-row-info">
          <div class="manage-row-title">${escapeHtml(tile.title)} <small style="color:#666;">(${escapeHtml(tile.subtitle || "")})</small></div>
          <div class="manage-row-url">${escapeHtml(tile.url)}</div>
        </div>
      `;
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger btn-sm";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => {
        if (!requireAdmin()) return;
        portalData.quickTiles.splice(index, 1);
        savePortalData();
        renderQuickTiles();
        renderManageTilesList();
        showToast("Tile deleted.");
      });
      row.appendChild(delBtn);
      container.appendChild(row);
    });
  }

  function populateSettingsForm() {
    const info = portalData.siteInfo;
    document.getElementById("settingName").value = info.name;
    document.getElementById("settingShortCode").value = info.shortCode || "AT";
    document.getElementById("settingTagline").value = info.tagline;
    document.getElementById("settingTicker").value = info.ticker;
    document.getElementById("settingContact").value = info.contactLine;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportPermanentDataJs() {
    if (!requireAdmin()) return;
    const content =
      "window.AMIT_TUTORIAL_DEFAULT_DATA = " + JSON.stringify(portalData, null, 2) + ";\n";
    downloadFile("data.js", content, "application/javascript");
    showToast("Downloaded updated data.js!");
  }

  // Event Listeners
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderQuickTiles();
    renderSections();
  });

  clearSearchBtn.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    renderQuickTiles();
    renderSections();
  });

  filterPills.addEventListener("click", (e) => {
    const btn = e.target.closest(".filter-pill");
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    filterPills.querySelectorAll(".filter-pill").forEach((pill) => {
      pill.classList.toggle("active", pill === btn);
    });
    renderSections();
  });

  document.querySelectorAll("[data-toggle-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.toggleSection;
      if (expandedSections.has(key)) {
        expandedSections.delete(key);
      } else {
        expandedSections.add(key);
      }
      renderSections();
    });
  });

  document.querySelectorAll("[data-add-section]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openManagerModal("single", btn.dataset.addSection);
    });
  });

  document.getElementById("adminLoginHeaderBtn").addEventListener("click", () => openAdminLoginModal());
  document.getElementById("footerAdminLoginBtn").addEventListener("click", () => openAdminLoginModal());
  document.getElementById("adminLogoutBtn").addEventListener("click", logoutAdmin);
  document.getElementById("closeAdminLoginModal").addEventListener("click", closeAdminLoginModal);

  document.getElementById("openManagerBtn").addEventListener("click", () => openManagerModal("single"));
  document.getElementById("bannerManageBtn").addEventListener("click", () => openManagerModal("manage"));
  document.getElementById("navManageBtn").addEventListener("click", () => openManagerModal("bulk"));
  document.getElementById("footerManageBtn").addEventListener("click", () => openManagerModal("settings"));
  document.getElementById("openBulkPasteBtn").addEventListener("click", () => openManagerModal("bulk"));
  document.getElementById("editTilesBtn").addEventListener("click", () => openManagerModal("tiles"));

  document.getElementById("printPageBtn").addEventListener("click", () => window.print());
  document.getElementById("exportDataJsBtn").addEventListener("click", exportPermanentDataJs);
  document.getElementById("modalExportDataJsBtn").addEventListener("click", exportPermanentDataJs);

  document.getElementById("closeManagerModal").addEventListener("click", closeManagerModal);
  document.getElementById("closeGuideModal").addEventListener("click", () => guideModal.classList.remove("open"));

  managerModal.addEventListener("click", (e) => {
    if (e.target === managerModal) closeManagerModal();
  });
  adminLoginModal.addEventListener("click", (e) => {
    if (e.target === adminLoginModal) closeAdminLoginModal();
  });
  guideModal.addEventListener("click", (e) => {
    if (e.target === guideModal) guideModal.classList.remove("open");
  });

  document.querySelectorAll(".modal-tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => switchManagerTab(tabBtn.dataset.tab));
  });

  document.getElementById("manageSectionSelect").addEventListener("change", renderManageLinksList);

  // Single Link Submit (Admin Only)
  document.getElementById("singleLinkForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireAdmin()) return;
    const sectionKey = document.getElementById("singleSection").value;
    const badge = document.getElementById("singleBadge").value;
    const title = document.getElementById("singleTitle").value.trim();
    const url = normalizeUrl(document.getElementById("singleUrl").value);
    const note = document.getElementById("singleNote").value.trim();

    if (!title || !url) return;

    portalData.sections[sectionKey].unshift({
      id: generateId("lnk"),
      title,
      url,
      badge,
      note
    });

    await savePortalData();
    renderSections();
    e.target.reset();
    document.getElementById("singleSection").value = sectionKey;
    showToast("Link added!");
  });

  // Bulk Paste Submit (Admin Only)
  document.getElementById("bulkLinkForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireAdmin()) return;
    const sectionKey = document.getElementById("bulkSection").value;
    const badge = document.getElementById("bulkBadge").value;
    const raw = document.getElementById("bulkText").value;
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let addedCount = 0;
    lines.reverse().forEach((line) => {
      let title = "";
      let url = "";
      if (line.includes("|")) {
        const parts = line.split("|");
        title = parts[0].trim();
        url = normalizeUrl(parts.slice(1).join("|"));
      } else if (line.includes(" - http")) {
        const idx = line.indexOf(" - http");
        title = line.slice(0, idx).trim();
        url = normalizeUrl(line.slice(idx + 3));
      } else {
        url = normalizeUrl(line);
        title = titleFromUrl(url);
      }

      if (url) {
        portalData.sections[sectionKey].unshift({
          id: generateId("bulk"),
          title: title || titleFromUrl(url),
          url,
          badge,
          note: ""
        });
        addedCount++;
      }
    });

    if (addedCount > 0) {
      await savePortalData();
      renderSections();
      document.getElementById("bulkText").value = "";
      showToast(`Added ${addedCount} pasted link(s)!`);
    }
  });

  // Add Quick Tile (Admin Only)
  document.getElementById("tileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireAdmin()) return;
    const title = document.getElementById("tileTitle").value.trim();
    const subtitle = document.getElementById("tileSubtitle").value.trim();
    const url = normalizeUrl(document.getElementById("tileUrl").value);
    const colorClass = document.getElementById("tileColor").value;

    if (!title || !url) return;
    portalData.quickTiles.push({
      id: generateId("qt"),
      title,
      subtitle,
      url,
      colorClass
    });
    await savePortalData();
    renderQuickTiles();
    renderManageTilesList();
    e.target.reset();
    showToast("Quick tile added!");
  });

  // Save Site Settings (Admin Only)
  document.getElementById("siteSettingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireAdmin()) return;
    portalData.siteInfo.name = document.getElementById("settingName").value.trim() || "AMIT TUTORIAL";
    portalData.siteInfo.shortCode = document.getElementById("settingShortCode").value.trim() || "AT";
    portalData.siteInfo.tagline = document.getElementById("settingTagline").value.trim();
    portalData.siteInfo.ticker = document.getElementById("settingTicker").value.trim();
    portalData.siteInfo.contactLine = document.getElementById("settingContact").value.trim();
    await savePortalData();
    renderHeaderAndFooter();
    showToast("Center settings updated!");
  });

  // Change Admin Password (Admin Only)
  document.getElementById("changePasswordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!requireAdmin()) return;
    const currentPwd = document.getElementById("currentAdminPassword").value;
    const newPwd = document.getElementById("newAdminPassword").value;

    const adminCfg = portalData.adminConfig || {
      username: "admin",
      passwordHash: DEFAULT_ADMIN_HASH
    };
    if (sha256Hex(currentPwd) !== adminCfg.passwordHash) {
      alert("Current password is incorrect.");
      return;
    }
    if (newPwd.length < 4) {
      alert("New password must be at least 4 characters.");
      return;
    }
    portalData.adminConfig = {
      username: adminCfg.username || "admin",
      passwordHash: sha256Hex(newPwd)
    };
    await savePortalData();
    e.target.reset();
    showToast("Admin password updated!");
  });

  // Export & Import JSON (Admin Only)
  document.getElementById("exportJsonBtn").addEventListener("click", () => {
    if (!requireAdmin()) return;
    downloadFile(
      "amit-tutorial-links-backup.json",
      JSON.stringify(portalData, null, 2),
      "application/json"
    );
    showToast("Backup JSON downloaded!");
  });

  document.getElementById("importJsonTriggerBtn").addEventListener("click", () => {
    if (!requireAdmin()) return;
    document.getElementById("importJsonInput").click();
  });

  document.getElementById("importJsonInput").addEventListener("change", (e) => {
    if (!requireAdmin()) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.sections || !parsed.siteInfo || !Array.isArray(parsed.quickTiles)) {
          throw new Error("Invalid backup structure");
        }
        if (!parsed.adminConfig) {
          parsed.adminConfig = portalData.adminConfig;
        }
        portalData = parsed;
        await savePortalData();
        renderAll();
        showToast("Backup imported successfully!");
      } catch {
        alert("Invalid JSON backup file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  // Reset Defaults (Admin Only)
  document.getElementById("resetDefaultBtn").addEventListener("click", async () => {
    if (!requireAdmin()) return;
    if (!confirm("Reset all links and settings back to Amit Tutorial default links?")) return;
    localStorage.removeItem(STORAGE_KEY);
    const keepAdmin = portalData.adminConfig;
    portalData = cloneDefault();
    if (keepAdmin) portalData.adminConfig = keepAdmin;
    await savePortalData();
    renderAll();
    showToast("Reset to default portal links.");
  });

  // Initialize
  updateClock();
  setInterval(updateClock, 30000);
  renderAll();
  checkServerAndRestoreSession();
})();
