GB.App = (function () {
  let paintedDay = "";
  let dayRollPending = false;
  let midnightTimer = null;
  let dayRollRetry = null;

  function parseHash() {
    const h = (location.hash || "").replace(/^#/, "");
    const m = h.match(/^\/?p\/([^/]+)/);
    if (m) return { view: "board", id: decodeURIComponent(m[1]) };
    return { view: "list" };
  }

  function show(view) {
    const list = document.getElementById("viewList");
    const board = document.getElementById("viewBoard");
    const isList = view === "list";
    list.classList.toggle("active", isList);
    board.classList.toggle("active", !isList);
    list.hidden = !isList;
    board.hidden = isList;
    const el = isList ? list : board;
    el.classList.remove("view-enter");
    void el.offsetWidth;
    el.classList.add("view-enter");
    if (isList) document.title = "目标看板";
  }

  function goList() {
    if ((location.hash || "") === "#/" || location.hash === "#" || !location.hash) {
      route();
      return;
    }
    location.hash = "#/";
  }

  function goBoard(id) {
    const next = "#/p/" + encodeURIComponent(id);
    if (location.hash === next) {
      route();
      return;
    }
    location.hash = next;
  }

  function route() {
    const r = parseHash();
    if (r.view === "board") {
      const p = GB.find(r.id);
      if (p) {
        GB.currentId = p.id;
        GB.touch(p.id);
        show("board");
        GB.Board.open(p);
        paintedDay = GB.isoToday();
        dayRollPending = false;
        return;
      }
    }
    GB.currentId = null;
    show("list");
    GB.List.render();
    paintedDay = GB.isoToday();
    dayRollPending = false;
  }

  function isEditing() {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return !!el.isContentEditable;
  }

  function isLayerOpen() {
    if (document.querySelector(".dialog-backdrop:not([hidden])")) return true;
    if (document.querySelector(".date-picker.open, .people-pop.open, .parallel-pop.open, .card-menu.open, .proj-menu.open")) return true;
    if (GB.Drop && GB.Drop.isOpen && GB.Drop.isOpen()) return true;
    const ids = [
      "personalQuickAddPanel",
      "personalFilterPanel",
      "personalExportMenu",
      "boardMoreMenu",
      "listMoreMenu",
      "tableColsMenu"
    ];
    for (let i = 0; i < ids.length; i++) {
      const el = document.getElementById(ids[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function scheduleMidnight() {
    clearTimeout(midnightTimer);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
    midnightTimer = setTimeout(checkDayRoll, Math.max(1000, next.getTime() - now.getTime()));
  }

  function scheduleBusyRetry() {
    clearTimeout(dayRollRetry);
    dayRollRetry = setTimeout(checkDayRoll, 400);
  }

  function applyDayRoll() {
    const prev = paintedDay;
    paintedDay = GB.isoToday();
    dayRollPending = false;
    const board = document.getElementById("viewBoard");
    if (board && !board.hidden) {
      if (GB.Board.rollDay) GB.Board.rollDay(prev);
    } else {
      GB.List.render();
    }
  }

  function checkDayRoll() {
    const next = GB.isoToday();
    if (!paintedDay) paintedDay = next;
    if (next !== paintedDay) dayRollPending = true;
    if (!dayRollPending) {
      scheduleMidnight();
      return;
    }
    if (isEditing() || isLayerOpen()) {
      scheduleBusyRetry();
      return;
    }
    applyDayRoll();
    scheduleMidnight();
  }

  function startDayWatch() {
    paintedDay = GB.isoToday();
    scheduleMidnight();
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") checkDayRoll();
    });
    window.addEventListener("focus", checkDayRoll);
    window.addEventListener("pageshow", checkDayRoll);
    document.addEventListener("resume", checkDayRoll);
    document.addEventListener("focusout", function () {
      if (dayRollPending) scheduleBusyRetry();
    });
    setInterval(checkDayRoll, 30000);
  }

  function init() {
    GB.load();
    GB.UI.init();
    GB.List.init();
    GB.People.init();
    GB.Board.init();
    GB.Icons.mount();
    document.getElementById("skipLink").addEventListener("click", function (e) {
      e.preventDefault();
      const target = document.querySelector(".view.active");
      if (target) target.focus();
    });
    window.addEventListener("hashchange", route);
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (GB.UI.closeAny()) {
        e.preventDefault();
        return;
      }
      if (!document.getElementById("createDialog").hidden) {
        e.preventDefault();
        GB.List.closeCreate();
        return;
      }
      if (GB.People && GB.People.isOpen()) {
        e.preventDefault();
        GB.People.close();
        return;
      }
      const settingsDlg = document.getElementById("parallelDialog");
      if (settingsDlg && !settingsDlg.hidden) {
        e.preventDefault();
        if (GB.Board.closeSettings) GB.Board.closeSettings(false);
        return;
      }
      const versionDlg = document.getElementById("versionDialog");
      if (versionDlg && !versionDlg.hidden) {
        e.preventDefault();
        if (GB.Board.closeVersion) GB.Board.closeVersion();
        return;
      }
      const cardDlg = document.getElementById("cardDialog");
      if (cardDlg && !cardDlg.hidden) {
        e.preventDefault();
        GB.Board.closeCardMenus();
        return;
      }
      if (e.target.closest("input, textarea, [contenteditable='true']")) return;
      GB.List.closeMenus();
      GB.Board.closeMenu();
      GB.Board.closeBoardMore();
      GB.Board.closeCardMenus();
      GB.Board.closeColMenus();
      GB.Board.closeTableColsMenu();
    });
    route();
    startDayWatch();
  }

  return { init: init, route: route, goList: goList, goBoard: goBoard };
})();

document.addEventListener("DOMContentLoaded", boot);
if (document.readyState !== "loading") boot();

function boot() {
  if (window.__gbBooted) return;
  window.__gbBooted = true;
  GB.App.init();
}
