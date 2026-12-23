GB.App = (function () {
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
        return;
      }
    }
    GB.currentId = null;
    show("list");
    GB.List.render();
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
