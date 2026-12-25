GB.Board = (function () {
  const MONTHS = GB.MONTHS;
  const COLORS = GB.COLORS;
  const STAGES = [
    { id: "wait", title: "待开始" },
    { id: "prod", title: "产品" },
    { id: "mid", title: "中间件" },
    { id: "dev", title: "开发" },
    { id: "test", title: "测试" },
    { id: "done", title: "完成" }
  ];
  const GANTT_LABEL_W = 200;
  const GANTT_FIT_DAYS = 61;
  const GANTT_ZOOM_MIN = 0.5;
  const GANTT_ZOOM_MAX = 4;
  const GANTT_ZOOM_STEP = 1.25;
  const TABLE_FIELDS = [
    { key: "done", label: "完成", className: "col-check", sort: "done" },
    { key: "text", label: "目标", className: "col-text", sort: "text", locked: true },
    { key: "note", label: "备注", className: "col-note" },
    { key: "month", label: "月份", className: "col-month", sort: "month" },
    { key: "version", label: "版本", className: "col-version", sort: "version" },
    { key: "people", label: "人员", className: "col-people" },
    { key: "url", label: "链接", className: "col-url" },
    { key: "devStart", label: "开发开始", className: "col-date", sort: "devStart" },
    { key: "testStart", label: "测试开始", className: "col-date", sort: "testStart" },
    { key: "predDevEnd", label: "预计开发完", className: "col-date", sort: "predDevEnd" },
    { key: "predTestEnd", label: "预计测试完", className: "col-date", sort: "predTestEnd" },
    { key: "color", label: "颜色", className: "col-color" },
    { key: "side", label: "闲时", className: "col-side", sort: "side" }
  ];

  let today = new Date();
  let year = today.getFullYear();
  let holdOpen = false;
  let pipeFold = {};
  let pinnedYear = null;
  let undoStack = [];
  let startIdx = 0;
  let endIdx = 0;
  let goals = [];
  let layout = "board";
  let searchQuery = "";
  let tableFilters = { overdue: false, thisMonth: true, unscheduled: false, noUrl: false, undone: true, version: false };
  let currentVersionId = "";
  let ganttFilterUndone = true;
  let ganttRange = null;
  let ganttZoom = 1;
  let ganttPaintDayW = 16;
  let ganttAnchor = null;
  let ganttResizeTimer = null;
  let tableSort = { key: "month", dir: 1 };
  let reqPop = null;
  let tableHidden = [];
  let tableAddMonthKey = null;
  let tableAddMonthPicker = null;
  let menuCloseGuardUntil = 0;
  let calendarViewMonth = "";
  let dueCalMonth = "";
  let dueCalSelected = "";
  let personalStatusFilters = [];
  let personalCategoryFilters = [];
  let cardDialogSnap = null;
  let settingsDialogSnap = null;
  let boardPaintLock = 0;

  function cloneJson(v) {
    return v == null ? v : JSON.parse(JSON.stringify(v));
  }

  function scheduleRevertRender() {
    if (boardPaintLock) return;
    const board = document.getElementById("viewBoard");
    if (!board || board.hidden) return;
    render();
  }

  function takeCardDialogSnap(g) {
    const p = GB.current();
    if (!g) {
      cardDialogSnap = null;
      return;
    }
    cardDialogSnap = {
      goalId: g.id,
      goal: cloneJson(g),
      monthParallel: cloneJson(p && p.monthParallel),
      undo: cloneJson(undoStack) || []
    };
  }

  function restoreCardDialogSnap() {
    const snap = cardDialogSnap;
    cardDialogSnap = null;
    if (!snap) return false;
    const g = goals.find(function (x) { return x.id === snap.goalId; });
    if (g && snap.goal) {
      Object.keys(g).forEach(function (key) { delete g[key]; });
      Object.assign(g, cloneJson(snap.goal));
    }
    const p = GB.current();
    if (p && snap.monthParallel) p.monthParallel = cloneJson(snap.monthParallel);
    undoStack = cloneJson(snap.undo) || [];
    save();
    return true;
  }

  function keepCardDialogSnap() {
    cardDialogSnap = null;
  }

  function revertCardDialogIfNeeded(except) {
    if (!cardDialogSnap) return false;
    if (except && except.dataset && except.dataset.id === cardDialogSnap.goalId) return false;
    return restoreCardDialogSnap();
  }

  function takeSettingsDialogSnap() {
    const p = GB.current();
    settingsDialogSnap = p ? {
      project: cloneJson(p),
      undo: cloneJson(undoStack) || [],
      holdOpen: holdOpen
    } : null;
  }

  function restoreSettingsDialogSnap() {
    const snap = settingsDialogSnap;
    settingsDialogSnap = null;
    if (!snap || !snap.project) return false;
    const idx = (GB.state.projects || []).findIndex(function (item) {
      return item.id === snap.project.id;
    });
    if (idx < 0) return false;
    GB.state.projects[idx] = cloneJson(snap.project);
    const p = GB.current();
    goals = p ? p.goals : [];
    holdOpen = snap.holdOpen === true;
    undoStack = cloneJson(snap.undo) || [];
    GB.save();
    return true;
  }

  function rebindFromState() {
    const p = GB.current();
    goals = p ? p.goals : [];
    holdOpen = !!(p && p.holdOpen);
  }

  function uid() {
    return GB.uid();
  }

  function save() {
    const p = GB.current();
    if (!p) return;
    p.goals = goals;
    p.holdOpen = holdOpen;
    p.monthParallel = GB.normalizeMonthParallel(p.monthParallel, goals, p);
    GB.save();
  }

  function makeSearchEmpty() {
    const empty = document.createElement("div");
    empty.className = "search-empty";
    const p = document.createElement("p");
    p.textContent = "无匹配结果";
    empty.appendChild(p);
    if (searchQuery.trim()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "icon-btn";
      btn.textContent = "清空搜索";
      btn.addEventListener("click", function () {
        searchQuery = "";
        const el = document.getElementById("boardSearch");
        if (el) el.value = "";
        render();
      });
      empty.appendChild(btn);
    }
    if (hasPersonalFilter()) {
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "icon-btn";
      clear.textContent = "清除筛选";
      clear.addEventListener("click", function () {
        clearPersonalFilters();
        render();
      });
      empty.appendChild(clear);
    }
    return empty;
  }

  function snapshotAssignees(g) {
    return GB.normalizeAssignees(g && g.assignees);
  }

  function restoreAssignees(g, rows) {
    if (!g) return;
    g.assignees = GB.normalizeAssignees(rows);
    GB.syncAssigneeEffort(g);
    GB.applySchedule(g);
  }

  function imeBusy(e) {
    return !!(e && (e.isComposing || e.keyCode === 229));
  }

  function bindNoteEnter(ta) {
    ta.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      ta.blur();
    });
  }

  function bindLineEnter(input, restore) {
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
        return;
      }
      if (e.key !== "Escape" || typeof restore !== "function") return;
      e.preventDefault();
      restore();
      input.blur();
    });
  }

  function pushPeopleUndo(g) {
    if (!g) return;
    pushUndo({ type: "people", id: g.id, prev: snapshotAssignees(g) });
  }

  function copyGoal(g) {
    const effort = GB.normalizeEffort(g);
    return {
      id: g.id,
      text: g.text,
      month: g.month,
      done: g.done,
      color: g.color,
      links: GB.goalLinks(g).map(function (link) {
        return { url: link.url, title: link.title || "", groupId: link.groupId || "" };
      }),
      linkGroupIds: (g.linkGroupIds || []).slice(),
      cardUrls: GB.normalizeCardUrls(g).slice(),
      note: g.note || "",
      effort: effort.effort,
      effortProd: effort.effortProd,
      effortMid: effort.effortMid,
      effortDev: effort.effortDev,
      effortTest: effort.effortTest,
      effortParallel: GB.parseEffortParallel(g.effortParallel),
      assignees: GB.normalizeAssignees(g.assignees),
      devStart: g.devStart || "",
      testStart: g.testStart || "",
      testStartLocked: !!g.testStartLocked,
      side: !!g.side,
      nextAction: g.nextAction || "",
      waitingOn: g.waitingOn || "",
      followUpDate: g.followUpDate || "",
      followDaily: !!g.followDaily && !g.followUpDate,
      category: g.category || "",
      versionId: g.versionId || "",
      order: g.order
    };
  }

  function blankGoal(text, month, order) {
    return {
      id: uid(),
      text: text,
      month: month,
      done: false,
      color: "",
      links: [],
      linkGroupIds: [],
      cardUrls: [],
      note: "",
      effort: 0,
      effortProd: 0,
      effortMid: 0,
      effortDev: 0,
      effortTest: 0,
      effortParallel: null,
      assignees: GB.defaultAssignees(GB.current()),
      devStart: "",
      testStart: "",
      testStartLocked: false,
      side: false,
      nextAction: "",
      waitingOn: "",
      followUpDate: "",
      followDaily: false,
      category: "",
      versionId: "",
      order: order
    };
  }

  function monthKey(y, m) {
    return GB.monthKey(y, m);
  }

  function ymIndex(y, m) {
    return y * 12 + (m - 1);
  }

  function fromIndex(i) {
    return { y: Math.floor(i / 12), m: (i % 12) + 1 };
  }

  function nowKey() {
    return monthKey(today.getFullYear(), today.getMonth() + 1);
  }

  function nowIdx() {
    return ymIndex(today.getFullYear(), today.getMonth() + 1);
  }

  function hasPersonStart(g) {
    return GB.personSegments(g).some(function (s) { return s.start; });
  }

  function isPersonal() {
    return !!(GB.current() && GB.current().personal);
  }

  function isOverdue(g) {
    if (g.done) return false;
    if (isPersonal()) return !!g.followUpDate && todayIso() > g.followUpDate;
    if (g.side) return false;
    const end = GB.scheduleOf(g).cardEnd;
    if (end) return todayIso() > end;
    return !!g.month && g.month < nowKey();
  }

  function isUnscheduled(g) {
    return !g.done && !g.side && !hasPersonStart(g);
  }

  function todayIso() {
    return toIso(today.getFullYear(), today.getMonth() + 1, today.getDate());
  }

  function stageOf(g) {
    if (g.side) return "";
    if (g.done) return "done";
    const segs = GB.personSegments(g).filter(function (s) { return s.start; });
    if (!segs.length) return "wait";
    const day = todayIso();
    const rank = { prod: 0, mid: 1, dev: 2, test: 3 };
    const toStage = { prod: "prod", mid: "mid", dev: "dev", test: "test" };
    function pick(role) {
      return toStage[role] || "wait";
    }
    let best = "";
    let bestRank = -1;
    segs.forEach(function (s) {
      const end = s.end || s.start;
      if (day < s.start || day > end) return;
      const r = rank[s.role] != null ? rank[s.role] : -1;
      if (r > bestRank) {
        bestRank = r;
        best = s.role;
      }
    });
    if (best) return pick(best);
    let last = "";
    let lastEnd = "";
    segs.forEach(function (s) {
      const end = s.end || s.start;
      if (end > day) return;
      if (!lastEnd || end > lastEnd || (end === lastEnd && (rank[s.role] || 0) > (rank[last] || 0))) {
        last = s.role;
        lastEnd = end;
      }
    });
    return last ? pick(last) : "wait";
  }

  function sortGoals(list) {
    return list.sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      return a.order - b.order;
    });
  }

  function sortPipelineGoals(list) {
    return list.sort(function (a, b) {
      const am = a.month || "9999-99";
      const bm = b.month || "9999-99";
      if (am !== bm) return am < bm ? -1 : 1;
      return a.order - b.order;
    });
  }

  function matchesSearch(g) {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return ((g.text || "") + "\n" + (g.note || "") + "\n" + (g.nextAction || "") + "\n" + (g.waitingOn || "") + "\n" + (g.category || "")).toLowerCase().indexOf(q) !== -1;
  }

  function hasPersonalFilter() {
    return personalStatusFilters.length + personalCategoryFilters.length > 0;
  }

  function clearPersonalFilters() {
    personalStatusFilters = [];
    personalCategoryFilters = [];
  }

  function matchesPersonalStatus(g) {
    if (!personalStatusFilters.length) return true;
    if (g.done) return false;
    const day = todayIso();
    return personalStatusFilters.some(function (key) {
      if (key === "unscheduled") return !g.followUpDate && !g.followDaily;
      if (key === "daily") return !!g.followDaily && !g.followUpDate;
      if (key === "dated") return !!g.followUpDate;
      if (key === "overdue") return !!g.followUpDate && day > g.followUpDate;
      return false;
    });
  }

  function matchesPersonalCategory(g) {
    if (!personalCategoryFilters.length) return true;
    return personalCategoryFilters.indexOf(g.category || "") >= 0;
  }

  function matchesPersonalFilter(g) {
    if (!isPersonal()) return true;
    return matchesPersonalStatus(g) && matchesPersonalCategory(g);
  }

  function matchesBoard(g) {
    return matchesSearch(g) && matchesPersonalFilter(g);
  }

  function monthHasWork(key) {
    return goals.some(function (g) {
      if (g.done || !matchesSearch(g)) return false;
      if (g.month === key) return true;
      return !g.side && GB.occupancyInMonth(g, key) > 0;
    });
  }

  function shouldRenderMonth(y, m) {
    if (pinnedYear === y) return true;
    const key = monthKey(y, m);
    if (inPlanSpan(key)) return true;
    const i = ymIndex(y, m);
    if (i >= nowIdx()) return true;
    return monthHasWork(key);
  }

  function eachGoalMonthIndex(g, fn) {
    if (g.month) {
      const parts = g.month.split("-").map(Number);
      fn(ymIndex(parts[0], parts[1]), !g.done);
    }
    if (g.side || !g.month || g.done) return;
    GB.occupiedMonths(g).forEach(function (key) {
      if (key === g.month) return;
      const parts = key.split("-").map(Number);
      fn(ymIndex(parts[0], parts[1]), true);
    });
  }

  function earliestFloor() {
    let floor = nowIdx();
    if (pinnedYear != null) floor = Math.min(floor, ymIndex(pinnedYear, 1));
    goals.forEach(function (g) {
      eachGoalMonthIndex(g, function (i, open) {
        if (open && i < floor) floor = i;
      });
    });
    return floor;
  }

  function initRange() {
    startIdx = nowIdx();
    endIdx = ymIndex(today.getFullYear() + 1, 12);
    goals.forEach(function (g) {
      eachGoalMonthIndex(g, function (i, open) {
        if (i < startIdx && open) startIdx = i;
        if (i > endIdx) endIdx = i + 3;
      });
    });
    const through = planThroughKey();
    if (through) {
      const p = through.split("-").map(Number);
      const i = ymIndex(p[0], p[1]);
      if (i < startIdx) startIdx = i;
      if (i > endIdx) endIdx = i + 1;
    }
  }

  function inMonth(g, key) {
    return g.month === key;
  }

  function unassigned() {
    return sortGoals(goals.filter(function (g) { return !g.month && matchesSearch(g); }));
  }

  function continuationItemsFor(key) {
    return goals.filter(function (g) {
      if (!matchesSearch(g) || g.done || g.side || !g.month || g.month === key) return false;
      return GB.occupancyInMonth(g, key) > 0;
    }).sort(function (a, b) {
      if (a.month !== b.month) return a.month < b.month ? -1 : 1;
      return a.order - b.order;
    });
  }

  function itemsFor(key) {
    const home = sortGoals(goals.filter(function (g) {
      return g.month === key && matchesSearch(g);
    }));
    return home.concat(continuationItemsFor(key));
  }

  function monthTitle(y, m) {
    return m === 1 ? y + "年1月" : MONTHS[m - 1];
  }

  function makeMonthCol(y, m) {
    const nowY = today.getFullYear();
    const nowM = today.getMonth() + 1;
    return makeCol(
      monthTitle(y, m),
      monthKey(y, m),
      itemsFor(monthKey(y, m)),
      y === nowY && m === nowM
    );
  }

  function scrollColToLeft(col) {
    const board = document.getElementById("board");
    if (!col || !board) return;
    const hold = board.querySelector(".col.hold");
    const gap = 10;
    const left = hold ? hold.getBoundingClientRect().right + gap : board.getBoundingClientRect().left + 16;
    board.scrollLeft += col.getBoundingClientRect().left - left;
  }

  function projectVersions() {
    const p = GB.current();
    return (p && p.versions) || [];
  }

  function currentVersion() {
    return GB.versionById(GB.current(), currentVersionId);
  }

  function versionNumberOf(g) {
    const ver = GB.versionById(GB.current(), g && g.versionId);
    return ver ? ver.number : "";
  }

  function versionHueOf(g) {
    const ver = GB.versionById(GB.current(), g && g.versionId);
    return ver ? GB.parseVersionHue(ver.hue) : "";
  }

  function applyVersionHue(el, hue) {
    if (!el) return;
    const next = GB.parseVersionHue(hue);
    if (next) el.dataset.hue = next;
    else delete el.dataset.hue;
  }

  function snapshotVersionState() {
    return {
      versions: GB.cloneVersions(projectVersions()),
      goals: goals.map(function (g) { return { id: g.id, versionId: g.versionId || "" }; }),
      currentVersionId: currentVersionId
    };
  }

  function reconcileVersions() {
    const p = GB.current();
    if (!p) return;
    p.goals = goals;
    GB.reconcileProjectVersions(p);
    if (currentVersionId && !GB.versionById(p, currentVersionId)) currentVersionId = "";
    if (!currentVersionId) tableFilters.version = false;
  }

  function setGoalVersion(g, versionId) {
    const next = versionId || "";
    if ((g.versionId || "") === next) return false;
    if (next) {
      const ver = GB.versionById(GB.current(), next);
      if (!GB.goalFitsVersion(g, ver)) return false;
    }
    pushUndo({ type: "goal-version", id: g.id, prev: g.versionId || "" });
    g.versionId = next;
    save();
    return true;
  }

  function selectVersion(id) {
    const next = id && id === currentVersionId ? "" : (id || "");
    currentVersionId = next;
    if (currentVersionId) {
      tableFilters.version = true;
      tableFilters.thisMonth = false;
    } else {
      tableFilters.version = false;
    }
    render();
  }

  function monthLabelShort(key) {
    if (!key) return "待分配";
    return monthLabel(key);
  }

  function versionSpanLabel(ver) {
    if (!ver) return "";
    if (ver.startMonth === ver.endMonth) return monthLabel(ver.startMonth);
    return monthLabel(ver.startMonth) + "–" + monthLabel(ver.endMonth);
  }

  function versionPanelGoals(ver) {
    return goals.filter(function (g) {
      if (!matchesSearch(g)) return false;
      if (g.versionId === ver.id) return true;
      if (!g.month) return !g.versionId;
      return GB.monthInSpan(g.month, ver.startMonth, ver.endMonth);
    }).sort(function (a, b) {
      const am = a.month || "9999-99";
      const bm = b.month || "9999-99";
      if (am !== bm) return am < bm ? -1 : 1;
      return a.order - b.order;
    });
  }

  function syncVersionChrome() {
    const personal = isPersonal();
    const showRail = !personal && layout === "board";
    const rail = document.getElementById("versionRailWrap");
    const panel = document.getElementById("versionPanel");
    const addBtn = document.getElementById("newVersionBtn");
    if (rail) rail.hidden = !showRail;
    if (addBtn) addBtn.hidden = personal || layout === "pipeline" || layout === "gantt" || layout === "category";
    if (panel) panel.hidden = !(showRail && currentVersion());
    const chip = document.getElementById("tableVersionFilter");
    const ver = currentVersion();
    if (chip) {
      chip.hidden = !(layout === "table" && ver);
      chip.classList.toggle("on", !!tableFilters.version);
      chip.textContent = ver ? "当前版本 " + ver.number : "当前版本";
    }
  }

  function paintVersionRail() {
    const wrap = document.getElementById("versionRailWrap");
    const rail = document.getElementById("versionRail");
    const hold = document.getElementById("versionRailHold");
    const board = document.getElementById("board");
    if (!wrap || !rail || !board || wrap.hidden) return;
    const holdCol = board.querySelector(".col.hold");
    const cols = [...board.querySelectorAll(".col:not(.hold)")];
    const holdW = holdCol ? holdCol.getBoundingClientRect().width : 296;
    if (hold) {
      hold.style.flexBasis = holdW + "px";
      hold.style.minWidth = holdW + "px";
      hold.classList.toggle("collapsed", !!(holdCol && holdCol.classList.contains("collapsed")));
      hold.textContent = holdCol && holdCol.classList.contains("collapsed") ? "" : "版本";
    }
    const keys = cols.map(function (c) { return c.dataset.month; });
    const colW = cols[0] ? cols[0].getBoundingClientRect().width : 280;
    rail.style.width = Math.max(board.scrollWidth - holdW, cols.length * colW) + "px";
    rail.innerHTML = "";
    const versions = projectVersions();
    if (!versions.length) {
      const empty = document.createElement("div");
      empty.className = "version-rail-empty";
      empty.textContent = "还没有版本，可点「新建版本」";
      rail.appendChild(empty);
      rail.style.height = "36px";
      syncVersionRailScroll();
      return;
    }
    const lanes = [];
    versions.forEach(function (ver) {
      let start = keys.indexOf(ver.startMonth);
      let end = keys.indexOf(ver.endMonth);
      if (start < 0 && end < 0) {
        const first = keys[0];
        const last = keys[keys.length - 1];
        if (!first || ver.endMonth < first || ver.startMonth > last) return;
        start = ver.startMonth < first ? 0 : keys.findIndex(function (k) { return k >= ver.startMonth; });
        end = ver.endMonth > last ? keys.length - 1 : keys.length - 1 - keys.slice().reverse().findIndex(function (k) { return k <= ver.endMonth; });
      } else {
        if (start < 0) start = 0;
        if (end < 0) end = keys.length - 1;
      }
      if (start < 0 || end < 0 || end < start) return;
      let lane = 0;
      while (lanes[lane] && lanes[lane] > start) lane++;
      lanes[lane] = end + 1;
      const bar = document.createElement("button");
      bar.type = "button";
      bar.className = "version-bar" + (ver.id === currentVersionId ? " on" : "");
      bar.dataset.id = ver.id;
      applyVersionHue(bar, ver.hue);
      bar.style.left = (start * colW + 8) + "px";
      bar.style.width = Math.max(48, (end - start + 1) * colW - 16) + "px";
      bar.style.top = (8 + lane * 30) + "px";
      bar.title = ver.number + " · " + versionSpanLabel(ver);
      const left = document.createElement("span");
      left.className = "version-handle";
      left.dataset.edge = "start";
      const mark = document.createElement("span");
      mark.className = "version-hue";
      mark.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = "version-label";
      label.textContent = ver.number;
      const right = document.createElement("span");
      right.className = "version-handle";
      right.dataset.edge = "end";
      bar.append(left, mark, label, right);
      bar.addEventListener("click", function (e) {
        if (versionDragSuppressClick) {
          versionDragSuppressClick = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (e.target.classList.contains("version-handle")) return;
        selectVersion(ver.id);
      });
      bindVersionHandle(bar, ver, keys, colW);
      rail.appendChild(bar);
    });
    rail.style.height = (16 + Math.max(1, lanes.length) * 30) + "px";
    syncVersionRailScroll();
  }

  let versionDragSuppressClick = false;

  function versionMonthCols() {
    return [...document.querySelectorAll("#board .col:not(.hold)")].map(function (col) {
      return { key: col.dataset.month, rect: col.getBoundingClientRect() };
    });
  }

  function hideVersionDragHint() {
    const hint = document.getElementById("versionDragHint");
    if (hint) hint.hidden = true;
  }

  function showVersionDragHint(bar, edge, monthKey) {
    const hint = document.getElementById("versionDragHint");
    const chip = document.getElementById("versionDragChip");
    const guide = document.getElementById("versionDragGuide");
    const board = document.getElementById("boardStage");
    if (!hint || !chip || !guide || !bar) return;
    applyVersionHue(hint, bar.dataset.hue);
    const barRect = bar.getBoundingClientRect();
    const boardRect = (board || bar).getBoundingClientRect();
    const x = edge === "start" ? barRect.left : barRect.right;
    chip.textContent = monthLabel(monthKey);
    chip.style.left = x + "px";
    chip.style.top = (barRect.bottom + 4) + "px";
    guide.style.left = x + "px";
    guide.style.top = barRect.top + "px";
    guide.style.height = Math.max(barRect.height, boardRect.bottom - barRect.top) + "px";
    hint.hidden = false;
    const chipRect = chip.getBoundingClientRect();
    if (chipRect.left < 8) chip.style.left = (x + (8 - chipRect.left)) + "px";
    else if (chipRect.right > window.innerWidth - 8) {
      chip.style.left = (x - (chipRect.right - (window.innerWidth - 8))) + "px";
    }
  }

  function closestVersionEdge(edgeX, cols, edge) {
    let best = 0;
    let dist = Infinity;
    cols.forEach(function (col, i) {
      const d = Math.abs(edgeX - (edge === "start" ? col.rect.left : col.rect.right));
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  }

  function bindVersionHandle(bar, ver, keys, colW) {
    bar.querySelectorAll(".version-handle").forEach(function (handle) {
      handle.addEventListener("pointerdown", function (e) {
        if (e.button != null && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const edge = handle.dataset.edge;
        const origStart = ver.startMonth;
        const origEnd = ver.endMonth;
        const origLeft = bar.offsetLeft;
        const origWidth = bar.offsetWidth;
        const label = bar.querySelector(".version-label");
        let cols = versionMonthCols();
        if (!cols.length) return;
        const startGrab = keys.indexOf(origStart);
        const endGrab = keys.indexOf(origEnd);
        const startIndex = startGrab < 0 ? (origStart < keys[0] ? 0 : keys.length - 1) : startGrab;
        const endIndex = endGrab < 0 ? (origEnd > keys[keys.length - 1] ? keys.length - 1 : 0) : endGrab;
        const anchor = edge === "start" ? cols[startIndex].rect.left : cols[endIndex].rect.right;
        const grabOffset = e.clientX - anchor;
        let nextStart = origStart;
        let nextEnd = origEnd;
        let moved = false;
        let lastX = e.clientX;
        let scrollRaf = 0;
        let done = false;
        bar.classList.add("dragging");
        try { handle.setPointerCapture(e.pointerId); } catch (err) {}
        applyPreview(e.clientX);

        function railLeft() {
          return document.getElementById("versionRail").getBoundingClientRect().left;
        }

        function applyPreview(clientX) {
          cols = versionMonthCols();
          if (!cols.length) return;
          const edgeX = clientX - grabOffset;
          let startIdx = startIndex;
          let endIdx = endIndex;
          if (edge === "start") {
            startIdx = closestVersionEdge(edgeX, cols, "start");
            if (startIdx > endIndex) startIdx = endIndex;
            nextStart = startGrab < 0 && startIdx === startIndex ? origStart : (cols[startIdx].key || origStart);
            nextEnd = origEnd;
          } else {
            endIdx = closestVersionEdge(edgeX, cols, "end");
            if (endIdx < startIndex) endIdx = startIndex;
            nextEnd = endGrab < 0 && endIdx === endIndex ? origEnd : (cols[endIdx].key || origEnd);
            nextStart = origStart;
          }
          if (nextStart > nextEnd) {
            if (edge === "start") nextStart = nextEnd;
            else nextEnd = nextStart;
          }
          const railX = railLeft();
          if (edge === "start") {
            const right = origLeft + origWidth;
            let left = edgeX - railX - 8;
            const minLeft = 0;
            const maxLeft = right - 48;
            if (left < minLeft) left = minLeft;
            if (left > maxLeft) left = maxLeft;
            bar.style.left = left + "px";
            bar.style.width = Math.max(48, right - left) + "px";
          } else {
            let width = edgeX - railX + 8 - origLeft;
            const maxWidth = document.getElementById("versionRail").clientWidth - origLeft;
            if (width < 48) width = 48;
            if (width > maxWidth) width = maxWidth;
            bar.style.width = width + "px";
          }
          if (label) label.textContent = ver.number + " · " + versionSpanLabel({ startMonth: nextStart, endMonth: nextEnd });
          bar.title = ver.number + " · " + versionSpanLabel({ startMonth: nextStart, endMonth: nextEnd });
          showVersionDragHint(bar, edge, edge === "start" ? nextStart : nextEnd);
        }

        function autoScroll() {
          scrollRaf = 0;
          const board = document.getElementById("board");
          const scroll = document.getElementById("versionRailScroll");
          if (!board || !scroll) return;
          const box = scroll.getBoundingClientRect();
          let delta = 0;
          if (lastX > box.right - 36) delta = 18;
          else if (lastX < box.left + 36) delta = -18;
          if (!delta) return;
          board.scrollLeft += delta;
          syncVersionRailScroll();
          applyPreview(lastX);
          scrollRaf = requestAnimationFrame(autoScroll);
        }

        function onMove(ev) {
          if (Math.abs(ev.clientX - e.clientX) > 3) moved = true;
          lastX = ev.clientX;
          applyPreview(ev.clientX);
          if (!scrollRaf) scrollRaf = requestAnimationFrame(autoScroll);
        }

        function finish() {
          if (done) return;
          done = true;
          if (scrollRaf) cancelAnimationFrame(scrollRaf);
          handle.removeEventListener("pointermove", onMove);
          handle.removeEventListener("pointerup", onUp);
          handle.removeEventListener("pointercancel", onUp);
          bar.classList.remove("dragging");
          hideVersionDragHint();
          if (moved) versionDragSuppressClick = true;
          ver.startMonth = nextStart;
          ver.endMonth = nextEnd;
          if (ver.startMonth === origStart && ver.endMonth === origEnd) {
            paintVersionRail();
            return;
          }
          const before = snapshotVersionState();
          before.versions = before.versions.map(function (row) {
            if (row.id !== ver.id) return row;
            return { id: row.id, number: row.number, startMonth: origStart, endMonth: origEnd, hue: row.hue || "" };
          });
          const clash = projectVersions().some(function (other) {
            return other.id !== ver.id && other.hue === ver.hue && GB.versionsOverlap(other, ver);
          });
          if (clash || !GB.parseVersionHue(ver.hue)) ver.hue = GB.pickVersionHue(projectVersions(), ver);
          reconcileVersions();
          pushUndo({ type: "versions", versions: before.versions, goals: before.goals, currentVersionId: before.currentVersionId });
          save();
          render();
        }

        function onUp() {
          finish();
        }

        handle.addEventListener("pointermove", onMove);
        handle.addEventListener("pointerup", onUp);
        handle.addEventListener("pointercancel", onUp);
      });
    });
  }

  function syncVersionRailScroll() {
    const board = document.getElementById("board");
    const scroll = document.getElementById("versionRailScroll");
    if (board && scroll) scroll.scrollLeft = board.scrollLeft;
  }

  function paintVersionPanel() {
    const panel = document.getElementById("versionPanel");
    const ver = currentVersion();
    if (!panel) return;
    if (!ver || layout !== "board" || isPersonal()) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    panel.innerHTML = "";
    const head = document.createElement("div");
    head.className = "version-panel-head";
    const title = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = ver.number;
    const span = document.createElement("button");
    span.type = "button";
    span.className = "version-span-btn";
    span.textContent = versionSpanLabel(ver);
    span.title = "编辑版本";
    span.addEventListener("click", function () { openVersionDialog(ver); });
    title.append(strong, span);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "icon-btn";
    close.textContent = "显示全部";
    close.addEventListener("click", function () { selectVersion(""); });
    head.append(title, close);
    const lead = document.createElement("p");
    lead.className = "version-panel-lead";
    lead.textContent = "勾选后写入该目标的版本号";
    const list = document.createElement("div");
    list.className = "version-panel-list";
    versionPanelGoals(ver).forEach(function (g) {
      const row = document.createElement("label");
      row.className = "version-panel-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = g.versionId === ver.id;
      const canFit = GB.goalFitsVersion(g, ver);
      box.disabled = !canFit;
      box.addEventListener("change", function () {
        if (box.checked) setGoalVersion(g, ver.id);
        else if (g.versionId === ver.id) setGoalVersion(g, "");
        render();
      });
      const text = document.createElement("span");
      text.textContent = g.text;
      const meta = document.createElement("small");
      const other = versionNumberOf(g);
      meta.textContent = monthLabelShort(g.month) + (other && g.versionId !== ver.id ? " · " + other : "") + (!canFit ? " · 先排进该版本的月份" : "");
      text.appendChild(meta);
      row.append(box, text);
      list.appendChild(row);
    });
    const actions = document.createElement("div");
    actions.className = "version-panel-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "icon-btn";
    edit.textContent = "编辑";
    edit.addEventListener("click", function () { openVersionDialog(ver); });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "icon-btn";
    del.textContent = "删除版本";
    del.addEventListener("click", function () { requestDeleteVersion(ver); });
    actions.append(edit, del);
    panel.append(head, lead, list, actions);
  }

  async function requestDeleteVersion(ver) {
    const n = goals.filter(function (g) { return g.versionId === ver.id; }).length;
    if (n) {
      const ok = await GB.UI.confirm({
        title: "删除版本",
        lead: "删除「" + ver.number + "」？\n里面 " + n + " 条目标会变成未进版本。",
        ok: "删除",
        danger: true
      });
      if (!ok) return;
    }
    const before = snapshotVersionState();
    const p = GB.current();
    if (p) p.versions = projectVersions().filter(function (v) { return v.id !== ver.id; });
    goals.forEach(function (g) {
      if (g.versionId === ver.id) g.versionId = "";
    });
    if (currentVersionId === ver.id) currentVersionId = "";
    pushUndo({ type: "versions", versions: before.versions, goals: before.goals, currentVersionId: before.currentVersionId });
    save();
    render();
  }

  let versionStartPicker = null;
  let versionEndPicker = null;
  let versionStartMonth = "";
  let versionEndMonth = "";
  let editingVersionId = "";

  function ensureVersionMonthPickers() {
    if (versionStartPicker) return;
    versionStartPicker = makeMonthPicker(function (key) {
      versionStartMonth = key || "";
    }, { allowEmpty: false, fullLabel: true, caret: true, ariaLabel: "开始月" });
    versionEndPicker = makeMonthPicker(function (key) {
      versionEndMonth = key || "";
    }, { allowEmpty: false, fullLabel: true, caret: true, ariaLabel: "结束月" });
    document.getElementById("versionStartMount").appendChild(versionStartPicker.el);
    document.getElementById("versionEndMount").appendChild(versionEndPicker.el);
  }

  function openVersionDialog(ver) {
    const dlg = document.getElementById("versionDialog");
    const err = document.getElementById("versionError");
    const editing = ver && ver.id ? ver : null;
    const start = editing ? editing.startMonth : nowKey();
    const end = editing ? editing.endMonth : nowKey();
    editingVersionId = editing ? editing.id : "";
    ensureVersionMonthPickers();
    document.getElementById("versionTitle").textContent = editing ? "编辑版本" : "新建版本";
    document.getElementById("versionSubmit").textContent = editing ? "保存" : "创建";
    document.getElementById("versionNumber").value = editing ? editing.number : "";
    versionStartMonth = start;
    versionEndMonth = end;
    versionStartPicker.set(start);
    versionEndPicker.set(end);
    if (err) err.hidden = true;
    dlg.hidden = false;
    document.getElementById("versionNumber").focus();
  }

  function closeVersionDialog() {
    closeDatePops();
    editingVersionId = "";
    document.getElementById("versionDialog").hidden = true;
  }

  function submitVersionDialog(e) {
    e.preventDefault();
    const number = GB.parseVersionNumber(document.getElementById("versionNumber").value);
    let start = GB.parseMonthKey(versionStartMonth);
    let end = GB.parseMonthKey(versionEndMonth);
    const err = document.getElementById("versionError");
    const editing = editingVersionId ? GB.versionById(GB.current(), editingVersionId) : null;
    const clash = GB.versionByNumber(GB.current(), number);
    if (!number || !start || !end || start > end || (clash && (!editing || clash.id !== editing.id))) {
      if (err) {
        err.hidden = false;
        err.textContent = clash && (!editing || clash.id !== editing.id) ? "这个版本号已经有了" : "请填写版本号，并保证结束月不早于开始月";
      }
      return;
    }
    const before = snapshotVersionState();
    const p = GB.current();
    if (editing) {
      editing.number = number;
      editing.startMonth = start;
      editing.endMonth = end;
      const hueClash = projectVersions().some(function (other) {
        return other.id !== editing.id && other.hue === editing.hue && GB.versionsOverlap(other, editing);
      });
      if (hueClash || !GB.parseVersionHue(editing.hue)) editing.hue = GB.pickVersionHue(projectVersions(), editing);
      p.versions = GB.normalizeVersions(projectVersions());
      reconcileVersions();
      pushUndo({ type: "versions", versions: before.versions, goals: before.goals, currentVersionId: before.currentVersionId });
      closeVersionDialog();
      currentVersionId = editing.id;
      save();
      render();
      return;
    }
    const ver = { id: uid(), number: number, startMonth: start, endMonth: end };
    ver.hue = GB.pickVersionHue(projectVersions(), ver);
    p.versions = GB.normalizeVersions(projectVersions().concat([ver]));
    pushUndo({ type: "versions", versions: before.versions, goals: before.goals, currentVersionId: before.currentVersionId });
    closeVersionDialog();
    currentVersionId = ver.id;
    tableFilters.version = true;
    tableFilters.thisMonth = false;
    save();
    render();
  }

  function makeVersionPicker(g) {
    const sel = document.createElement("select");
    sel.className = "table-month";
    sel.setAttribute("aria-label", "版本");
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "未进版本";
    sel.appendChild(empty);
    projectVersions().forEach(function (ver) {
      const opt = document.createElement("option");
      opt.value = ver.id;
      opt.textContent = ver.number;
      opt.disabled = !GB.goalFitsVersion(g, ver);
      sel.appendChild(opt);
    });
    sel.value = g.versionId || "";
    applyVersionHue(sel, versionHueOf(g));
    sel.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    sel.addEventListener("change", function () {
      setGoalVersion(g, sel.value);
      render();
    });
    GB.Drop.enhance(sel);
    return sel;
  }

  function render(scrollToNow) {
    const nested = boardPaintLock > 0;
    if (!nested) boardPaintLock++;
    try {
      renderNow(scrollToNow);
    } finally {
      if (!nested) boardPaintLock--;
    }
  }

  function renderNow(scrollToNow) {
    closeReqPop();
    closeDatePops();
    if (GB.Drop) GB.Drop.close();
    GB.Tip.hide();
    reconcileVersions();
    syncLayoutChrome();
    syncVersionChrome();
    const boardEl = document.getElementById("board");
    if (boardEl) boardEl.classList.remove("categories");
    if (layout === "table") {
      renderTable();
      paintVersionPanel();
      return;
    }
    if (layout === "pipeline") {
      renderPipeline();
      paintVersionPanel();
      return;
    }
    if (layout === "gantt") {
      renderGantt(scrollToNow);
      paintVersionPanel();
      return;
    }
    if (layout === "category") {
      renderCategories();
      paintVersionPanel();
      return;
    }
    const board = document.getElementById("board");
    board.classList.remove("pipeline");
    const keepLeft = board.scrollLeft;
    board.innerHTML = "";
    board.appendChild(makeCol("待分配", null, unassigned(), false));
    let lastY = null;
    for (let i = startIdx; i <= endIdx; i++) {
      const pos = fromIndex(i);
      if (!shouldRenderMonth(pos.y, pos.m)) continue;
      if (searchQuery.trim() && !itemsFor(monthKey(pos.y, pos.m)).length) continue;
      const col = makeMonthCol(pos.y, pos.m);
      if (pos.y !== lastY) col.classList.add("year-start");
      lastY = pos.y;
      board.appendChild(col);
    }
    if (searchQuery.trim() && !board.querySelector(".card")) {
      board.appendChild(makeSearchEmpty());
    }

    if (scrollToNow) {
      const nowCol = board.querySelector(".col.now");
      if (nowCol) scrollColToLeft(nowCol);
      else board.scrollLeft = 0;
    } else {
      board.scrollLeft = keepLeft;
    }
    syncYearLabel();
    paintVersionRail();
    paintVersionPanel();
    applyVersionFocus();
  }

  function applyVersionFocus() {
    if (!currentVersionId || layout !== "board") return;
    document.querySelectorAll("#board .card").forEach(function (card) {
      const g = goals.find(function (x) { return x.id === card.dataset.id; });
      const on = !!(g && g.versionId === currentVersionId);
      card.classList.toggle("version-hit", on);
      card.classList.toggle("version-dim", !on);
    });
  }

  function renderPipeline() {
    syncLayoutChrome();
    const board = document.getElementById("board");
    const keepLeft = board.scrollLeft;
    board.classList.add("pipeline");
    board.innerHTML = "";
    STAGES.forEach(function (s) {
      const items = sortPipelineGoals(goals.filter(function (g) {
        return stageOf(g) === s.id && matchesSearch(g);
      }));
      const col = makeCol(s.title, s.id, items, false, "stage");
      if (s.id === "done") col.classList.add("past");
      board.appendChild(col);
    });
    if (searchQuery.trim() && !board.querySelector(".card")) {
      board.appendChild(makeSearchEmpty());
    }
    board.scrollLeft = keepLeft;
  }

  function syncYearLabel() {
    if (layout === "gantt") {
      syncGanttYearFromScroll();
      return;
    }
    if (layout !== "board") return;
    const board = document.getElementById("board");
    const hold = board.querySelector(".col.hold");
    const left = (hold ? hold.getBoundingClientRect().right : board.getBoundingClientRect().left) + 8;
    const cols = [...board.querySelectorAll(".col:not(.hold)")];
    const label = document.getElementById("yearLabel");
    for (const col of cols) {
      if (col.getBoundingClientRect().right > left) {
        const y = parseInt(col.dataset.month, 10);
        if (y) {
          year = y;
          label.textContent = y;
        }
        break;
      }
    }
    const pinned = pinnedYear != null && pinnedYear === year;
    label.classList.toggle("pinned", pinned);
    label.title = pinned ? "收起该年空月份" : "显示该年全部月份";
  }

  function extendIfNeeded() {
    if (layout !== "board") return;
    const board = document.getElementById("board");
    if (board.scrollLeft + board.clientWidth > board.scrollWidth - 500) {
      const from = endIdx + 1;
      endIdx += 6;
      let lastY = null;
      const lastCol = [...board.querySelectorAll(".col:not(.hold)")].pop();
      if (lastCol) lastY = parseInt(lastCol.dataset.month, 10);
      for (let i = from; i <= endIdx; i++) {
        const pos = fromIndex(i);
        if (!shouldRenderMonth(pos.y, pos.m)) continue;
        if (searchQuery.trim() && !itemsFor(monthKey(pos.y, pos.m)).length) continue;
        const col = makeMonthCol(pos.y, pos.m);
        if (pos.y !== lastY) col.classList.add("year-start");
        lastY = pos.y;
        board.appendChild(col);
      }
    }
    if (board.scrollLeft < 220) {
      const floor = earliestFloor();
      if (startIdx <= floor) return;
      const n = 6;
      const oldStart = startIdx;
      startIdx = Math.max(floor, startIdx - n);
      const hold = board.querySelector(".col.hold");
      const before = board.scrollWidth;
      const frag = document.createDocumentFragment();
      let lastY = null;
      for (let i = startIdx; i < oldStart; i++) {
        const pos = fromIndex(i);
        if (!shouldRenderMonth(pos.y, pos.m)) continue;
        if (searchQuery.trim() && !itemsFor(monthKey(pos.y, pos.m)).length) continue;
        const col = makeMonthCol(pos.y, pos.m);
        if (pos.y !== lastY) col.classList.add("year-start");
        lastY = pos.y;
        frag.appendChild(col);
      }
      if (frag.childNodes.length) {
        hold.after(frag);
        board.scrollLeft += board.scrollWidth - before;
      }
    }
  }

  function jumpToYear(y) {
    year = y;
    document.getElementById("yearLabel").textContent = y;
    if (layout === "gantt") {
      const range = ganttRange || ganttAxisRange();
      const minY = parseInt(range.start.slice(0, 4), 10);
      const maxY = parseInt(range.end.slice(0, 4), 10);
      if (y < minY || y > maxY) {
        year = y < minY ? minY : maxY;
        document.getElementById("yearLabel").textContent = year;
        syncGanttYearNav();
        return;
      }
      scrollGanttToYear(y);
      return;
    }
    pinnedYear = y;
    const jan = ymIndex(y, 1);
    if (jan < startIdx) startIdx = jan;
    if (jan + 11 > endIdx) endIdx = jan + 11;
    render();
    const col = document.querySelector('[data-month="' + monthKey(y, 1) + '"]')
      || document.querySelector('[data-month^="' + y + '-"]');
    if (col) scrollColToLeft(col);
    year = y;
    document.getElementById("yearLabel").textContent = y;
    syncYearLabel();
  }

  function toggleYearPin() {
    if (layout === "gantt") return;
    if (pinnedYear === year) {
      pinnedYear = null;
      render();
      const col = document.querySelector('[data-month^="' + year + '-"]');
      if (col) scrollColToLeft(col);
    } else {
      jumpToYear(year);
    }
  }

  function jumpToNow() {
    if (layout === "gantt") {
      year = today.getFullYear();
      renderGantt(true);
      return;
    }
    pinnedYear = null;
    const nowY = today.getFullYear();
    const idx = nowIdx();
    if (idx < startIdx) startIdx = ymIndex(nowY, 1);
    if (idx > endIdx) endIdx = ymIndex(nowY, 12);
    render();
    const col = document.querySelector('[data-month="' + nowKey() + '"]');
    if (col) {
      scrollColToLeft(col);
      col.classList.remove("arrive");
      void col.offsetWidth;
      col.classList.add("arrive");
    }
    year = nowY;
    document.getElementById("yearLabel").textContent = nowY;
  }

  function makeCol(title, key, items, isNow, mode) {
    const isStage = mode === "stage";
    const isHold = !isStage && key === null;
    const stageCollapsed = isStage && (
      pipeFold[key] === true
      || (pipeFold[key] !== false && (key === "done" || !items.length))
    );
    const col = document.createElement("section");
    col.className = "col"
      + (isHold ? " hold" : "")
      + (isNow ? " now" : "")
      + (isHold && !holdOpen ? " collapsed" : "")
      + (stageCollapsed ? " collapsed" : "")
      + (isStage ? " foldable-stage" : "");
    if (isStage) {
      col.dataset.stage = key;
      const stageColor = roleColorClass(key);
      if (stageColor) col.classList.add(stageColor);
    } else {
      col.dataset.month = isHold ? "" : key;
    }
    if (!isStage && key && key < nowKey()) col.classList.add("past");

    const head = document.createElement("div");
    head.className = "col-head";

    if (isHold || isStage) {
      const open = isHold ? holdOpen : !stageCollapsed;
      const fold = document.createElement("button");
      fold.type = "button";
      fold.className = "fold";
      fold.setAttribute("aria-label", open ? "折叠" + title : "展开" + title);
      GB.Icons.set(fold, open ? "caret-left" : "caret-right");
      head.appendChild(fold);
    }

    const h2 = document.createElement("h2");
    h2.textContent = title;
    head.appendChild(h2);

    const meta = document.createElement("div");
    meta.className = "col-meta";
    const count = document.createElement("span");
    count.className = "count";
    const remaining = isStage && key === "done"
      ? items.length
      : items.filter(function (g) {
        if (g.done) return false;
        if (!isStage && !isHold && key && g.month !== key) return false;
        return true;
      }).length;
    count.textContent = remaining;
    const homeCount = isStage || isHold ? items.length : items.filter(function (g) {
      return !key || g.month === key;
    }).length;
    if (homeCount) count.title = "剩余 " + remaining + " / 共 " + homeCount;
    meta.appendChild(count);
    if (!isStage && !isHold && key) {
      attachColPlanOps(meta, key, col, head);
    }
    head.appendChild(meta);
    col.appendChild(head);

    if (isHold) {
      head.addEventListener("click", function (e) {
        if (e.target.closest(".col-add-btn")) return;
        holdOpen = !holdOpen;
        save();
        render();
      });
    }
    if (isStage) {
      head.addEventListener("click", function (e) {
        if (e.target.closest(".col-add-btn")) return;
        pipeFold[key] = !stageCollapsed;
        render();
      });
    }

    const list = document.createElement("div");
    list.className = "cards";
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = isStage ? "" : "暂无目标";
      list.appendChild(empty);
    } else {
      items.forEach(function (g) {
        const continuation = !isStage && !isHold && key && g.month !== key;
        list.appendChild(makeCard(g, { continuation: continuation, monthKey: key }));
      });
    }
    col.appendChild(list);
    if (!isStage) attachColAdd(col, meta, list);

    if (!isStage) {
      list.addEventListener("dragover", onDragOver);
      list.addEventListener("drop", onDrop);
      list.addEventListener("dragleave", function (e) {
        if (!list.contains(e.relatedTarget)) col.classList.remove("drag-over");
      });
    }
    if (isHold) {
      col.addEventListener("dragover", function (e) {
        if (!col.classList.contains("collapsed")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        col.classList.add("drag-over");
      });
      col.addEventListener("drop", function (e) {
        if (!col.classList.contains("collapsed")) return;
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain");
        const goal = goals.find(function (g) { return g.id === id; });
        if (!goal) return;
        const snapshots = snapshotPlacement();
        if (goal.month === null) return;
        goal.month = null;
        reconcileVersions();
        pushUndo({ type: "move", snapshots: snapshots });
        save();
        render();
      });
    }
    return col;
  }

  function applyColor(card, color) {
    COLORS.forEach(function (c) {
      if (c.id) card.classList.remove("color-" + c.id);
    });
    if (color) card.classList.add("color-" + color);
  }

  function closePalettes() {
    document.querySelectorAll(".palette.open").forEach(function (p) { p.classList.remove("open"); });
  }

  function inCardKeepOpen(target) {
    return !!(target && target.closest && target.closest(
      ".card-more, .card-menu, .card-dialog, .dialog, .date-pop, .date-picker, .parallel-pop, .people-pop, .people-readout, .req-pop, .req-drop-menu, .ui-drop-menu"
    ));
  }

  function parkDatePop(pop) {
    if (!pop) return;
    pop.classList.remove("is-open", "flip");
    pop.style.top = "";
    pop.style.left = "";
    pop.style.bottom = "";
    pop.style.width = "";
    const host = pop._dateHost;
    if (host && pop.parentElement !== host) host.appendChild(pop);
  }

  function closeDatePops(except) {
    document.querySelectorAll(".date-picker.open").forEach(function (p) {
      if (p === except) return;
      p.classList.remove("open");
      const f = p.querySelector(".date-picker-field");
      if (f) f.setAttribute("aria-expanded", "false");
      parkDatePop(p._datePop || p.querySelector(".date-pop"));
    });
    document.querySelectorAll("body > .date-pop").forEach(function (pop) {
      const host = pop._dateHost;
      if (except && host === except) return;
      parkDatePop(pop);
    });
  }

  function closeParallelPops(except) {
    document.querySelectorAll(".parallel-pop.open").forEach(function (p) {
      if (p === except) return;
      p.classList.remove("open");
      const btn = p.querySelector(".parallel-mark");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  function closePeoplePops(except) {
    document.querySelectorAll(".people-pop.open").forEach(function (panel) {
      if (panel === except) return;
      panel.classList.remove("open");
      panel.style.top = "";
      panel.style.left = "";
      const host = panel._host;
      if (host) {
        const btn = host.querySelector(".people-readout");
        if (btn) btn.setAttribute("aria-expanded", "false");
        if (panel.parentElement !== host) host.appendChild(panel);
      } else if (panel.parentElement === document.body) {
        panel.remove();
      }
    });
    closeDatePops();
  }

  function placePeoplePop(btn, panel) {
    document.body.appendChild(panel);
    panel.style.visibility = "hidden";
    panel.style.maxHeight = "";
    panel.style.overflowY = "";
    panel.classList.add("open");
    const r = btn.getBoundingClientRect();
    const gap = 4;
    const pad = 8;
    const header = document.querySelector("#viewBoard header");
    const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
    const padTop = Math.max(pad, Math.round(headerBottom) + 4);
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const maxH = Math.max(180, vh - padTop - pad);
    panel.style.maxHeight = maxH + "px";
    panel.style.overflowY = "auto";
    const h = Math.min(panel.scrollHeight, maxH);
    const w = panel.offsetWidth;
    let top = r.bottom + gap;
    if (top + h > vh - pad && r.top - gap - h >= padTop) {
      top = r.top - gap - h;
    }
    if (top < padTop) top = padTop;
    if (top + h > vh - pad) top = Math.max(padTop, vh - pad - h);
    let left = r.left;
    if (left + w > vw - pad) left = Math.max(pad, vw - pad - w);
    if (left < pad) left = pad;
    panel.style.top = top + "px";
    panel.style.left = left + "px";
    panel.style.visibility = "";
  }

  function parkWrapMenu(wrap, menu) {
    if (menu && wrap && menu.parentElement !== wrap) wrap.appendChild(menu);
  }

  function closeColMenus(except) {
    document.querySelectorAll(".col-shift.open").forEach(function (wrap) {
      if (wrap === except) return;
      wrap.classList.remove("open");
      const btn = wrap.querySelector(".col-shift-btn");
      let menu = wrap.querySelector(".col-shift-menu");
      if (!menu) menu = document.querySelector("body > .col-shift-menu.open");
      if (menu) {
        menu.classList.remove("open");
        menu.style.top = "";
        menu.style.left = "";
        parkWrapMenu(wrap, menu);
      }
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  function setGanttMenuGroup(card, on) {
    const group = card && card.closest(".gantt-group");
    if (group) group.classList.toggle("menu-open", !!on);
  }

  function menuHostOf(card) {
    if (!card) return "";
    const id = card.dataset.id || "";
    const key = card.dataset.monthKey || "";
    if (card.classList.contains("continuation") && key) return id + "@" + key;
    return id;
  }

  function cardFromMenuHost(host) {
    const raw = String(host || "");
    if (!raw) return null;
    const at = raw.indexOf("@");
    const id = at >= 0 ? raw.slice(0, at) : raw;
    const key = at >= 0 ? raw.slice(at + 1) : "";
    return [...document.querySelectorAll('.card[data-id="' + id + '"]')].find(function (c) {
      if (key) return c.classList.contains("continuation") && c.dataset.monthKey === key;
      return !c.classList.contains("continuation");
    }) || null;
  }

  function cardMenuOf(card) {
    if (!card) return null;
    return card.querySelector(".card-menu")
      || document.querySelector('.card-menu[data-host="' + menuHostOf(card) + '"]');
  }

  function parkCardMenu(card, menu) {
    const wrap = card && card.querySelector(".card-more");
    if (menu && wrap && menu.parentElement !== wrap) wrap.appendChild(menu);
  }

  function cardDialogEls() {
    return {
      backdrop: document.getElementById("cardDialog"),
      dialog: document.querySelector("#cardDialog .card-dialog"),
      title: document.getElementById("cardDialogTitle"),
      body: document.getElementById("cardDialogBody")
    };
  }

  function hideCardDialog() {
    const els = cardDialogEls();
    if (els.backdrop) els.backdrop.hidden = true;
  }

  function placeCardDialog(card, menu) {
    const els = cardDialogEls();
    if (!els.backdrop || !els.body || !menu) return;
    const opening = els.backdrop.hidden;
    const text = card && card.querySelector(".text");
    if (els.title) els.title.textContent = (text && text.textContent.trim()) || "编辑目标";
    if (menu.parentElement !== els.body) els.body.appendChild(menu);
    menu.style.top = "";
    menu.style.left = "";
    menu.style.maxHeight = "";
    menu.style.overflowY = "";
    menu.style.visibility = "";
    menu.classList.add("open");
    els.backdrop.hidden = false;
    if (opening) {
      const g = goals.find(function (x) { return card && x.id === card.dataset.id; });
      takeCardDialogSnap(g);
      if (els.dialog) els.dialog.focus({ preventScroll: true });
    }
  }

  function armMenuCloseGuard() {
    menuCloseGuardUntil = Date.now() + 600;
  }

  function menuCloseGuarded() {
    return Date.now() < menuCloseGuardUntil;
  }

  function focusedCardMenu() {
    const el = document.activeElement;
    return !!(el && el.closest && el.closest(".card-menu"));
  }

  function repositionOpenCardMenu() {
    const card = document.querySelector(".card.menu-open");
    if (!card) return false;
    const menu = cardMenuOf(card);
    if (!menu || !menu.classList.contains("open")) return false;
    return true;
  }

  function dismissCardMenusOnScroll() {
    closeReqPop();
    if (document.querySelector(".card.menu-open")) {
      closeColMenus();
      closeCatMenus();
      closePeoplePops();
      return;
    }
    closeColMenus();
    closeCatMenus();
    closePeoplePops();
  }

  function closeCardMenus(except) {
    const reverted = revertCardDialogIfNeeded(except);
    document.querySelectorAll(".card.menu-open").forEach(function (card) {
      if (card === except) return;
      card.classList.remove("menu-open");
      setGanttMenuGroup(card, false);
      card.draggable = layout === "board" && !card.classList.contains("continuation") && !card.classList.contains("readonly");
      const menu = cardMenuOf(card);
      if (menu) {
        menu.classList.remove("open");
        menu.style.top = "";
        menu.style.left = "";
        parkCardMenu(card, menu);
      }
      const btn = card.querySelector(".card-more-btn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
    if (!except) {
      document.querySelectorAll(".card-menu.open").forEach(function (menu) {
        const card = cardFromMenuHost(menu.dataset.host);
        menu.classList.remove("open");
        menu.style.top = "";
        menu.style.left = "";
        if (card) {
          card.classList.remove("menu-open");
          setGanttMenuGroup(card, false);
          parkCardMenu(card, menu);
        } else if (menu.parentElement === document.body || (menu.parentElement && menu.parentElement.id === "cardDialogBody")) {
          menu.remove();
        }
      });
      hideCardDialog();
    }
    closeDatePops();
    closePeoplePops();
    if (reverted) scheduleRevertRender();
  }

  function placeCardMenu(btn, menu) {
    const active = document.activeElement;
    const keepFocus = !!(active && menu.contains(active));
    document.body.appendChild(menu);
    if (!keepFocus) menu.style.visibility = "hidden";
    menu.style.maxHeight = "";
    menu.style.overflowY = "";
    menu.classList.add("open");
    const r = btn.getBoundingClientRect();
    const gap = 4;
    const pad = 8;
    const header = document.querySelector("#viewBoard header");
    const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
    const padTop = Math.max(pad, Math.round(headerBottom) + 4);
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const maxH = Math.max(160, vh - padTop - pad);
    menu.style.maxHeight = maxH + "px";
    menu.style.overflowY = "auto";
    const h = Math.min(menu.scrollHeight, maxH);
    const w = menu.offsetWidth;
    let top = r.bottom + gap;
    if (top + h > vh - pad && r.top - gap - h >= padTop) {
      top = r.top - gap - h;
    }
    if (top < padTop) top = padTop;
    if (top + h > vh - pad) top = Math.max(padTop, vh - pad - h);
    let left = layout === "gantt" ? r.right + gap : r.right - w;
    if (left < pad) left = pad;
    if (left + w > vw - pad) left = Math.max(pad, vw - pad - w);
    menu.style.top = top + "px";
    menu.style.left = left + "px";
    menu.style.visibility = "";
    if (keepFocus && active && document.activeElement !== active && typeof active.focus === "function") {
      active.focus({ preventScroll: true });
    }
  }

  function formatDateShort(iso) {
    const p = String(iso || "").split("-");
    if (p.length !== 3) return "";
    const y = parseInt(p[0], 10);
    const m = parseInt(p[1], 10);
    const d = parseInt(p[2], 10);
    if (!y || !m || !d) return "";
    if (y !== new Date().getFullYear()) return y + "/" + m + "/" + d;
    return m + "/" + d;
  }

  function makeFlag(kind, tip, href, label) {
    const el = href ? document.createElement("a") : document.createElement("span");
    el.className = "card-flag" + (kind ? " " + kind : "");
    if (href) {
      el.href = href;
      el.target = "_blank";
      el.rel = "noopener noreferrer";
      el.draggable = false;
      el.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      el.addEventListener("click", function (e) { e.stopPropagation(); });
    }
    el.appendChild(GB.Icons.flag(kind));
    if (label) {
      const t = document.createElement("span");
      t.textContent = label;
      el.appendChild(t);
    }
    if (tip) el.setAttribute("data-tip", tip);
    return el;
  }

  function cardUrlsOf(g) {
    return GB.normalizeCardUrls(g);
  }

  function cardLinksOf(g) {
    return GB.goalLinks(g);
  }

  function persistGoalLinks(g) {
    GB.reconcileGoalLinks(g, GB.current());
    save();
  }

  function commitPastedUrls(g, raw, groupId) {
    const text = String(raw || "");
    if (!text.trim()) return "empty";
    const found = GB.extractUrls(text);
    if (!found.length) return "invalid";
    const links = cardLinksOf(g);
    const seen = {};
    links.forEach(function (link) { seen[link.url] = true; });
    let added = 0;
    found.forEach(function (url) {
      if (seen[url]) return;
      seen[url] = true;
      links.push({ url: url, title: "", groupId: groupId || "" });
      added += 1;
    });
    if (!added) return "dup";
    g.links = links;
    if (groupId && (g.linkGroupIds || []).indexOf(groupId) < 0) {
      g.linkGroupIds = (g.linkGroupIds || []).concat([groupId]);
    }
    persistGoalLinks(g);
    return "added";
  }

  function linkSummary(g) {
    const p = GB.current();
    const links = cardLinksOf(g);
    if (!links.length) return "";
    const names = [];
    (g.linkGroupIds || []).forEach(function (id) {
      const group = GB.linkGroupById(p, id);
      if (!group) return;
      if (!links.some(function (link) { return link.groupId === id; })) return;
      names.push(group.name);
    });
    const loose = links.filter(function (link) { return !link.groupId; }).length;
    if (names.length && loose) names.push("未分组");
    if (names.length) return names.join(" · ");
    return links.length + " 个";
  }

  function selectedLinkGroups(g) {
    const p = GB.current();
    return (g.linkGroupIds || []).map(function (id) {
      return GB.linkGroupById(p, id);
    }).filter(Boolean);
  }

  function closeReqPop() {
    if (!reqPop) return;
    reqPop.remove();
    reqPop = null;
  }

  function placeReqPop(anchor, panel) {
    if (!anchor || !panel) return;
    if (panel.parentElement !== document.body) document.body.appendChild(panel);
    panel.style.visibility = "hidden";
    panel.classList.add("open");
    const rect = anchor.getBoundingClientRect();
    const gap = 4;
    const pad = 8;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const maxH = Math.max(160, vh - pad * 2);
    panel.style.maxHeight = maxH + "px";
    const h = Math.min(panel.scrollHeight, maxH);
    const w = panel.offsetWidth || 300;
    let top = rect.bottom + gap;
    if (top + h > vh - pad && rect.top - gap - h >= pad) top = rect.top - gap - h;
    if (top < pad) top = pad;
    if (top + h > vh - pad) top = Math.max(pad, vh - pad - h);
    let left = rect.left;
    if (left + w > vw - pad) left = Math.max(pad, vw - pad - w);
    panel.style.top = top + "px";
    panel.style.left = left + "px";
    panel.style.visibility = "";
  }

  function refreshReqCards(g) {
    document.querySelectorAll('.card[data-id="' + g.id + '"]').forEach(function (node) {
      syncMeta(node, g, node.dataset.monthKey || g.month);
    });
  }

  function makeReqAddInput(placeholder) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "req-add";
    input.placeholder = placeholder || "粘贴链接";
    input.autocomplete = "off";
    input.spellcheck = false;
    return input;
  }

  function bindReqAdd(input, g, opts) {
    function finish(status) {
      if (status === "empty" || status === "invalid") return;
      const host = input.closest(".req-editor, .req-pop");
      input.value = "";
      if (opts.onChange && opts.onChange()) return;
      if (opts.paint) opts.paint();
      if (opts.relayout) opts.relayout();
      const next = host && host.querySelector(".req-add");
      if (next) next.focus();
      else if (input.isConnected) input.focus();
    }
    function pasteGroupId() {
      return typeof opts.getGroupId === "function" ? (opts.getGroupId() || "") : (opts.groupId || "");
    }
    function commitInput() {
      finish(commitPastedUrls(g, input.value, pasteGroupId()));
    }
    input.addEventListener("paste", function (e) {
      if (opts.armPaste) opts.armPaste();
      const text = e.clipboardData && e.clipboardData.getData("text");
      if (text && GB.extractUrls(text).length) {
        e.preventDefault();
        finish(commitPastedUrls(g, text, pasteGroupId()));
        return;
      }
      requestAnimationFrame(commitInput);
    });
    input.addEventListener("change", commitInput);
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        input.value = "";
        return;
      }
      if (e.key !== "Enter") return;
      e.preventDefault();
      commitInput();
    });
  }

  function projectLinkGroups() {
    return ((GB.current() && GB.current().linkGroups) || []);
  }

  function linkGroupName(id) {
    const group = GB.linkGroupById(GB.current(), id);
    return group ? group.name : "未分组";
  }

  function closeLinkDropMenus(host) {
    if (GB.Drop) GB.Drop.close();
    (host || document).querySelectorAll(".req-drop-menu").forEach(function (menu) {
      menu.hidden = true;
    });
    document.querySelectorAll("body > .req-drop-menu").forEach(function (menu) {
      menu.hidden = true;
      if (menu._dropHost) menu._dropHost.appendChild(menu);
    });
    (host || document).querySelectorAll(".req-drop-btn").forEach(function (btn) {
      btn.setAttribute("aria-expanded", "false");
    });
  }

  function makeLinkDrop(opts) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "req-drop-btn";
    btn.textContent = opts.label;
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-label", opts.ariaLabel || opts.label);
    const menu = document.createElement("div");
    menu.className = "req-drop-menu";
    menu.hidden = true;
    menu.setAttribute("role", "listbox");
    const find = document.createElement("input");
    find.type = "search";
    find.className = "req-drop-find";
    find.placeholder = "搜索名称";
    find.setAttribute("aria-label", "搜索名称");
    const hits = document.createElement("div");
    hits.className = "req-drop-hits";
    function paintHits() {
      hits.innerHTML = "";
      const q = find.value.trim();
      const items = [];
      if (opts.includeLoose) items.push({ id: "", name: "未分组" });
      projectLinkGroups().forEach(function (group) {
        items.push({ id: group.id, name: group.name });
      });
      const matched = items.filter(function (item) {
        return !q || item.name.indexOf(q) >= 0;
      });
      matched.forEach(function (item) {
        const hit = document.createElement("button");
        hit.type = "button";
        hit.className = "req-drop-hit";
        hit.setAttribute("role", "option");
        hit.textContent = item.name;
        hit.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          opts.onPick(item.id, item.name);
        });
        hits.appendChild(hit);
      });
      if (!matched.length) {
        const empty = document.createElement("p");
        empty.className = "req-drop-empty";
        empty.textContent = projectLinkGroups().length ? "没有这个名称" : "先在项目设置里添加名称。";
        hits.appendChild(empty);
      }
    }
    btn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = menu.hidden || menu.parentElement !== document.body;
      closeLinkDropMenus();
      if (!willOpen) return;
      find.value = "";
      paintHits();
      menu._dropMinWidth = 220;
      GB.Drop.show(btn, menu, btn);
      find.focus();
    });
    find.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    find.addEventListener("input", paintHits);
    find.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        closeLinkDropMenus();
        btn.focus();
      }
    });
    menu.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    menu.append(find, hits);
    return { btn: btn, menu: menu };
  }

  function setLinkGroup(g, url, groupId, opts) {
    const next = cardLinksOf(g);
    const hit = next.find(function (item) { return item.url === url; });
    if (!hit) return;
    hit.groupId = groupId || "";
    g.links = next;
    persistGoalLinks(g);
    if (opts.paint) opts.paint();
    if (opts.onChange) opts.onChange();
    if (opts.relayout) opts.relayout();
  }

  function paintLinkRow(g, link, opts) {
    const block = document.createElement("div");
    block.className = "req-assign";
    const row = document.createElement("div");
    row.className = "req-row";
    const main = document.createElement("div");
    main.className = "req-main";
    const anchor = document.createElement("a");
    anchor.className = "req-link";
    anchor.href = link.url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = link.url;
    anchor.title = link.url;
    anchor.draggable = false;
    main.appendChild(anchor);
    row.appendChild(main);
    let drop = null;
    if (opts.allowEdit && !link.groupId) {
      drop = makeLinkDrop({
        label: "归入",
        ariaLabel: "归入名称",
        includeLoose: false,
        relayout: opts.relayout,
        onPick: function (id) {
          setLinkGroup(g, link.url, id, opts);
        }
      });
      row.appendChild(drop.btn);
    }
    if (opts.allowDelete) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "danger";
      del.title = "移除";
      del.setAttribute("aria-label", "移除链接");
      GB.Icons.set(del, "x");
      del.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        g.links = cardLinksOf(g).filter(function (item) { return item.url !== link.url; });
        persistGoalLinks(g);
        if (opts.onChange && opts.onChange()) return;
        if (opts.paint) opts.paint();
        if (opts.relayout) opts.relayout();
      });
      row.appendChild(del);
    }
    block.appendChild(row);
    if (drop) block.appendChild(drop.menu);
    return block;
  }

  function paintLinkGroups(host, g, opts) {
    closeLinkDropMenus();
    host.innerHTML = "";
    const links = cardLinksOf(g);
    const groups = selectedLinkGroups(g);
    const shown = {};
    function addGroup(id, name) {
      const groupLinks = links.filter(function (link) { return (link.groupId || "") === id; });
      if (!groupLinks.length || shown[id || ""]) return;
      shown[id || ""] = true;
      const block = document.createElement("div");
      block.className = "req-group-block";
      const label = document.createElement("div");
      label.className = "req-group-name";
      label.textContent = name;
      block.appendChild(label);
      const list = document.createElement("div");
      list.className = "req-list";
      groupLinks.forEach(function (link) {
        list.appendChild(paintLinkRow(g, link, opts));
      });
      block.appendChild(list);
      host.appendChild(block);
    }
    groups.forEach(function (group) {
      addGroup(group.id, group.name);
    });
    links.forEach(function (link) {
      if (!link.groupId || shown[link.groupId]) return;
      const group = GB.linkGroupById(GB.current(), link.groupId);
      if (group) addGroup(group.id, group.name);
    });
    addGroup("", "未分组");
    if (!opts.allowEdit) return;
    if (opts.pasteGroupId && !GB.linkGroupById(GB.current(), opts.pasteGroupId)) {
      opts.pasteGroupId = "";
    }
    const add = document.createElement("div");
    add.className = "req-add-block";
    const row = document.createElement("div");
    row.className = "req-add-row";
    const drop = makeLinkDrop({
      label: linkGroupName(opts.pasteGroupId || ""),
      ariaLabel: "新增链接的名称",
      includeLoose: true,
      relayout: opts.relayout,
      onPick: function (id) {
        opts.pasteGroupId = id || "";
        if (opts.paint) opts.paint();
        if (opts.relayout) opts.relayout();
      }
    });
    const input = makeReqAddInput("粘贴链接");
    bindReqAdd(input, g, Object.assign({}, opts, {
      getGroupId: function () { return opts.pasteGroupId || ""; }
    }));
    row.append(drop.btn, input);
    add.append(row, drop.menu);
    host.appendChild(add);
    if (!projectLinkGroups().length) {
      const empty = document.createElement("p");
      empty.className = "req-drop-empty";
      empty.textContent = "先在项目设置里添加名称。";
      host.appendChild(empty);
    }
    if (opts.keepAddFocus) {
      opts.keepAddFocus = false;
      input.focus();
    }
  }

  function makeReqEditor(g, opts) {
    const wrap = document.createElement("div");
    wrap.className = "req-editor";
    const editorOpts = {
      allowDelete: true,
      allowEdit: true,
      pasteGroupId: "",
      onChange: opts && opts.onChange,
      relayout: opts && opts.relayout,
      armPaste: opts && opts.armPaste
    };
    function paint() {
      paintLinkGroups(wrap, g, editorOpts);
    }
    editorOpts.paint = paint;
    paint();
    return { el: wrap, paint: paint };
  }

  function openReqPop(anchor, g, opts) {
    closeReqPop();
    const panel = document.createElement("div");
    panel.className = "req-pop";
    panel._anchor = anchor;
    function relayout() {
      if (reqPop === panel) placeReqPop(anchor, panel);
    }
    const popOpts = {
      allowDelete: !opts || opts.allowDelete !== false,
      allowEdit: !!(opts && opts.edit),
      pasteGroupId: "",
      onChange: opts && opts.onChange,
      relayout: relayout
    };
    function paint() {
      paintLinkGroups(panel, g, popOpts);
    }
    popOpts.paint = paint;
    paint();
    reqPop = panel;
    placeReqPop(anchor, panel);
    const input = panel.querySelector(".req-add");
    if (opts && opts.edit && input) input.focus();
  }

  function shouldOpenLinkDirectly(g) {
    const links = cardLinksOf(g);
    return links.length === 1 && !links[0].groupId && !(g.linkGroupIds || []).length;
  }

  function appendReqFlag(flags, card, g) {
    const links = cardLinksOf(g);
    const groups = selectedLinkGroups(g);
    if (!links.length && !groups.length) return;
    if (shouldOpenLinkDirectly(g)) {
      flags.appendChild(makeFlag("req", "打开链接", links[0].url));
      return;
    }
    groups.forEach(function (group) {
      const count = links.filter(function (link) { return link.groupId === group.id; }).length;
      if (!count) return;
      const tip = group.name + " " + count;
      const flag = makeFlag("req", tip, "", group.name + (count > 1 ? " " + count : ""));
      bindLinkFlag(flag, card, g);
      flags.appendChild(flag);
    });
    const loose = links.filter(function (link) { return !link.groupId; }).length;
    if (loose) {
      const tip = loose + " 个未分组链接";
      const flag = makeFlag("req", tip, "", String(loose));
      bindLinkFlag(flag, card, g);
      flags.appendChild(flag);
    }
  }

  function bindLinkFlag(flag, card, g) {
    flag.setAttribute("role", "button");
    flag.tabIndex = 0;
    flag.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    function reopen() {
      refreshReqCards(g);
      if (!cardLinksOf(g).length && !(g.linkGroupIds || []).length) {
        closeReqPop();
        return true;
      }
      const next = card.querySelector(".card-flag.req");
      if (!next) {
        closeReqPop();
        return true;
      }
      openReqPop(next, g, { allowDelete: true, onChange: reopen });
      return true;
    }
    flag.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      const readonly = card.classList.contains("readonly");
      if (reqPop && reqPop._anchor === flag) {
        closeReqPop();
        return;
      }
      openReqPop(flag, g, {
        allowDelete: !readonly,
        onChange: readonly ? null : reopen
      });
    });
    flag.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      flag.click();
    });
  }

  function syncMeta(card, g, monthKey) {
    if (reqPop && reqPop._anchor && card.contains(reqPop._anchor)) closeReqPop();
    const flags = card.querySelector(".card-flags");
    if (!flags) return;
    flags.innerHTML = "";
    const key = monthKey || card.dataset.monthKey || g.month;
    const continuation = card.classList.contains("continuation");
    if (isPersonal()) {
      syncPersonalMeta(card, g, flags);
      return;
    }
    if (continuation) {
      const occ = GB.occupancyInMonth(g, key);
      flags.appendChild(makeFlag("cont", "跨月续卡，点开仍是同一张。本月工期 " + occ + " 天", "", "续"));
    }
    if (g.side) flags.appendChild(makeFlag("side", "闲时：可填人天，不计工期", "", "闲时"));
    const verNo = versionNumberOf(g);
    if (verNo) {
      const verFlag = makeFlag("ver", "版本 " + verNo, "", verNo);
      applyVersionHue(verFlag, versionHueOf(g));
      flags.appendChild(verFlag);
    }
    appendReqFlag(flags, card, g);
    if (g.note) {
      const noteFlag = makeFlag("note", g.note, "");
      if (layout !== "pipeline" && !continuation) {
        noteFlag.addEventListener("mousedown", function (e) { e.stopPropagation(); });
        noteFlag.addEventListener("click", function (e) {
          e.stopPropagation();
          const btn = card.querySelector(".card-more-btn");
          if (btn && !card.classList.contains("menu-open")) btn.click();
          const ta = card.querySelector(".card-note");
          if (ta) ta.focus();
        });
      }
      flags.appendChild(noteFlag);
    }
    const segs = GB.personSegments(g).filter(function (s) {
      return s.days > 0 || s.start;
    });
    if (segs.length) {
      let label = "";
      let tip = GB.effortTip(g);
      if (continuation && key) {
        const ov = GB.calendarOverrides(GB.current());
        const bits = [];
        segs.forEach(function (s) {
          let n = 0;
          if (s.start && s.end && GB.Workdays) {
            GB.Workdays.eachWorkday(s.start, s.end, function (iso) {
              if (iso.slice(0, 7) === key) n++;
            }, ov);
          } else if (!s.start && g.month === key && s.days > 0) {
            n = s.days;
          }
          if (n) bits.push(s.name + n);
        });
        label = bits.join(" · ");
        if (label) tip = "本月 " + tip;
      } else {
        label = segs.filter(function (s) { return s.days > 0; })
          .map(function (s) { return s.name + s.days; })
          .join(" · ");
      }
      if (label) flags.appendChild(makeFlag("effort", tip, "", label));
    }
    const sched = GB.scheduleOf(g);
    if (sched.cardStart || sched.cardEnd) {
      const start = formatDateShort(sched.cardStart);
      const end = formatDateShort(sched.cardEnd);
      const label = [start, end].filter(Boolean).join("–");
      const tipBits = [];
      if (start) tipBits.push("开始 " + start);
      if (end) tipBits.push("预计完成 " + end);
      const split = GB.occupancyTip(g);
      if (split) tipBits.push(split);
      flags.appendChild(makeFlag("span", tipBits.join(" · "), "", label));
    }
    flags.hidden = flags.childNodes.length === 0;
  }

  function syncPersonalMeta(card, g, flags) {
    if (g.waitingOn && !g.done) {
      const shortWait = g.waitingOn.length > 10 ? g.waitingOn.slice(0, 10) + "…" : g.waitingOn;
      flags.appendChild(makeFlag("wait", "依赖 " + g.waitingOn, "", "依赖 " + shortWait));
    }
    if (g.followDaily && !g.done) {
      flags.appendChild(makeFlag("follow", "每天跟进", "", "每天"));
    } else if (g.followUpDate && !g.done) {
      const late = todayIso() > g.followUpDate;
      const when = formatDateShort(g.followUpDate);
      const followFlag = makeFlag("follow", late ? "跟进已过 " + when : "跟进 " + when, "", (late ? "逾期 " : "跟 ") + when);
      if (late) followFlag.classList.add("late");
      flags.appendChild(followFlag);
    }
    if (g.note) {
      const noteFlag = makeFlag("note", g.note, "");
      noteFlag.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      noteFlag.addEventListener("click", function (e) {
        e.stopPropagation();
        const btn = card.querySelector(".card-more-btn");
        if (btn && !card.classList.contains("menu-open")) btn.click();
        const ta = card.querySelector(".card-note");
        if (ta) ta.focus();
      });
      flags.appendChild(noteFlag);
    }
    card.classList.toggle("overdue", isOverdue(g));
    flags.hidden = flags.childNodes.length === 0;
  }

  function makeField(labelText, input) {
    const field = document.createElement("div");
    field.className = "panel-field";
    const lab = document.createElement("span");
    lab.textContent = labelText;
    field.append(lab, input);
    return field;
  }

  function makeSideToggle(g) {
    const label = document.createElement("label");
    label.className = "side-toggle";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = !!g.side;
    input.addEventListener("change", function () {
      if (!!g.side === !!input.checked) return;
      pushUndo({ type: "side", id: g.id, prev: !!g.side });
      g.side = !!input.checked;
      save();
      render();
    });
    const text = document.createElement("span");
    text.textContent = "闲时，不计工期";
    label.append(input, text);
    return label;
  }

  const EFFORT_PARTS = [
    { key: "effortProd", label: "产品", short: "产" },
    { key: "effortMid", label: "中间件", short: "中" },
    { key: "effortDev", label: "开发", short: "开" },
    { key: "effortTest", label: "测试", short: "测" }
  ];

  function makeAssigneeEditor(g, onChange, onLayout, extraClass) {
    const wrap = document.createElement("div");
    wrap.className = "assignee-editor" + (extraClass ? " " + extraClass : "");
    wrap.addEventListener("click", function (e) {
      const open = wrap.querySelector(".assignee-add.open");
      if (!open || e.target.closest(".assignee-add")) return;
      open.classList.remove("open");
      const pick = open.querySelector(".assignee-pick");
      const addBtn = open.querySelector(".assignee-add-btn");
      if (pick) pick.hidden = true;
      if (addBtn) addBtn.setAttribute("aria-expanded", "false");
    });

    function endText(seg) {
      return seg && seg.end ? formatDateShort(seg.end) : "—";
    }

    function paintLine(seg, project) {
      const color = roleColorClass(seg.role);
      const line = document.createElement("div");
      line.className = "assignee-line" + (seg.away ? " is-away" : "") + (color ? " " + color : "");

      const nameEl = document.createElement("span");
      nameEl.className = "assignee-name";
      nameEl.textContent = seg.name;
      if (seg.away) {
        const mark = document.createElement("em");
        mark.textContent = "不在本项目";
        nameEl.appendChild(mark);
      }

      const daysBox = document.createElement("label");
      daysBox.className = "assignee-days";
      const days = document.createElement("input");
      days.type = "number";
      days.min = "1";
      days.max = "99";
      days.inputMode = "numeric";
      days.placeholder = "—";
      days.setAttribute("aria-label", seg.name + "人天");
      days.value = seg.days ? String(seg.days) : "";
      daysBox.appendChild(days);

      const done = document.createElement("span");
      done.className = "assignee-end";
      done.textContent = endText(seg);

      function syncDone(next) {
        done.textContent = endText(next);
      }

      days.addEventListener("change", function () {
        const next = GB.parseEffort(days.value);
        const cur = (GB.assigneesOf(g).find(function (a) { return a.personId === seg.personId; }) || {}).days || 0;
        if (next === cur) return;
        pushPeopleUndo(g);
        GB.setAssigneeDays(g, seg.personId, days.value);
        days.value = GB.parseEffort(days.value) ? String(GB.parseEffort(days.value)) : "";
        syncDone(GB.personSegments(g, project).find(function (s) {
          return s.personId === seg.personId;
        }));
        save();
        if (onChange) onChange();
      });
      bindLineEnter(days, function () {
        days.value = seg.days ? String(seg.days) : "";
      });

      const picker = makeDatePicker(function (iso) {
        const cur = (GB.assigneesOf(g).find(function (a) { return a.personId === seg.personId; }) || {}).start || "";
        if ((iso || "") === cur) return;
        pushPeopleUndo(g);
        GB.setAssigneeStart(g, seg.personId, iso);
        syncDone(GB.personSegments(g, project).find(function (s) {
          return s.personId === seg.personId;
        }));
        save();
        if (onChange) onChange();
      }, onLayout, "开始");
      picker.set(g.month, seg.start);

      const del = document.createElement("button");
      del.type = "button";
      del.className = "danger";
      del.setAttribute("aria-label", "去掉 " + seg.name);
      del.title = "去掉";
      GB.Icons.set(del, "x");
      del.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      del.addEventListener("click", function () {
        pushPeopleUndo(g);
        GB.removeAssignee(g, seg.personId);
        save();
        paint();
        if (onChange) onChange();
        if (onLayout) onLayout();
      });

      line.append(nameEl, daysBox, picker.el, done, del);
      return line;
    }

    function paint() {
      wrap.innerHTML = "";
      const project = GB.current();
      const segs = GB.personSegments(g, project);
      const table = document.createElement("div");
      table.className = "assignee-table";
      if (segs.length) {
        const cols = document.createElement("div");
        cols.className = "assignee-cols";
        cols.setAttribute("aria-hidden", "true");
        ["姓名", "天", "开始", "完成", ""].forEach(function (label) {
          const cell = document.createElement("span");
          cell.textContent = label;
          cols.appendChild(cell);
        });
        table.appendChild(cols);
        const seen = {};
        GB.ROLE_COUNT_KEYS.forEach(function (role) {
          const items = segs.filter(function (s) { return s.role === role.key; });
          if (!items.length) return;
          items.forEach(function (s) { seen[s.personId] = true; });
          const lab = document.createElement("div");
          lab.className = "assignee-role";
          lab.textContent = role.label;
          table.appendChild(lab);
          items.forEach(function (seg) {
            table.appendChild(paintLine(seg, project));
          });
        });
        segs.forEach(function (seg) {
          if (seen[seg.personId]) return;
          table.appendChild(paintLine(seg, project));
        });
        wrap.appendChild(table);
      }

      const used = {};
      segs.forEach(function (s) { used[s.personId] = true; });
      const available = GB.projectPeople(project).filter(function (p) { return !used[p.id]; });
      if (available.length) {
        const add = document.createElement("div");
        add.className = "assignee-add";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "assignee-add-btn";
        btn.setAttribute("aria-haspopup", "listbox");
        btn.setAttribute("aria-expanded", "false");
        GB.Icons.set(btn, "plus");
        const btnText = document.createElement("span");
        btnText.textContent = segs.length ? "再加人" : "加人";
        btn.appendChild(btnText);

        const pick = document.createElement("div");
        pick.className = "assignee-pick";
        pick.setAttribute("role", "listbox");
        pick.hidden = true;
        GB.ROLE_COUNT_KEYS.forEach(function (row) {
          const group = available.filter(function (p) { return p.role === row.key; });
          if (!group.length) return;
          const lab = document.createElement("div");
          lab.className = "assignee-pick-role";
          lab.textContent = row.label;
          pick.appendChild(lab);
          group.forEach(function (p) {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "assignee-pick-item";
            item.setAttribute("role", "option");
            item.textContent = p.name;
            item.addEventListener("click", function (e) {
              e.stopPropagation();
              pushPeopleUndo(g);
              GB.addAssignee(g, p.id);
              save();
              paint();
              if (onChange) onChange();
              if (onLayout) onLayout();
            });
            pick.appendChild(item);
          });
        });

        function setOpen(open) {
          add.classList.toggle("open", open);
          pick.hidden = !open;
          btn.setAttribute("aria-expanded", open ? "true" : "false");
          if (open && onLayout) onLayout();
        }

        btn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          setOpen(!add.classList.contains("open"));
        });
        add.append(btn, pick);
        wrap.appendChild(add);
      } else if (!segs.length) {
        const empty = document.createElement("p");
        empty.className = "assignee-empty";
        empty.textContent = GB.people().length
          ? "还没加人，这张卡还没填完。"
          : "先打开花名册加人。";
        wrap.appendChild(empty);
      }
    }

    paint();
    return wrap;
  }

  function assigneeWhenText(seg) {
    if (seg.start && seg.end) return formatDateShort(seg.start) + "–" + formatDateShort(seg.end);
    if (seg.start) return formatDateShort(seg.start);
    if (seg.days) return "未排日";
    return "";
  }

  function makePeopleCell(g, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "people-cell";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "people-readout";
    btn.setAttribute("aria-haspopup", "dialog");
    btn.setAttribute("aria-expanded", "false");

    const panel = document.createElement("div");
    panel.className = "people-pop";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "人员");
    panel._host = wrap;
    panel.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    panel.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!e.target.closest(".date-picker")) closeDatePops();
    });

    function fillReadout() {
      btn.innerHTML = "";
      const segs = GB.personSegments(g);
      if (!segs.length) {
        btn.classList.add("is-empty");
        const empty = document.createElement("span");
        empty.className = "people-empty-line";
        empty.textContent = GB.projectPeople(GB.current()).length ? "加人" : "先加花名册";
        btn.appendChild(empty);
        return;
      }
      btn.classList.remove("is-empty");
      const shown = segs.slice(0, 4);
      shown.forEach(function (seg) {
        const line = document.createElement("span");
        line.className = "people-line" + (seg.away ? " is-away" : "") + (!seg.start ? " is-pending" : "");
        const name = document.createElement("span");
        name.className = "who";
        name.textContent = seg.name;
        const days = document.createElement("span");
        days.className = "days";
        days.textContent = seg.days ? seg.days + "天" : "";
        const when = document.createElement("span");
        when.className = "when";
        when.textContent = assigneeWhenText(seg);
        line.append(name, days, when);
        btn.appendChild(line);
      });
      if (segs.length > 4) {
        const more = document.createElement("span");
        more.className = "people-more";
        more.textContent = "另 " + (segs.length - 4) + " 人";
        btn.appendChild(more);
      }
    }

    function mountPanel() {
      panel.innerHTML = "";
      const head = document.createElement("div");
      head.className = "people-pop-head";
      head.textContent = "谁来做";
      const lead = document.createElement("p");
      lead.className = "assignee-lead";
      lead.textContent = "每人填天数和开始日，完成日按工作日自动算。";
      const editor = makeAssigneeEditor(g, function () {
        fillReadout();
        if (onChange) onChange();
        if (panel.classList.contains("open")) placePeoplePop(btn, panel);
      }, function () {
        if (panel.classList.contains("open")) placePeoplePop(btn, panel);
      });
      panel.append(head, lead, editor);
    }

    btn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      const willOpen = !panel.classList.contains("open");
      closePeoplePops(panel);
      closeCardMenus();
      closeParallelPops();
      if (!willOpen) {
        closePeoplePops();
        return;
      }
      mountPanel();
      btn.setAttribute("aria-expanded", "true");
      placePeoplePop(btn, panel);
    });

    fillReadout();
    wrap.append(btn, panel);
    return wrap;
  }

  function daysInMonth(y, m) {
    return new Date(y, m, 0).getDate();
  }

  function toIso(y, m, d) {
    return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function followChoice(g) {
    if (g && g.followDaily && !g.followUpDate) return "daily";
    return (g && g.followUpDate) || "";
  }

  function applyFollowChoice(g, value) {
    if (value === "daily") {
      g.followDaily = true;
      g.followUpDate = "";
      return;
    }
    g.followDaily = false;
    g.followUpDate = GB.parseDate(value);
  }

  function makeDatePicker(onCommit, onLayout, emptyLabel, allowDaily) {
    const blank = emptyLabel || "选择日期";
    const wrap = document.createElement("div");
    wrap.className = "date-picker";

    const field = document.createElement("button");
    field.type = "button";
    field.className = "date-picker-field is-placeholder";
    field.setAttribute("aria-haspopup", "dialog");
    field.setAttribute("aria-expanded", "false");
    field.textContent = blank;

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "date-picker-clear";
    clearBtn.setAttribute("aria-label", "清除日期");
    GB.Icons.set(clearBtn, "x");
    clearBtn.hidden = true;

    const row = document.createElement("div");
    row.className = "date-picker-row";
    row.append(field, clearBtn);

    const pop = document.createElement("div");
    pop.className = "date-pop";
    pop._dateHost = wrap;
    wrap._datePop = pop;
    wrap.append(row, pop);
    wrap.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    pop.addEventListener("mousedown", function (e) { e.stopPropagation(); });

    let viewY = today.getFullYear();
    let viewM = today.getMonth() + 1;
    let selected = "";

    function paintField() {
      if (selected === "daily") {
        field.textContent = "每天";
        field.classList.remove("is-placeholder");
      } else if (selected) {
        field.textContent = formatDateShort(selected);
        field.classList.remove("is-placeholder");
      } else {
        field.textContent = blank;
        field.classList.add("is-placeholder");
      }
      clearBtn.hidden = true;
    }

    function addIsoDays(iso, days) {
      const parts = iso.split("-");
      const dt = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10) + days);
      return toIso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    }

    function nextMondayIso(iso) {
      const parts = iso.split("-");
      const dt = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      let delta = (1 - dt.getDay() + 7) % 7;
      if (delta === 0) delta = 7;
      return addIsoDays(iso, delta);
    }

    function weekdayName(iso) {
      const parts = iso.split("-");
      const dt = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      return "周" + "日一二三四五六".charAt(dt.getDay());
    }

    function commitDate(val) {
      selected = val;
      if (val && val !== "daily") {
        viewY = parseInt(val.slice(0, 4), 10);
        viewM = parseInt(val.slice(5, 7), 10);
      }
      paintField();
      closeThis();
      onCommit(selected);
    }

    function clearDate(e) {
      if (e) e.stopPropagation();
      if (!selected) return;
      selected = "";
      viewY = today.getFullYear();
      viewM = today.getMonth() + 1;
      paintField();
      closeThis();
      onCommit("");
    }

    function closeThis() {
      wrap.classList.remove("open");
      field.setAttribute("aria-expanded", "false");
      parkDatePop(pop);
    }

    function placePop() {
      if (onLayout) onLayout();
      if (pop.parentElement !== document.body) document.body.appendChild(pop);
      pop.classList.add("is-open");
      pop.classList.remove("flip");
      const fr = field.getBoundingClientRect();
      const width = Math.max(fr.width, 248);
      let left = fr.left;
      if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
      pop.style.position = "fixed";
      pop.style.left = left + "px";
      pop.style.width = width + "px";
      pop.style.right = "auto";
      pop.style.top = (fr.bottom + 4) + "px";
      pop.style.bottom = "auto";
      const r = pop.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 8) {
        pop.classList.add("flip");
        pop.style.top = "auto";
        pop.style.bottom = (window.innerHeight - fr.top + 4) + "px";
      }
    }

    function paintPop() {
      pop.innerHTML = "";
      const todayKey = toIso(today.getFullYear(), today.getMonth() + 1, today.getDate());
      const jumps = document.createElement("div");
      jumps.className = "date-pop-jumps";
      const jumpItems = [];
      if (allowDaily) jumpItems.push({ label: "每天", iso: "daily", meta: "每天跟进" });
      jumpItems.push(
        { label: "今天", iso: todayKey },
        { label: "明天", iso: addIsoDays(todayKey, 1) },
        { label: "下周一", iso: nextMondayIso(todayKey) }
      );
      jumpItems.forEach(function (jump) {
        if (jump.label === "下周一" && jump.iso === addIsoDays(todayKey, 1)) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "date-pop-jump" + (jump.iso === selected ? " on" : "");
        const name = document.createElement("span");
        name.textContent = jump.label;
        const meta = document.createElement("span");
        meta.className = "meta";
        meta.textContent = jump.meta || (formatDateShort(jump.iso) + " " + weekdayName(jump.iso));
        btn.append(name, meta);
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          commitDate(jump.iso);
        });
        jumps.appendChild(btn);
      });

      const head = document.createElement("div");
      head.className = "date-pop-head";
      const prev = document.createElement("button");
      prev.type = "button";
      GB.Icons.set(prev, "caret-left");
      prev.setAttribute("aria-label", "上个月");
      const title = document.createElement("strong");
      title.textContent = viewY + "年" + viewM + "月";
      const next = document.createElement("button");
      next.type = "button";
      GB.Icons.set(next, "caret-right");
      next.setAttribute("aria-label", "下个月");
      prev.addEventListener("click", function (e) {
        e.stopPropagation();
        viewM -= 1;
        if (viewM < 1) { viewM = 12; viewY -= 1; }
        paintPop();
      });
      next.addEventListener("click", function (e) {
        e.stopPropagation();
        viewM += 1;
        if (viewM > 12) { viewM = 1; viewY += 1; }
        paintPop();
      });
      head.append(prev, title, next);

      const grid = document.createElement("div");
      grid.className = "date-pop-grid";
      ["一", "二", "三", "四", "五", "六", "日"].forEach(function (w) {
        const s = document.createElement("span");
        s.className = "dow";
        s.textContent = w;
        grid.appendChild(s);
      });
      const pad = (new Date(viewY, viewM - 1, 1).getDay() + 6) % 7;
      const max = daysInMonth(viewY, viewM);
      for (let i = 0; i < pad; i++) grid.appendChild(document.createElement("span"));
      for (let d = 1; d <= max; d++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "day";
        btn.textContent = String(d);
        const val = toIso(viewY, viewM, d);
        if (val === selected) btn.classList.add("on");
        if (val === todayKey) btn.classList.add("today");
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          commitDate(val);
        });
        grid.appendChild(btn);
      }
      pop.append(jumps, head, grid);
      if (selected) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "date-pop-clear";
        clear.textContent = "清除";
        clear.addEventListener("click", clearDate);
        pop.appendChild(clear);
      }
      placePop();
    }

    clearBtn.addEventListener("click", clearDate);

    field.addEventListener("click", function (e) {
      e.stopPropagation();
      if (wrap.classList.contains("open")) {
        closeThis();
        return;
      }
      closeDatePops(wrap);
      wrap.classList.add("open");
      field.setAttribute("aria-expanded", "true");
      paintPop();
    });

    return {
      el: wrap,
      set: function (month, iso) {
        selected = iso === "daily" && allowDaily ? "daily" : GB.parseDate(iso);
        if (selected && selected !== "daily") {
          viewY = parseInt(selected.slice(0, 4), 10);
          viewM = parseInt(selected.slice(5, 7), 10);
        } else {
          viewY = today.getFullYear();
          viewM = today.getMonth() + 1;
        }
        paintField();
        closeThis();
      }
    };
  }

  function makeMonthPicker(onCommit, opts) {
    opts = opts || {};
    const allowEmpty = opts.allowEmpty !== false;
    const wrap = document.createElement("div");
    wrap.className = "date-picker month-picker";

    const field = document.createElement("button");
    field.type = "button";
    field.className = "date-picker-field table-month";
    field.setAttribute("aria-haspopup", "dialog");
    field.setAttribute("aria-expanded", "false");
    field.setAttribute("aria-label", opts.ariaLabel || "月份");

    const label = document.createElement("span");
    label.className = "month-picker-label";
    field.appendChild(label);
    if (opts.caret) {
      const caret = document.createElement("span");
      caret.className = "month-picker-caret";
      caret.setAttribute("aria-hidden", "true");
      GB.Icons.set(caret, "caret-down");
      field.appendChild(caret);
    }

    const pop = document.createElement("div");
    pop.className = "date-pop";
    pop._dateHost = wrap;
    wrap._datePop = pop;
    wrap.append(field, pop);
    wrap.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    pop.addEventListener("mousedown", function (e) { e.stopPropagation(); });

    let viewY = today.getFullYear();
    let selected = "";

    function paintField() {
      if (!selected) label.textContent = allowEmpty ? "待分配" : "选择月份";
      else if (opts.fullLabel) {
        label.textContent = selected.slice(0, 4) + "年" + parseInt(selected.slice(5), 10) + "月";
      } else {
        label.textContent = monthLabel(selected);
      }
      field.classList.toggle("is-placeholder", !selected);
    }

    function closeThis() {
      wrap.classList.remove("open");
      field.setAttribute("aria-expanded", "false");
      parkDatePop(pop);
    }

    function placePop() {
      if (pop.parentElement !== document.body) document.body.appendChild(pop);
      pop.classList.add("is-open");
      pop.classList.remove("flip");
      const fr = field.getBoundingClientRect();
      const width = Math.max(fr.width, 228);
      let left = fr.left;
      if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
      pop.style.position = "fixed";
      pop.style.left = left + "px";
      pop.style.width = width + "px";
      pop.style.right = "auto";
      pop.style.top = (fr.bottom + 4) + "px";
      pop.style.bottom = "auto";
      const r = pop.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 8) {
        pop.classList.add("flip");
        pop.style.top = "auto";
        pop.style.bottom = (window.innerHeight - fr.top + 4) + "px";
      }
    }

    function pick(key) {
      selected = key || "";
      if (selected) viewY = parseInt(selected.slice(0, 4), 10);
      paintField();
      closeThis();
      onCommit(selected || null);
    }

    function paintPop() {
      pop.innerHTML = "";
      const head = document.createElement("div");
      head.className = "date-pop-head";
      const prev = document.createElement("button");
      prev.type = "button";
      GB.Icons.set(prev, "caret-left");
      prev.setAttribute("aria-label", "上一年");
      const title = document.createElement("strong");
      title.textContent = viewY + "年";
      title.setAttribute("role", "button");
      title.tabIndex = 0;
      title.title = "回到今年";
      const next = document.createElement("button");
      next.type = "button";
      GB.Icons.set(next, "caret-right");
      next.setAttribute("aria-label", "下一年");
      prev.addEventListener("click", function (e) {
        e.stopPropagation();
        viewY -= 1;
        paintPop();
      });
      next.addEventListener("click", function (e) {
        e.stopPropagation();
        viewY += 1;
        paintPop();
      });
      function jumpNow() {
        viewY = today.getFullYear();
        paintPop();
      }
      title.addEventListener("click", function (e) {
        e.stopPropagation();
        jumpNow();
      });
      title.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        jumpNow();
      });
      head.append(prev, title, next);

      const grid = document.createElement("div");
      grid.className = "date-pop-months";
      const nowY = today.getFullYear();
      const nowM = today.getMonth() + 1;
      for (let m = 1; m <= 12; m++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "month";
        btn.textContent = m + "月";
        const key = monthKey(viewY, m);
        if (selected === key) btn.classList.add("on");
        if (viewY === nowY && m === nowM) btn.classList.add("today");
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          pick(key);
        });
        grid.appendChild(btn);
      }

      const hold = document.createElement("button");
      hold.type = "button";
      hold.className = "date-pop-clear" + (selected ? "" : " on");
      hold.textContent = "待分配";
      hold.addEventListener("click", function (e) {
        e.stopPropagation();
        pick(null);
      });
      pop.append(head, grid);
      if (allowEmpty) pop.appendChild(hold);
      placePop();
    }

    field.addEventListener("click", function (e) {
      e.stopPropagation();
      if (wrap.classList.contains("open")) {
        closeThis();
        return;
      }
      closeDatePops(wrap);
      wrap.classList.add("open");
      field.setAttribute("aria-expanded", "true");
      paintPop();
    });

    paintField();
    return {
      el: wrap,
      set: function (key) {
        selected = key || "";
        viewY = selected ? parseInt(selected.slice(0, 4), 10) : today.getFullYear();
        paintField();
        closeThis();
      }
    };
  }

  function monthLabel(key) {
    if (!key) return "待分配";
    const y = parseInt(key.slice(0, 4), 10);
    const m = parseInt(key.slice(5), 10);
    if (y === today.getFullYear()) return m + "月";
    return y + "年" + m + "月";
  }

  function matchTableFilters(g) {
    if (!matchesSearch(g)) return false;
    if (tableFilters.undone && g.done) return false;
    if (tableFilters.overdue && !isOverdue(g)) return false;
    if (tableFilters.thisMonth && g.month !== nowKey()) return false;
    if (tableFilters.unscheduled && !isUnscheduled(g)) return false;
    if (tableFilters.noUrl && GB.goalHasLinks(g)) return false;
    if (tableFilters.version && currentVersionId && g.versionId !== currentVersionId) return false;
    return true;
  }

  function cmpVal(a, b) {
    if (a === b) return 0;
    if (a == null || a === "") return 1;
    if (b == null || b === "") return -1;
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  function sortTableGoals(list) {
    const key = tableSort.key;
    const dir = tableSort.dir;
    return list.sort(function (a, b) {
      let r = 0;
      if (key === "text") r = cmpVal(a.text, b.text);
      else if (key === "month") r = cmpVal(a.month || "0000-00", b.month || "0000-00");
      else if (key === "version") r = cmpVal(versionNumberOf(a), versionNumberOf(b));
      else if (key === "effort") r = GB.normalizeEffort(a).effort - GB.normalizeEffort(b).effort;
      else if (key === "devStart") r = cmpVal(GB.scheduleOf(a).roleStart.effortDev, GB.scheduleOf(b).roleStart.effortDev);
      else if (key === "testStart") r = cmpVal(GB.scheduleOf(a).testStart, GB.scheduleOf(b).testStart);
      else if (key === "predDevEnd") r = cmpVal(GB.scheduleOf(a).predDevEnd, GB.scheduleOf(b).predDevEnd);
      else if (key === "predTestEnd") r = cmpVal(GB.scheduleOf(a).predTestEnd, GB.scheduleOf(b).predTestEnd);
      else if (key === "done") r = (a.done ? 1 : 0) - (b.done ? 1 : 0);
      else if (key === "side") r = (a.side ? 1 : 0) - (b.side ? 1 : 0);
      else if (key === "order") r = a.order - b.order;
      if (r === 0) {
        if (!!a.done !== !!b.done) return a.done ? 1 : -1;
        r = cmpVal(a.month || "0000-00", b.month || "0000-00");
      }
      if (r === 0) r = a.order - b.order;
      return r * dir;
    });
  }

  function isTableFieldHidden(key) {
    return tableHidden.indexOf(key) !== -1;
  }

  function visibleTableFields() {
    return TABLE_FIELDS.filter(function (f) {
      return f.locked || !isTableFieldHidden(f.key);
    });
  }

  function tableColSpan() {
    return visibleTableFields().length + 1;
  }

  function saveTableHidden() {
    GB.state.tableHidden = tableHidden.slice();
    GB.save();
  }

  function toggleTableField(key) {
    const field = TABLE_FIELDS.find(function (f) { return f.key === key; });
    if (!field || field.locked) return;
    const i = tableHidden.indexOf(key);
    if (i >= 0) tableHidden.splice(i, 1);
    else tableHidden.push(key);
    saveTableHidden();
    fillTableColsMenu();
    renderTable();
  }

  function closeTableColsMenu() {
    const menu = document.getElementById("tableColsMenu");
    const btn = document.getElementById("tableColsBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function fillTableColsMenu() {
    const menu = document.getElementById("tableColsMenu");
    const btn = document.getElementById("tableColsBtn");
    if (!menu || !btn) return;
    menu.innerHTML = "";
    TABLE_FIELDS.forEach(function (f) {
      if (f.locked) return;
      const item = document.createElement("button");
      item.type = "button";
      const on = !isTableFieldHidden(f.key);
      item.className = on ? "on" : "";
      item.setAttribute("aria-pressed", on ? "true" : "false");
      item.textContent = (on ? "✓ " : "") + f.label;
      item.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleTableField(f.key);
      });
      menu.appendChild(item);
    });
    const hiddenN = tableHidden.length;
    btn.classList.toggle("on", hiddenN > 0);
    btn.textContent = hiddenN ? "字段 " + hiddenN + " 隐" : "字段";
  }

  function isoMonthStart(iso) {
    const p = String(iso || "").split("-").map(Number);
    if (p.length < 2 || !p[0]) return "";
    return toIso(p[0], p[1], 1);
  }

  function isoMonthEnd(iso) {
    const p = String(iso || "").split("-").map(Number);
    if (p.length < 2 || !p[0]) return "";
    return toIso(p[0], p[1], daysInMonth(p[0], p[1]));
  }

  function ganttTrackWidth() {
    const wrap = document.getElementById("ganttWrap");
    const w = wrap && wrap.clientWidth ? wrap.clientWidth : 0;
    if (w < 80) return 720;
    return Math.max(280, w - GANTT_LABEL_W);
  }

  function ganttDayW() {
    const fit = ganttTrackWidth() / GANTT_FIT_DAYS;
    return Math.max(8, Math.round(fit * ganttZoom));
  }

  function clampGanttZoom(v) {
    const n = parseFloat(v);
    if (!n || n < GANTT_ZOOM_MIN) return GANTT_ZOOM_MIN;
    if (n > GANTT_ZOOM_MAX) return GANTT_ZOOM_MAX;
    return Math.round(n * 100) / 100;
  }

  function syncGanttZoomNav() {
    const out = document.getElementById("ganttZoomOut");
    const inn = document.getElementById("ganttZoomIn");
    if (out) out.disabled = ganttZoom <= GANTT_ZOOM_MIN + 0.001;
    if (inn) inn.disabled = ganttZoom >= GANTT_ZOOM_MAX - 0.001;
  }

  function setGanttZoom(next, pivotX) {
    const z = clampGanttZoom(next);
    if (Math.abs(z - ganttZoom) < 0.001) return;
    const wrap = document.getElementById("ganttWrap");
    const oldW = ganttPaintDayW || ganttDayW();
    const width = wrap ? wrap.clientWidth : 0;
    const x = pivotX == null
      ? GANTT_LABEL_W + Math.max(0, (width - GANTT_LABEL_W) / 2)
      : pivotX;
    const viewX = Math.max(0, x - GANTT_LABEL_W);
    const frac = oldW ? ((wrap ? wrap.scrollLeft : 0) + viewX) / oldW : 0;
    ganttZoom = z;
    GB.state.ganttZoom = z;
    GB.save();
    ganttAnchor = { frac: frac, viewX: viewX };
    syncGanttZoomNav();
    renderGantt(false);
  }

  function ganttAxisRange() {
    const thisMonthStart = isoMonthStart(todayIso());
    const thisYearEnd = toIso(today.getFullYear(), 12, 31);
    let earliest = "";
    let latest = "";
    ganttGoals().forEach(function (g) {
      const sched = GB.scheduleOf(g);
      if (sched.cardStart && (!earliest || sched.cardStart < earliest)) earliest = sched.cardStart;
      const end = sched.cardEnd || sched.cardStart;
      if (end && (!latest || end > latest)) latest = end;
      if (g.side && g.month) {
        const ms = g.month + "-01";
        const me = isoMonthEnd(ms);
        if (!earliest || ms < earliest) earliest = ms;
        if (me && (!latest || me > latest)) latest = me;
      }
    });
    let start = thisMonthStart;
    if (earliest) {
      const em = isoMonthStart(earliest);
      if (em && em < start) start = em;
    }
    let end = thisYearEnd;
    if (latest) {
      const lm = isoMonthEnd(latest);
      if (lm && lm > end) end = lm;
    }
    if (start > end) start = isoMonthStart(end) || thisMonthStart;
    return { start: start, end: end };
  }

  function ganttAxisDays(range) {
    range = range || ganttRange;
    if (!range) return [];
    const out = [];
    let iso = range.start;
    while (iso <= range.end) {
      out.push(iso);
      iso = GB.Workdays.addDays(iso, 1);
    }
    return out;
  }

  function ganttYearBounds(range) {
    range = range || ganttRange;
    if (!range) return { min: year, max: year };
    return {
      min: parseInt(range.start.slice(0, 4), 10),
      max: parseInt(range.end.slice(0, 4), 10)
    };
  }

  function ganttDayIndex(iso, range) {
    range = range || ganttRange;
    if (!iso || !range) return null;
    const a = String(range.start).split("-").map(Number);
    const b = String(iso).split("-").map(Number);
    if (a.length !== 3 || b.length !== 3 || !a[0] || !b[0]) return null;
    return Math.round((new Date(b[0], b[1] - 1, b[2]) - new Date(a[0], a[1] - 1, a[2])) / 86400000);
  }

  function ganttClip(startIso, endIso, range) {
    range = range || ganttRange;
    if (!startIso || !endIso || !range) return null;
    const start = startIso < range.start ? range.start : startIso;
    const end = endIso > range.end ? range.end : endIso;
    if (start > end) return null;
    return { start: start, end: end };
  }

  function clampGanttYear() {
    const b = ganttYearBounds(ganttRange || ganttAxisRange());
    if (year < b.min) year = b.min;
    if (year > b.max) year = b.max;
  }

  function syncGanttYearNav() {
    const prev = document.getElementById("prevYear");
    const next = document.getElementById("nextYear");
    if (!prev || !next) return;
    if (layout !== "gantt") {
      prev.disabled = false;
      next.disabled = false;
      return;
    }
    const b = ganttYearBounds(ganttRange || ganttAxisRange());
    prev.disabled = year <= b.min;
    next.disabled = year >= b.max;
  }

  function syncGanttYearFromScroll() {
    if (layout !== "gantt") {
      syncGanttYearNav();
      return;
    }
    const wrap = document.getElementById("ganttWrap");
    const range = ganttRange;
    if (wrap && range) {
      const idx = Math.max(0, Math.floor(wrap.scrollLeft / (ganttPaintDayW || ganttDayW())));
      const iso = GB.Workdays.addDays(range.start, idx);
      const y = parseInt(iso.slice(0, 4), 10);
      if (y) year = y;
    }
    clampGanttYear();
    const labelEl = document.getElementById("yearLabel");
    if (labelEl) {
      labelEl.textContent = year;
      labelEl.classList.remove("pinned");
      labelEl.title = "当前年";
    }
    syncGanttYearNav();
  }

  function ganttLaneRows(g) {
    if (g.side) return [];
    const segs = GB.personSegments(g);
    const rows = [];
    segs.forEach(function (s) {
      if (!(s.days > 0) && !s.start) return;
      rows.push({
        type: "person",
        key: s.roleKey,
        label: s.name,
        personId: s.personId,
        start: s.start,
        end: s.end,
        days: s.days,
        away: s.away
      });
    });
    const order = {};
    EFFORT_PARTS.forEach(function (p, i) { order[p.key] = i; });
    rows.sort(function (a, b) {
      const ao = order[a.key] != null ? order[a.key] : 9;
      const bo = order[b.key] != null ? order[b.key] : 9;
      if (ao !== bo) return ao - bo;
      return String(a.label).localeCompare(String(b.label), "zh");
    });
    return rows;
  }

  const GANTT_ROLE_CLASS = {
    effortProd: "role-prod",
    effortMid: "role-mid",
    effortDev: "role-dev",
    effortTest: "role-test"
  };
  const GANTT_ROLE_COLOR = {
    effortProd: "prod",
    effortMid: "mid",
    effortDev: "dev",
    effortTest: "test"
  };

  function roleColorClass(colorKey) {
    const id = GB.roleColor(GB.current(), colorKey);
    return id ? "color-" + id : "";
  }

  function withRoleColor(base, colorKey) {
    const extra = roleColorClass(colorKey);
    return extra ? base + " " + extra : base;
  }

  function ganttGoals() {
    return goals.filter(function (g) {
      if (!matchesSearch(g)) return false;
      if (ganttFilterUndone && g.done) return false;
      return true;
    }).sort(function (a, b) {
      const am = a.month || "9999-99";
      const bm = b.month || "9999-99";
      if (am !== bm) return am < bm ? -1 : 1;
      return a.order - b.order;
    });
  }

  function openGanttMenu(group) {
    if (!group) return;
    const btn = group.querySelector(".card-more-btn");
    if (btn && !group.querySelector(".card.menu-open")) btn.click();
  }

  function paintGanttBar(track, g, roleKey, range, dayW, start, end, label) {
    const barStart = start || "";
    const barEnd = end || "";
    const clip = ganttClip(barStart, barEnd, range);
    if (!clip) return;
    const i0 = ganttDayIndex(clip.start, range);
    const i1 = ganttDayIndex(clip.end, range);
    if (i0 == null || i1 == null || i1 < 0 || i0 > i1) return;
    const bar = document.createElement("button");
    bar.type = "button";
    bar.className = withRoleColor(
      "gantt-bar " + (GANTT_ROLE_CLASS[roleKey] || ""),
      GANTT_ROLE_COLOR[roleKey]
    );
    bar.style.left = (i0 * dayW) + "px";
    bar.style.width = Math.max(dayW, (i1 - i0 + 1) * dayW) + "px";
    const meta = GB.EFFORT_ROLE_LABEL[roleKey];
    const text = label || (meta ? meta.label : roleKey);
    const tip = text + " " + [formatDateShort(barStart), formatDateShort(barEnd)].filter(Boolean).join("–");
    bar.setAttribute("data-tip", tip);
    bar.setAttribute("aria-label", (g.text || "") + " · " + tip);
    bar.addEventListener("click", function (e) {
      e.stopPropagation();
      openGanttMenu(track.closest(".gantt-group"));
    });
    track.appendChild(bar);
  }

  function sideBarSpan(g) {
    if (!g || !g.side) return null;
    const sched = GB.scheduleOf(g);
    if (sched.cardStart) {
      return { start: sched.cardStart, end: sched.cardEnd || sched.cardStart, dated: true };
    }
    if (g.month) {
      const start = g.month + "-01";
      return { start: start, end: isoMonthEnd(start), dated: false };
    }
    return null;
  }

  function paintGanttSideBar(track, g, range, dayW) {
    if (!track) return;
    const span = sideBarSpan(g);
    if (!span) return;
    const clip = ganttClip(span.start, span.end, range);
    if (!clip) return;
    const i0 = ganttDayIndex(clip.start, range);
    const i1 = ganttDayIndex(clip.end, range);
    if (i0 == null || i1 == null || i1 < 0 || i0 > i1) return;
    const bar = document.createElement("button");
    bar.type = "button";
    bar.className = "gantt-bar side";
    bar.style.left = (i0 * dayW) + "px";
    bar.style.width = Math.max(dayW, (i1 - i0 + 1) * dayW) + "px";
    const bits = ["闲时，不计工期"];
    if (span.dated) {
      bits.push([formatDateShort(span.start), formatDateShort(span.end)].filter(Boolean).join("–"));
    } else if (g.month) {
      bits.push("挂在" + monthLabel(g.month));
    }
    const tip = bits.join(" · ");
    bar.setAttribute("data-tip", tip);
    bar.setAttribute("aria-label", (g.text || "") + " · " + tip);
    bar.addEventListener("click", function (e) {
      e.stopPropagation();
      openGanttMenu(track.closest(".gantt-group"));
    });
    track.appendChild(bar);
  }

  function paintGanttHeadTrack(group, g, range, dayW) {
    const headTrack = group && group.querySelector(".gantt-group-head .gantt-track");
    if (!headTrack) return;
    headTrack.innerHTML = "";
    if (g && g.side) paintGanttSideBar(headTrack, g, range, dayW);
  }

  function fillGanttRoles(rolesEl, g, range, dayW, scaleW) {
    const sched = GB.scheduleOf(g);
    ganttLaneRows(g).forEach(function (p) {
      const row = document.createElement("div");
      row.className = "gantt-role";
      const label = document.createElement("div");
      label.className = "gantt-label";
      const name = document.createElement("button");
      name.type = "button";
      name.className = withRoleColor(
        "gantt-role-name " + (GANTT_ROLE_CLASS[p.key] || ""),
        GANTT_ROLE_COLOR[p.key]
      );
      const text = document.createElement("span");
      text.className = "gantt-role-name-text";
      text.textContent = p.label;
      name.appendChild(text);
      const unscheduled = p.type === "person" && p.days && !p.start;
      if (unscheduled) {
        name.classList.add("is-unscheduled");
        const mark = document.createElement("span");
        mark.className = "gantt-person-mark";
        mark.textContent = "未排日";
        name.appendChild(mark);
      }
      if (p.type === "person") {
        const tipBits = [p.label];
        if (unscheduled) tipBits.push("未排日");
        else if (p.start) {
          tipBits.push([formatDateShort(p.start), formatDateShort(p.end)].filter(Boolean).join("-"));
        }
        if (p.away) tipBits.push("不在本项目");
        name.title = tipBits.join(" ");
      }
      name.addEventListener("click", function (e) {
        e.stopPropagation();
        openGanttMenu(rolesEl.closest(".gantt-group"));
      });
      label.appendChild(name);
      const track = document.createElement("div");
      track.className = "gantt-track";
      track.style.width = scaleW + "px";
      if (p.type === "person") {
        paintGanttBar(track, g, p.key, range, dayW, p.start, p.end, p.label);
      } else {
        paintGanttBar(
          track,
          g,
          p.key,
          range,
          dayW,
          sched.roleStart[p.key],
          sched.roleEnd[p.key],
          p.label
        );
      }
      row.append(label, track);
      rolesEl.appendChild(row);
    });
  }

  function syncGanttUnscheduled(card, g) {
    if (!card) return;
    const sched = GB.scheduleOf(g);
    const dated = !!sched.cardStart;
    let mark = card.querySelector(".gantt-unscheduled");
    const label = g.side ? "闲时" : (dated ? "" : (GB.assigneesOf(g).length ? "未排日" : "未填完"));
    if (!label) {
      if (mark) mark.remove();
      return;
    }
    if (!mark) {
      mark = document.createElement("span");
      mark.className = "gantt-unscheduled";
      const body = card.querySelector(".body");
      if (body) body.appendChild(mark);
    }
    mark.textContent = label;
  }

  function refreshGanttGoal(g) {
    const next = ganttAxisRange();
    if (!ganttRange || next.start !== ganttRange.start || next.end !== ganttRange.end) {
      renderGantt(false);
      return;
    }
    const group = document.querySelector('.gantt-group[data-id="' + g.id + '"]');
    if (!group) return;
    group.classList.toggle("done", !!g.done);
    group.classList.toggle("overdue", isOverdue(g));
    group.classList.toggle("side", !!g.side);
    applyColor(group, g.color);
    const card = group.querySelector(".gantt-card");
    if (card) {
      card.classList.toggle("done", !!g.done);
      card.classList.toggle("overdue", isOverdue(g));
      applyColor(card, g.color);
      const text = card.querySelector(".text");
      if (text && text.contentEditable !== "true") text.textContent = g.text;
      syncGanttUnscheduled(card, g);
    }
    const rolesEl = group.querySelector(".gantt-roles");
    const days = ganttAxisDays(ganttRange);
    const dayW = ganttPaintDayW || ganttDayW();
    const scaleW = days.length * dayW;
    if (rolesEl) {
      rolesEl.innerHTML = "";
      fillGanttRoles(rolesEl, g, ganttRange, dayW, scaleW);
    }
    paintGanttHeadTrack(group, g, ganttRange, dayW);
  }

  function afterGoalEdit(g) {
    if (layout === "gantt") {
      if (g && ganttFilterUndone && g.done) renderGantt(false);
      else refreshGanttGoal(g);
      return;
    }
    render();
  }

  function scrollGanttToIso(iso, alignToday) {
    const wrap = document.getElementById("ganttWrap");
    const range = ganttRange;
    if (!wrap || !range) return;
    let key = iso;
    if (!key || key < range.start) key = range.start;
    if (key > range.end) key = range.end;
    const idx = ganttDayIndex(key, range);
    if (idx == null) {
      wrap.scrollLeft = 0;
      return;
    }
    wrap.scrollLeft = alignToday
      ? Math.max(0, idx * (ganttPaintDayW || ganttDayW()) - Math.round(wrap.clientWidth * 0.28))
      : Math.max(0, idx * (ganttPaintDayW || ganttDayW()));
    syncGanttYearFromScroll();
  }

  function scrollGanttToToday() {
    year = today.getFullYear();
    clampGanttYear();
    scrollGanttToIso(todayIso(), true);
  }

  function scrollGanttToYear(y) {
    const range = ganttRange || ganttAxisRange();
    if (!ganttRange) ganttRange = range;
    const want = y + "-01-01";
    scrollGanttToIso(want < range.start ? range.start : want, false);
  }

  function renderGantt(scrollToNow) {
    const nested = boardPaintLock > 0;
    if (!nested) boardPaintLock++;
    try {
      renderGanttNow(scrollToNow);
    } finally {
      if (!nested) boardPaintLock--;
    }
  }

  function renderGanttNow(scrollToNow) {
    closeReqPop();
    closeCardMenus();
    syncLayoutChrome();
    const wrap = document.getElementById("ganttWrap");
    const keepLeft = wrap.scrollLeft;
    const keepTop = wrap.scrollTop;
    wrap.innerHTML = "";
    const items = ganttGoals();
    const oldRange = ganttRange;
    ganttRange = ganttAxisRange();
    clampGanttYear();
    const range = ganttRange;
    const days = ganttAxisDays(range);
    const prevW = ganttPaintDayW;
    const dayW = ganttDayW();
    ganttPaintDayW = dayW;
    const scaleW = days.length * dayW;
    const inner = document.createElement("div");
    inner.className = "gantt";
    inner.style.minWidth = (GANTT_LABEL_W + scaleW) + "px";

    const head = document.createElement("div");
    head.className = "gantt-head";
    const corner = document.createElement("div");
    corner.className = "gantt-corner";
    const yearMark = document.createElement("span");
    const bounds = ganttYearBounds(range);
    yearMark.textContent = bounds.min === bounds.max
      ? bounds.min + " 年"
      : bounds.min + " – " + bounds.max;
    const undoneN = goals.filter(function (g) { return matchesSearch(g) && !g.done; }).length;
    const undoneBtn = document.createElement("button");
    undoneBtn.type = "button";
    undoneBtn.className = "filter-chip" + (ganttFilterUndone ? " on" : "");
    undoneBtn.textContent = "未完成 " + undoneN;
    undoneBtn.title = ganttFilterUndone ? "只看未完成" : "显示全部";
    undoneBtn.addEventListener("click", function () {
      ganttFilterUndone = !ganttFilterUndone;
      renderGantt(false);
    });
    corner.append(yearMark, undoneBtn);
    const scale = document.createElement("div");
    scale.className = "gantt-scale";
    scale.style.width = scaleW + "px";

    const months = document.createElement("div");
    months.className = "gantt-months";
    const multiYear = bounds.min !== bounds.max;
    let monthCur = null;
    days.forEach(function (iso) {
      const y = parseInt(iso.slice(0, 4), 10);
      const m = parseInt(iso.slice(5, 7), 10);
      if (!monthCur || monthCur.y !== y || monthCur.m !== m) {
        if (monthCur) months.appendChild(monthCur.el);
        const el = document.createElement("div");
        el.className = "gantt-month";
        el.textContent = (multiYear && (m === 1 || !monthCur) ? y + "年" : "") + m + "月";
        el.style.width = dayW + "px";
        monthCur = { y: y, m: m, el: el, n: 1 };
      } else {
        monthCur.n++;
        monthCur.el.style.width = (monthCur.n * dayW) + "px";
      }
    });
    if (monthCur) months.appendChild(monthCur.el);

    const weeks = document.createElement("div");
    weeks.className = "gantt-weeks" + (dayW >= 22 ? " days" : "");
    if (dayW >= 22) {
      days.forEach(function (iso) {
        const p = iso.split("-").map(Number);
        const el = document.createElement("div");
        el.className = "gantt-week";
        el.textContent = String(p[2]);
        el.style.width = dayW + "px";
        if (!GB.Workdays.isWorkday(p[0], p[1], p[2], GB.calendarOverrides(GB.current()))) el.classList.add("off");
        weeks.appendChild(el);
      });
    } else {
      let weekCur = null;
      days.forEach(function (iso) {
        const p = iso.split("-").map(Number);
        const dow = new Date(p[0], p[1] - 1, p[2]).getDay();
        if (!weekCur || dow === 1) {
          if (weekCur) weeks.appendChild(weekCur.el);
          const el = document.createElement("div");
          el.className = "gantt-week";
          el.textContent = p[1] + "/" + p[2];
          el.style.width = dayW + "px";
          weekCur = { el: el, n: 1 };
        } else {
          weekCur.n++;
          weekCur.el.style.width = (weekCur.n * dayW) + "px";
        }
      });
      if (weekCur) weeks.appendChild(weekCur.el);
    }

    scale.append(months, weeks);
    head.append(corner, scale);

    const body = document.createElement("div");
    body.className = "gantt-body";

    const grid = document.createElement("div");
    grid.className = "gantt-grid";
    grid.style.left = GANTT_LABEL_W + "px";
    grid.style.width = scaleW + "px";
    days.forEach(function (iso) {
      const p = iso.split("-").map(Number);
      const cell = document.createElement("div");
      cell.className = "gantt-day";
      cell.style.width = dayW + "px";
      if (!GB.Workdays.isWorkday(p[0], p[1], p[2], GB.calendarOverrides(GB.current()))) cell.classList.add("off");
      const dow = new Date(p[0], p[1] - 1, p[2]).getDay();
      if (dow === 1) cell.classList.add("week-start");
      if (p[2] === 1) cell.classList.add("month-start");
      grid.appendChild(cell);
    });
    body.appendChild(grid);

    const todayKey = todayIso();
    if (todayKey >= range.start && todayKey <= range.end) {
      const tidx = ganttDayIndex(todayKey, range);
      if (tidx != null) {
        const line = document.createElement("div");
        line.className = "gantt-today";
        line.style.left = (GANTT_LABEL_W + tidx * dayW + dayW / 2) + "px";
        line.setAttribute("data-tip", "今天 " + formatDateShort(todayKey));
        body.appendChild(line);
      }
    }

    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "gantt-empty";
      if (searchQuery.trim()) {
        empty.appendChild(makeSearchEmpty());
      } else {
        empty.textContent = goals.length ? "无符合筛选的目标" : "暂无目标";
      }
      body.appendChild(empty);
    }

    items.forEach(function (g) {
      const group = document.createElement("div");
      group.className = "gantt-group" + (g.done ? " done" : "") + (isOverdue(g) ? " overdue" : "") + (g.side ? " side" : "");
      group.dataset.id = g.id;
      applyColor(group, g.color);

      const headRow = document.createElement("div");
      headRow.className = "gantt-group-head";
      const label = document.createElement("div");
      label.className = "gantt-label";
      const card = makeCard(g);
      syncGanttUnscheduled(card, g);
      label.appendChild(card);
      const track = document.createElement("div");
      track.className = "gantt-track";
      track.style.width = scaleW + "px";
      if (g.side) paintGanttSideBar(track, g, range, dayW);
      headRow.append(label, track);

      const rolesEl = document.createElement("div");
      rolesEl.className = "gantt-roles";
      fillGanttRoles(rolesEl, g, range, dayW, scaleW);

      group.append(headRow, rolesEl);
      body.appendChild(group);
    });

    inner.append(head, body);
    wrap.appendChild(inner);
    syncGanttZoomNav();

    if (scrollToNow) scrollGanttToToday();
    else if (ganttAnchor) {
      wrap.scrollLeft = Math.max(0, ganttAnchor.frac * dayW - ganttAnchor.viewX);
      wrap.scrollTop = keepTop;
      ganttAnchor = null;
      syncGanttYearFromScroll();
    } else {
      let left = keepLeft;
      if (oldRange && oldRange.start !== range.start) {
        const shift = ganttDayIndex(oldRange.start, range);
        if (shift != null) left = keepLeft + shift * dayW;
      } else if (prevW && prevW !== dayW) {
        left = keepLeft * (dayW / prevW);
      }
      wrap.scrollLeft = Math.max(0, left);
      wrap.scrollTop = keepTop;
      syncGanttYearFromScroll();
    }
  }

  const catDoneOpen = {};
  const catFolded = {};
  let doneAllOpen = false;
  let quickAddCategory = "";
  let quickAddFollowUp = "";
  let quickAddFocus = false;
  let quickAddRevealId = "";
  let quickAddOpen = false;
  let quickAddDraft = "";

  function closePersonalExport() {
    const menu = document.getElementById("personalExportMenu");
    const btn = document.getElementById("personalExportBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function closePersonalFilter() {
    const panel = document.getElementById("personalFilterPanel");
    const btn = document.getElementById("personalFilterBtn");
    if (panel) panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function togglePersonalFilterValue(list, value) {
    const idx = list.indexOf(value);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(value);
  }

  function personalFilterBase() {
    return goals.filter(function (g) { return !g.done && matchesSearch(g); });
  }

  function fillPersonalFilterPanel() {
    const panel = document.getElementById("personalFilterPanel");
    if (!panel) return;
    panel.innerHTML = "";
    const base = personalFilterBase();
    const day = todayIso();
    const statusRows = [
      { key: "unscheduled", label: "未排跟进日", count: base.filter(function (g) { return !g.followUpDate && !g.followDaily; }).length },
      { key: "daily", label: "每天", count: base.filter(function (g) { return !!g.followDaily && !g.followUpDate; }).length },
      { key: "dated", label: "有跟进日", count: base.filter(function (g) { return !!g.followUpDate; }).length },
      { key: "overdue", label: "逾期", count: base.filter(function (g) { return !!g.followUpDate && day > g.followUpDate; }).length }
    ];
    const statusHead = document.createElement("div");
    statusHead.className = "personal-filter-label";
    statusHead.textContent = "跟进状态";
    panel.appendChild(statusHead);
    statusRows.forEach(function (row) {
      panel.appendChild(makePersonalFilterRow(row.label, row.count, personalStatusFilters.indexOf(row.key) >= 0, function () {
        togglePersonalFilterValue(personalStatusFilters, row.key);
        render();
        openPersonalFilter();
      }));
    });
    const catHead = document.createElement("div");
    catHead.className = "personal-filter-label";
    catHead.textContent = "分类";
    panel.appendChild(catHead);
    boardCategoryNames().forEach(function (name) {
      const count = base.filter(function (g) { return name ? g.category === name : !g.category; }).length;
      panel.appendChild(makePersonalFilterRow(name || "未分类", count, personalCategoryFilters.indexOf(name) >= 0, function () {
        togglePersonalFilterValue(personalCategoryFilters, name);
        render();
        openPersonalFilter();
      }));
    });
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "personal-filter-clear";
    clear.textContent = "清除";
    clear.addEventListener("click", function (e) {
      e.stopPropagation();
      clearPersonalFilters();
      render();
      openPersonalFilter();
    });
    panel.appendChild(clear);
  }

  function makePersonalFilterRow(label, count, checked, onToggle) {
    const row = document.createElement("label");
    row.className = "personal-filter-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = checked;
    box.addEventListener("change", function (e) {
      e.stopPropagation();
      onToggle();
    });
    const text = document.createElement("span");
    text.textContent = label;
    const num = document.createElement("span");
    num.className = "personal-filter-count";
    num.textContent = String(count);
    row.append(box, text, num);
    return row;
  }

  function openPersonalFilter() {
    const panel = document.getElementById("personalFilterPanel");
    const btn = document.getElementById("personalFilterBtn");
    if (!panel || !btn) return;
    fillPersonalFilterPanel();
    panel.hidden = false;
    btn.setAttribute("aria-expanded", "true");
  }

  function syncPersonalFilter() {
    const wrap = document.getElementById("personalFilter");
    const btn = document.getElementById("personalFilterBtn");
    const panel = document.getElementById("personalFilterPanel");
    if (!wrap || !btn) return;
    const personal = isPersonal();
    wrap.hidden = !personal;
    if (!personal) {
      closePersonalFilter();
      return;
    }
    const n = personalStatusFilters.length + personalCategoryFilters.length;
    btn.textContent = n ? "筛选 " + n : "筛选";
    btn.classList.toggle("is-on", n > 0);
    if (panel && !panel.hidden) fillPersonalFilterPanel();
  }

  function personalExportPayload() {
    const p = GB.current();
    const names = projectCategories();
    goals.forEach(function (g) {
      if (g.category && names.indexOf(g.category) < 0) names.push(g.category);
    });
    if (goals.some(function (g) { return !g.category; }) && names.indexOf("") < 0) names.push("");
    function row(g) {
      return {
        text: g.text || "",
        category: g.category || "未分类",
        waitingOn: g.waitingOn || "",
        followUpDate: g.followDaily ? "每天" : (g.followUpDate || ""),
        note: g.note || "",
        done: !!g.done
      };
    }
    const groups = names.map(function (name) {
      return {
        name: name || "未分类",
        items: sortGoals(goals.filter(function (g) {
          return name ? g.category === name : !g.category;
        })).map(row)
      };
    });
    return { title: p && p.name ? p.name : "个人安排", groups: groups };
  }

  function projectCategories() {
    const p = GB.current();
    if (p && Array.isArray(p.categories) && p.categories.length) return p.categories.slice();
    return GB.normalizeCategories(null, goals);
  }

  function doneClearWhere(items) {
    const counts = {};
    items.forEach(function (g) {
      const key = g.category || "";
      counts[key] = (counts[key] || 0) + 1;
    });
    const keys = [];
    projectCategories().forEach(function (name) {
      if (name && counts[name]) keys.push(name);
    });
    items.forEach(function (g) {
      const key = g.category || "";
      if (key && keys.indexOf(key) < 0) keys.push(key);
    });
    if (counts[""]) keys.push("");
    if (keys.length > 4) return "分布在 " + keys.length + " 个分类";
    return keys.map(function (name) {
      return (name || "未分类") + " " + counts[name];
    }).join("、");
  }

  function doneGroups(items) {
    const names = [];
    projectCategories().forEach(function (name) {
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    items.forEach(function (g) {
      const key = g.category || "";
      if (key && names.indexOf(key) < 0) names.push(key);
    });
    const groups = [];
    names.forEach(function (name) {
      const rows = items.filter(function (g) { return g.category === name; });
      if (!rows.length) return;
      rows.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      groups.push({ name: name, items: rows });
    });
    const loose = items.filter(function (g) { return !g.category; });
    if (loose.length) {
      loose.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      groups.push({ name: "", items: loose });
    }
    return groups;
  }

  function makeDoneClearStrip() {
    const searching = !!searchQuery.trim() || hasPersonalFilter();
    const doneItems = goals.filter(function (g) {
      return g.done && matchesBoard(g);
    });
    if (!doneItems.length) return null;
    const wrap = document.createElement("div");
    wrap.className = "cat-done-all";
    const details = document.createElement("details");
    details.className = "cat-done-all-list";
    details.open = searching || doneAllOpen;
    details.addEventListener("toggle", function () {
      if (searching) return;
      doneAllOpen = details.open;
    });
    const summary = document.createElement("summary");
    summary.textContent = "已完成 " + doneItems.length + " 条";
    const body = document.createElement("div");
    body.className = "cat-done-all-body";
    doneGroups(doneItems).forEach(function (group) {
      const section = document.createElement("section");
      section.className = "cat-done-all-group";
      const heading = document.createElement("h3");
      heading.textContent = group.name || "未分类";
      const list = document.createElement("ul");
      group.items.forEach(function (g) {
        const item = document.createElement("li");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        check.title = "标记完成";
        check.addEventListener("change", function () {
          pushUndo({ type: "done", id: g.id, prev: g.done });
          g.done = check.checked;
          save();
          render();
        });
        const text = document.createElement("span");
        text.textContent = g.text || "";
        item.append(check, text);
        list.appendChild(item);
      });
      section.append(heading, list);
      body.appendChild(section);
    });
    details.append(summary, body);
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "cat-done-clear";
    clear.textContent = "全部删除";
    clear.addEventListener("click", function () {
      const idSet = {};
      doneItems.forEach(function (g) { idSet[g.id] = true; });
      const items = goals.filter(function (g) { return g.done && idSet[g.id]; });
      if (!items.length) return;
      GB.UI.confirm({
        title: "删除全部已完成",
        lead: "删除这份个人安排里 " + items.length + " 条已完成？" + doneClearWhere(items) + "。删掉后可以用撤销找回。",
        ok: "删除",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        const latest = goals.filter(function (g) { return g.done && idSet[g.id]; });
        if (!latest.length) return;
        const ids = {};
        latest.forEach(function (g) { ids[g.id] = true; });
        pushUndo({ type: "delete-many", goals: latest.map(copyGoal) });
        goals = goals.filter(function (g) { return !ids[g.id]; });
        save();
        render();
      });
    });
    wrap.append(details, clear);
    return wrap;
  }

  function boardCategoryNames() {
    const names = projectCategories();
    goals.forEach(function (g) {
      if (g.category && names.indexOf(g.category) < 0) names.push(g.category);
    });
    if (goals.some(function (g) { return !g.category; }) && names.indexOf("") < 0) names.push("");
    if (!names.length) names.push("");
    return names;
  }

  function closeQuickAddMenu() {
    document.querySelectorAll(".quick-add-menu").forEach(function (menu) {
      menu.hidden = true;
    });
    document.querySelectorAll(".quick-add-trigger").forEach(function (btn) {
      btn.setAttribute("aria-expanded", "false");
    });
  }

  function makeQuickAdd(names) {
    const chosen = names.indexOf(quickAddCategory) >= 0 ? quickAddCategory : names[0];
    quickAddCategory = chosen;
    const form = document.createElement("form");
    form.className = "quick-add";
    const label = document.createElement("div");
    label.className = "quick-add-label";
    label.textContent = "记一条";
    const row = document.createElement("div");
    row.className = "quick-add-row";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 200;
    input.placeholder = "写事项";
    input.setAttribute("aria-label", "记一条");
    const picker = document.createElement("div");
    picker.className = "quick-add-picker";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "quick-add-trigger";
    trigger.setAttribute("aria-label", "分类");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const triggerText = document.createElement("span");
    triggerText.textContent = chosen || "未分类";
    const caret = document.createElement("span");
    caret.className = "quick-add-caret";
    caret.setAttribute("aria-hidden", "true");
    GB.Icons.set(caret, "caret-down");
    trigger.append(triggerText, caret);
    const menu = document.createElement("div");
    menu.className = "quick-add-menu";
    menu.hidden = true;
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", "分类");
    function paintTrigger() {
      triggerText.textContent = quickAddCategory || "未分类";
      menu.querySelectorAll("[role='option']").forEach(function (btn) {
        btn.classList.toggle("current", btn.dataset.category === quickAddCategory);
        btn.setAttribute("aria-selected", btn.dataset.category === quickAddCategory ? "true" : "false");
      });
    }
    function closeMenu() {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }
    function placeMenu() {
      const r = trigger.getBoundingClientRect();
      const gap = 4;
      const pad = 8;
      menu.style.minWidth = Math.max(r.width, 168) + "px";
      const h = menu.offsetHeight;
      const w = menu.offsetWidth;
      let top = r.bottom + gap;
      if (top + h > window.innerHeight - pad) top = Math.max(pad, r.top - gap - h);
      let left = r.right - w;
      if (left < pad) left = r.left;
      if (left + w > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - pad - w);
      menu.style.top = top + "px";
      menu.style.left = left + "px";
    }
    function openMenu() {
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      paintTrigger();
      placeMenu();
    }
    names.forEach(function (name) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "option");
      btn.dataset.category = name;
      btn.textContent = name || "未分类";
      btn.addEventListener("click", function () {
        quickAddCategory = name;
        paintTrigger();
        closeMenu();
      });
      menu.appendChild(btn);
    });
    const sep = document.createElement("div");
    sep.className = "sep";
    menu.appendChild(sep);
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "quick-add-new";
    addBtn.textContent = "添加分类";
    GB.Icons.prepend(addBtn, "plus");
    addBtn.addEventListener("click", function () {
      closeMenu();
      openCategoryName();
    });
    menu.appendChild(addBtn);
    picker.append(trigger, menu);
    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      if (menu.hidden) openMenu();
      else closeMenu();
    });
    const follow = makeDatePicker(function (iso) {
      quickAddFollowUp = iso === "daily" ? "daily" : GB.parseDate(iso);
    }, null, "跟进日", true);
    follow.el.classList.add("quick-add-date");
    follow.set("", quickAddFollowUp);
    const followField = follow.el.querySelector(".date-picker-field");
    if (followField) followField.title = "跟进日，可不填";
    function closeCategoryName(nameInput) {
      nameInput.replaceWith(picker);
      paintTrigger();
      input.focus();
    }
    function commitCategoryName(nameInput) {
      const name = GB.parseCategory(nameInput.value);
      if (!name) {
        closeCategoryName(nameInput);
        return;
      }
      if (projectCategories().indexOf(name) >= 0) {
        nameInput.focus();
        return;
      }
      quickAddCategory = name;
      quickAddFocus = true;
      delete catFolded[name];
      addNamedCategory(name);
    }
    function openCategoryName() {
      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.className = "quick-add-cat";
      nameInput.maxLength = 12;
      nameInput.placeholder = "新分类名称";
      nameInput.setAttribute("aria-label", "新分类名称");
      nameInput.style.width = Math.max(picker.offsetWidth, 140) + "px";
      nameInput.addEventListener("keydown", function (e) {
        if (imeBusy(e)) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeCategoryName(nameInput);
          return;
        }
        if (e.key !== "Enter") return;
        e.preventDefault();
        commitCategoryName(nameInput);
      });
      picker.replaceWith(nameInput);
      nameInput.focus();
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const naming = row.querySelector(".quick-add-cat");
      if (naming) {
        if (document.activeElement === naming) commitCategoryName(naming);
        return;
      }
      const text = input.value.replace(/\s+/g, " ").trim();
      if (!text) return;
      const category = quickAddCategory;
      delete catFolded[category || ""];
      const maxOrder = goals.reduce(function (m, g) { return Math.max(m, g.order || 0); }, 0);
      const g = blankGoal(text, null, maxOrder + 1);
      g.category = category;
      applyFollowChoice(g, quickAddFollowUp);
      quickAddFollowUp = "";
      goals.push(g);
      if (searchQuery.trim() && !matchesSearch(g)) {
        searchQuery = "";
        const searchEl = document.getElementById("boardSearch");
        if (searchEl) searchEl.value = "";
      }
      save();
      input.value = "";
      quickAddDraft = "";
      quickAddOpen = true;
      quickAddFocus = true;
      quickAddRevealId = g.id;
      render();
    });
    input.value = quickAddDraft;
    input.addEventListener("input", function () {
      quickAddDraft = input.value;
    });
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        input.value = "";
        quickAddDraft = "";
        return;
      }
      if (e.key !== "Enter") return;
      e.preventDefault();
      form.requestSubmit();
    });
    row.append(label, input, picker, follow.el);
    form.appendChild(row);
    return form;
  }

  function closePersonalQuickAdd() {
    const wrap = document.getElementById("personalQuickAdd");
    const btn = document.getElementById("personalQuickAddBtn");
    const panel = document.getElementById("personalQuickAddPanel");
    quickAddOpen = false;
    if (panel) {
      panel.hidden = true;
      panel.innerHTML = "";
      panel.style.left = "";
      panel.style.right = "";
    }
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
      btn.classList.remove("is-on");
    }
    if (wrap && !isPersonal()) wrap.hidden = true;
  }

  function placePersonalQuickAddPanel() {
    const panel = document.getElementById("personalQuickAddPanel");
    const btn = document.getElementById("personalQuickAddBtn");
    if (!panel || !btn || panel.hidden) return;
    panel.style.left = "0";
    panel.style.right = "auto";
    const box = panel.getBoundingClientRect();
    if (box.right > window.innerWidth - 8) {
      panel.style.left = "auto";
      panel.style.right = "0";
    }
  }

  function openPersonalQuickAdd(names) {
    const wrap = document.getElementById("personalQuickAdd");
    const btn = document.getElementById("personalQuickAddBtn");
    const panel = document.getElementById("personalQuickAddPanel");
    if (!wrap || !btn || !panel) return;
    const field = panel.querySelector(".quick-add input");
    if (field) quickAddDraft = field.value;
    wrap.hidden = false;
    panel.innerHTML = "";
    panel.appendChild(makeQuickAdd(names || boardCategoryNames()));
    panel.hidden = false;
    quickAddOpen = true;
    btn.setAttribute("aria-expanded", "true");
    btn.classList.add("is-on");
    placePersonalQuickAddPanel();
  }

  function syncPersonalQuickAdd(names, show) {
    const wrap = document.getElementById("personalQuickAdd");
    if (!wrap) return;
    if (!isPersonal() || !show) {
      wrap.hidden = true;
      closePersonalQuickAdd();
      return;
    }
    wrap.hidden = false;
    if (quickAddOpen || quickAddFocus) openPersonalQuickAdd(names);
    else closePersonalQuickAdd();
  }

  function finishQuickAdd() {
    const focus = quickAddFocus;
    const id = quickAddRevealId;
    if (!focus && !id) return;
    quickAddFocus = false;
    quickAddRevealId = "";
    requestAnimationFrame(function () {
      if (focus) {
        const field = document.querySelector(".quick-add input");
        if (field) field.focus();
      }
      if (id) revealGoal(id);
    });
  }

  function renderCategories() {
    const board = document.getElementById("board");
    board.classList.remove("pipeline");
    board.classList.add("categories");
    board.innerHTML = "";
    const names = boardCategoryNames();
    const shown = names.slice();
    const searching = !!searchQuery.trim();
    const filtering = searching || hasPersonalFilter();
    const matched = goals.filter(matchesBoard);
    const loose = matched.filter(function (g) { return !g.category; });
    if (loose.length && shown.indexOf("") < 0) shown.push("");
    syncPersonalQuickAdd(names, !searching || !matched.length);
    const due = makeDueStrip();
    if (due) board.appendChild(due);
    revealDueGroup();
    const grid = document.createElement("div");
    grid.className = "cat-grid";
    const doneStrip = makeDoneClearStrip();
    if (doneStrip) grid.appendChild(doneStrip);
    shown.forEach(function (name) {
      const items = sortGoals(matched.filter(function (g) {
        return name ? g.category === name : !g.category;
      }));
      if (filtering && !items.length) return;
      if (!name && !items.length) return;
      grid.appendChild(makeCategoryBlock(name || "未分类", name, items));
    });
    board.appendChild(grid);
    grid.addEventListener("dragover", function (e) {
      if (!catOrderName) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    });
    grid.addEventListener("drop", function (e) {
      if (!catOrderName) return;
      e.preventDefault();
      finishCategoryOrder();
    });
    if (filtering && !matched.length) board.appendChild(makeSearchEmpty());
    finishQuickAdd();
  }

  function refreshDueStrip() {
    if (layout !== "category") return;
    const board = document.getElementById("board");
    if (!board) return;
    const prev = board.querySelector(".due-strip");
    const next = makeDueStrip();
    if (prev && next) prev.replaceWith(next);
    else if (prev) prev.remove();
    else if (next) {
      const grid = board.querySelector(".cat-grid");
      if (grid) board.insertBefore(next, grid);
      else board.prepend(next);
    }
    revealDueGroup();
  }

  function revealDueGroup() {
    if (!dueCalSelected) return;
    const group = document.querySelector('.due-group[data-due-group="' + dueCalSelected + '"]');
    if (group) group.scrollIntoView({ block: "nearest" });
  }

  function dueMonthValue() {
    if (!dueCalMonth) dueCalMonth = nowKey();
    return dueCalMonth;
  }

  function shiftDueMonth(delta) {
    const key = dueMonthValue();
    const y = parseInt(key.slice(0, 4), 10);
    const m = parseInt(key.slice(5), 10);
    const next = new Date(y, m - 1 + delta, 1);
    dueCalMonth = monthKey(next.getFullYear(), next.getMonth() + 1);
    dueCalSelected = "";
    refreshDueStrip();
  }

  function makeDueHit(g, extraMeta) {
    const wrap = document.createElement("div");
    wrap.className = "due-hit";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "due-check";
    check.title = "标记完成";
    check.setAttribute("aria-label", "标记完成");
    check.addEventListener("click", function (e) { e.stopPropagation(); });
    check.addEventListener("change", function () {
      pushUndo({ type: "done", id: g.id, prev: g.done });
      g.done = check.checked;
      save();
      render();
    });
    const body = document.createElement("button");
    body.type = "button";
    body.className = "due-hit-body";
    const top = document.createElement("span");
    top.className = "due-hit-top";
    const text = document.createElement("span");
    text.className = "due-name";
    text.textContent = g.text;
    top.appendChild(text);
    const metaText = [extraMeta, g.category, g.waitingOn ? "依赖 " + g.waitingOn : ""].filter(Boolean).join(" · ");
    if (metaText) {
      const meta = document.createElement("span");
      meta.className = "due-meta";
      meta.textContent = metaText;
      top.appendChild(meta);
    }
    body.appendChild(top);
    if (g.note) {
      const note = document.createElement("span");
      note.className = "due-note";
      note.textContent = g.note;
      body.appendChild(note);
    }
    body.addEventListener("click", function () { revealGoal(g.id); });
    wrap.append(check, body);
    return wrap;
  }

  function makeDueGroup(key, title, items, tone, extraMeta) {
    const group = document.createElement("div");
    group.className = "due-group" + (tone ? " " + tone : "") + (dueCalSelected === key ? " is-hot" : "");
    group.dataset.dueGroup = key;
    const when = document.createElement("div");
    when.className = "due-when";
    when.textContent = title;
    group.appendChild(when);
    items.forEach(function (item) {
      group.appendChild(makeDueHit(item, extraMeta ? extraMeta(item) : ""));
    });
    return group;
  }

  function groupDueByDate(items) {
    const groups = [];
    items.forEach(function (g) {
      const last = groups[groups.length - 1];
      if (last && last.date === g.followUpDate) last.items.push(g);
      else groups.push({ date: g.followUpDate, items: [g] });
    });
    return groups;
  }

  function makeDueStrip() {
    const day = todayIso();
    const dated = goals.filter(function (g) {
      return !g.done && g.followUpDate && matchesBoard(g);
    }).sort(function (a, b) {
      return a.followUpDate < b.followUpDate ? -1 : a.followUpDate > b.followUpDate ? 1 : 0;
    });
    const daily = sortGoals(goals.filter(function (g) {
      return !g.done && g.followDaily && matchesBoard(g);
    }));
    if (!dated.length && !daily.length) return null;

    const month = dueMonthValue();
    const yearNum = parseInt(month.slice(0, 4), 10);
    const monthNum = parseInt(month.slice(5), 10);
    const counts = {};
    dated.forEach(function (g) {
      counts[g.followUpDate] = (counts[g.followUpDate] || 0) + 1;
    });

    const wrap = document.createElement("section");
    wrap.className = "due-strip";
    const head = document.createElement("h2");
    head.textContent = "到期要跟";
    const count = document.createElement("span");
    count.textContent = String(dated.length + daily.length);
    head.appendChild(count);

    const body = document.createElement("div");
    body.className = "due-body";

    const cal = document.createElement("div");
    cal.className = "due-cal";
    const nav = document.createElement("div");
    nav.className = "due-cal-nav";
    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "icon-btn icon-only";
    prev.setAttribute("aria-label", "上个月");
    GB.Icons.set(prev, "caret-left");
    prev.addEventListener("click", function () { shiftDueMonth(-1); });
    const label = document.createElement("strong");
    label.textContent = yearNum + "年" + monthNum + "月";
    const next = document.createElement("button");
    next.type = "button";
    next.className = "icon-btn icon-only";
    next.setAttribute("aria-label", "下个月");
    GB.Icons.set(next, "caret-right");
    next.addEventListener("click", function () { shiftDueMonth(1); });
    nav.append(prev, label, next);

    const grid = document.createElement("div");
    grid.className = "due-cal-grid";
    ["日", "一", "二", "三", "四", "五", "六"].forEach(function (name) {
      const dow = document.createElement("span");
      dow.className = "due-cal-dow";
      dow.textContent = name;
      grid.appendChild(dow);
    });
    const firstDow = new Date(yearNum, monthNum - 1, 1).getDay();
    const lastDate = new Date(yearNum, monthNum, 0).getDate();
    for (let i = 0; i < firstDow; i++) {
      const pad = document.createElement("span");
      pad.className = "due-cal-pad";
      pad.setAttribute("aria-hidden", "true");
      grid.appendChild(pad);
    }
    for (let d = 1; d <= lastDate; d++) {
      const iso = GB.Workdays.ymd(yearNum, monthNum, d);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "due-cal-day";
      if (iso === day) btn.classList.add("today");
      if (iso === dueCalSelected) btn.classList.add("is-selected");
      if (counts[iso] && iso < day) btn.classList.add("late");
      btn.setAttribute("aria-pressed", iso === dueCalSelected ? "true" : "false");
      const num = document.createElement("span");
      num.className = "due-cal-num";
      num.textContent = String(d);
      const band = document.createElement("span");
      band.className = "due-cal-band" + (counts[iso] ? "" : " is-empty");
      band.textContent = counts[iso] ? String(counts[iso]) : "";
      btn.append(num, band);
      btn.setAttribute("aria-label", counts[iso] ? iso + "，" + counts[iso] + " 条跟进" : iso);
      btn.addEventListener("click", function () {
        dueCalSelected = dueCalSelected === iso ? "" : iso;
        refreshDueStrip();
      });
      grid.appendChild(btn);
    }
    cal.append(nav, grid);

    const list = document.createElement("div");
    list.className = "due-list";
    groupDueByDate(dated.filter(function (g) { return g.followUpDate < day; })).forEach(function (group) {
      list.appendChild(makeDueGroup(group.date, "逾期 " + formatDateShort(group.date), group.items, "late"));
    });
    if (daily.length) list.appendChild(makeDueGroup("daily", "每天", daily, "today"));
    groupDueByDate(dated.filter(function (g) { return g.followUpDate >= day; })).forEach(function (group) {
      const title = group.date === day ? "今天" : formatDateShort(group.date);
      list.appendChild(makeDueGroup(group.date, title, group.items, group.date === day ? "today" : ""));
    });

    body.append(cal, list);
    wrap.append(head, body);
    return wrap;
  }

  function addNamedCategory(raw) {
    const name = GB.parseCategory(raw);
    const p = GB.current();
    if (!name || !p) return false;
    const names = projectCategories();
    if (names.indexOf(name) >= 0) return false;
    p.categories = names.concat([name]);
    save();
    render();
    return true;
  }

  function makeCategoryTable(rows, category, done) {
    const table = document.createElement("table");
    table.className = "cat-table";
    const colgroup = document.createElement("colgroup");
    ["52px", "42%", "16%", "132px", "26%", "152px"].forEach(function (width) {
      const col = document.createElement("col");
      col.style.width = width;
      colgroup.appendChild(col);
    });
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["", "事项", "依赖项", "跟进日", "备注", ""].forEach(function (label) {
      const th = document.createElement("th");
      th.textContent = label;
      th.scope = "col";
      headRow.appendChild(th);
    });
    head.appendChild(headRow);
    const body = document.createElement("tbody");
    body.dataset.category = category || "";
    body.dataset.done = done ? "1" : "0";
    bindCategoryDrop(body);
    rows.forEach(function (g) { body.appendChild(makeCategoryRow(g)); });
    table.append(colgroup, head, body);
    return table;
  }

  let catDragId = "";
  let catDropCommitted = false;
  let catOrderName = "";
  let catOrderCommitted = false;

  function categoryRowAfter(tbody, y, dragging) {
    const rows = [...tbody.querySelectorAll(".cat-row")].filter(function (row) {
      return row !== dragging;
    });
    return rows.reduce(function (closest, row) {
      const box = row.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) return { offset: offset, el: row };
      return closest;
    }, { offset: Number.NEGATIVE_INFINITY, el: null }).el;
  }

  function bindCategoryDrop(tbody) {
    tbody.addEventListener("dragover", function (e) {
      if (catOrderName || !catDragId) return;
      const goal = goals.find(function (g) { return g.id === catDragId; });
      if (!goal) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const block = tbody.closest(".cat-block");
      if (block) block.classList.add("cat-drop");
      if ((!!goal.done) !== (tbody.dataset.done === "1")) return;
      const dragging = document.querySelector(".cat-row.dragging");
      if (!dragging) return;
      const after = categoryRowAfter(tbody, e.clientY, dragging);
      if (after) tbody.insertBefore(dragging, after);
      else tbody.appendChild(dragging);
    });
    tbody.addEventListener("drop", function (e) {
      if (catOrderName || !catDragId) return;
      e.preventDefault();
      e.stopPropagation();
      finishCategoryDrop(tbody.closest(".cat-block"), tbody);
    });
  }

  function bindCategoryBlockDrop(block) {
    block.addEventListener("dragover", function (e) {
      if (catOrderName) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        const dragging = document.querySelector(".cat-block.ordering");
        if (!dragging || dragging === block) return;
        const grid = block.parentElement;
        const box = block.getBoundingClientRect();
        const before = block.dataset.category === "" || e.clientY < box.top + box.height / 2;
        grid.insertBefore(dragging, before ? block : block.nextElementSibling);
        return;
      }
      if (!catDragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      block.classList.add("cat-drop");
    });
    block.addEventListener("dragleave", function (e) {
      if (block.contains(e.relatedTarget)) return;
      block.classList.remove("cat-drop");
    });
    block.addEventListener("drop", function (e) {
      if (catOrderName) {
        e.preventDefault();
        e.stopPropagation();
        finishCategoryOrder();
        return;
      }
      if (!catDragId) return;
      if (e.target.closest("tbody")) return;
      e.preventDefault();
      finishCategoryDrop(block, null);
    });
  }

  function finishCategoryDrop(block, preferBody) {
    const id = catDragId;
    const goal = goals.find(function (g) { return g.id === id; });
    if (!goal || !block) return;
    catDropCommitted = true;
    const category = block.dataset.category || "";
    const snapshots = snapshotPlacement();
    goal.category = category;
    delete catFolded[category || ""];
    const wantDone = !!goal.done;
    let body = preferBody && ((preferBody.dataset.done === "1") === wantDone) ? preferBody : null;
    if (!body) {
      body = block.querySelector('tbody[data-done="' + (wantDone ? "1" : "0") + '"]');
    }
    let ids = body ? [...body.querySelectorAll(".cat-row")].map(function (row) { return row.dataset.id; }) : [];
    if (ids.indexOf(id) < 0) ids.push(id);
    const hidden = goals.filter(function (g) {
      return (g.category || "") === category && !!g.done === wantDone && ids.indexOf(g.id) < 0;
    }).map(function (g) { return g.id; });
    ids.concat(hidden).forEach(function (rowId, i) {
      const g = goals.find(function (x) { return x.id === rowId; });
      if (g) g.order = i;
    });
    const changed = snapshots.some(function (s) {
      const g = goals.find(function (x) { return x.id === s.id; });
      return !g || g.order !== s.order || (g.category || "") !== (s.category || "");
    });
    if (changed) pushUndo({ type: "move", snapshots: snapshots });
    save();
    render();
  }

  function syncCategoryOrderFromDom() {
    const p = GB.current();
    if (!p) return false;
    const visible = [...document.querySelectorAll(".cat-grid .cat-block")].map(function (block) {
      return block.dataset.category || "";
    }).filter(Boolean);
    if (!visible.length) return false;
    const rest = (p.categories || []).filter(function (name) { return visible.indexOf(name) < 0; });
    const next = visible.concat(rest);
    if (next.join("\n") === (p.categories || []).join("\n")) return false;
    p.categories = next;
    return true;
  }

  function finishCategoryOrder() {
    catOrderCommitted = true;
    if (syncCategoryOrderFromDom()) save();
    render();
  }

  function makeCategoryRow(g) {
    const row = document.createElement("tr");
    row.className = "cat-row" + (g.done ? " done" : "");
    row.dataset.id = g.id;
    row.classList.toggle("is-late", !g.done && !!g.followUpDate && todayIso() > g.followUpDate);

    const checkCell = document.createElement("td");
    const checkWrap = document.createElement("div");
    checkWrap.className = "cat-check";
    const grip = document.createElement("span");
    grip.className = "cat-grip";
    grip.draggable = true;
    grip.title = "拖到别的位置或分类";
    grip.setAttribute("aria-label", "拖拽排序");
    GB.Icons.set(grip, "dots-six-vertical");
    grip.addEventListener("dragstart", function (e) {
      catDragId = g.id;
      catDropCommitted = false;
      e.dataTransfer.setData("text/plain", g.id);
      e.dataTransfer.effectAllowed = "move";
      row.classList.add("dragging");
      if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(row, 20, 16);
    });
    grip.addEventListener("dragend", function () {
      row.classList.remove("dragging");
      document.querySelectorAll(".cat-drop").forEach(function (el) { el.classList.remove("cat-drop"); });
      const committed = catDropCommitted;
      catDragId = "";
      catDropCommitted = false;
      if (!committed) render();
    });
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = g.done;
    check.title = "标记完成";
    check.addEventListener("change", function () {
      pushUndo({ type: "done", id: g.id, prev: g.done });
      g.done = check.checked;
      save();
      render();
    });
    checkCell.appendChild(checkWrap);
    checkWrap.append(grip, check);

    const taskCell = document.createElement("td");
    const task = document.createElement("div");
    task.className = "cat-task";
    task.textContent = g.text;
    task.title = "点击修改";
    task.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    task.addEventListener("click", function (e) {
      closeCardMenus();
      startEdit(task, e);
    });
    task.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        task.blur();
      }
      if (e.key === "Escape") {
        task.textContent = g.text;
        task.blur();
      }
    });
    task.addEventListener("blur", function () {
      task.contentEditable = "false";
      const next = task.textContent.replace(/\s+/g, " ").trim();
      if (!next) {
        task.textContent = g.text;
        return;
      }
      if (next === g.text) return;
      pushUndo({ type: "edit", id: g.id, prev: g.text });
      g.text = next;
      task.textContent = next;
      save();
      refreshDueStrip();
    });
    taskCell.appendChild(task);

    const waitCell = document.createElement("td");
    const wait = document.createElement("input");
    wait.type = "text";
    wait.className = "cat-field";
    wait.maxLength = 40;
    wait.placeholder = "选填";
    wait.setAttribute("aria-label", "依赖项");
    wait.value = g.waitingOn || "";
    bindLineEnter(wait, function () {
      wait.value = g.waitingOn || "";
    });
    wait.addEventListener("change", function () {
      const next = GB.parseLine(wait.value, 40);
      wait.value = next;
      if (next === (g.waitingOn || "")) return;
      g.waitingOn = next;
      save();
      refreshDueStrip();
    });
    waitCell.appendChild(wait);

    const dateCell = document.createElement("td");
    const follow = makeDatePicker(function (iso) {
      const next = iso === "daily" ? "daily" : GB.parseDate(iso);
      if (next === followChoice(g)) return;
      applyFollowChoice(g, next);
      save();
      render();
    }, null, "选填", true);
    follow.set(g.month, followChoice(g));
    dateCell.appendChild(follow.el);

    const noteCell = document.createElement("td");
    const note = document.createElement("textarea");
    note.className = "cat-field cat-note";
    note.rows = 1;
    note.maxLength = 2000;
    note.placeholder = "选填";
    note.setAttribute("aria-label", "备注");
    note.value = g.note || "";
    note.title = g.note || "选填";
    function fitNote() {
      note.style.height = "0px";
      note.style.height = note.scrollHeight + "px";
    }
    note.addEventListener("input", fitNote);
    bindNoteEnter(note);
    note.addEventListener("change", function () {
      const next = GB.parseNote(note.value);
      note.value = next;
      note.title = next || "选填";
      fitNote();
      if (next === (g.note || "")) return;
      g.note = next;
      save();
      refreshDueStrip();
    });
    noteCell.appendChild(note);
    requestAnimationFrame(fitNote);

    const actionCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "cat-actions";
    const move = document.createElement("select");
    move.className = "cat-move";
    move.setAttribute("aria-label", "改分类");
    move.title = g.category || "未分类";
    const names = projectCategories();
    if (g.category && names.indexOf(g.category) < 0) names.push(g.category);
    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = "未分类";
    move.appendChild(emptyOpt);
    names.forEach(function (name) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      move.appendChild(opt);
    });
    move.value = g.category || "";
    move.addEventListener("change", function () {
      const next = GB.parseCategory(move.value);
      if (next === (g.category || "")) return;
      g.category = next;
      save();
      render();
    });
    GB.Drop.enhance(move);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "cat-row-del";
    del.textContent = "删除";
    del.addEventListener("click", function () {
      pushUndo({ type: "delete", goal: copyGoal(g) });
      goals = goals.filter(function (x) { return x.id !== g.id; });
      save();
      render();
    });
    actions.append(move, del);
    actionCell.appendChild(actions);

    row.append(checkCell, taskCell, waitCell, dateCell, noteCell, actionCell);
    return row;
  }

  function makeCategoryBlock(title, category, items) {
    const block = document.createElement("section");
    block.className = "cat-block";
    block.dataset.category = category || "";
    bindCategoryBlockDrop(block);
    if (!items.some(function (g) { return !g.done; })) block.classList.add("is-empty");
    const foldKey = category || "";
    const folded = !searchQuery.trim() && !hasPersonalFilter() && !!catFolded[foldKey];
    if (folded) block.classList.add("is-folded");
    const head = document.createElement("div");
    head.className = "cat-head";
    if (category) {
      const grip = document.createElement("span");
      grip.className = "cat-block-grip";
      grip.draggable = true;
      grip.title = "拖拽调整分类顺序";
      grip.setAttribute("aria-label", "拖拽调整分类顺序");
      GB.Icons.set(grip, "dots-six-vertical");
      grip.addEventListener("dragstart", function (e) {
        catOrderName = category;
        catOrderCommitted = false;
        e.dataTransfer.setData("text/plain", "cat:" + category);
        e.dataTransfer.effectAllowed = "move";
        block.classList.add("ordering");
        if (e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(block, 24, 20);
        e.stopPropagation();
      });
      grip.addEventListener("dragend", function () {
        block.classList.remove("ordering");
        const committed = catOrderCommitted;
        catOrderName = "";
        catOrderCommitted = false;
        if (committed) return;
        if (syncCategoryOrderFromDom()) {
          save();
          render();
        }
      });
      head.appendChild(grip);
    }
    const fold = document.createElement("button");
    fold.type = "button";
    fold.className = "cat-fold";
    fold.title = folded ? "展开" : "收起";
    fold.setAttribute("aria-label", (folded ? "展开" : "收起") + title);
    fold.setAttribute("aria-expanded", folded ? "false" : "true");
    GB.Icons.set(fold, "caret-down");
    fold.addEventListener("click", function () {
      catFolded[foldKey] = !block.classList.contains("is-folded");
      const next = !!catFolded[foldKey];
      block.classList.toggle("is-folded", next);
      fold.title = next ? "展开" : "收起";
      fold.setAttribute("aria-label", (next ? "展开" : "收起") + title);
      fold.setAttribute("aria-expanded", next ? "false" : "true");
    });
    head.appendChild(fold);
    const h2 = document.createElement("h2");
    h2.textContent = title;
    if (category) {
      h2.title = "点击改分类名";
      h2.className = "cat-title";
      h2.addEventListener("click", function () { startCategoryRename(h2, category); });
    }
    const count = document.createElement("span");
    count.textContent = String(items.filter(function (g) { return !g.done; }).length);
    head.append(h2, count);
    if (category) {
      const moreWrap = document.createElement("div");
      moreWrap.className = "cat-more-wrap";
      const more = document.createElement("button");
      more.type = "button";
      more.className = "cat-more";
      more.title = "更多";
      more.setAttribute("aria-label", "更多");
      more.setAttribute("aria-haspopup", "menu");
      more.setAttribute("aria-expanded", "false");
      GB.Icons.set(more, "dots-three");
      const menu = document.createElement("div");
      menu.className = "proj-menu cat-more-menu";
      menu.setAttribute("role", "menu");
      const item = document.createElement("button");
      item.type = "button";
      item.className = "danger";
      item.setAttribute("role", "menuitem");
      item.textContent = "删除分类";
      item.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        closeCatMenus();
        deleteCategory(category);
      });
      menu.appendChild(item);
      more.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        const willOpen = !menu.classList.contains("open");
        closeCatMenus();
        if (willOpen) placeCatMenu(more, menu);
      });
      moreWrap.append(more, menu);
      head.appendChild(moreWrap);
    }
    block.append(head);
    const openItems = items.filter(function (g) { return !g.done; });
    if (openItems.length) block.appendChild(makeCategoryTable(openItems, category, false));
    const doneItems = items.filter(function (g) { return g.done; });
    if (doneItems.length) {
      const key = category || "";
      const wrap = document.createElement("div");
      wrap.className = "cat-done-wrap";
      const done = document.createElement("details");
      done.className = "cat-done";
      const searching = !!searchQuery.trim() || hasPersonalFilter();
      done.open = searching || !!catDoneOpen[key];
      done.addEventListener("toggle", function () {
        if (searching) return;
        catDoneOpen[key] = done.open;
      });
      const summary = document.createElement("summary");
      summary.textContent = "已完成 " + doneItems.length + " 条";
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "cat-done-clear";
      clear.textContent = "删除已完成";
      clear.addEventListener("click", function () {
        const n = doneItems.length;
        GB.UI.confirm({
          title: "删除已完成",
          lead: "删除「" + title + "」里 " + n + " 条已完成？删掉后可以用撤销找回。",
          ok: "删除",
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          const ids = {};
          doneItems.forEach(function (g) { ids[g.id] = true; });
          pushUndo({ type: "delete-many", goals: doneItems.map(copyGoal) });
          goals = goals.filter(function (g) { return !ids[g.id]; });
          save();
          render();
        });
      });
      const doneList = makeCategoryTable(doneItems, category, true);
      done.append(summary, doneList);
      wrap.append(done, clear);
      block.appendChild(wrap);
    }
    return block;
  }

  function closeCatMenus() {
    document.querySelectorAll(".cat-more-menu.open").forEach(function (menu) {
      menu.classList.remove("open");
      menu.style.top = "";
      menu.style.left = "";
      const wrap = menu.closest(".cat-more-wrap");
      const btn = wrap && wrap.querySelector(".cat-more");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  function placeCatMenu(btn, menu) {
    menu.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    const r = btn.getBoundingClientRect();
    const gap = 4;
    const pad = 8;
    const h = menu.offsetHeight;
    const w = menu.offsetWidth;
    let top = r.bottom + gap;
    if (top + h > window.innerHeight - pad) top = Math.max(pad, r.top - gap - h);
    let left = r.left;
    if (left + w > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - pad - w);
    menu.style.top = top + "px";
    menu.style.left = left + "px";
  }

  function startCategoryRename(titleEl, category) {
    const input = document.createElement("input");
    input.className = "cat-rename";
    input.value = category;
    input.maxLength = 12;
    input.addEventListener("click", function (e) { e.stopPropagation(); });
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") {
        input.value = category;
        input.blur();
      }
    });
    input.addEventListener("blur", function () {
      const next = GB.parseCategory(input.value);
      const p = GB.current();
      if (!next || next === category || !p) {
        render();
        return;
      }
      const names = projectCategories();
      if (names.indexOf(next) >= 0) {
        render();
        return;
      }
      p.categories = names.map(function (name) { return name === category ? next : name; });
      goals.forEach(function (g) {
        if (g.category === category) g.category = next;
      });
      save();
      render();
    });
    titleEl.replaceWith(input);
    input.focus();
    input.select();
  }

  async function deleteCategory(category) {
    const owned = goals.filter(function (g) { return g.category === category; });
    const count = owned.length;
    const choice = await GB.UI.confirm({
      title: "删除分类",
      lead: count
        ? "删除分类「" + category + "」？里面 " + count + " 条可以归到未分类，或连分类一起删掉。"
        : "删除分类「" + category + "」？这个分类里没有事项。",
      ok: count ? "归到未分类" : "删除",
      danger: !count,
      extra: count ? "连内容一起删除" : "",
      extraDanger: true,
      extraValue: "purge"
    });
    if (!choice) return;
    const p = GB.current();
    if (!p) return;
    if (choice === "purge") {
      pushUndo({
        type: "delete-category",
        categories: projectCategories().slice(),
        goals: owned.map(copyGoal)
      });
      goals = goals.filter(function (g) { return g.category !== category; });
    } else {
      goals.forEach(function (g) {
        if (g.category === category) g.category = "";
      });
    }
    if (quickAddCategory === category) quickAddCategory = "";
    p.categories = projectCategories().filter(function (name) { return name !== category; });
    save();
    render();
  }

  function setLayout(next) {
    if (isPersonal()) return;
    layout = GB.parseLayout(next);
    GB.state.layout = layout;
    closeCardMenus();
    closeDatePops();
    closePalettes();
    closeTableColsMenu();
    if (layout === "table" && currentVersionId) {
      tableFilters.version = true;
      tableFilters.thisMonth = false;
    }
    save();
    render(layout === "board" || layout === "gantt");
  }

  function syncLayoutChrome() {
    const view = document.getElementById("viewBoard");
    view.classList.toggle("layout-table", layout === "table");
    view.classList.toggle("layout-pipeline", layout === "pipeline");
    view.classList.toggle("layout-gantt", layout === "gantt");
    view.classList.toggle("layout-category", layout === "category");
    const personal = isPersonal();
    view.classList.toggle("personal-view", personal);
    const boardMore = document.getElementById("boardMore");
    if (boardMore) boardMore.hidden = personal;
    const personalExport = document.getElementById("personalExport");
    if (personalExport) personalExport.hidden = !personal;
    if (!personal) syncPersonalQuickAdd([], false);
    else syncPersonalQuickAdd(boardCategoryNames(), true);
    syncPersonalFilter();
    const searchEl = document.getElementById("boardSearch");
    if (searchEl) searchEl.placeholder = personal ? "搜索事项、备注" : "搜索目标、备注";
    const cardsBtn = document.getElementById("layoutCards");
    const tableBtn = document.getElementById("layoutTable");
    const pipeBtn = document.getElementById("layoutPipe");
    const ganttBtn = document.getElementById("layoutGantt");
    cardsBtn.classList.toggle("on", layout === "board");
    tableBtn.classList.toggle("on", layout === "table");
    pipeBtn.classList.toggle("on", layout === "pipeline");
    ganttBtn.classList.toggle("on", layout === "gantt");
    cardsBtn.setAttribute("aria-selected", layout === "board" ? "true" : "false");
    tableBtn.setAttribute("aria-selected", layout === "table" ? "true" : "false");
    pipeBtn.setAttribute("aria-selected", layout === "pipeline" ? "true" : "false");
    ganttBtn.setAttribute("aria-selected", layout === "gantt" ? "true" : "false");
    if (layout !== "gantt") syncGanttYearNav();
  }

  function syncTableFilters() {
    const counted = goals.filter(function (g) {
      return matchesSearch(g) && (!tableFilters.undone || !g.done);
    });
    const counts = {
      overdue: counted.filter(isOverdue).length,
      thisMonth: counted.filter(function (g) { return g.month === nowKey(); }).length,
      unscheduled: counted.filter(isUnscheduled).length,
      noUrl: counted.filter(function (g) { return !GB.goalHasLinks(g); }).length,
      undone: goals.filter(function (g) { return matchesSearch(g) && !g.done; }).length
    };
    const labels = { overdue: "逾期", thisMonth: "本月", unscheduled: "未排日", noUrl: "无链接", undone: "未完成" };
    document.querySelectorAll("#tableFilters [data-filter]").forEach(function (btn) {
      const key = btn.dataset.filter;
      btn.classList.toggle("on", !!tableFilters[key]);
      btn.textContent = labels[key] + " " + counts[key];
    });
  }

  function makeSortTh(label, key) {
    const th = document.createElement("th");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sort-btn" + (tableSort.key === key ? " on" : "");
    btn.textContent = label + (tableSort.key === key ? (tableSort.dir === 1 ? " ↑" : " ↓") : "");
    btn.addEventListener("click", function () {
      if (tableSort.key === key) tableSort.dir *= -1;
      else {
        tableSort.key = key;
        tableSort.dir = 1;
      }
      renderTable();
    });
    th.appendChild(btn);
    return th;
  }

  function makeTableRow(g) {
    const tr = document.createElement("tr");
    tr.dataset.id = g.id;
    if (g.done) tr.classList.add("done");
    if (isOverdue(g)) tr.classList.add("overdue");
    applyColor(tr, g.color);

    const tdCheck = document.createElement("td");
    tdCheck.className = "col-check";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = g.done;
    check.title = "标记完成";
    check.setAttribute("aria-label", "标记完成");
    check.addEventListener("change", function () {
      pushUndo({ type: "done", id: g.id, prev: g.done });
      g.done = check.checked;
      save();
      render();
    });
    tdCheck.appendChild(check);

    const tdSide = document.createElement("td");
    tdSide.className = "col-side";
    const sideCheck = document.createElement("input");
    sideCheck.type = "checkbox";
    sideCheck.checked = !!g.side;
    sideCheck.title = "闲时：不计工期";
    sideCheck.setAttribute("aria-label", "闲时");
    sideCheck.addEventListener("change", function () {
      pushUndo({ type: "side", id: g.id, prev: !!g.side });
      g.side = !!sideCheck.checked;
      save();
      render();
    });
    tdSide.appendChild(sideCheck);

    const tdText = document.createElement("td");
    tdText.className = "col-text";
    const text = document.createElement("div");
    text.className = "table-text";
    text.textContent = g.text;
    text.title = "点击修改";
    text.addEventListener("click", function (e) { startEdit(text, e); });
    text.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        text.blur();
      }
      if (e.key === "Escape") {
        text.textContent = g.text;
        text.blur();
      }
    });
    text.addEventListener("blur", function () {
      text.contentEditable = "false";
      const next = text.textContent.replace(/\s+/g, " ").trim();
      if (!next) {
        text.textContent = g.text;
        return;
      }
      if (next === g.text) return;
      pushUndo({ type: "edit", id: g.id, prev: g.text });
      g.text = next;
      text.textContent = next;
      save();
    });
    tdText.appendChild(text);

    const tdNote = document.createElement("td");
    tdNote.className = "col-note";
    const noteInput = document.createElement("textarea");
    noteInput.className = "table-note";
    noteInput.rows = 2;
    noteInput.placeholder = "备注";
    noteInput.setAttribute("aria-label", "备注");
    noteInput.maxLength = 2000;
    noteInput.value = g.note || "";
    bindNoteEnter(noteInput);
    noteInput.addEventListener("change", function () {
      const next = GB.parseNote(noteInput.value);
      noteInput.value = next;
      if (next === (g.note || "")) return;
      g.note = next;
      save();
    });
    tdNote.appendChild(noteInput);

    const tdMonth = document.createElement("td");
    tdMonth.className = "col-month";
    const monthPicker = makeMonthPicker(function (key) {
      if ((key || null) === (g.month || null)) return;
      const snapshots = snapshotPlacement();
      g.month = key || null;
      reconcileVersions();
      pushUndo({ type: "move", snapshots: snapshots });
      save();
      render();
    });
    monthPicker.set(g.month || "");
    tdMonth.appendChild(monthPicker.el);

    const tdVersion = document.createElement("td");
    tdVersion.className = "col-version";
    tdVersion.appendChild(makeVersionPicker(g));

    let paintDevDate = null;
    let paintTestDate = null;
    let predDevEl = null;
    let predTestEl = null;
    function refreshRowDates() {
      const next = GB.scheduleOf(g);
      if (paintDevDate) paintDevDate();
      if (paintTestDate) paintTestDate();
      if (predDevEl) {
        predDevEl.textContent = next.predDevEnd ? formatDateShort(next.predDevEnd) : "—";
        predDevEl.title = next.predDevEnd || "";
      }
      if (predTestEl) {
        predTestEl.textContent = next.predTestEnd ? formatDateShort(next.predTestEnd) : "—";
        predTestEl.title = next.predTestEnd || "";
      }
      updateTableMeta();
    }

    const tdPeople = document.createElement("td");
    tdPeople.className = "col-people";
    tdPeople.appendChild(makePeopleCell(g, function () {
      refreshRowDates();
    }));

    const tdUrl = document.createElement("td");
    tdUrl.className = "col-url";
    const urlBtn = document.createElement("button");
    urlBtn.type = "button";
    urlBtn.className = "table-url";
    function paintUrlBtn() {
      const summary = linkSummary(g);
      urlBtn.textContent = summary || "—";
      urlBtn.classList.toggle("is-empty", !summary);
      urlBtn.title = summary || "添加链接";
    }
    paintUrlBtn();
    urlBtn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    urlBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (reqPop && reqPop._anchor === urlBtn) {
        closeReqPop();
        return;
      }
      openReqPop(urlBtn, g, {
        edit: true,
        onChange: function () {
          if (tableFilters.noUrl && GB.goalHasLinks(g)) {
            closeReqPop();
            render();
            return true;
          }
          paintUrlBtn();
          syncTableFilters();
          updateTableMeta();
          return false;
        }
      });
    });
    tdUrl.appendChild(urlBtn);

    function dateCell(derivedIso) {
      const td = document.createElement("td");
      td.className = "col-date col-date-pred";
      function paint() {
        const iso = derivedIso() || "";
        td.innerHTML = "";
        const span = document.createElement("span");
        span.textContent = iso ? formatDateShort(iso) : "—";
        span.title = iso ? iso + "（按人员开始日）" : (GB.assigneesOf(g).length ? "按人员开始日推算" : "还没加人");
        td.appendChild(span);
      }
      paint();
      return { td: td, paint: paint };
    }

    function predDateCell(iso) {
      const td = document.createElement("td");
      td.className = "col-date col-date-pred";
      const span = document.createElement("span");
      span.textContent = iso ? formatDateShort(iso) : "—";
      if (iso) span.title = iso;
      td.appendChild(span);
      return { td: td, el: span };
    }

    const sched = GB.scheduleOf(g);
    const tdDev = dateCell(function () { return GB.scheduleOf(g).roleStart.effortDev || ""; });
    const tdTest = dateCell(function () { return GB.scheduleOf(g).testStart || ""; });
    paintDevDate = tdDev.paint;
    paintTestDate = tdTest.paint;
    const predDev = predDateCell(sched.predDevEnd);
    const predTest = predDateCell(sched.predTestEnd);
    predDevEl = predDev.el;
    predTestEl = predTest.el;

    const tdColor = document.createElement("td");
    tdColor.className = "col-color";
    const palette = document.createElement("div");
    palette.className = "card-palette table-palette";
    COLORS.forEach(function (c) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.dataset.color = c.id;
      dot.title = c.name;
      if (c.id === (g.color || "")) dot.classList.add("on");
      dot.addEventListener("click", function (e) {
        e.stopPropagation();
        g.color = c.id;
        applyColor(tr, c.id);
        [...palette.querySelectorAll("button")].forEach(function (b) {
          b.classList.toggle("on", b.dataset.color === c.id);
        });
        save();
      });
      palette.appendChild(dot);
    });
    tdColor.appendChild(palette);

    const tdDel = document.createElement("td");
    tdDel.className = "col-del";
    const del = document.createElement("button");
    del.type = "button";
    del.className = "table-del";
    del.title = "删除";
    del.setAttribute("aria-label", "删除");
    GB.Icons.set(del, "x");
    del.addEventListener("click", function () {
      pushUndo({
        type: "delete",
        goal: copyGoal(g)
      });
      goals = goals.filter(function (x) { return x.id !== g.id; });
      save();
      render();
    });
    tdDel.appendChild(del);

    const cells = {
      done: tdCheck,
      side: tdSide,
      text: tdText,
      note: tdNote,
      month: tdMonth,
      version: tdVersion,
      people: tdPeople,
      url: tdUrl,
      devStart: tdDev.td,
      testStart: tdTest.td,
      predDevEnd: predDev.td,
      predTestEnd: predTest.td,
      color: tdColor
    };
    visibleTableFields().forEach(function (f) {
      tr.appendChild(cells[f.key]);
    });
    tr.appendChild(tdDel);
    return tr;
  }

  function updateTableMeta(filtered) {
    const meta = document.getElementById("tableMeta");
    if (!meta) return;
    const list = filtered || goals.filter(matchTableFilters);
    meta.textContent = list.length === goals.length
      ? list.length + " 条"
      : list.length + " / " + goals.length;
  }

  function renderTable() {
    closeReqPop();
    closePeoplePops();
    syncLayoutChrome();
    syncVersionChrome();
    syncTableFilters();
    const filtered = sortTableGoals(goals.filter(matchTableFilters));
    updateTableMeta(filtered);

    fillTableColsMenu();
    const table = document.getElementById("goalTable");
    if (table) table.classList.toggle("no-check", isTableFieldHidden("done"));
    const head = document.getElementById("goalTableHead");
    head.innerHTML = "";
    const hr = document.createElement("tr");
    visibleTableFields().forEach(function (f) {
      let th;
      if (f.sort) th = makeSortTh(f.label, f.sort);
      else {
        th = document.createElement("th");
        th.textContent = f.label;
      }
      th.className = (th.className ? th.className + " " : "") + f.className;
      hr.appendChild(th);
    });
    const thDel = document.createElement("th");
    thDel.className = "col-del";
    hr.appendChild(thDel);
    head.appendChild(hr);

    const body = document.getElementById("goalTableBody");
    body.innerHTML = "";
    if (!filtered.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = tableColSpan();
      td.className = "table-empty";
      td.textContent = goals.length ? "无符合筛选的目标" : "暂无目标，可在下方添加";
      tr.appendChild(td);
      body.appendChild(tr);
    } else {
      filtered.forEach(function (g) { body.appendChild(makeTableRow(g)); });
    }
  }

  function makeCard(g, opts) {
    const continuation = !!(opts && opts.continuation);
    const monthKey = (opts && opts.monthKey) || g.month;
    const readonly = layout === "pipeline";
    const locked = readonly || continuation;
    const card = document.createElement("article");
    card.className = "card"
      + (g.done ? " done" : "")
      + (isOverdue(g) ? " overdue" : "")
      + (readonly ? " readonly" : "")
      + (g.side ? " side" : "")
      + (continuation ? " continuation" : "")
      + (layout === "gantt" ? " gantt-card" : "");
    card.draggable = !locked && layout === "board";
    card.dataset.id = g.id;
    if (monthKey) card.dataset.monthKey = monthKey;
    card.setAttribute("aria-label", (continuation ? "续 · " : "") + (g.side ? "闲时 · " : "") + g.text);
    if (!isPersonal()) applyColor(card, g.color);

    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = g.done;
    check.title = "标记完成";
    if (!readonly) {
      check.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      check.addEventListener("change", function () {
        pushUndo({ type: "done", id: g.id, prev: g.done });
        g.done = check.checked;
        card.classList.toggle("done", g.done);
        card.classList.toggle("overdue", isOverdue(g));
        save();
        if (layout === "category") {
          render();
          return;
        }
        if (layout === "gantt") {
          if (ganttFilterUndone && g.done) renderGantt(false);
          else refreshGanttGoal(g);
          return;
        }
        if (continuation || GB.occupiedMonths(g).length > 1) {
          render();
          return;
        }
        const col = card.closest(".col");
        const key = col && col.dataset.month;
        if (key && key < nowKey() && !monthHasWork(key)) {
          render();
          return;
        }
        restackCards(card.parentElement);
        syncCount(col);
      });
    }

    const body = document.createElement("div");
    body.className = "body";

    const text = document.createElement("div");
    text.className = "text";
    text.textContent = g.text;
    if (!readonly) text.title = continuation || layout === "gantt" ? "打开编辑" : "点击修改";
    if (!readonly) text.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    if (!readonly) text.addEventListener("click", function (e) {
      if (layout === "gantt" || continuation) {
        const btn = card.querySelector(".card-more-btn");
        if (btn) btn.click();
        return;
      }
      closeCardMenus();
      startEdit(text, e);
    });
    if (!readonly && !continuation && layout !== "gantt") {
      text.addEventListener("keydown", function (e) {
        if (imeBusy(e)) return;
        if (e.key === "Enter") {
          e.preventDefault();
          text.blur();
        }
        if (e.key === "Escape") {
          text.textContent = g.text;
          text.blur();
        }
      });
      text.addEventListener("blur", function () {
        text.contentEditable = "false";
        const next = text.textContent.replace(/\s+/g, " ").trim();
        if (!next) {
          text.textContent = g.text;
          return;
        }
        if (next === g.text) return;
        pushUndo({ type: "edit", id: g.id, prev: g.text });
        g.text = next;
        text.textContent = next;
        save();
      });
    }
    body.appendChild(text);

    const flags = document.createElement("div");
    flags.className = "card-flags";
    body.appendChild(flags);

    if (readonly) {
      card.append(body);
      syncMeta(card, g);
      return card;
    }

    const moreWrap = document.createElement("div");
    moreWrap.className = "card-more";

    const moreBtn = document.createElement("button");
    moreBtn.className = "card-more-btn";
    moreBtn.type = "button";
    moreBtn.title = "编辑";
    moreBtn.setAttribute("aria-label", "编辑");
    moreBtn.setAttribute("aria-expanded", "false");
    GB.Icons.set(moreBtn, "dots-three");
    moreBtn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    moreBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      closePalettes();
      closeColMenus();
      const willOpen = !card.classList.contains("menu-open");
      const switching = willOpen && !!document.querySelector(".card.menu-open");
      if (switching) {
        const id = g.id;
        const key = monthKey || "";
        const cont = !!continuation;
        closeCardMenus();
        const sel = '.card[data-id="' + id + '"]' + (cont ? ".continuation" : ":not(.continuation)")
          + (key ? '[data-month-key="' + key + '"]' : "");
        const fresh = document.querySelector(sel);
        const btn = fresh && fresh.querySelector(".card-more-btn");
        if (btn) btn.click();
        return;
      }
      closeCardMenus(card);
      card.classList.toggle("menu-open", willOpen);
      setGanttMenuGroup(card, willOpen);
      card.draggable = !willOpen && !continuation && layout === "board";
      moreBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      if (willOpen) {
        paintReq();
        noteInput.value = g.note || "";
        GB.applySchedule(g);
        placeCardDialog(card, menu);
      } else {
        menu.classList.remove("open");
        menu.style.top = "";
        menu.style.left = "";
        parkCardMenu(card, menu);
        hideCardDialog();
        if (restoreCardDialogSnap()) scheduleRevertRender();
      }
    });

    const menu = document.createElement("div");
    menu.className = "card-menu";
    menu.dataset.host = continuation && monthKey ? g.id + "@" + monthKey : g.id;

    let paintReq = function () {};
    const reqEditor = makeReqEditor(g, {
      onChange: function () {
        refreshReqCards(g);
        return false;
      },
      relayout: function () {
        if (card.classList.contains("menu-open")) placeCardDialog(card, menu);
      },
      armPaste: armMenuCloseGuard
    });
    paintReq = reqEditor.paint;

    const noteInput = document.createElement("textarea");
    noteInput.className = "card-note";
    noteInput.rows = 4;
    noteInput.placeholder = "进度、风险、对接人…";
    noteInput.maxLength = 2000;
    bindNoteEnter(noteInput);
    noteInput.addEventListener("change", function () {
      const next = GB.parseNote(noteInput.value);
      noteInput.value = next;
      if (next === (g.note || "")) return;
      g.note = next;
      save();
      syncMeta(card, g);
      refreshDueStrip();
    });

    const relayoutMenu = function () {
      if (card.classList.contains("menu-open")) placeCardDialog(card, menu);
    };
    let noteComposing = false;
    noteInput.addEventListener("compositionstart", function () { noteComposing = true; });
    noteInput.addEventListener("compositionend", function () {
      noteComposing = false;
      relayoutMenu();
    });
    noteInput.addEventListener("input", function (e) {
      if (noteComposing || e.isComposing) return;
      relayoutMenu();
    });

    const palette = document.createElement("div");
    palette.className = "card-palette";
    COLORS.forEach(function (c) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.dataset.color = c.id;
      dot.title = c.name;
      if (c.id === (g.color || "")) dot.classList.add("on");
      dot.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      dot.addEventListener("click", function (e) {
        e.stopPropagation();
        g.color = c.id;
        applyColor(card, c.id);
        if (layout === "gantt") {
          const group = card.closest(".gantt-group");
          if (group) applyColor(group, c.id);
        }
        [...palette.querySelectorAll("button")].forEach(function (b) {
          b.classList.toggle("on", b.dataset.color === c.id);
        });
        save();
      });
      palette.appendChild(dot);
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "danger";
    del.textContent = "删除";
    del.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    del.addEventListener("click", function (e) {
      e.stopPropagation();
      keepCardDialogSnap();
      closeCardMenus();
      pushUndo({
        type: "delete",
        goal: copyGoal(g)
      });
      goals = goals.filter(function (x) { return x.id !== g.id; });
      save();
      render();
    });
    function onPeopleEdit() {
      syncMeta(card, g);
      if (layout === "gantt") refreshGanttGoal(g);
      relayoutMenu();
    }

    const peopleHost = document.createElement("div");
    peopleHost.className = "effort-people";
    const peopleHint = document.createElement("span");
    peopleHint.className = "assignee-lead";
    peopleHint.textContent = "每人填天数和开始日，完成日自动算。没人就是还没填完。";
    peopleHost.append(peopleHint, makeAssigneeEditor(g, onPeopleEdit, relayoutMenu));
    const effortField = makeField("人员", peopleHost);
    effortField.classList.add("effort-field-people");
    effortField.appendChild(makeSideToggle(g));

    const waitInput = document.createElement("input");
    waitInput.type = "text";
    waitInput.maxLength = 40;
    waitInput.placeholder = "选填，等哪个人或哪份材料";
    waitInput.autocomplete = "off";
    waitInput.value = g.waitingOn || "";
    bindLineEnter(waitInput, function () {
      waitInput.value = g.waitingOn || "";
    });
    waitInput.addEventListener("change", function () {
      const next = GB.parseLine(waitInput.value, 40);
      waitInput.value = next;
      if (next === (g.waitingOn || "")) return;
      g.waitingOn = next;
      save();
      syncMeta(card, g);
    });

    const followPicker = makeDatePicker(function (iso) {
      const next = iso === "daily" ? "daily" : GB.parseDate(iso);
      if (next === followChoice(g)) return;
      applyFollowChoice(g, next);
      save();
      syncMeta(card, g);
      refreshDueStrip();
    }, relayoutMenu, "选填", isPersonal());
    followPicker.set(g.month, followChoice(g));

    const personalFields = isPersonal();

    const foot = document.createElement("div");
    foot.className = "card-menu-foot";
    if (personalFields) foot.append(del);
    else foot.append(del, palette);

    if (personalFields) {
      const catSelect = document.createElement("select");
      catSelect.className = "cat-select";
      const names = projectCategories();
      if (g.category && names.indexOf(g.category) < 0) names.push(g.category);
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "未分类";
      catSelect.appendChild(emptyOpt);
      names.forEach(function (name) {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        catSelect.appendChild(opt);
      });
      catSelect.value = g.category || "";
      catSelect.addEventListener("change", function () {
        const next = GB.parseCategory(catSelect.value);
        if (next === (g.category || "")) return;
        g.category = next;
        save();
        if (layout === "category") render();
        else syncMeta(card, g);
      });
      GB.Drop.enhance(catSelect);
      menu.append(
        makeField("分类", catSelect),
        makeField("依赖项", waitInput),
        makeField("跟进日", followPicker.el),
        makeField("备注", noteInput),
        foot
      );
    } else {
      menu.append(
        makeField("链接", reqEditor.el),
        effortField,
        makeField("备注", noteInput),
        foot
      );
    }
    menu.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    menu.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!e.target.closest(".date-picker")) closeDatePops();
    });
    moreWrap.append(moreBtn, menu);

    card.addEventListener("dragstart", function (e) {
      closePalettes();
      closeCardMenus();
      closeColMenus();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", g.id);
      card.classList.add("dragging");
    });
    card.addEventListener("dragend", function () {
      card.classList.remove("dragging");
      document.querySelectorAll(".col").forEach(function (c) { c.classList.remove("drag-over"); });
      render();
    });

    card.append(check, body, moreWrap);
    syncMeta(card, g, monthKey);
    return card;
  }

  function placeCaretFromPoint(el, x, y) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      if (range && el.contains(range.startContainer)) {
        sel.addRange(range);
        return;
      }
    }
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos && el.contains(pos.offsetNode)) {
        const range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
        sel.addRange(range);
        return;
      }
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.addRange(range);
  }

  function startEdit(el, e) {
    if (el.contentEditable === "true") return;
    el.contentEditable = "true";
    el.focus();
    if (e) placeCaretFromPoint(el, e.clientX, e.clientY);
  }

  function onDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const list = e.currentTarget;
    const col = list.parentElement;
    if (document.querySelector(".col.col-dragging")) {
      markColDropTarget(col, e.clientX);
      return;
    }
    col.classList.add("drag-over");
    const dragging = document.querySelector(".card.dragging");
    if (!dragging) return;
    const empty = list.querySelector(".empty");
    if (empty) empty.remove();
    const after = cardAfter(list, e.clientY);
    if (after) list.insertBefore(dragging, after);
    else list.appendChild(dragging);
  }

  function cardAfter(list, y) {
    const cards = [...list.querySelectorAll(".card:not(.dragging):not(.continuation)")];
    return cards.reduce(function (closest, child) {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset: offset, el: child };
      }
      return closest;
    }, { offset: Number.NEGATIVE_INFINITY, el: null }).el;
  }

  function onDrop(e) {
    e.preventDefault();
    const list = e.currentTarget;
    const col = list.parentElement;
    col.classList.remove("drag-over");
    const raw = e.dataTransfer.getData("text/plain");
    if (raw.slice(0, 4) === "col:") {
      e.stopPropagation();
      finishColDrop(raw.slice(4), col, e.clientX);
      return;
    }
    const id = raw;
    const goal = goals.find(function (g) { return g.id === id; });
    if (!goal) return;
    const snapshots = snapshotPlacement();
    goal.month = col.dataset.month || null;
    reconcileVersions();
    const dragging = document.querySelector(".card.dragging")
      || [...document.querySelectorAll(".card")].find(function (c) {
        return c.dataset.id === id && !c.classList.contains("continuation");
      });
    if (dragging) {
      const after = cardAfter(list, e.clientY);
      if (after) list.insertBefore(dragging, after);
      else list.appendChild(dragging);
    }
    syncOrder(list);
    const changed = snapshots.some(function (s) {
      const g = goals.find(function (x) { return x.id === s.id; });
      return !g || g.month !== s.month || g.order !== s.order
        || g.done !== s.done || g.devStart !== s.devStart
        || g.testStart !== s.testStart || !!g.testStartLocked !== !!s.testStartLocked;
    });
    if (changed) pushUndo({ type: "move", snapshots: snapshots });
    save();
    [...document.querySelectorAll(".col")].forEach(syncCount);
    if (!list.querySelector(".card") && !list.querySelector(".empty")) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "暂无目标";
      list.appendChild(empty);
    }
  }

  function syncOrder(list) {
    let i = 0;
    [...list.querySelectorAll(".card")].forEach(function (card) {
      if (card.classList.contains("continuation")) return;
      const g = goals.find(function (x) { return x.id === card.dataset.id; });
      if (g) g.order = i++;
    });
  }

  function restackCards(list) {
    if (!list) return;
    const form = list.querySelector(".col-add-form");
    const work = [];
    const cont = [];
    [...list.querySelectorAll(".card")].forEach(function (c) {
      if (c.classList.contains("continuation")) cont.push(c);
      else work.push(c);
    });
    function byGoal(a, b) {
      const aDone = a.classList.contains("done");
      const bDone = b.classList.contains("done");
      if (aDone !== bDone) return aDone ? 1 : -1;
      const ga = goals.find(function (g) { return g.id === a.dataset.id; });
      const gb = goals.find(function (g) { return g.id === b.dataset.id; });
      return ((ga && ga.order) || 0) - ((gb && gb.order) || 0);
    }
    work.sort(byGoal);
    cont.sort(byGoal);
    work.concat(cont).forEach(function (c) { list.appendChild(c); });
    if (form) list.prepend(form);
  }

  function syncCount(col) {
    if (!col) return;
    const cards = [...col.querySelectorAll(".card:not(.continuation)")];
    const remaining = col.dataset.stage === "done"
      ? cards.length
      : cards.filter(function (c) { return !c.classList.contains("done"); }).length;
    const count = col.querySelector(".count");
    count.textContent = remaining;
    if (cards.length) count.title = "剩余 " + remaining + " / 共 " + cards.length;
    else count.removeAttribute("title");
  }

  function snapshotPlacement() {
    const rows = goals.map(function (g) {
      return {
        id: g.id,
        month: g.month,
        category: g.category || "",
        order: g.order,
        done: g.done,
        devStart: g.devStart || "",
        testStart: g.testStart || "",
        testStartLocked: !!g.testStartLocked,
        versionId: g.versionId || ""
      };
    });
    rows.monthParallel = GB.cloneMonthParallel(GB.current() && GB.current().monthParallel);
    rows.planThrough = planThroughKey();
    return rows;
  }

  function pushUndo(action) {
    if (action && action.type === "move" && action.snapshots) {
      if (!action.monthParallel && action.snapshots.monthParallel) {
        action.monthParallel = action.snapshots.monthParallel;
      }
      if (action.planThrough == null && action.snapshots.planThrough != null) {
        action.planThrough = action.snapshots.planThrough;
      }
    }
    undoStack.push(action);
    if (undoStack.length > 20) undoStack.shift();
  }

  function undoLast() {
    const action = undoStack.pop();
    if (!action) return;
    if (action.type === "delete" && action.goal && !goals.some(function (g) { return g.id === action.goal.id; })) {
      goals.push(action.goal);
    } else if (action.type === "delete-category") {
      const p = GB.current();
      if (p && Array.isArray(action.categories)) p.categories = action.categories.slice();
      (action.goals || []).forEach(function (goal) {
        if (!goals.some(function (g) { return g.id === goal.id; })) goals.push(goal);
      });
    } else if (action.type === "delete-many" && Array.isArray(action.goals)) {
      action.goals.forEach(function (goal) {
        if (!goals.some(function (g) { return g.id === goal.id; })) goals.push(goal);
      });
    } else if (action.type === "done") {
      const g = goals.find(function (x) { return x.id === action.id; });
      if (!g) return;
      g.done = action.prev;
    } else if (action.type === "side") {
      const g = goals.find(function (x) { return x.id === action.id; });
      if (!g) return;
      g.side = action.prev;
    } else if (action.type === "edit") {
      const g = goals.find(function (x) { return x.id === action.id; });
      if (!g) return;
      g.text = action.prev;
    } else if (action.type === "people") {
      const g = goals.find(function (x) { return x.id === action.id; });
      if (!g) return;
      restoreAssignees(g, action.prev);
    } else if (action.type === "move") {
      action.snapshots.forEach(function (s) {
        const g = goals.find(function (x) { return x.id === s.id; });
        if (g) {
          g.month = s.month;
          g.order = s.order;
          if ("category" in s) g.category = s.category;
          if ("done" in s) g.done = s.done;
          if ("devStart" in s) g.devStart = s.devStart;
          if ("testStart" in s) g.testStart = s.testStart;
          if ("testStartLocked" in s) g.testStartLocked = !!s.testStartLocked;
          if ("versionId" in s) g.versionId = s.versionId || "";
        }
      });
      if (action.monthParallel) {
        const p = GB.current();
        if (p) p.monthParallel = GB.normalizeMonthParallel(action.monthParallel, goals, p);
      }
      if (action.planThrough != null) setPlanThrough(action.planThrough);
    } else if (action.type === "goal-version") {
      const g = goals.find(function (x) { return x.id === action.id; });
      if (!g) return;
      g.versionId = action.prev || "";
    } else if (action.type === "versions") {
      const p = GB.current();
      if (p) p.versions = GB.cloneVersions(action.versions);
      (action.goals || []).forEach(function (row) {
        const g = goals.find(function (x) { return x.id === row.id; });
        if (g) g.versionId = row.versionId || "";
      });
      if (action.currentVersionId != null) currentVersionId = action.currentVersionId;
    } else if (action.type === "replace-personal") {
      goals = (action.goals || []).map(copyGoal);
      const p = GB.current();
      if (p) p.categories = (action.categories || []).slice();
    } else {
      return;
    }
    save();
    render();
  }

  function closeComposers(except) {
    document.querySelectorAll(".col.composing").forEach(function (col) {
      if (col === except) return;
      const input = col.querySelector(".col-add-form input");
      const text = input.value.replace(/\s+/g, " ").trim();
      if (text) commitAdd(col, text);
      col.classList.remove("composing");
      input.value = "";
    });
  }

  function shiftMonthKey(key, delta) {
    const y = parseInt(key.slice(0, 4), 10);
    const m = parseInt(key.slice(5), 10);
    if (!y || !m) return key;
    const pos = fromIndex(ymIndex(y, m) + delta);
    return monthKey(pos.y, pos.m);
  }

  function parseMonthKey(s) {
    const t = String(s || "");
    return /^\d{4}-\d{2}$/.test(t) ? t : "";
  }

  function planThroughKey() {
    const p = GB.current();
    return parseMonthKey(p && p.planThrough);
  }

  function setPlanThrough(key) {
    const p = GB.current();
    if (p) p.planThrough = parseMonthKey(key);
  }

  function homeMonthKeys() {
    const set = {};
    goals.forEach(function (g) {
      if (g.month) set[g.month] = true;
    });
    return Object.keys(set).sort();
  }

  function planStartKey() {
    return homeMonthKeys()[0] || "";
  }

  function planEndKey() {
    const homes = homeMonthKeys();
    const start = homes[0] || "";
    if (!start) return "";
    const lastHome = homes[homes.length - 1];
    const held = planThroughKey();
    return held && held >= start && held > lastHome ? held : lastHome;
  }

  function planKeys() {
    const start = planStartKey();
    const end = planEndKey();
    if (!start) return [];
    const keys = [];
    let k = start;
    while (k <= end) {
      keys.push(k);
      k = shiftMonthKey(k, 1);
      if (keys.length > 240) break;
    }
    return keys;
  }

  function inPlanSpan(key) {
    if (!key) return false;
    const start = planStartKey();
    const end = planEndKey();
    return !!start && key >= start && key <= end;
  }

  function planBuckets() {
    const par = (GB.current() && GB.current().monthParallel) || {};
    return planKeys().map(function (key) {
      const items = goals.filter(function (g) { return g.month === key; })
        .sort(function (a, b) { return a.order - b.order; });
      return {
        key: key,
        ids: items.map(function (g) { return g.id; }),
        parallel: par[key] || []
      };
    });
  }

  function bucketSeq(buckets) {
    return buckets.map(function (b) { return b.ids.join(","); }).join("|");
  }

  function applyBuckets(buckets, startKey) {
    const p = GB.current();
    if (!buckets.length) {
      setPlanThrough("");
      if (p) p.monthParallel = GB.normalizeMonthParallel({}, goals, p);
      return "";
    }
    const oldKeys = planKeys();
    const oldPar = (p && p.monthParallel) || {};
    const kept = {};
    Object.keys(oldPar).forEach(function (k) {
      if (oldKeys.indexOf(k) < 0) kept[k] = oldPar[k];
    });
    const start = startKey || buckets[0].key;
    const nextPar = {};
    buckets.forEach(function (b, i) {
      const key = shiftMonthKey(start, i);
      b.ids.forEach(function (id) {
        const g = goals.find(function (x) { return x.id === id; });
        if (g) g.month = key;
      });
      if (b.parallel && b.parallel.length) nextPar[key] = b.parallel;
    });
    reconcileVersions();
    Object.keys(nextPar).forEach(function (k) { kept[k] = nextPar[k]; });
    if (p) p.monthParallel = GB.normalizeMonthParallel(kept, goals, p);
    const lastKey = shiftMonthKey(start, buckets.length - 1);
    const homes = homeMonthKeys();
    const lastHome = homes.length ? homes[homes.length - 1] : "";
    setPlanThrough(!lastHome || lastKey > lastHome ? lastKey : "");
    return lastKey;
  }

  function commitPlanChange(scrollKey) {
    initRange();
    save();
    render();
    if (scrollKey) {
      const dest = document.querySelector('[data-month="' + scrollKey + '"]');
      if (dest) scrollColToLeft(dest);
    }
  }

  function requestInsertMonthAfter(key) {
    if (!inPlanSpan(key)) return;
    const snapshots = snapshotPlacement();
    const buckets = planBuckets();
    const i = buckets.findIndex(function (b) { return b.key === key; });
    if (i < 0) return;
    buckets.splice(i + 1, 0, { key: "", ids: [], parallel: [] });
    applyBuckets(buckets, buckets[0].key);
    pushUndo({ type: "move", snapshots: snapshots });
    commitPlanChange(shiftMonthKey(key, 1));
  }

  async function requestDeleteMonth(key) {
    if (!inPlanSpan(key)) return;
    const buckets = planBuckets();
    const i = buckets.findIndex(function (b) { return b.key === key; });
    if (i < 0) return;
    const ids = buckets[i].ids;
    if (ids.length) {
      const ok = await GB.UI.confirm({
        title: "删除这个月",
        lead: "删除「" + monthLabel(key) + "」？\n列里 " + ids.length + " 条目标会进待分配（含闲时、已完成）。\n开发开始和测试开始不变。",
        ok: "删除",
        danger: true
      });
      if (!ok) return;
    }
    const snapshots = snapshotPlacement();
    ids.forEach(function (id) {
      const g = goals.find(function (x) { return x.id === id; });
      if (g) g.month = null;
    });
    reconcileVersions();
    buckets.splice(i, 1);
    const start = buckets[0] ? buckets[0].key : "";
    applyBuckets(buckets, start);
    pushUndo({ type: "move", snapshots: snapshots });
    commitPlanChange(start || null);
  }

  function requestReorderMonth(fromKey, toKey, after) {
    if (!inPlanSpan(fromKey) || !inPlanSpan(toKey)) return;
    const buckets = planBuckets();
    const from = buckets.findIndex(function (b) { return b.key === fromKey; });
    const to = buckets.findIndex(function (b) { return b.key === toKey; });
    if (from < 0 || to < 0) return;
    const before = bucketSeq(buckets);
    const item = buckets.splice(from, 1)[0];
    let dest = to;
    if (after) dest += 1;
    if (from < dest) dest -= 1;
    if (dest < 0) dest = 0;
    if (dest > buckets.length) dest = buckets.length;
    buckets.splice(dest, 0, item);
    if (bucketSeq(buckets) === before) return;
    const snapshots = snapshotPlacement();
    applyBuckets(buckets, buckets[0].key);
    pushUndo({ type: "move", snapshots: snapshots });
    commitPlanChange(null);
  }

  function clearColDropMarks() {
    document.querySelectorAll(".col.drop-before, .col.drop-after").forEach(function (c) {
      c.classList.remove("drop-before", "drop-after");
    });
  }

  function markColDropTarget(col, clientX) {
    if (!col || !col.dataset.month || !inPlanSpan(col.dataset.month)) {
      clearColDropMarks();
      return;
    }
    const rect = col.getBoundingClientRect();
    const after = clientX >= rect.left + rect.width / 2;
    document.querySelectorAll(".col").forEach(function (c) {
      if (c === col) return;
      c.classList.remove("drop-before", "drop-after");
    });
    col.classList.toggle("drop-before", !after);
    col.classList.toggle("drop-after", after);
  }

  function finishColDrop(fromKey, col, clientX) {
    clearColDropMarks();
    const toKey = col && col.dataset.month;
    if (!fromKey || !toKey) return;
    const rect = col.getBoundingClientRect();
    const after = clientX >= rect.left + rect.width / 2;
    requestReorderMonth(fromKey, toKey, after);
  }

  function monthCardsForCopy(key) {
    return sortGoals(goals.filter(function (g) {
      return g.month === key && matchesSearch(g);
    }));
  }

  function formatMonthCopy(items) {
    return items.map(function (g) {
      const name = String(g.text || "").replace(/\s+/g, " ").trim() || "未命名";
      const links = GB.goalLinks(g);
      if (!links.length) return name;
      const lines = [name];
      const named = selectedLinkGroups(g);
      named.forEach(function (group) {
        const groupLinks = links.filter(function (link) { return link.groupId === group.id; });
        if (!groupLinks.length) return;
        lines.push(group.name);
        groupLinks.forEach(function (link) { lines.push(link.url); });
      });
      const loose = links.filter(function (link) { return !link.groupId; });
      if (loose.length) {
        if (named.some(function (group) {
          return links.some(function (link) { return link.groupId === group.id; });
        })) lines.push("未分组");
        loose.forEach(function (link) { lines.push(link.url); });
      }
      return lines.join("\n");
    }).join("\n\n");
  }

  function copyText(text) {
    function fallback() {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (err) {}
      ta.remove();
      return ok;
    }
    if (fallback()) return Promise.resolve();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return Promise.reject(new Error("copy"));
  }

  function flashCopied(btn) {
    if (!btn) return;
    if (btn._copiedTimer) clearTimeout(btn._copiedTimer);
    btn.classList.add("copied");
    btn.title = "已复制";
    btn.setAttribute("aria-label", "已复制");
    GB.Icons.set(btn, "check");
    btn._copiedTimer = setTimeout(function () {
      btn._copiedTimer = null;
      btn.classList.remove("copied");
      btn.title = "更多";
      btn.setAttribute("aria-label", "更多");
      GB.Icons.set(btn, "dots-three");
    }, 1200);
  }

  function copyMonthCards(key, btn) {
    const items = monthCardsForCopy(key);
    if (!items.length) {
      GB.UI.notice({ title: "没有可复制的目标", lead: "这个月没有目标。" });
      return;
    }
    copyText(formatMonthCopy(items)).then(function () {
      flashCopied(btn);
    }).catch(function () {
      GB.UI.notice({ title: "复制失败", lead: "浏览器没有允许写入剪贴板。" });
    });
  }

  function attachColPlanOps(meta, key, col, head) {
    const canPlan = inPlanSpan(key);

    if (canPlan) {
      const grip = document.createElement("button");
      grip.type = "button";
      grip.className = "col-grip";
      grip.draggable = true;
      grip.title = "拖动调整月份顺序";
      grip.setAttribute("aria-label", "拖动调整月份顺序");
      GB.Icons.set(grip, "dots-six-vertical");
      grip.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      grip.addEventListener("dragstart", function (e) {
        e.stopPropagation();
        closeColMenus();
        closeCardMenus();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "col:" + key);
        col.classList.add("col-dragging");
      });
      grip.addEventListener("dragend", function () {
        col.classList.remove("col-dragging");
        clearColDropMarks();
      });
      if (head) head.insertBefore(grip, head.firstChild);

      col.addEventListener("dragover", function (e) {
        if (!document.querySelector(".col.col-dragging")) return;
        e.preventDefault();
        markColDropTarget(col, e.clientX);
      });
      col.addEventListener("dragleave", function (e) {
        if (col.contains(e.relatedTarget)) return;
        col.classList.remove("drop-before", "drop-after");
      });
      col.addEventListener("drop", function (e) {
        if (!document.querySelector(".col.col-dragging")) return;
        e.preventDefault();
        e.stopPropagation();
        const raw = e.dataTransfer.getData("text/plain");
        if (raw.slice(0, 4) !== "col:") return;
        finishColDrop(raw.slice(4), col, e.clientX);
      });
    }

    if (!canPlan) return;

    const wrap = document.createElement("div");
    wrap.className = "col-shift";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "col-shift-btn";
    btn.title = "更多";
    btn.setAttribute("aria-label", "更多");
    btn.setAttribute("aria-expanded", "false");
    GB.Icons.set(btn, "dots-three");

    const menu = document.createElement("div");
    menu.className = "col-shift-menu";
    menu.addEventListener("mousedown", function (e) { e.stopPropagation(); });

    function addItem(label, fn, danger) {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = label;
      if (danger) item.className = "danger";
      item.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      item.addEventListener("click", function (e) {
        e.stopPropagation();
        closeColMenus();
        fn();
      });
      menu.appendChild(item);
    }

    function fillMenu() {
      menu.innerHTML = "";
      addItem("复制目标名称和链接", function () { copyMonthCards(key, btn); });
      const sep = document.createElement("div");
      sep.className = "sep";
      menu.appendChild(sep);
      addItem("后面加一个月", function () { requestInsertMonthAfter(key); });
      addItem("删除这个月", function () { requestDeleteMonth(key); }, true);
    }

    btn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      closeComposers();
      closeCardMenus();
      closePalettes();
      const willOpen = !wrap.classList.contains("open");
      closeColMenus();
      if (!willOpen) return;
      fillMenu();
      wrap.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      placeCardMenu(btn, menu);
    });

    wrap.append(btn, menu);
    meta.appendChild(wrap);
  }

  function attachColAdd(col, meta, list) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "col-add-btn";
    btn.title = "添加目标";
    btn.setAttribute("aria-label", "添加目标");
    GB.Icons.set(btn, "plus");
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      closeColMenus();
      closeComposers(col);
      col.classList.add("composing");
      input.focus();
    });
    meta.appendChild(btn);

    const form = document.createElement("form");
    form.className = "col-add-form";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "写一条目标，回车添加";
    input.autocomplete = "off";
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.hidden = true;
    submitBtn.textContent = "添加";
    form.append(input, submitBtn);
    list.prepend(form);

    function submitComposer() {
      const text = input.value.replace(/\s+/g, " ").trim();
      if (!text) {
        col.classList.remove("composing");
        return;
      }
      commitAdd(col, text);
      input.value = "";
      input.focus();
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      submitComposer();
    });

    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        submitComposer();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        input.value = "";
        col.classList.remove("composing");
      }
    });
  }

  function commitAdd(col, text) {
    const list = col.querySelector(".cards");
    const month = col.dataset.stage ? nowKey() : (col.dataset.month || null);
    const maxOrder = goals.reduce(function (m, g) { return Math.max(m, g.order); }, 0);
    const g = blankGoal(text, month, maxOrder + 1);
    goals.push(g);
    save();
    const empty = list.querySelector(".empty");
    if (empty) empty.remove();
    const card = makeCard(g);
    const firstDone = list.querySelector(".card.done");
    if (firstDone) list.insertBefore(card, firstDone);
    else list.appendChild(card);
    syncCount(col);
  }

  function applyImportedGoals(next) {
    const p = GB.current();
    goals = next.map(function (g, i) {
      const goal = GB.normalizeGoal(g, i);
      const ver = GB.versionByNumber(p, g.versionNumber);
      goal.versionId = ver ? ver.id : "";
      GB.reconcileGoalLinks(goal, p);
      return goal;
    });
    if (p) {
      p.goals = goals;
      GB.reconcileProjectVersions(p);
    }
    undoStack = [];
    pinnedYear = null;
    currentVersionId = "";
    initRange();
    save();
    render(true);
  }

  function applyPersonalImport(parsed) {
    const p = GB.current();
    if (!p) return;
    pushUndo({
      type: "replace-personal",
      goals: goals.map(copyGoal),
      categories: projectCategories()
    });
    goals = parsed.items.map(function (item, i) {
      const g = blankGoal(item.text, null, i);
      g.category = item.category || "";
      g.waitingOn = item.waitingOn || "";
      applyFollowChoice(g, item.followDaily ? "daily" : (item.followUpDate || ""));
      g.note = item.note || "";
      g.done = !!item.done;
      return g;
    });
    p.categories = (parsed.categories || []).slice();
    save();
    render();
  }

  function personalImportError(err) {
    const code = err && err.message;
    if (code === "project") return "这是项目排期表。请使用个人安排导出的 Excel。";
    if (code === "empty") return "表格里没有读到事项。";
    return "请使用个人安排导出的 Excel。";
  }

  function closeMenu() {
    const menu = document.getElementById("projMenu");
    const btn = document.getElementById("projBtn");
    if (menu) menu.classList.remove("open");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function closeBoardMore() {
    const menu = document.getElementById("boardMoreMenu");
    const btn = document.getElementById("boardMoreBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function fillMenu() {
    const menu = document.getElementById("projMenu");
    menu.innerHTML = "";
    GB.activeProjects().concat(
      GB.current() && GB.current().archived ? [GB.current()] : []
    ).filter(function (p, i, arr) {
      return arr.findIndex(function (x) { return x.id === p.id; }) === i;
    }).forEach(function (p) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = p.archived ? p.name + "（已归档）" : p.name;
      if (p.color) btn.classList.add("color-" + p.color);
      if (p.id === GB.currentId) btn.classList.add("current");
      if (p.archived) btn.classList.add("muted");
      btn.addEventListener("click", function () {
        closeMenu();
        GB.App.goBoard(p.id);
      });
      menu.appendChild(btn);
    });

    const sep = document.createElement("div");
    sep.className = "sep";
    menu.appendChild(sep);

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "muted";
    addBtn.textContent = "新建项目";
    addBtn.addEventListener("click", function () {
      closeMenu();
      GB.List.openCreate();
    });
    menu.appendChild(addBtn);

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.textContent = "重命名当前项目";
    renameBtn.addEventListener("click", function () {
      closeMenu();
      startRename();
    });
    menu.appendChild(renameBtn);

    const personalBtn = document.createElement("button");
    personalBtn.type = "button";
    personalBtn.textContent = (GB.current() && GB.current().personal) ? "改回项目排期" : "当作个人安排";
    personalBtn.addEventListener("click", function () {
      closeMenu();
      const p = GB.current();
      if (!p) return;
      GB.setProjectPersonal(p.id, !p.personal);
      open(GB.current());
    });
    menu.appendChild(personalBtn);

    const archiveBtn = document.createElement("button");
    archiveBtn.type = "button";
    archiveBtn.textContent = (GB.current() && GB.current().archived) ? "取消归档" : "归档当前项目";
    archiveBtn.addEventListener("click", function () {
      closeMenu();
      const p = GB.current();
      if (!p) return;
      GB.archiveProject(p.id, !p.archived);
      syncSwitcher();
    });
    menu.appendChild(archiveBtn);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "danger";
    delBtn.textContent = "删除当前项目";
    delBtn.addEventListener("click", function () {
      closeMenu();
      const p = GB.current();
      if (!p) return;
      GB.UI.confirm({
        title: "删除项目",
        lead: "删除「" + p.name + "」？里面的目标会一起删掉。",
        ok: "删除",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        GB.deleteProject(p.id);
        GB.App.goList();
      });
    });
    menu.appendChild(delBtn);
  }

  function makeProjectPeopleEditor(project, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "project-people-editor";
    const roster = GB.people();
    if (!roster.length) {
      const empty = document.createElement("p");
      empty.className = "people-empty";
      empty.textContent = "花名册还是空的。";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "icon-btn";
      btn.textContent = "去加人";
      btn.addEventListener("click", function () { GB.People.open(); });
      wrap.append(empty, btn);
      return wrap;
    }
    const selected = {};
    GB.projectPeopleIds(project).forEach(function (id) { selected[id] = true; });
    const defaults = {};
    GB.defaultPeopleIds(project).forEach(function (id) { defaults[id] = true; });
    const cols = document.createElement("div");
    cols.className = "project-people-cols";
    cols.setAttribute("aria-hidden", "true");
    const colUse = document.createElement("span");
    colUse.textContent = "用谁";
    const colDef = document.createElement("span");
    colDef.textContent = "默认";
    cols.append(colUse, colDef);
    wrap.appendChild(cols);

    function commit() {
      const peopleIds = [];
      const defaultPeopleIds = [];
      wrap.querySelectorAll(".project-people-row").forEach(function (line) {
        const use = line.querySelector(".use-toggle");
        const def = line.querySelector(".default-box");
        if (use && use.checked) {
          peopleIds.push(use.value);
          if (def && def.checked) defaultPeopleIds.push(use.value);
        }
      });
      GB.setProjectPeople(project, peopleIds, defaultPeopleIds);
      if (onChange) onChange();
    }

    GB.ROLE_COUNT_KEYS.forEach(function (row) {
      const group = roster.filter(function (p) { return p.role === row.key; });
      if (!group.length) return;
      const block = document.createElement("div");
      block.className = "people-role-block";
      const h = document.createElement("h4");
      h.textContent = row.label;
      block.appendChild(h);
      group.forEach(function (person) {
        const line = document.createElement("div");
        line.className = "project-people-row";
        const useLab = document.createElement("label");
        const use = document.createElement("input");
        use.type = "checkbox";
        use.className = "use-toggle";
        use.value = person.id;
        use.checked = !!selected[person.id];
        const name = document.createElement("span");
        name.textContent = person.name;
        useLab.append(use, name);
        const defLab = document.createElement("label");
        defLab.className = "default-toggle";
        const def = document.createElement("input");
        def.type = "checkbox";
        def.className = "default-box";
        def.checked = !!defaults[person.id];
        def.disabled = !use.checked;
        line.classList.toggle("off", !use.checked);
        defLab.append(def, document.createTextNode("默认"));
        use.addEventListener("change", function () {
          def.disabled = !use.checked;
          if (!use.checked) def.checked = false;
          line.classList.toggle("off", !use.checked);
          commit();
        });
        def.addEventListener("change", commit);
        line.append(useLab, defLab);
        block.appendChild(line);
      });
      wrap.appendChild(block);
    });
    return wrap;
  }

  function applyCalendarChange() {
    const p = GB.current();
    if (!p) return;
    goals.forEach(function (g) { GB.applySchedule(g, p); });
    save();
    render();
  }

  function makeCalendarEditor(project, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "cal-editor";
    if (!calendarViewMonth) calendarViewMonth = nowKey();

    function shiftView(delta) {
      const y = parseInt(calendarViewMonth.slice(0, 4), 10);
      const m = parseInt(calendarViewMonth.slice(5), 10);
      const d = new Date(y, m - 1 + delta, 1);
      calendarViewMonth = monthKey(d.getFullYear(), d.getMonth() + 1);
    }

    function paint() {
      wrap.innerHTML = "";
      const y = parseInt(calendarViewMonth.slice(0, 4), 10);
      const m = parseInt(calendarViewMonth.slice(5), 10);
      const ov = GB.calendarOverrides(project);
      const info = GB.Workdays.monthInfo(calendarViewMonth, ov);
      const patched = info && info.patched ? info.patched : 0;

      const nav = document.createElement("div");
      nav.className = "cal-nav";
      const prev = document.createElement("button");
      prev.type = "button";
      prev.className = "icon-btn icon-only";
      prev.setAttribute("aria-label", "上个月");
      GB.Icons.set(prev, "caret-left");
      prev.addEventListener("click", function () {
        shiftView(-1);
        paint();
      });
      const label = document.createElement("strong");
      label.textContent = y + "年" + m + "月";
      const next = document.createElement("button");
      next.type = "button";
      next.className = "icon-btn icon-only";
      next.setAttribute("aria-label", "下个月");
      GB.Icons.set(next, "caret-right");
      next.addEventListener("click", function () {
        shiftView(1);
        paint();
      });
      nav.append(prev, label, next);

      const bar = document.createElement("div");
      bar.className = "cal-bar";
      const meta = document.createElement("p");
      meta.className = "cal-meta";
      let metaText = (info ? info.days : 0) + " 个工作日";
      if (patched) metaText += " · 已改 " + patched + " 天";
      if (info && !info.official) metaText += " · 法定按周末估";
      meta.textContent = metaText;
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "icon-btn";
      reset.textContent = "本月恢复法定";
      reset.disabled = !patched;
      reset.addEventListener("click", function () {
        if (!GB.clearCalendarMonth(project, calendarViewMonth)) return;
        if (onChange) onChange();
        paint();
      });
      bar.append(meta, reset);

      const grid = document.createElement("div");
      grid.className = "cal-grid";
      ["日", "一", "二", "三", "四", "五", "六"].forEach(function (name) {
        const dow = document.createElement("span");
        dow.className = "cal-dow";
        dow.textContent = name;
        grid.appendChild(dow);
      });
      const firstDow = new Date(y, m - 1, 1).getDay();
      const last = new Date(y, m, 0).getDate();
      for (let i = 0; i < firstDow; i++) {
        const pad = document.createElement("span");
        pad.className = "cal-pad";
        pad.setAttribute("aria-hidden", "true");
        grid.appendChild(pad);
      }
      for (let d = 1; d <= last; d++) {
        const iso = GB.Workdays.ymd(y, m, d);
        const day = GB.Workdays.dayMeta(iso, ov);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-day";
        if (!day.work) btn.classList.add("off");
        if (day.override) btn.classList.add("patched");
        if (iso === todayIso()) btn.classList.add("today");
        btn.textContent = String(d);
        const tip = iso + (day.override
          ? (day.work ? " · 改成上班，再点恢复法定" : " · 改成休息，再点恢复法定")
          : (day.work ? " · 上班" : " · 休息"));
        btn.title = tip;
        btn.setAttribute("aria-label", tip);
        btn.addEventListener("click", function () {
          GB.toggleCalendarDay(project, iso);
          if (onChange) onChange();
          paint();
        });
        grid.appendChild(btn);
      }

      wrap.append(nav, bar, grid);
    }

    paint();
    return wrap;
  }

  function makeRoleColorEditor(project, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "role-color-editor";
    project.roleColors = GB.normalizeRoleColors(project.roleColors);
    GB.ROLE_COLOR_KEYS.forEach(function (row) {
      const line = document.createElement("div");
      line.className = "role-color-row";
      const label = document.createElement("span");
      label.textContent = row.label;
      const palette = document.createElement("div");
      palette.className = "card-palette";
      COLORS.forEach(function (c) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.dataset.color = c.id;
        dot.title = c.name;
        if (c.id === (project.roleColors[row.key] || "")) dot.classList.add("on");
        dot.addEventListener("click", function () {
          project.roleColors[row.key] = c.id;
          [...palette.querySelectorAll("button")].forEach(function (b) {
            b.classList.toggle("on", b.dataset.color === c.id);
          });
          GB.save();
          if (onChange) onChange();
        });
        palette.appendChild(dot);
      });
      line.append(label, palette);
      wrap.appendChild(line);
    });
    return wrap;
  }

  function makeLinkGroupEditor(project, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "link-group-editor";
    function paint() {
      wrap.innerHTML = "";
      (project.linkGroups || []).forEach(function (group) {
        const row = document.createElement("div");
        row.className = "link-group-row";
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 20;
        input.value = group.name;
        input.setAttribute("aria-label", "链接名称");
        input.addEventListener("change", function () {
          const name = GB.parseLinkGroupName(input.value);
          if (!name) {
            input.value = group.name;
            return;
          }
          const dup = (project.linkGroups || []).some(function (item) {
            return item.id !== group.id && item.name === name;
          });
          if (dup) {
            input.value = group.name;
            GB.UI.notice({ title: "名称重复", lead: "这个项目里已经有这个名称。" });
            return;
          }
          group.name = name;
          input.value = name;
          save();
          if (onChange) onChange();
        });
        const del = document.createElement("button");
        del.type = "button";
        del.className = "danger";
        del.textContent = "删除";
        del.addEventListener("click", async function () {
          const used = (project.goals || []).some(function (goal) {
            return (goal.linkGroupIds || []).indexOf(group.id) >= 0
              || GB.goalLinks(goal).some(function (link) { return link.groupId === group.id; });
          });
          if (used) {
            const ok = await GB.UI.confirm({
              title: "删除这个名称",
              lead: "各目标上这个名称下的链接会回到未分组。",
              ok: "删除",
              danger: true
            });
            if (!ok) return;
          }
          project.linkGroups = (project.linkGroups || []).filter(function (item) {
            return item.id !== group.id;
          });
          (project.goals || []).forEach(function (goal) {
            goal.linkGroupIds = (goal.linkGroupIds || []).filter(function (id) { return id !== group.id; });
            goal.links = GB.goalLinks(goal).map(function (link) {
              if (link.groupId === group.id) link.groupId = "";
              return link;
            });
            GB.reconcileGoalLinks(goal, project);
          });
          save();
          paint();
          if (onChange) onChange();
        });
        row.append(input, del);
        wrap.appendChild(row);
      });
      const add = document.createElement("button");
      add.type = "button";
      add.className = "link-group-add";
      add.textContent = "添加名称";
      add.addEventListener("click", function () {
        const row = document.createElement("div");
        row.className = "link-group-row";
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 20;
        input.placeholder = "名称";
        input.setAttribute("aria-label", "新名称");
        let done = false;
        function commit() {
          if (done) return;
          const name = GB.parseLinkGroupName(input.value);
          if (!name) {
            done = true;
            row.remove();
            return;
          }
          const dup = (project.linkGroups || []).some(function (item) { return item.name === name; });
          if (dup) {
            GB.UI.notice({ title: "名称重复", lead: "这个项目里已经有这个名称。" });
            input.focus();
            return;
          }
          done = true;
          project.linkGroups = (project.linkGroups || []).concat([{ id: uid(), name: name }]);
          save();
          paint();
          if (onChange) onChange();
        }
        input.addEventListener("keydown", function (e) {
          if (imeBusy(e)) return;
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            done = true;
            row.remove();
          }
        });
        input.addEventListener("blur", commit);
        row.appendChild(input);
        wrap.insertBefore(row, add);
        input.focus();
      });
      wrap.appendChild(add);
    }
    paint();
    return wrap;
  }

  const SETTINGS_TABS = ["people", "calendar", "colors", "links"];

  function setSettingsTab(name) {
    const tab = SETTINGS_TABS.indexOf(name) >= 0 ? name : "people";
    const list = document.getElementById("settingsTabs");
    if (!list) return;
    list.querySelectorAll(".settings-tab").forEach(function (btn) {
      const on = btn.getAttribute("data-settings-tab") === tab;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    });
    SETTINGS_TABS.forEach(function (key) {
      const panel = document.getElementById("settingsPanel" + key.charAt(0).toUpperCase() + key.slice(1));
      if (panel) panel.hidden = key !== tab;
    });
    const body = document.querySelector("#parallelDialog .dialog-body");
    if (body) body.scrollTop = 0;
  }

  function openProjectParallelDialog() {
    const p = GB.current();
    const backdrop = document.getElementById("parallelDialog");
    if (!p || !backdrop) return;
    const peopleHost = document.getElementById("projectPeopleEditor");
    if (peopleHost) {
      peopleHost.innerHTML = "";
      peopleHost.appendChild(makeProjectPeopleEditor(p, function () {
        refreshPeopleEditors();
      }));
    }
    const calendarHost = document.getElementById("calendarEditor");
    if (calendarHost) {
      calendarHost.innerHTML = "";
      calendarHost.appendChild(makeCalendarEditor(p, applyCalendarChange));
    }
    const colorHost = document.getElementById("roleColorEditor");
    if (colorHost) {
      colorHost.innerHTML = "";
      colorHost.appendChild(makeRoleColorEditor(p, function () {
        if (layout === "pipeline" || layout === "gantt") render();
      }));
    }
    const linkHost = document.getElementById("linkGroupEditor");
    if (linkHost) {
      linkHost.innerHTML = "";
      linkHost.appendChild(makeLinkGroupEditor(p, function () {
        render();
      }));
    }
    takeSettingsDialogSnap();
    setSettingsTab("people");
    backdrop.hidden = false;
    const dialog = backdrop.querySelector(".dialog");
    if (dialog) {
      dialog.focus({ preventScroll: true });
      const body = dialog.querySelector(".dialog-body") || dialog;
      body.scrollTop = 0;
    }
  }

  function closeProjectParallelDialog(keep) {
    const backdrop = document.getElementById("parallelDialog");
    if (!keep) restoreSettingsDialogSnap();
    else settingsDialogSnap = null;
    if (backdrop) backdrop.hidden = true;
    render();
  }

  function refreshPeopleEditors() {
    const p = GB.current();
    const peopleHost = document.getElementById("projectPeopleEditor");
    const parallelOpen = document.getElementById("parallelDialog") && !document.getElementById("parallelDialog").hidden;
    if (!p || !parallelOpen) return;
    if (peopleHost) {
      peopleHost.innerHTML = "";
      peopleHost.appendChild(makeProjectPeopleEditor(p, function () {
        refreshPeopleEditors();
      }));
    }
  }

  function startRename() {
    closeMenu();
    const p = GB.current();
    const nameEl = document.getElementById("projName");
    const btn = document.getElementById("projBtn");
    if (!p || !nameEl || !btn || btn.querySelector("input")) return;
    const input = document.createElement("input");
    input.className = "proj-rename";
    input.value = p.name;
    input.setAttribute("aria-label", "项目名称");
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    function finish(commit) {
      if (done) return;
      done = true;
      if (commit) GB.renameProject(p.id, input.value);
      syncSwitcher();
    }
    input.addEventListener("click", function (e) { e.stopPropagation(); });
    input.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      }
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", function () { finish(true); });
  }

  function syncSwitcher() {
    const p = GB.current();
    const btn = document.getElementById("projBtn");
    const existing = btn && btn.querySelector("input.proj-rename");
    if (existing) {
      const span = document.createElement("span");
      span.className = "name";
      span.id = "projName";
      existing.replaceWith(span);
    }
    const nameEl = document.getElementById("projName");
    if (nameEl) nameEl.textContent = p ? p.name : "目标看板";
    const dot = document.getElementById("projDot");
    if (dot) {
      GB.COLORS.forEach(function (c) {
        if (c.id) dot.classList.remove("color-" + c.id);
      });
      if (p && p.color) {
        dot.hidden = false;
        dot.classList.add("color-" + p.color);
      } else {
        dot.hidden = true;
      }
    }
    document.title = p ? p.name + " · 目标看板" : "目标看板";
    fillMenu();
  }

  function open(project) {
    today = new Date();
    year = today.getFullYear();
    holdOpen = project.holdOpen === true;
    pipeFold = {};
    searchQuery = "";
    const searchEl = document.getElementById("boardSearch");
    if (searchEl) searchEl.value = "";
    clearPersonalFilters();
    closePersonalFilter();
    pinnedYear = null;
    undoStack = [];
    goals = project.goals;
    layout = project.personal ? "category" : GB.parseLayout(GB.state.layout);
    tableFilters = { overdue: false, thisMonth: true, unscheduled: false, noUrl: false, undone: true, version: false };
    currentVersionId = "";
    ganttFilterUndone = true;
    tableHidden = GB.parseTableHidden(GB.state.tableHidden);
    ganttZoom = GB.parseGanttZoom(GB.state.ganttZoom);
    tableAddMonthKey = nowKey();
    calendarViewMonth = "";
    dueCalMonth = "";
    dueCalSelected = "";
    if (tableAddMonthPicker) tableAddMonthPicker.set(tableAddMonthKey);
    initRange();
    closeMenu();
    closePalettes();
    closeCardMenus();
    closeColMenus();
    closeTableColsMenu();
    syncSwitcher();
    render(true);
    const focusId = GB.focusGoalId || "";
    GB.focusGoalId = "";
    if (focusId) requestAnimationFrame(function () { revealGoal(focusId); });
  }

  function revealGoal(id) {
    const sel = window.CSS && CSS.escape ? CSS.escape(id) : String(id).replace(/"/g, "");
    const el = document.querySelector('.card[data-id="' + sel + '"]:not(.continuation)')
      || document.querySelector('.cat-row[data-id="' + sel + '"]')
      || document.querySelector('.gantt-group[data-id="' + sel + '"]')
      || document.querySelector('#goalTable tbody tr[data-id="' + sel + '"]');
    if (!el) return;
    const block = el.closest(".cat-block");
    if (block && block.classList.contains("is-folded")) {
      block.classList.remove("is-folded");
      delete catFolded[block.dataset.category || ""];
    }
    const details = el.closest("details");
    if (details) details.open = true;
    el.classList.add("ops-focus");
    el.scrollIntoView({ block: "center", inline: "nearest" });
    setTimeout(function () { el.classList.remove("ops-focus"); }, 2400);
  }

  function init() {
    tableAddMonthPicker = makeMonthPicker(function (key) {
      tableAddMonthKey = key;
    });
    document.getElementById("tableAddMonth").appendChild(tableAddMonthPicker.el);
    tableHidden = GB.parseTableHidden(GB.state.tableHidden);
    ganttZoom = GB.parseGanttZoom(GB.state.ganttZoom);
    fillTableColsMenu();

    document.getElementById("exportBtn").addEventListener("click", function () {
      closeBoardMore();
      const p = GB.current();
      GB.Excel.exportExcel(goals, p ? p.name : "目标看板");
    });
    document.getElementById("ganttWrap").addEventListener("scroll", function () {
      if (layout !== "gantt") return;
      syncGanttYearFromScroll();
    }, { passive: true });
    document.getElementById("nowBtn").addEventListener("click", jumpToNow);
    document.getElementById("newVersionBtn").addEventListener("click", openVersionDialog);
    document.getElementById("versionCancel").addEventListener("click", closeVersionDialog);
    document.getElementById("versionForm").addEventListener("submit", submitVersionDialog);
    document.getElementById("versionDialog").addEventListener("click", function (e) {
      if (e.target === e.currentTarget) closeVersionDialog();
    });
    document.getElementById("tableVersionFilter").addEventListener("click", function () {
      if (!currentVersionId) return;
      tableFilters.version = !tableFilters.version;
      renderTable();
    });
    document.getElementById("ganttZoomOut").addEventListener("click", function () {
      setGanttZoom(ganttZoom / GANTT_ZOOM_STEP);
    });
    document.getElementById("ganttZoomIn").addEventListener("click", function () {
      setGanttZoom(ganttZoom * GANTT_ZOOM_STEP);
    });
    document.getElementById("yearLabel").addEventListener("click", toggleYearPin);
    document.getElementById("yearLabel").addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleYearPin();
      }
    });
    document.getElementById("projectDefaultsBtn").addEventListener("click", function () {
      closeBoardMore();
      openProjectParallelDialog();
    });
    document.getElementById("peopleRosterBtn").addEventListener("click", function () {
      closeBoardMore();
      GB.People.open();
    });
    document.getElementById("importBtn").addEventListener("click", function () {
      closeBoardMore();
      document.getElementById("importFile").click();
    });
    document.getElementById("personalQuickAddBtn").addEventListener("click", function (e) {
      e.stopPropagation();
      const willOpen = !quickAddOpen;
      closePersonalFilter();
      closePersonalExport();
      closeBoardMore();
      closeMenu();
      if (!willOpen) {
        closePersonalQuickAdd();
        return;
      }
      openPersonalQuickAdd(boardCategoryNames());
      const field = document.querySelector("#personalQuickAddPanel .quick-add input");
      if (field) field.focus();
    });
    document.getElementById("personalQuickAddPanel").addEventListener("click", function (e) {
      e.stopPropagation();
    });
    document.getElementById("personalFilterBtn").addEventListener("click", function (e) {
      e.stopPropagation();
      const panel = document.getElementById("personalFilterPanel");
      const willOpen = panel.hidden;
      closePersonalFilter();
      closePersonalExport();
      closePersonalQuickAdd();
      closeBoardMore();
      closeMenu();
      if (!willOpen) return;
      openPersonalFilter();
    });
    document.getElementById("personalFilterPanel").addEventListener("click", function (e) {
      e.stopPropagation();
    });
    document.getElementById("personalExportBtn").addEventListener("click", function (e) {
      e.stopPropagation();
      const menu = document.getElementById("personalExportMenu");
      const btn = document.getElementById("personalExportBtn");
      const willOpen = menu.hidden;
      closePersonalExport();
      closePersonalFilter();
      closePersonalQuickAdd();
      closeBoardMore();
      closeMenu();
      if (!willOpen) return;
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    });
    document.getElementById("exportPersonalExcel").addEventListener("click", function () {
      closePersonalExport();
      GB.Excel.exportPersonal("xlsx", personalExportPayload());
    });
    document.getElementById("exportPersonalMd").addEventListener("click", function () {
      closePersonalExport();
      GB.Excel.exportPersonal("md", personalExportPayload());
    });
    document.getElementById("personalImportBtn").addEventListener("click", function () {
      closePersonalExport();
      document.getElementById("personalImportFile").click();
    });
    document.getElementById("personalImportFile").addEventListener("change", async function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file || !isPersonal()) return;
      const ok = await GB.UI.confirm({
        title: "替换当前个人安排",
        lead: "用表格里的事项替换当前个人安排？本机现有内容会被覆盖。",
        ok: "替换",
        danger: true
      });
      if (!ok) return;
      const btn = document.getElementById("personalImportBtn");
      GB.UI.setBusy(btn, true, "正在导入");
      try {
        const parsed = await GB.Excel.parsePersonalImport(file);
        applyPersonalImport(parsed);
      } catch (err) {
        await GB.UI.notice({ title: "导入失败", lead: personalImportError(err) });
      } finally {
        GB.UI.setBusy(btn, false);
      }
    });
    document.getElementById("boardMoreBtn").addEventListener("click", function (e) {
      e.stopPropagation();
      const menu = document.getElementById("boardMoreMenu");
      const btn = document.getElementById("boardMoreBtn");
      const willOpen = menu.hidden;
      closeBoardMore();
      closeMenu();
      if (!willOpen) return;
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    });
    document.getElementById("importFile").addEventListener("change", async function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const ok = await GB.UI.confirm({
        title: "替换当前项目",
        lead: "用表格里的目标替换当前项目？本机现有内容会被覆盖。",
        ok: "替换",
        danger: true
      });
      if (!ok) return;
      const btn = document.getElementById("importBtn");
      GB.UI.setBusy(btn, true, "正在导入");
      try {
        const next = await GB.Excel.parseImportFile(file);
        if (!next.length) {
          await GB.UI.notice({ title: "导入失败", lead: "表格里没有读到目标。" });
          return;
        }
        applyImportedGoals(next);
      } catch (err) {
        await GB.UI.notice({
          title: "导入失败",
          lead: "请使用本看板导出的 Excel，或另存为 CSV 后再试。"
        });
      } finally {
        GB.UI.setBusy(btn, false);
      }
    });
    document.getElementById("prevYear").addEventListener("click", function () {
      jumpToYear(year - 1);
    });
    document.getElementById("nextYear").addEventListener("click", function () {
      jumpToYear(year + 1);
    });
    document.getElementById("parallelDialogCancel").addEventListener("click", function () {
      closeProjectParallelDialog(false);
    });
    document.getElementById("parallelDialogDone").addEventListener("click", function () {
      closeProjectParallelDialog(true);
    });
    document.getElementById("parallelDialog").addEventListener("click", function (e) {
      if (e.target === e.currentTarget) closeProjectParallelDialog(false);
    });
    document.getElementById("settingsTabs").addEventListener("click", function (e) {
      const btn = e.target.closest(".settings-tab");
      if (!btn) return;
      setSettingsTab(btn.getAttribute("data-settings-tab"));
    });
    document.getElementById("settingsTabs").addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
      const tabs = Array.prototype.slice.call(this.querySelectorAll(".settings-tab"));
      const current = tabs.findIndex(function (btn) { return btn.getAttribute("aria-selected") === "true"; });
      if (current < 0) return;
      e.preventDefault();
      let next = current;
      if (e.key === "ArrowLeft") next = (current + tabs.length - 1) % tabs.length;
      if (e.key === "ArrowRight") next = (current + 1) % tabs.length;
      if (e.key === "Home") next = 0;
      if (e.key === "End") next = tabs.length - 1;
      setSettingsTab(tabs[next].getAttribute("data-settings-tab"));
      tabs[next].focus();
    });
    document.getElementById("cardDialogCancel").addEventListener("click", function () {
      closeCardMenus();
    });
    document.getElementById("cardDialogDone").addEventListener("click", function () {
      keepCardDialogSnap();
      closeCardMenus();
    });
    document.getElementById("cardDialog").addEventListener("click", function (e) {
      if (e.target === e.currentTarget) closeCardMenus();
    });
    document.getElementById("backBtn").addEventListener("click", function () {
      closeMenu();
      GB.App.goList();
    });
    document.getElementById("projBtn").addEventListener("click", function (e) {
      if (e.target.closest("input")) return;
      e.stopPropagation();
      const menu = document.getElementById("projMenu");
      const willOpen = !menu.classList.contains("open");
      if (willOpen) fillMenu();
      menu.classList.toggle("open", willOpen);
      document.getElementById("projBtn").setAttribute("aria-expanded", willOpen ? "true" : "false");
    });

    document.getElementById("layoutCards").addEventListener("click", function () {
      setLayout("board");
    });
    document.getElementById("layoutTable").addEventListener("click", function () {
      setLayout("table");
    });
    document.getElementById("layoutPipe").addEventListener("click", function () {
      setLayout("pipeline");
    });
    document.getElementById("layoutGantt").addEventListener("click", function () {
      setLayout("gantt");
    });
    document.getElementById("boardSearch").addEventListener("input", function (e) {
      searchQuery = e.target.value;
      render();
    });
    document.getElementById("boardSearch").addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!searchQuery) return;
      e.preventDefault();
      e.stopPropagation();
      searchQuery = "";
      e.target.value = "";
      render();
    });
    document.getElementById("tableColsBtn").addEventListener("click", function (e) {
      e.stopPropagation();
      const menu = document.getElementById("tableColsMenu");
      const btn = document.getElementById("tableColsBtn");
      const willOpen = menu.hidden;
      closeTableColsMenu();
      if (!willOpen) return;
      fillTableColsMenu();
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    });
    document.getElementById("tableFilters").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-filter]");
      if (!btn) return;
      const key = btn.dataset.filter;
      tableFilters[key] = !tableFilters[key];
      renderTable();
    });
    document.getElementById("tableAddForm").addEventListener("submit", function (e) {
      e.preventDefault();
      const input = document.getElementById("tableAddInput");
      const text = input.value.replace(/\s+/g, " ").trim();
      if (!text) return;
      const month = tableAddMonthKey || null;
      const maxOrder = goals.reduce(function (m, g) { return Math.max(m, g.order); }, 0);
      goals.push(blankGoal(text, month, maxOrder + 1));
      save();
      input.value = "";
      render();
      input.focus();
    });
    document.getElementById("tableAddInput").addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.target.value = "";
        return;
      }
      if (e.key !== "Enter") return;
      e.preventDefault();
      document.getElementById("tableAddForm").requestSubmit();
    });
    document.getElementById("tableWrap").addEventListener("scroll", function (e) {
      if (e.target !== e.currentTarget) return;
      closeDatePops();
      closePeoplePops();
      closeReqPop();
    }, true);

    const boardEl = document.getElementById("board");
    boardEl.addEventListener("scroll", function () {
      syncYearLabel();
      extendIfNeeded();
    });
    boardEl.addEventListener("scroll", function (e) {
      if (e.target.closest && e.target.closest(".card-menu")) return;
      dismissCardMenusOnScroll();
    }, true);
    const ganttWrap = document.getElementById("ganttWrap");
    ganttWrap.addEventListener("scroll", function () {
      dismissCardMenusOnScroll();
    }, true);
    ganttWrap.addEventListener("wheel", function (e) {
      if (layout !== "gantt") return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = ganttWrap.getBoundingClientRect();
      const pivotX = e.clientX - rect.left;
      if (e.deltaY < 0) setGanttZoom(ganttZoom * GANTT_ZOOM_STEP, pivotX);
      else if (e.deltaY > 0) setGanttZoom(ganttZoom / GANTT_ZOOM_STEP, pivotX);
    }, { passive: false });
    window.addEventListener("resize", function () {
      if (layout !== "gantt") return;
      clearTimeout(ganttResizeTimer);
      ganttResizeTimer = setTimeout(function () {
        if (layout !== "gantt") return;
        const wrap = document.getElementById("ganttWrap");
        const dayW = ganttPaintDayW || ganttDayW();
        const viewX = Math.max(0, ((wrap && wrap.clientWidth) || 0) - GANTT_LABEL_W) / 2;
        const frac = dayW ? (((wrap && wrap.scrollLeft) || 0) + viewX) / dayW : 0;
        ganttAnchor = { frac: frac, viewX: viewX };
        renderGantt(false);
      }, 120);
    });

    boardEl.addEventListener("wheel", function (e) {
      if (layout === "gantt" || layout === "category") return;
      if (e.target.closest(".card-menu, .col-shift-menu, .parallel-pop-panel, .people-pop, .proj-menu, .date-pop, .dialog, .req-pop, .req-drop-menu, .ui-drop-menu")) {
        return;
      }
      const cards = e.target.closest(".cards");
      if (cards && cards.scrollHeight > cards.clientHeight + 4) {
        e.stopPropagation();
        return;
      }
      if (e.deltaY !== 0 && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        e.preventDefault();
        boardEl.scrollLeft += e.deltaY;
      }
    }, { passive: false });

    document.addEventListener("contextmenu", function (e) {
      if (e.target.closest(".card-menu")) armMenuCloseGuard();
    });
    document.addEventListener("pointerdown", function (e) {
      if (menuCloseGuarded()) return;
      const inReq = e.target.closest(".req-pop, .req-drop-menu") || (reqPop && reqPop._anchor && reqPop._anchor.contains(e.target));
      if (!inReq) closeReqPop();
      if (inCardKeepOpen(e.target)) return;
      closeCardMenus();
      closePeoplePops();
    }, true);
    document.addEventListener("click", function (e) {
      closePalettes();
      if (!e.target.closest(".date-picker, .date-pop")) closeDatePops();
      if (!e.target.closest(".parallel-pop")) closeParallelPops();
      if (!e.target.closest(".people-pop, .people-readout, .date-pop")) closePeoplePops();
      if (!inCardKeepOpen(e.target) && !menuCloseGuarded()) closeCardMenus();
      if (!e.target.closest(".col-shift, .col-shift-menu")) closeColMenus();
      if (!e.target.closest(".cat-more-wrap")) closeCatMenus();
      if (!e.target.closest(".quick-add-picker")) closeQuickAddMenu();
      if (!e.target.closest("#projSwitch")) closeMenu();
      if (!e.target.closest("#boardMore")) closeBoardMore();
      if (!e.target.closest("#personalExport")) closePersonalExport();
      if (!e.target.closest("#personalFilter")) closePersonalFilter();
      if (!e.target.closest("#personalQuickAdd") && !e.target.closest(".date-picker") && !e.target.closest(".date-pop")) closePersonalQuickAdd();
      if (!e.target.closest("#tableCols")) closeTableColsMenu();
      if (!e.target.closest(".col-add-btn") && !e.target.closest(".col-add-form")) {
        closeComposers();
      }
    });
    document.getElementById("board").addEventListener("scroll", function () {
      closeQuickAddMenu();
      syncVersionRailScroll();
    }, { passive: true });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (document.querySelector(".quick-add-menu:not([hidden])")) {
          closeQuickAddMenu();
          return;
        }
        const filterPanel = document.getElementById("personalFilterPanel");
        if (filterPanel && !filterPanel.hidden) {
          closePersonalFilter();
          return;
        }
        const quickPanel = document.getElementById("personalQuickAddPanel");
        if (quickPanel && !quickPanel.hidden) {
          closePersonalQuickAdd();
          return;
        }
        if (document.querySelector(".cat-more-menu.open")) {
          closeCatMenus();
          return;
        }
        if (GB.Drop && GB.Drop.isOpen()) {
          GB.Drop.close();
          return;
        }
        if (document.querySelector(".date-picker.open")) {
          closeDatePops();
          return;
        }
        if (document.querySelector(".people-pop.open")) {
          closePeoplePops();
          return;
        }
        if (reqPop) {
          closeReqPop();
          return;
        }
        if (document.querySelector(".card.menu-open")) {
          closeCardMenus();
          return;
        }
        const settingsDlg = document.getElementById("parallelDialog");
        if (settingsDlg && !settingsDlg.hidden) {
          closeProjectParallelDialog(false);
          return;
        }
        const versionDlg = document.getElementById("versionDialog");
        if (versionDlg && !versionDlg.hidden) {
          closeVersionDialog();
          return;
        }
      }
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
      if (e.target.closest("input, textarea, [contenteditable='true']")) return;
      if (!document.getElementById("viewBoard").classList.contains("active")) return;
      e.preventDefault();
      undoLast();
    });
  }

  function refresh() {
    rebindFromState();
    const board = document.getElementById("viewBoard");
    if (!board || board.hidden) return;
    render();
  }

  function rollDay(prevIso) {
    const prevMonth = String(prevIso || "").slice(0, 7);
    const prevYear = today.getFullYear();
    today = new Date();
    if (year === prevYear) year = today.getFullYear();
    const nextMonth = nowKey();
    if (prevMonth && dueCalMonth === prevMonth && nextMonth !== prevMonth) {
      dueCalMonth = nextMonth;
      dueCalSelected = "";
    }
    refresh();
  }

  return { init: init, open: open, syncSwitcher: syncSwitcher, closeMenu: closeMenu, closeBoardMore: closeBoardMore, closeCardMenus: closeCardMenus, closeColMenus: closeColMenus, closeTableColsMenu: closeTableColsMenu, startRename: startRename, refreshPeopleEditors: refreshPeopleEditors, refresh: refresh, rollDay: rollDay, closeSettings: closeProjectParallelDialog, closeVersion: closeVersionDialog };
})();
