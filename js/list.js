GB.List = (function () {
  let titleClickTimer = null;

  function imeBusy(e) {
    return !!(e && (e.isComposing || e.keyCode === 229));
  }

  function closeCardMenus() {
    document.querySelectorAll(".project-card .proj-menu.open").forEach(function (el) {
      el.classList.remove("open");
      el.style.top = "";
      el.style.left = "";
      el.style.right = "";
    });
    document.querySelectorAll(".project-card .more[aria-expanded='true']").forEach(function (el) {
      el.setAttribute("aria-expanded", "false");
    });
  }

  function placeCardMenu(menu, btn) {
    menu.classList.add("open");
    const r = btn.getBoundingClientRect();
    const mw = Math.max(menu.offsetWidth, 140);
    const mh = menu.offsetHeight;
    let top = r.bottom + 6;
    let left = r.right - mw;
    if (left < 8) left = 8;
    if (left + mw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - mw - 8);
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    menu.style.top = top + "px";
    menu.style.left = left + "px";
    menu.style.right = "auto";
  }

  function applyCardColor(card, color) {
    GB.COLORS.forEach(function (c) {
      if (c.id) card.classList.remove("color-" + c.id);
    });
    if (color) card.classList.add("color-" + color);
  }

  function startRename(p, titleEl) {
    clearTimeout(titleClickTimer);
    const input = document.createElement("input");
    input.className = "rename";
    input.value = p.name;
    input.addEventListener("click", function (e) { e.stopPropagation(); });
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") {
        input.value = p.name;
        input.blur();
      }
    });
    input.addEventListener("blur", function () {
      GB.renameProject(p.id, input.value);
      render();
    });
    titleEl.replaceWith(input);
    input.focus();
    input.select();
  }

  function startNote(p, noteEl) {
    const input = document.createElement("input");
    input.className = "note-input";
    input.value = p.note || "";
    input.placeholder = "一句话备注";
    input.addEventListener("click", function (e) { e.stopPropagation(); });
    input.addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") {
        input.value = p.note || "";
        input.blur();
      }
    });
    input.addEventListener("blur", function () {
      GB.setProjectNote(p.id, input.value);
      render();
    });
    if (noteEl) noteEl.replaceWith(input);
    else {
      const card = document.querySelector('.project-card[data-id="' + p.id + '"]');
      if (card) card.appendChild(input);
    }
    input.focus();
    input.select();
  }

  function addMenuBtn(menu, label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    if (className) btn.className = className;
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      closeCardMenus();
      onClick();
    });
    menu.appendChild(btn);
    return btn;
  }

  function shortMonth(key) {
    if (!/^\d{4}-\d{2}$/.test(String(key || ""))) return "";
    return key.slice(0, 4) + "年" + parseInt(key.slice(5, 7), 10) + "月";
  }

  function makeCard(p) {
    const stats = GB.stats(p);
    const card = document.createElement("article");
    card.className = "project-card" + (p.archived ? " archived" : "") + (p.personal ? " personal" : "");
    card.dataset.id = p.id;
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    applyCardColor(card, p.color);
    card.addEventListener("click", function (e) {
      if (e.target.closest(".more, .proj-menu, input, .card-palette, h2")) return;
      clearTimeout(titleClickTimer);
      GB.App.goBoard(p.id);
    });
    card.addEventListener("keydown", function (e) {
      if (e.target.closest("input")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        GB.App.goBoard(p.id);
      }
    });

    const top = document.createElement("div");
    top.className = "project-card-top";
    const h2 = document.createElement("h2");
    h2.textContent = p.name;
    h2.title = "双击改名";
    h2.addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.detail > 1) return;
      clearTimeout(titleClickTimer);
      titleClickTimer = setTimeout(function () {
        GB.App.goBoard(p.id);
      }, 280);
    });
    h2.addEventListener("dblclick", function (e) {
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(titleClickTimer);
      startRename(p, h2);
    });

    const moreWrap = document.createElement("div");
    moreWrap.className = "more-wrap";
    const more = document.createElement("button");
    more.type = "button";
    more.className = "more";
    more.title = "更多";
    more.setAttribute("aria-label", "更多");
    GB.Icons.set(more, "dots-three");
    const menu = document.createElement("div");
    menu.className = "proj-menu";
    menu.setAttribute("role", "menu");

    addMenuBtn(menu, "重命名", "", function () { startRename(p, h2); });
    addMenuBtn(menu, "备注", "", function () {
      startNote(p, card.querySelector(".note"));
    });
    addMenuBtn(menu, p.personal ? "改回项目排期" : "当作个人安排", "", function () {
      GB.setProjectPersonal(p.id, !p.personal);
      render();
    });

    const palette = document.createElement("div");
    palette.className = "card-palette";
    GB.COLORS.forEach(function (c) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.dataset.color = c.id;
      dot.title = c.name;
      if (c.id === (p.color || "")) dot.classList.add("on");
      dot.addEventListener("click", function (e) {
        e.stopPropagation();
        GB.setProjectColor(p.id, c.id);
        closeCardMenus();
        render();
      });
      palette.appendChild(dot);
    });
    menu.appendChild(palette);

    addMenuBtn(menu, p.archived ? "取消归档" : "归档", "", function () {
      GB.archiveProject(p.id, !p.archived);
      render();
    });
    addMenuBtn(menu, "删除", "danger", function () {
      GB.UI.confirm({
        title: "删除项目",
        lead: "删除「" + p.name + "」？里面的目标会一起删掉，无法恢复。不想丢掉的话可以先归档。",
        ok: "删除",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        GB.deleteProject(p.id);
        render();
      });
    });

    more.setAttribute("aria-haspopup", "menu");
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = !menu.classList.contains("open");
      closeCardMenus();
      if (willOpen) {
        placeCardMenu(menu, more);
        more.setAttribute("aria-expanded", "true");
      }
    });
    moreWrap.append(more, menu);
    if (p.personal) {
      const tag = document.createElement("span");
      tag.className = "project-tag";
      tag.textContent = "个人";
      top.append(tag, h2, moreWrap);
    } else {
      top.append(h2, moreWrap);
    }

    const meta = document.createElement("div");
    meta.className = "project-card-meta";
    if (!stats.total) {
      meta.textContent = p.archived ? "已归档" : (p.personal ? "暂无事项" : "暂无目标");
    } else if (p.personal) {
      const parts = [];
      if (p.archived) parts.push(["已归档", ""]);
      parts.push(["待办 " + stats.remaining, ""]);
      if (stats.overdue) parts.push(["逾期 " + stats.overdue, "danger"]);
      if (stats.daily) parts.push(["每天跟 " + stats.daily, "accent"]);
      if (stats.dueWeek > stats.overdue) parts.push(["本周要跟 " + (stats.dueWeek - stats.overdue), "accent"]);
      if (stats.done) parts.push(["已完成 " + stats.done, ""]);
      parts.forEach(function (part, i) {
        if (i) meta.appendChild(document.createTextNode(" · "));
        const span = document.createElement("span");
        if (part[1]) span.className = part[1];
        span.textContent = part[0];
        meta.appendChild(span);
      });
    } else {
      let first = true;
      function addPart(text, cls) {
        if (!first) meta.appendChild(document.createTextNode(" · "));
        const span = document.createElement("span");
        if (cls) span.className = cls;
        span.textContent = text;
        meta.appendChild(span);
        first = false;
      }
      if (p.archived) addPart("已归档");
      addPart("剩余 " + stats.remaining);
      if (stats.thisMonth) addPart("本月 " + stats.thisMonth, "accent");
      if (stats.overdue) addPart("逾期 " + stats.overdue, "danger");
      if (stats.done) addPart("已完成 " + stats.done);
    }

    card.append(top, meta);

    if (stats.total && stats.done) {
      const progress = document.createElement("div");
      progress.className = "project-card-progress";
      progress.setAttribute("aria-hidden", "true");
      const bar = document.createElement("span");
      bar.style.width = Math.round((stats.done / stats.total) * 100) + "%";
      progress.appendChild(bar);
      card.appendChild(progress);
    }

    if (p.note) {
      const note = document.createElement("div");
      note.className = "note";
      note.textContent = p.note;
      note.title = "点击修改备注";
      note.addEventListener("click", function (e) {
        e.stopPropagation();
        startNote(p, note);
      });
      card.appendChild(note);
    }

    if (stats.nextMonth) {
      const foot = document.createElement("div");
      foot.className = "project-card-foot";
      foot.textContent = "最近排期 · " + shortMonth(stats.nextMonth);
      card.appendChild(foot);
    }

    return card;
  }

  function stamp() {
    const d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  }

  function exportAll() {
    const blob = new Blob([JSON.stringify(GB.exportBackup(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "目标看板-全部-" + stamp() + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  async function importAll(file) {
    const data = GB.parseBackup(await file.text());
    const ok = await GB.UI.confirm({
      title: "替换全部项目",
      lead: "用备份替换本机全部项目？现在的项目会被覆盖。",
      ok: "替换",
      danger: true
    });
    if (!ok) return;
    if (!GB.replaceFromBackup(data)) {
      await GB.UI.notice({ title: "导入失败", lead: "备份里没有项目。" });
      return;
    }
    render();
  }

  function closeListMore() {
    const menu = document.getElementById("listMoreMenu");
    const btn = document.getElementById("listMoreBtn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function syncArchiveBtn() {
    const btn = document.getElementById("archivedBtn");
    const n = GB.archivedProjects().length;
    btn.hidden = n === 0;
    btn.textContent = "已归档 " + n;
    btn.classList.toggle("now-btn", GB.state.showArchived === true);
  }

  function render() {
    clearTimeout(titleClickTimer);
    closeCardMenus();
    const grid = document.getElementById("projectGrid");
    const archivedWrap = document.getElementById("archivedWrap");
    const archivedGrid = document.getElementById("archivedGrid");
    grid.innerHTML = "";
    archivedGrid.innerHTML = "";

    const active = GB.activeProjects();
    const archived = GB.archivedProjects();
    syncArchiveBtn();

    if (!active.length && !archived.length) {
      archivedWrap.hidden = true;
      const empty = document.createElement("div");
      empty.className = "list-empty";
      empty.innerHTML = "<h2>还没有项目</h2><p>创建第一个项目，按月份排目标。</p>";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "icon-btn primary";
      btn.textContent = "新建项目";
      btn.addEventListener("click", openCreate);
      empty.appendChild(btn);
      grid.appendChild(empty);
      return;
    }

    if (!active.length) {
      const empty = document.createElement("div");
      empty.className = "list-empty";
      empty.innerHTML = "<h2>没有进行中的项目</h2><p>新建一个，或打开已归档。</p>";
      const actions = document.createElement("div");
      actions.className = "empty-actions";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "icon-btn primary";
      btn.textContent = "新建项目";
      btn.addEventListener("click", openCreate);
      actions.appendChild(btn);
      if (archived.length) {
        const arch = document.createElement("button");
        arch.type = "button";
        arch.className = "icon-btn";
        arch.textContent = "打开已归档";
        arch.addEventListener("click", function () {
          GB.state.showArchived = true;
          GB.save();
          render();
        });
        actions.appendChild(arch);
      }
      empty.appendChild(actions);
      grid.appendChild(empty);
    } else {
      active.forEach(function (p) { grid.appendChild(makeCard(p)); });
    }

    const show = GB.state.showArchived === true && archived.length > 0;
    archivedWrap.hidden = !show;
    if (show) {
      archived.forEach(function (p) { archivedGrid.appendChild(makeCard(p)); });
    }
  }

  function openCreate() {
    const wrap = document.getElementById("createDialog");
    const input = document.getElementById("createName");
    const err = document.getElementById("createError");
    wrap.hidden = false;
    if (err) err.hidden = true;
    input.value = "";
    const personal = document.getElementById("createPersonal");
    if (personal) personal.checked = false;
    input.focus();
  }

  function closeCreate() {
    document.getElementById("createDialog").hidden = true;
  }

  function submitCreate() {
    const input = document.getElementById("createName");
    const err = document.getElementById("createError");
    const name = input.value.replace(/\s+/g, " ").trim();
    if (!name) {
      if (err) err.hidden = false;
      input.focus();
      return;
    }
    if (err) err.hidden = true;
    closeCreate();
    const personal = document.getElementById("createPersonal");
    const p = GB.createProject(name, !!(personal && personal.checked));
    GB.App.goBoard(p.id);
  }

  function init() {
    document.getElementById("newProjectBtn").addEventListener("click", openCreate);
    document.getElementById("peopleBtn").addEventListener("click", function () {
      closeListMore();
      GB.People.open();
    });
    document.getElementById("exportAllBtn").addEventListener("click", function () {
      closeListMore();
      exportAll();
    });
    document.getElementById("importAllBtn").addEventListener("click", function () {
      closeListMore();
      document.getElementById("importAllFile").click();
    });
    document.getElementById("listMoreBtn").addEventListener("click", function (e) {
      e.stopPropagation();
      const menu = document.getElementById("listMoreMenu");
      const btn = document.getElementById("listMoreBtn");
      const willOpen = menu.hidden;
      closeListMore();
      closeCardMenus();
      if (!willOpen) return;
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    });
    document.getElementById("importAllFile").addEventListener("change", async function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const btn = document.getElementById("importAllBtn");
      GB.UI.setBusy(btn, true, "正在导入");
      try {
        await importAll(file);
      } catch (err) {
        await GB.UI.notice({
          title: "导入失败",
          lead: "请使用本看板「导出全部」得到的 JSON 文件。"
        });
      } finally {
        GB.UI.setBusy(btn, false);
      }
    });
    document.getElementById("archivedBtn").addEventListener("click", function () {
      GB.state.showArchived = !GB.state.showArchived;
      GB.save();
      render();
    });
    document.getElementById("createCancel").addEventListener("click", closeCreate);
    document.getElementById("createForm").addEventListener("submit", function (e) {
      e.preventDefault();
      submitCreate();
    });
    document.getElementById("createDialog").addEventListener("click", function (e) {
      if (e.target.id === "createDialog") closeCreate();
    });
    document.getElementById("createName").addEventListener("keydown", function (e) {
      if (imeBusy(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        submitCreate();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeCreate();
      }
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".project-card .more, .project-card .proj-menu")) {
        closeCardMenus();
      }
      if (!e.target.closest("#listMore")) closeListMore();
    });
  }

  return { init: init, render: render, closeMenus: function () { closeCardMenus(); closeListMore(); }, openCreate: openCreate, closeCreate: closeCreate };
})();

GB.People = (function () {
  let peopleSnap = null;

  function imeBusy(e) {
    return !!(e && (e.isComposing || e.keyCode === 229));
  }

  function cloneJson(v) {
    return v == null ? v : JSON.parse(JSON.stringify(v));
  }

  function takePeopleSnap() {
    peopleSnap = {
      people: cloneJson(GB.state.people) || [],
      projects: cloneJson(GB.state.projects) || []
    };
  }

  function restorePeopleSnap() {
    if (!peopleSnap) return;
    GB.state.people = cloneJson(peopleSnap.people) || [];
    GB.state.projects = cloneJson(peopleSnap.projects) || [];
    peopleSnap = null;
    GB.save();
  }

  function fillRoleSelect(sel, value) {
    if (!sel) return;
    sel.innerHTML = "";
    GB.ROLE_COUNT_KEYS.forEach(function (row) {
      const opt = document.createElement("option");
      opt.value = row.key;
      opt.textContent = row.label;
      if (row.key === (value || "dev")) opt.selected = true;
      sel.appendChild(opt);
    });
    if (GB.Drop) GB.Drop.enhance(sel);
  }

  function paint() {
    const host = document.getElementById("peopleEditor");
    if (!host) return;
    host.innerHTML = "";
    const list = GB.people();
    if (!list.length) {
      const empty = document.createElement("p");
      empty.className = "people-empty";
      empty.textContent = "还没有人。下面加上姓名和角色。";
      host.appendChild(empty);
      return;
    }
    const wrap = document.createElement("div");
    wrap.className = "people-editor";
    GB.ROLE_COUNT_KEYS.forEach(function (row) {
      const group = list.filter(function (p) { return p.role === row.key; });
      if (!group.length) return;
      const block = document.createElement("div");
      block.className = "people-role-block";
      const h = document.createElement("h4");
      h.textContent = row.label;
      block.appendChild(h);
      group.forEach(function (person) {
        const line = document.createElement("div");
        line.className = "people-row";
        const name = document.createElement("input");
        name.type = "text";
        name.maxLength = 20;
        name.value = person.name;
        name.addEventListener("keydown", function (e) {
          if (imeBusy(e)) return;
          if (e.key === "Enter") {
            e.preventDefault();
            name.blur();
            return;
          }
          if (e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          name.value = person.name;
          name.blur();
        });
        name.addEventListener("change", function () {
          if (!GB.updatePerson(person.id, { name: name.value })) {
            name.value = person.name;
          } else {
            paint();
          }
        });
        const role = document.createElement("select");
        fillRoleSelect(role, person.role);
        role.addEventListener("change", function () {
          GB.updatePerson(person.id, { role: role.value });
          paint();
        });
        const del = document.createElement("button");
        del.type = "button";
        del.className = "danger";
        del.textContent = "删除";
        del.addEventListener("click", async function () {
          let result = GB.removePerson(person.id);
          if (result.reason === "finished-only") {
            const n = (result.used || []).length;
            const ok = await GB.UI.confirm({
              title: "删除" + person.name,
              lead: person.name + "只剩 " + n + " 条已完成。删掉后，这些记录里不再出现他。",
              ok: "删除",
              danger: true
            });
            if (!ok) return;
            result = GB.removePerson(person.id, { dropFinished: true });
          }
          if (result.ok) {
            paint();
            if (GB.Board && GB.Board.refresh) GB.Board.refresh();
            return;
          }
          if (result.reason === "in-use") {
            const bits = (result.used || []).slice(0, 5).map(function (hit) {
              return "「" + hit.goalText + "」";
            });
            const extra = result.used.length > 5 ? " 等" : "";
            GB.UI.notice({
              title: "还不能删除",
              lead: person.name + " 还在 " + bits.join("、") + extra + " 上。先从目标里去掉。"
            });
          }
        });
        line.append(name, role, del);
        block.appendChild(line);
      });
      wrap.appendChild(block);
    });
    host.appendChild(wrap);
  }

  function open() {
    fillRoleSelect(document.getElementById("peopleAddRole"), "dev");
    const name = document.getElementById("peopleAddName");
    if (name) name.value = "";
    takePeopleSnap();
    paint();
    const wrap = document.getElementById("peopleDialog");
    if (wrap) wrap.hidden = false;
    if (name) name.focus();
  }

  function close(keep) {
    const wrap = document.getElementById("peopleDialog");
    if (!keep) restorePeopleSnap();
    else peopleSnap = null;
    if (wrap) wrap.hidden = true;
    if (GB.Board && GB.Board.refreshPeopleEditors) GB.Board.refreshPeopleEditors();
    if (!keep && GB.Board && GB.Board.refresh) GB.Board.refresh();
  }

  function isOpen() {
    const wrap = document.getElementById("peopleDialog");
    return !!(wrap && !wrap.hidden);
  }

  function init() {
    fillRoleSelect(document.getElementById("peopleAddRole"), "dev");
    const form = document.getElementById("peopleAddForm");
    const addName = document.getElementById("peopleAddName");
    if (addName) {
      addName.addEventListener("keydown", function (e) {
        if (imeBusy(e)) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          addName.value = "";
          return;
        }
        if (e.key !== "Enter" || !form) return;
        e.preventDefault();
        form.requestSubmit();
      });
    }
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        const input = document.getElementById("peopleAddName");
        const role = document.getElementById("peopleAddRole");
        const person = GB.addPerson(input.value, role && role.value);
        if (!person) {
          if (input) input.focus();
          return;
        }
        input.value = "";
        paint();
      });
    }
    const cancel = document.getElementById("peopleDialogCancel");
    if (cancel) cancel.addEventListener("click", function () { close(false); });
    const done = document.getElementById("peopleDialogDone");
    if (done) done.addEventListener("click", function () { close(true); });
    const backdrop = document.getElementById("peopleDialog");
    if (backdrop) {
      backdrop.addEventListener("click", function (e) {
        if (e.target.id === "peopleDialog") close(false);
      });
    }
  }

  return { init: init, open: open, close: close, isOpen: isOpen, paint: paint };
})();
