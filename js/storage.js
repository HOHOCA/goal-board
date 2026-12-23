window.GB = {
  STORAGE_KEY: "goal-board-v2",
  OLD_KEY: "brachy-goal-board-v1",
  MONTHS: ["1月","2月","3月","4月","5月","6月","7月","8月","9月","10月","11月","12月"],
  COLORS: [
    { id: "", name: "默认" },
    { id: "rose", name: "红" },
    { id: "amber", name: "黄" },
    { id: "sage", name: "绿" },
    { id: "sky", name: "蓝" },
    { id: "lilac", name: "紫" }
  ],
  ROLE_COLOR_KEYS: [
    { key: "wait", label: "待开始" },
    { key: "prod", label: "产品" },
    { key: "mid", label: "中间件" },
    { key: "dev", label: "开发" },
    { key: "test", label: "测试" },
    { key: "done", label: "完成" }
  ],
  ROLE_COLOR_DEFAULT: {
    wait: "",
    prod: "sage",
    mid: "sky",
    dev: "amber",
    test: "lilac",
    done: ""
  },
  ROLE_COUNT_KEYS: [
    { key: "prod", effort: "effortProd", label: "产品" },
    { key: "mid", effort: "effortMid", label: "中间件" },
    { key: "dev", effort: "effortDev", label: "开发" },
    { key: "test", effort: "effortTest", label: "测试" }
  ],
  ROLE_COUNT_DEFAULT: { prod: 1, mid: 1, dev: 1, test: 1 },
  ROLE_COUNT_HIRE_ORDER: ["dev", "test", "mid", "prod"],
  EFFORT_TO_COUNT: {
    effortProd: "prod",
    effortMid: "mid",
    effortDev: "dev",
    effortTest: "test"
  },
  COUNT_TO_EFFORT: {
    prod: "effortProd",
    mid: "effortMid",
    dev: "effortDev",
    test: "effortTest"
  },
  SEED: [
    ["完成需求评审", "2026-08"],
    ["冻结接口字段", "2026-08"],
    ["补齐主流程用例", "2026-08"],
    ["专利材料整理", "2026-08"],
    ["接入新的渲染模块", "2026-09"],
    ["专利材料整理", "2026-09"],
    ["样机安装检查", "2026-09"],
    ["整理现场反馈", "2026-09"],
    ["联调环境准备", "2026-10"],
    ["备份还原演练", "2026-10"],
    ["内部验收", "2026-10"],
    ["专利材料整理", "2026-10"],
    ["操作说明初稿", "2026-10"],
    ["完整走通演示场景", "2026-11"],
    ["阶段评审材料", "2026-12"],
    ["问题回归", "2027-01"],
    ["发布说明草稿", "2027-02"]
  ],
  PERSONAL_CATEGORIES: ["后装", "质子", "电子束", "其他"],
  parseLayout: function (v) {
    return v === "table" || v === "pipeline" || v === "gantt" ? v : "board";
  },
  parsePersonalLayout: function (v) {
    if (v === "board" || v === "table" || v === "pipeline" || v === "gantt" || v === "category") return v;
    return "category";
  },
  parseCategory: function (s) {
    return this.parseLine(s, 12);
  },
  normalizeCategories: function (raw, goals) {
    const self = this;
    const out = [];
    const seen = {};
    function add(name) {
      const n = self.parseCategory(name);
      if (!n || seen[n]) return;
      seen[n] = true;
      out.push(n);
    }
    if (Array.isArray(raw)) raw.forEach(add);
    (goals || []).forEach(function (g) { add(g && g.category); });
    return out;
  },
  parseSeeds: function (v) {
    const out = {};
    if (v && v.proton === true) out.proton = true;
    if (v && v.personalNeutral === true) out.personalNeutral = true;
    if (v && v.personalCategoriesScoped === true) out.personalCategoriesScoped = true;
    return out;
  },
  parseGanttZoom: function (v) {
    const n = parseFloat(v);
    if (!n || n < 0.5) return 1;
    if (n > 4) return 4;
    return Math.round(n * 100) / 100;
  },
  TABLE_HIDEABLE: ["done", "side", "note", "month", "version", "people", "url", "devStart", "testStart", "predDevEnd", "predTestEnd", "color"],
  parseMonthKey: function (s) {
    const t = String(s || "");
    return /^\d{4}-\d{2}$/.test(t) ? t : "";
  },

  parseVersionNumber: function (s) {
    return String(s || "").replace(/\s+/g, " ").trim().slice(0, 20);
  },

  VERSION_HUES: ["sky", "sage", "amber", "lilac", "rose"],

  parseVersionHue: function (s) {
    const hue = String(s || "");
    return this.VERSION_HUES.indexOf(hue) >= 0 ? hue : "";
  },

  versionsOverlap: function (a, b) {
    if (!a || !b) return false;
    const aStart = this.parseMonthKey(a.startMonth);
    const aEnd = this.parseMonthKey(a.endMonth);
    const bStart = this.parseMonthKey(b.startMonth);
    const bEnd = this.parseMonthKey(b.endMonth);
    if (!aStart || !aEnd || !bStart || !bEnd) return false;
    return aStart <= bEnd && bStart <= aEnd;
  },

  pickVersionHue: function (versions, ver) {
    const used = {};
    const self = this;
    (versions || []).forEach(function (other) {
      if (!other || (ver && other.id === ver.id)) return;
      if (!self.versionsOverlap(other, ver)) return;
      const hue = self.parseVersionHue(other.hue);
      if (hue) used[hue] = true;
    });
    for (let i = 0; i < this.VERSION_HUES.length; i++) {
      if (!used[this.VERSION_HUES[i]]) return this.VERSION_HUES[i];
    }
    return this.VERSION_HUES[0];
  },

  monthInSpan: function (month, start, end) {
    const key = this.parseMonthKey(month);
    const a = this.parseMonthKey(start);
    const b = this.parseMonthKey(end);
    if (!key || !a || !b) return false;
    return key >= a && key <= b;
  },

  cloneVersions: function (list) {
    return (Array.isArray(list) ? list : []).map(function (v) {
      return {
        id: v.id,
        number: v.number,
        startMonth: v.startMonth,
        endMonth: v.endMonth,
        hue: v.hue || ""
      };
    });
  },

  normalizeVersions: function (raw) {
    const self = this;
    const seenId = {};
    const seenNumber = {};
    const out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (row) {
      const number = self.parseVersionNumber(row && row.number);
      let start = self.parseMonthKey(row && row.startMonth);
      let end = self.parseMonthKey(row && row.endMonth);
      if (!number || !start || !end) return;
      if (start > end) {
        const swap = start;
        start = end;
        end = swap;
      }
      let id = row && row.id ? String(row.id) : self.uid();
      if (seenId[id]) id = self.uid();
      if (seenNumber[number]) return;
      seenId[id] = true;
      seenNumber[number] = true;
      out.push({
        id: id,
        number: number,
        startMonth: start,
        endMonth: end,
        hue: self.parseVersionHue(row && row.hue)
      });
    });
    out.sort(function (a, b) {
      if (a.startMonth !== b.startMonth) return a.startMonth < b.startMonth ? -1 : 1;
      if (a.endMonth !== b.endMonth) return a.endMonth < b.endMonth ? -1 : 1;
      return a.number < b.number ? -1 : 1;
    });
    const placed = [];
    out.forEach(function (ver) {
      if (ver.hue && !placed.some(function (other) {
        return other.hue === ver.hue && self.versionsOverlap(other, ver);
      })) {
        placed.push(ver);
        return;
      }
      ver.hue = "";
    });
    out.forEach(function (ver) {
      if (ver.hue) return;
      ver.hue = self.pickVersionHue(placed, ver);
      placed.push(ver);
    });
    return out;
  },

  versionById: function (project, id) {
    const key = String(id || "");
    if (!key || !project) return null;
    return (project.versions || []).find(function (v) { return v.id === key; }) || null;
  },

  versionByNumber: function (project, number) {
    const key = this.parseVersionNumber(number);
    if (!key || !project) return null;
    return (project.versions || []).find(function (v) { return v.number === key; }) || null;
  },

  goalFitsVersion: function (goal, version) {
    if (!goal || !version || !goal.month) return false;
    return this.monthInSpan(goal.month, version.startMonth, version.endMonth);
  },

  reconcileProjectVersions: function (project) {
    if (!project || project.personal) {
      if (project) {
        project.versions = [];
        (project.goals || []).forEach(function (g) { g.versionId = ""; });
      }
      return project;
    }
    project.versions = this.normalizeVersions(project.versions);
    const self = this;
    (project.goals || []).forEach(function (g) {
      const ver = self.versionById(project, g.versionId);
      if (!ver || !self.goalFitsVersion(g, ver)) g.versionId = "";
    });
    return project;
  },

  parseTableHidden: function (v) {
    const allow = {};
    this.TABLE_HIDEABLE.forEach(function (k) { allow[k] = true; });
    if (!Array.isArray(v)) return [];
    const seen = {};
    const out = [];
    v.forEach(function (k) {
      if (!allow[k] || seen[k]) return;
      seen[k] = true;
      out.push(k);
    });
    return out;
  },
  state: { version: 2, lastProjectId: null, showArchived: false, layout: "board", personalLayout: "category", tableHidden: [], ganttZoom: 1, people: [], projects: [], seeds: {} },
  currentId: null,

  uid: function () {
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
  },

  monthKey: function (y, m) {
    return y + "-" + String(m).padStart(2, "0");
  },

  nowKey: function () {
    const d = new Date();
    return this.monthKey(d.getFullYear(), d.getMonth() + 1);
  },

  extractUrl: function (s) {
    const t = String(s || "").trim();
    const m = t.match(/https?:\/\/[^\s<>"']+/i);
    if (!m) return "";
    return m[0].replace(/[),.;]+$/, "");
  },

  extractUrls: function (s) {
    const t = String(s || "");
    const re = /https?:\/\/[^\s<>"']+/gi;
    const out = [];
    const seen = Object.create(null);
    let m;
    while ((m = re.exec(t))) {
      const url = this.extractUrl(m[0]);
      if (!url || seen[url]) continue;
      seen[url] = true;
      out.push(url);
    }
    return out;
  },

  normalizeCardUrls: function (g) {
    const seen = Object.create(null);
    const out = [];
    const self = this;
    function addRaw(raw) {
      self.extractUrls(raw).forEach(function (url) {
        if (seen[url]) return;
        seen[url] = true;
        out.push(url);
      });
    }
    if (g && Array.isArray(g.links)) {
      g.links.forEach(function (row) { addRaw(row && row.url); });
    }
    if (g && Array.isArray(g.cardUrls)) g.cardUrls.forEach(addRaw);
    else if (g && g.cardUrls) addRaw(g.cardUrls);
    if (g && g.cardUrl) addRaw(g.cardUrl);
    return out;
  },

  parseLinkTitle: function (s) {
    return this.parseLine(s, 40);
  },

  parseLinkGroupName: function (s) {
    const name = this.parseLine(s, 20);
    return name === "未分组" ? "" : name;
  },

  normalizeLinkGroups: function (raw) {
    const self = this;
    const seenId = {};
    const seenName = {};
    const out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (row) {
      const name = self.parseLinkGroupName(row && (row.name || row));
      if (!name || seenName[name]) return;
      let id = row && row.id ? String(row.id) : self.uid();
      if (seenId[id]) id = self.uid();
      seenId[id] = true;
      seenName[name] = true;
      out.push({ id: id, name: name });
    });
    return out;
  },

  normalizeLinks: function (g) {
    const seen = Object.create(null);
    const out = [];
    const self = this;
    function add(urlRaw, title, groupId) {
      self.extractUrls(urlRaw).forEach(function (url) {
        if (seen[url]) return;
        seen[url] = true;
        out.push({
          url: url,
          title: self.parseLinkTitle(title),
          groupId: groupId ? String(groupId) : ""
        });
      });
    }
    if (g && Array.isArray(g.links)) {
      g.links.forEach(function (row) {
        if (!row) return;
        add(row.url, row.title, row.groupId);
      });
      return out;
    }
    this.normalizeCardUrls(g).forEach(function (url) {
      add(url, "", "");
    });
    return out;
  },

  normalizeLinkGroupIds: function (raw, groups) {
    const allow = {};
    (groups || []).forEach(function (group) { allow[group.id] = true; });
    const seen = {};
    const out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (id) {
      const key = String(id || "");
      if (!key || !allow[key] || seen[key]) return;
      seen[key] = true;
      out.push(key);
    });
    return out;
  },

  reconcileGoalLinks: function (g, project) {
    if (!g) return g;
    const groups = (project && project.linkGroups) || [];
    g.links = this.normalizeLinks(g);
    g.linkGroupIds = this.normalizeLinkGroupIds(g.linkGroupIds, groups);
    const allow = {};
    groups.forEach(function (group) { allow[group.id] = true; });
    g.links.forEach(function (link) {
      if (link.groupId && !allow[link.groupId]) link.groupId = "";
      if (link.groupId && g.linkGroupIds.indexOf(link.groupId) < 0) g.linkGroupIds.push(link.groupId);
    });
    g.cardUrls = g.links.map(function (link) { return link.url; });
    if (Object.prototype.hasOwnProperty.call(g, "cardUrl")) delete g.cardUrl;
    return g;
  },

  linkGroupById: function (project, id) {
    const key = String(id || "");
    if (!key) return null;
    return ((project && project.linkGroups) || []).find(function (group) {
      return group.id === key;
    }) || null;
  },

  goalLinks: function (g) {
    return this.normalizeLinks(g);
  },

  goalHasLinks: function (g) {
    return this.normalizeCardUrls(g).length > 0;
  },

  parseDate: function (s) {
    const t = String(s || "").trim();
    if (!t) return "";
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) m = t.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!m) return "";
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return "";
    return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  },

  parseNote: function (s) {
    return String(s || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+$/gm, "")
      .trim()
      .slice(0, 2000);
  },

  parseLine: function (s, max) {
    const n = max || 80;
    return String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  },

  isoToday: function () {
    const d = new Date();
    return this.monthKey(d.getFullYear(), d.getMonth() + 1) + "-" + String(d.getDate()).padStart(2, "0");
  },

  addDaysIso: function (iso, days) {
    const p = String(iso || "").split("-").map(function (n) { return parseInt(n, 10); });
    if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return "";
    const d = new Date(p[0], p[1] - 1, p[2] + days);
    return this.monthKey(d.getFullYear(), d.getMonth() + 1) + "-" + String(d.getDate()).padStart(2, "0");
  },

  weekEndIso: function (today) {
    const base = today || this.isoToday();
    const p = base.split("-").map(function (n) { return parseInt(n, 10); });
    const d = new Date(p[0], p[1] - 1, p[2]);
    const day = d.getDay();
    const add = day === 0 ? 0 : 7 - day;
    return this.addDaysIso(base, add);
  },

  parseEffort: function (v) {
    const n = parseInt(String(v == null ? "" : v).replace(/天/g, "").trim(), 10);
    if (!n || n < 1) return 0;
    return n > 99 ? 99 : n;
  },

  parsePersonName: function (s) {
    return String(s || "").replace(/\s+/g, " ").trim().slice(0, 20);
  },

  parsePersonRole: function (v) {
    const key = String(v || "");
    return this.ROLE_COUNT_KEYS.some(function (row) { return row.key === key; }) ? key : "dev";
  },

  people: function () {
    return this.state.people || [];
  },

  personById: function (id) {
    const key = String(id || "");
    if (!key) return null;
    return this.people().find(function (p) { return p.id === key; }) || null;
  },

  personRoleLabel: function (role) {
    const row = this.ROLE_COUNT_KEYS.find(function (r) { return r.key === role; });
    return row ? row.label : "开发";
  },

  normalizePeople: function (raw) {
    const self = this;
    if (!Array.isArray(raw)) return [];
    const seen = {};
    const out = [];
    raw.forEach(function (row) {
      const name = self.parsePersonName(row && row.name);
      if (!name) return;
      const id = row && row.id ? String(row.id) : self.uid();
      if (seen[id]) return;
      seen[id] = true;
      out.push({
        id: id,
        name: name,
        role: self.parsePersonRole(row && row.role)
      });
    });
    return out;
  },

  normalizeIdList: function (raw, allow) {
    if (!Array.isArray(raw)) return [];
    const seen = {};
    const out = [];
    raw.forEach(function (id) {
      const key = String(id || "");
      if (!key || seen[key]) return;
      if (allow && !allow[key]) return;
      seen[key] = true;
      out.push(key);
    });
    return out;
  },

  allPeopleIds: function () {
    return this.people().map(function (p) { return p.id; });
  },

  projectPeopleIds: function (project) {
    const allow = {};
    this.people().forEach(function (p) { allow[p.id] = true; });
    const ids = this.normalizeIdList(project && project.peopleIds, allow);
    return ids;
  },

  projectPeople: function (project) {
    const self = this;
    return this.projectPeopleIds(project).map(function (id) {
      return self.personById(id);
    }).filter(Boolean);
  },

  defaultPeopleIds: function (project) {
    const allow = {};
    this.projectPeopleIds(project).forEach(function (id) { allow[id] = true; });
    return this.normalizeIdList(project && project.defaultPeopleIds, allow);
  },

  roleCountsFromPeople: function (project) {
    const counts = { prod: 0, mid: 0, dev: 0, test: 0 };
    this.projectPeople(project).forEach(function (p) {
      if (counts[p.role] != null) counts[p.role] += 1;
    });
    const out = {};
    this.ROLE_COUNT_KEYS.forEach(function (row) {
      out[row.key] = counts[row.key] > 0 ? counts[row.key] : 1;
    });
    return out;
  },

  syncProjectRoleCounts: function (project) {
    if (!project) return;
    if (this.projectPeopleIds(project).length) {
      project.roleCounts = this.roleCountsFromPeople(project);
    } else {
      project.roleCounts = this.normalizeRoleCounts(project.roleCounts);
    }
  },

  personUsage: function (personId) {
    const key = String(personId || "");
    const hits = [];
    (this.state.projects || []).forEach(function (p) {
      (p.goals || []).forEach(function (g) {
        const list = (g && g.assignees) || [];
        if (list.some(function (a) { return String(a.personId) === key; })) {
          hits.push({
            projectId: p.id,
            projectName: p.name,
            goalId: g.id,
            goalText: g.text || "未命名",
            done: !!(g && g.done)
          });
        }
      });
    });
    return hits;
  },

  addPerson: function (name, role) {
    const title = this.parsePersonName(name);
    if (!title) return null;
    const person = {
      id: this.uid(),
      name: title,
      role: this.parsePersonRole(role)
    };
    this.state.people = this.people().concat([person]);
    const self = this;
    (this.state.projects || []).forEach(function (p) {
      const ids = self.projectPeopleIds(p);
      if (ids.indexOf(person.id) < 0) ids.push(person.id);
      p.peopleIds = ids;
      self.syncProjectRoleCounts(p);
    });
    this.save();
    return person;
  },

  updatePerson: function (id, patch) {
    const person = this.personById(id);
    if (!person) return false;
    if (patch && "name" in patch) {
      const title = this.parsePersonName(patch.name);
      if (!title) return false;
      person.name = title;
    }
    if (patch && "role" in patch) person.role = this.parsePersonRole(patch.role);
    const self = this;
    (this.state.projects || []).forEach(function (p) {
      (p.goals || []).forEach(function (g) { self.syncAssigneeEffort(g); });
      self.syncProjectRoleCounts(p);
    });
    this.save();
    return true;
  },

  removePerson: function (id, opts) {
    const key = String(id || "");
    if (!this.personById(key)) return { ok: false, reason: "missing" };
    const used = this.personUsage(key);
    const open = used.filter(function (hit) { return !hit.done; });
    if (open.length) return { ok: false, reason: "in-use", used: open };
    const finished = used.filter(function (hit) { return hit.done; });
    if (finished.length && !(opts && opts.dropFinished)) {
      return { ok: false, reason: "finished-only", used: finished };
    }
    const self = this;
    if (finished.length) {
      (this.state.projects || []).forEach(function (p) {
        (p.goals || []).forEach(function (g) {
          if (g && g.done) self.removeAssignee(g, key);
        });
      });
    }
    this.state.people = this.people().filter(function (p) { return p.id !== key; });
    (this.state.projects || []).forEach(function (p) {
      p.peopleIds = self.normalizeIdList(p.peopleIds, null).filter(function (x) { return x !== key; });
      p.defaultPeopleIds = self.normalizeIdList(p.defaultPeopleIds, null).filter(function (x) { return x !== key; });
      self.syncProjectRoleCounts(p);
    });
    this.save();
    return { ok: true, dropped: finished.length };
  },

  setProjectPeople: function (project, peopleIds, defaultPeopleIds) {
    if (!project) return;
    const allow = {};
    this.people().forEach(function (p) { allow[p.id] = true; });
    project.peopleIds = this.normalizeIdList(peopleIds, allow);
    const inProject = {};
    project.peopleIds.forEach(function (id) { inProject[id] = true; });
    project.defaultPeopleIds = this.normalizeIdList(defaultPeopleIds, inProject);
    this.syncProjectRoleCounts(project);
    this.save();
  },

  normalizeCalendarOverrides: function (raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach(function (iso) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const v = raw[iso];
      if (v === "work" || v === "off") out[iso] = v;
    });
    return out;
  },

  calendarOverrides: function (project) {
    return this.normalizeCalendarOverrides(project && project.calendarOverrides);
  },

  toggleCalendarDay: function (project, iso) {
    if (!project || !this.Workdays) return false;
    const key = this.parseDate(iso);
    if (!key) return false;
    project.calendarOverrides = this.normalizeCalendarOverrides(project.calendarOverrides);
    if (project.calendarOverrides[key]) {
      delete project.calendarOverrides[key];
    } else {
      project.calendarOverrides[key] = this.Workdays.officialIsWorkdayIso(key) ? "off" : "work";
    }
    return true;
  },

  clearCalendarMonth: function (project, monthKey) {
    if (!project || !/^\d{4}-\d{2}$/.test(String(monthKey || ""))) return false;
    const prefix = String(monthKey);
    project.calendarOverrides = this.normalizeCalendarOverrides(project.calendarOverrides);
    let changed = false;
    Object.keys(project.calendarOverrides).forEach(function (iso) {
      if (iso.slice(0, 7) === prefix) {
        delete project.calendarOverrides[iso];
        changed = true;
      }
    });
    return changed;
  },

  normalizeAssignees: function (raw) {
    const self = this;
    if (!Array.isArray(raw)) return [];
    const seen = {};
    const out = [];
    raw.forEach(function (row) {
      const personId = String(row && row.personId || "");
      if (!personId || seen[personId]) return;
      seen[personId] = true;
      out.push({
        personId: personId,
        days: self.parseEffort(row && row.days),
        start: self.parseDate(row && row.start)
      });
    });
    return out;
  },

  assigneesOf: function (g) {
    return this.normalizeAssignees(g && g.assignees);
  },

  roleHasAssignees: function (g, effortKey) {
    const countKey = this.EFFORT_TO_COUNT[effortKey];
    if (!countKey) return false;
    const self = this;
    return this.assigneesOf(g).some(function (a) {
      const p = self.personById(a.personId);
      return p && p.role === countKey;
    });
  },

  assigneesForRole: function (g, effortKey) {
    const countKey = this.EFFORT_TO_COUNT[effortKey];
    const self = this;
    return this.assigneesOf(g).filter(function (a) {
      const p = self.personById(a.personId);
      return p && p.role === countKey;
    });
  },

  assigneeEffort: function (g) {
    const sums = { effortProd: 0, effortMid: 0, effortDev: 0, effortTest: 0, effort: 0 };
    const self = this;
    this.assigneesOf(g).forEach(function (a) {
      const p = self.personById(a.personId);
      if (!p) return;
      const key = self.COUNT_TO_EFFORT[p.role];
      if (!key) return;
      sums[key] += a.days || 0;
      sums.effort += a.days || 0;
    });
    return sums;
  },

  roleHasStart: function (g, effortKey) {
    return this.assigneesForRole(g, effortKey).some(function (a) { return !!a.start; });
  },

  syncAssigneeEffort: function (g) {
    if (!g) return;
    g.assignees = this.normalizeAssignees(g.assignees);
    const sums = this.assigneeEffort(g);
    const hit = { effortProd: false, effortMid: false, effortDev: false, effortTest: false };
    const self = this;
    g.assignees.forEach(function (a) {
      const p = self.personById(a.personId);
      if (!p) return;
      const key = self.COUNT_TO_EFFORT[p.role];
      if (key) hit[key] = true;
    });
    this.EFFORT_ROLES.forEach(function (k) {
      if (hit[k]) g[k] = sums[k];
    });
    g.effort = sums.effort;
  },

  defaultAssignees: function (project) {
    return this.defaultPeopleIds(project).map(function (id) {
      return { personId: id, days: 0, start: "" };
    });
  },

  addAssignee: function (g, personId) {
    if (!g) return false;
    const person = this.personById(personId);
    if (!person) return false;
    g.assignees = this.normalizeAssignees(g.assignees);
    if (g.assignees.some(function (a) { return a.personId === person.id; })) return false;
    const effortKey = this.COUNT_TO_EFFORT[person.role];
    let days = 0;
    let start = "";
    if (effortKey && !this.roleHasAssignees(g, effortKey)) {
      days = this.normalizeEffort(g)[effortKey] || 0;
      if (effortKey === "effortDev") start = this.parseDate(g && g.devStart);
      if (effortKey === "effortTest") start = this.parseDate(g && g.testStart);
    }
    g.assignees.push({ personId: person.id, days: days, start: start });
    this.syncAssigneeEffort(g);
    this.applySchedule(g);
    return true;
  },

  removeAssignee: function (g, personId) {
    if (!g) return false;
    const key = String(personId || "");
    const prev = this.normalizeAssignees(g.assignees);
    const next = prev.filter(function (a) { return a.personId !== key; });
    if (next.length === prev.length) return false;
    g.assignees = next;
    this.syncAssigneeEffort(g);
    this.applySchedule(g);
    return true;
  },

  setAssigneeDays: function (g, personId, days) {
    if (!g) return false;
    const key = String(personId || "");
    g.assignees = this.normalizeAssignees(g.assignees);
    const row = g.assignees.find(function (a) { return a.personId === key; });
    if (!row) return false;
    row.days = this.parseEffort(days);
    this.syncAssigneeEffort(g);
    this.applySchedule(g);
    return true;
  },

  setAssigneeStart: function (g, personId, iso) {
    if (!g) return false;
    const key = String(personId || "");
    g.assignees = this.normalizeAssignees(g.assignees);
    const row = g.assignees.find(function (a) { return a.personId === key; });
    if (!row) return false;
    row.start = this.parseDate(iso);
    this.applySchedule(g);
    return true;
  },

  personSegments: function (g, project) {
    const W = this.Workdays;
    const self = this;
    const host = project || this.current();
    const ov = this.calendarOverrides(host);
    const inProject = {};
    this.projectPeopleIds(host).forEach(function (id) { inProject[id] = true; });
    return this.assigneesOf(g).map(function (a) {
      const person = self.personById(a.personId);
      const role = person ? person.role : "";
      const effortKey = role ? self.COUNT_TO_EFFORT[role] : "";
      const start = a.start || "";
      const days = a.days || 0;
      const end = start && days && W ? W.addWorkdays(start, days, ov) : "";
      return {
        personId: a.personId,
        name: person ? person.name : "已删除",
        role: role,
        roleKey: effortKey,
        days: days,
        start: start,
        end: end,
        away: !inProject[a.personId],
        missing: !person
      };
    });
  },

  EFFORT_ROLES: ["effortProd", "effortMid", "effortDev", "effortTest"],
  EFFORT_ROLE_LABEL: {
    effortProd: { label: "产品", short: "产" },
    effortMid: { label: "中间件", short: "中" },
    effortDev: { label: "开发", short: "开" },
    effortTest: { label: "测试", short: "测" }
  },
  EFFORT_PARALLEL_DEFAULT: [["effortProd"], ["effortMid"], ["effortDev"], ["effortTest"]],

  parseEffortParallel: function (v) {
    if (!Array.isArray(v) || !v.length) return null;
    const allow = {};
    this.EFFORT_ROLES.forEach(function (k) { allow[k] = true; });
    const seen = {};
    const out = [];
    v.forEach(function (stage) {
      if (!Array.isArray(stage)) return;
      const row = [];
      stage.forEach(function (k) {
        if (!allow[k] || seen[k]) return;
        seen[k] = true;
        row.push(k);
      });
      if (row.length) out.push(row);
    });
    if (this.EFFORT_ROLES.some(function (k) { return !seen[k]; })) return null;
    return out;
  },

  cloneEffortParallel: function (v) {
    return (v || []).map(function (row) { return row.slice(); });
  },

  sameEffortParallel: function (a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  },

  effortParallelOf: function () {
    return this.cloneEffortParallel(this.EFFORT_PARALLEL_DEFAULT);
  },

  effortParallelLabel: function (stages, short) {
    const self = this;
    return (stages || []).map(function (row) {
      return row.map(function (k) {
        const meta = self.EFFORT_ROLE_LABEL[k];
        return meta ? (short ? meta.short : meta.label) : k;
      }).join(short ? "" : "、");
    }).join(short ? " | " : " → ");
  },

  effortSpan: function (g, project) {
    const e = this.normalizeEffort(g);
    return this.effortParallelOf(g, project).reduce(function (sum, row) {
      return sum + row.reduce(function (m, k) { return Math.max(m, e[k] || 0); }, 0);
    }, 0);
  },

  cloneMonthParallel: function (v) {
    const out = {};
    if (!v || typeof v !== "object") return out;
    Object.keys(v).forEach(function (month) {
      if (!Array.isArray(v[month])) return;
      out[month] = v[month].map(function (row) {
        return Array.isArray(row) ? row.map(String) : [];
      }).filter(function (row) { return row.length; });
    });
    return out;
  },

  normalizeMonthParallel: function (raw, goals, project) {
    const self = this;
    const occupy = {};
    (goals || []).forEach(function (g) {
      if (!g || !g.id) return;
      if (g.month) occupy[String(g.id) + "\t" + g.month] = true;
      self.occupiedMonths(g, project).forEach(function (month) {
        occupy[String(g.id) + "\t" + month] = true;
      });
    });
    const src = this.cloneMonthParallel(raw);
    const out = {};
    Object.keys(src).forEach(function (month) {
      if (!/^\d{4}-\d{2}$/.test(month)) return;
      const seen = {};
      const rows = [];
      src[month].forEach(function (row) {
        const next = [];
        row.forEach(function (id) {
          if (seen[id] || !occupy[id + "\t" + month]) return;
          seen[id] = true;
          next.push(id);
        });
        if (next.length) rows.push(next);
      });
      if (rows.some(function (row) { return row.length > 1; })) out[month] = rows;
    });
    return out;
  },

  monthParallelOf: function (project, month, items) {
    return (items || []).map(function (g) { return [g.id]; });
  },

  monthSpan: function (project, month, items) {
    const list = items || [];
    const byId = {};
    list.forEach(function (g) { byId[g.id] = g; });
    const self = this;
    return this.monthParallelOf(project, month, list).reduce(function (sum, row) {
      let m = 0;
      row.forEach(function (id) {
        const g = byId[id];
        if (g) m = Math.max(m, self.occupancyInMonth(g, month, project));
      });
      return sum + m;
    }, 0);
  },

  undatedAssigneeDays: function (g, project) {
    const out = { effortProd: 0, effortMid: 0, effortDev: 0, effortTest: 0, effort: 0 };
    this.personSegments(g, project).forEach(function (s) {
      if (s.start || !(s.days > 0)) return;
      if (s.roleKey) out[s.roleKey] += s.days;
      out.effort += s.days;
    });
    return out;
  },

  roleOccupiedDays: function (g, project) {
    const W = this.Workdays;
    if (!W) return [];
    const ov = this.calendarOverrides(project);
    const days = {};
    const segs = this.personSegments(g, project);
    segs.forEach(function (s) {
      if (!s.start || !s.end) return;
      W.eachWorkday(s.start, s.end, function (iso) { days[iso] = true; }, ov);
    });
    return Object.keys(days).sort();
  },

  rawOccupancyByMonth: function (g, project) {
    const out = {};
    if (!g || g.side) return out;
    const days = this.roleOccupiedDays(g, project);
    days.forEach(function (iso) {
      const m = iso.slice(0, 7);
      out[m] = (out[m] || 0) + 1;
    });
    if (g.month) {
      const extra = this.undatedAssigneeDays(g, project).effort;
      if (extra) out[g.month] = (out[g.month] || 0) + extra;
    }
    return out;
  },

  occupancyInMonth: function (g, month, project) {
    if (!g || g.side || !g.month || !month) return 0;
    return this.rawOccupancyByMonth(g, project)[month] || 0;
  },

  occupiedMonths: function (g, project) {
    if (!g || g.side || !g.month) return [];
    return Object.keys(this.rawOccupancyByMonth(g, project)).sort();
  },

  effortInMonth: function (g, month, project) {
    const empty = { effortProd: 0, effortMid: 0, effortDev: 0, effortTest: 0, effort: 0 };
    if (!g || g.side || !g.month || !month) return empty;
    const W = this.Workdays;
    if (!W) return empty;
    const ov = this.calendarOverrides(project);
    const out = { effortProd: 0, effortMid: 0, effortDev: 0, effortTest: 0, effort: 0 };
    const staffedDays = { effortProd: {}, effortMid: {}, effortDev: {}, effortTest: {} };
    this.personSegments(g, project).forEach(function (s) {
      if (!s.roleKey || !s.start || !s.end) return;
      W.eachWorkday(s.start, s.end, function (iso) {
        if (iso.slice(0, 7) === month) staffedDays[s.roleKey][iso] = true;
      }, ov);
    });
    this.EFFORT_ROLES.forEach(function (k) {
      const n = staffedDays[k] ? Object.keys(staffedDays[k]).length : 0;
      if (!n) return;
      out[k] = n;
      out.effort += n;
    });
    if (g.month === month) {
      const extra = this.undatedAssigneeDays(g, project);
      this.EFFORT_ROLES.forEach(function (k) {
        if (!extra[k]) return;
        out[k] += extra[k];
        out.effort += extra[k];
      });
    }
    return out;
  },

  occupancyTip: function (g, project) {
    if (!g || g.side) return "";
    const map = this.rawOccupancyByMonth(g, project);
    const keys = Object.keys(map).sort();
    if (keys.length < 2) return "";
    const years = {};
    keys.forEach(function (k) { years[k.slice(0, 4)] = true; });
    const multi = Object.keys(years).length > 1;
    return keys.map(function (k) {
      const label = multi
        ? k.slice(0, 4) + "年" + parseInt(k.slice(5), 10) + "月"
        : parseInt(k.slice(5), 10) + "月";
      return label + " " + map[k] + "天";
    }).join(" · ");
  },

  normalizeEffort: function (g) {
    const hasSplit = !!(g && ("effortProd" in g || "effortMid" in g || "effortDev" in g || "effortTest" in g));
    const prod = this.parseEffort(g && g.effortProd);
    const mid = this.parseEffort(g && g.effortMid);
    const dev = this.parseEffort(g && g.effortDev);
    const test = this.parseEffort(g && g.effortTest);
    if (hasSplit) {
      return { effortProd: prod, effortMid: mid, effortDev: dev, effortTest: test, effort: prod + mid + dev + test };
    }
    const legacy = this.parseEffort(g && g.effort);
    if (legacy) {
      return { effortProd: 0, effortMid: 0, effortDev: legacy, effortTest: 0, effort: legacy };
    }
    return { effortProd: 0, effortMid: 0, effortDev: 0, effortTest: 0, effort: 0 };
  },

  effortTip: function (g) {
    const bits = [];
    this.personSegments(g).forEach(function (s) {
      if (!(s.days > 0) && !s.start) return;
      bits.push(s.name + (s.days ? " " + s.days + "天" : " 未排日"));
    });
    const split = this.occupancyTip(g);
    if (split) bits.push(split);
    return bits.join(" · ");
  },

  assigneeExportText: function (g, project) {
    return this.personSegments(g, project).map(function (s) {
      const bits = [s.name];
      if (s.days) bits.push(s.days + "天");
      if (s.start) bits.push(s.start);
      return bits.join(" ");
    }).join("；");
  },

  applyEffort: function (g, key, raw) {
    if (this.roleHasAssignees(g, key)) {
      this.syncAssigneeEffort(g);
      this.applySchedule(g);
      return this.normalizeEffort(g);
    }
    g[key] = this.parseEffort(raw);
    const n = this.normalizeEffort(g);
    g.effortProd = n.effortProd;
    g.effortMid = n.effortMid;
    g.effortDev = n.effortDev;
    g.effortTest = n.effortTest;
    g.effort = n.effort;
    this.applySchedule(g);
    return n;
  },

  scheduleOf: function (g, project) {
    const empty = {
      roleStart: {},
      roleEnd: {},
      cardStart: "",
      cardEnd: "",
      derivedTestStart: "",
      testStart: "",
      predDevEnd: "",
      predMidEnd: "",
      predTestEnd: "",
      personBars: []
    };
    const segs = this.personSegments(g, project);
    const roleStart = {};
    const roleEnd = {};
    const personBars = [];
    segs.forEach(function (s) {
      if (s.days > 0) personBars.push(s);
      if (!s.roleKey || !s.start || !s.end) return;
      if (!roleStart[s.roleKey] || s.start < roleStart[s.roleKey]) roleStart[s.roleKey] = s.start;
      if (!roleEnd[s.roleKey] || s.end > roleEnd[s.roleKey]) roleEnd[s.roleKey] = s.end;
    });
    let cardStart = "";
    let cardEnd = "";
    Object.keys(roleStart).forEach(function (k) {
      if (!cardStart || roleStart[k] < cardStart) cardStart = roleStart[k];
    });
    Object.keys(roleEnd).forEach(function (k) {
      if (!cardEnd || roleEnd[k] > cardEnd) cardEnd = roleEnd[k];
    });
    const testStart = roleStart.effortTest || "";
    return {
      roleStart: roleStart,
      roleEnd: roleEnd,
      cardStart: cardStart,
      cardEnd: cardEnd,
      derivedTestStart: testStart,
      testStart: testStart,
      predDevEnd: roleEnd.effortDev || "",
      predMidEnd: roleEnd.effortMid || "",
      predTestEnd: roleEnd.effortTest || "",
      personBars: personBars
    };
  },

  applySchedule: function (g, project) {
    if (!g) return null;
    return this.scheduleOf(g, project || this.current());
  },

  commitTestStart: function (g, iso, project) {
    if (!g) return null;
    const next = this.parseDate(iso);
    const derived = this.scheduleOf(g, project || this.current()).derivedTestStart || "";
    if (!next || next === derived) {
      g.testStartLocked = false;
      g.testStart = derived;
    } else {
      g.testStartLocked = true;
      g.testStart = next;
    }
    return this.scheduleOf(g, project || this.current());
  },

  normalizeGoal: function (g, i) {
    const effort = this.normalizeEffort(g);
    const goal = {
      id: g && g.id ? String(g.id) : this.uid(),
      text: g && g.text ? String(g.text) : "",
      month: g && g.month ? String(g.month) : null,
      done: !!(g && g.done),
      color: g && g.color ? String(g.color) : "",
      links: this.normalizeLinks(g),
      linkGroupIds: Array.isArray(g && g.linkGroupIds) ? g.linkGroupIds.map(String) : [],
      cardUrls: this.normalizeCardUrls({ links: this.normalizeLinks(g) }),
      note: this.parseNote(g && g.note),
      effort: effort.effort,
      effortProd: effort.effortProd,
      effortMid: effort.effortMid,
      effortDev: effort.effortDev,
      effortTest: effort.effortTest,
      effortParallel: this.parseEffortParallel(g && g.effortParallel),
      assignees: this.normalizeAssignees(g && g.assignees),
      devStart: this.parseDate(g && g.devStart),
      testStart: this.parseDate(g && g.testStart),
      testStartLocked: !!(g && g.testStartLocked),
      side: !!(g && g.side),
      nextAction: this.parseLine(g && g.nextAction, 80),
      waitingOn: this.parseLine(g && g.waitingOn, 40),
      followUpDate: this.parseDate(g && g.followUpDate),
      followDaily: !this.parseDate(g && g.followUpDate) && !!(g && g.followDaily),
      category: this.parseCategory(g && g.category),
      versionId: g && g.versionId ? String(g.versionId) : "",
      order: typeof (g && g.order) === "number" ? g.order : i
    };
    this.syncAssigneeEffort(goal);
    return goal;
  },

  normalizeProject: function (p) {
    const self = this;
    const goals = Array.isArray(p && p.goals) ? p.goals.map(this.normalizeGoal.bind(this)) : [];
    const project = {
      id: p && p.id ? String(p.id) : this.uid(),
      name: p && p.name ? String(p.name).trim() || "未命名项目" : "未命名项目",
      createdAt: p && p.createdAt ? p.createdAt : Date.now(),
      lastOpenedAt: p && p.lastOpenedAt ? p.lastOpenedAt : (p && p.createdAt ? p.createdAt : Date.now()),
      holdOpen: !!(p && p.holdOpen),
      color: this.validColor(p && p.color),
      note: p && p.note ? String(p.note).replace(/\s+/g, " ").trim() : "",
      personal: !!(p && p.personal),
      archived: !!(p && p.archived),
      effortParallel: this.parseEffortParallel(p && p.effortParallel)
        || this.cloneEffortParallel(this.EFFORT_PARALLEL_DEFAULT),
      roleColors: this.normalizeRoleColors(p && p.roleColors),
      roleCounts: this.normalizeRoleCounts(p && p.roleCounts),
      calendarOverrides: this.normalizeCalendarOverrides(p && p.calendarOverrides),
      peopleIds: [],
      defaultPeopleIds: [],
      monthParallel: {},
      planThrough: /^\d{4}-\d{2}$/.test(String(p && p.planThrough || "")) ? p.planThrough : "",
      categories: [],
      versions: [],
      linkGroups: [],
      goals: goals
    };
    const allow = {};
    this.people().forEach(function (person) { allow[person.id] = true; });
    project.peopleIds = this.normalizeIdList(p && p.peopleIds, allow);
    project.defaultPeopleIds = this.normalizeIdList(p && p.defaultPeopleIds, null).filter(function (id) {
      return project.peopleIds.indexOf(id) >= 0;
    });
    this.syncProjectRoleCounts(project);
    project.monthParallel = this.normalizeMonthParallel(p && p.monthParallel, goals, project);
    project.categories = project.personal ? this.normalizeCategories(p && p.categories, goals) : [];
    project.versions = project.personal ? [] : this.normalizeVersions(p && p.versions);
    project.linkGroups = project.personal ? [] : this.normalizeLinkGroups(p && p.linkGroups);
    goals.forEach(function (g) {
      self.reconcileGoalLinks(g, project);
      self.applySchedule(g, project);
    });
    this.reconcileProjectVersions(project);
    return project;
  },

  seedGoals: function () {
    return this.SEED.map(function (row, i) {
      return {
        id: GB.uid(),
        text: row[0],
        month: row[1],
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
        devStart: "",
        testStart: "",
        testStartLocked: false,
        side: /专利/.test(row[0]),
        versionId: "",
        order: i
      };
    });
  },

  load: function () {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.projects)) {
          this.state.people = this.normalizePeople(parsed.people);
          this.state = {
            version: 2,
            lastProjectId: parsed.lastProjectId || null,
            showArchived: parsed.showArchived === true,
            layout: this.parseLayout(parsed.layout),
            personalLayout: this.parsePersonalLayout(parsed.personalLayout),
            tableHidden: this.parseTableHidden(parsed.tableHidden),
            ganttZoom: this.parseGanttZoom(parsed.ganttZoom),
            people: this.state.people,
            projects: parsed.projects.map(this.normalizeProject.bind(this)),
            seeds: this.parseSeeds(parsed.seeds)
          };
          this.ensurePersonalInbox();
          this.ensureProtonPlan();
          this.releaseBorrowedPersonalCategories();
          return;
        }
      }
    } catch (e) {}

    try {
      const raw = localStorage.getItem(this.OLD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const goals = Array.isArray(parsed.goals)
          ? parsed.goals.map(this.normalizeGoal.bind(this))
          : this.seedGoals();
        const id = this.uid();
        this.state = {
          version: 2,
          lastProjectId: id,
          showArchived: false,
          layout: "board",
          personalLayout: "category",
          tableHidden: [],
          ganttZoom: 1,
          people: [],
          projects: [this.normalizeProject({
            id: id,
            name: "后装",
            createdAt: Date.now(),
            lastOpenedAt: Date.now(),
            holdOpen: parsed.holdOpen === true,
            color: "",
            note: "",
            archived: false,
            goals: goals
          })],
          seeds: {}
        };
        this.save();
        this.ensurePersonalInbox();
        this.ensureProtonPlan();
        this.releaseBorrowedPersonalCategories();
        return;
      }
    } catch (e) {}

    this.state = { version: 2, lastProjectId: null, showArchived: false, layout: "board", personalLayout: "category", tableHidden: [], ganttZoom: 1, people: [], projects: [], seeds: {} };
    this.ensurePersonalInbox();
    this.ensureProtonPlan();
    this.releaseBorrowedPersonalCategories();
  },

  personalSeedLegacyRows: function () {
    return [
      { category: "后装", text: "后装根据新华要求输出表格", month: "2026-12", note: "数据已拿到，等下周秀斌做计划。", oldNote: "后装。数据已拿到，等下周秀斌做计划。", waitingOn: "秀斌", followUpDate: "2026-12-07" },
      { category: "后装", text: "剂量缩放问题处理", month: "2026-11", note: "", oldNote: "后装" },
      { category: "后装", text: "逆向优化斜针优化", month: "2026-11", note: "算法里加了不平行的筛选，可能算法筛出来就觉得平行最好，可以把尾部最小距离调大看看。", oldNote: "后装。算法里加了不平行的筛选，可能算法筛出来就觉得平行最好，可以把尾部最小距离调大看看。" },
      { category: "后装", text: "非金属施源器需求文档", month: "2026-11", note: "", oldNote: "后装" },
      { category: "后装", text: "支持 B-X 型定位器，建卡、需求文档", month: "2026-11", note: "", oldNote: "后装" },
      { category: "质子", text: "动态 Arc 调研", month: "2026-11", note: "", oldNote: "质子" },
      { category: "电子束", text: "等广州束源的机器参数和计划参数文件", month: "2026-11", note: "", oldNote: "电子束", waitingOn: "广州束源" },
      { category: "电子束", text: "12月底前出好需求文档", month: "2026-12", note: "", oldNote: "电子束", followUpDate: "2026-12-31" },
      { category: "其他", text: "文件流转中开发文档和测试文档都有哪些，都需要哪些输入项作为输入", month: "2026-11", note: "", oldNote: "其他" },
      { category: "其他", text: "关于数据加密和存储的合规性需求，mozi和check已经规划到版本里面。决策结论要求是每个产品都统一要在明年q1落实一样的要求。各位产品负责人都把相关需求规划到各自产品线。", month: "2026-12", note: "", oldNote: "其他", followUpDate: "2027-03-31" }
    ];
  },

  personalSeedRows: function () {
    return [
      { category: "后装", text: "整理本周评审要带的问题", month: "2026-12", note: "先把接口和验收口径列出来。", waitingOn: "产品", followUpDate: "2026-12-22" },
      { category: "后装", text: "核对样机到货清单", month: "2026-12", note: "" },
      { category: "后装", text: "补一版操作说明", month: "2026-11", note: "先写安装和开机检查，细节下周再补。" },
      { category: "后装", text: "确认培训材料目录", month: "2026-12", note: "" },
      { category: "质子", text: "预约下周联调时间", month: "2026-12", note: "", waitingOn: "现场" },
      { category: "电子束", text: "等供应商回传参数表", month: "2026-12", note: "", waitingOn: "供应商", followUpDate: "2026-12-24" },
      { category: "电子束", text: "核对演示环境账号", month: "2026-12", note: "" },
      { category: "其他", text: "更新值班安排", month: "2026-12", note: "" },
      { category: "其他", text: "把会议纪要发到群里", month: "2026-12", note: "", followUpDate: "2026-12-21" }
    ];
  },

  ensurePersonalInbox: function () {
    const id = "personal-inbox";
    const projects = this.state.projects || [];
    const rows = this.personalSeedRows();
    let project = projects.find(function (p) { return p.id === id; })
      || projects.find(function (p) { return p.name === "个人安排"; });
    if (!project) {
      const goals = rows.map(function (row, i) {
        return {
          id: id + "-" + (i + 1),
          text: row.text,
          month: row.month,
          done: false,
          note: row.note || "",
          waitingOn: row.waitingOn || "",
          followUpDate: row.followUpDate || "",
          followDaily: false,
          nextAction: "",
          category: row.category,
          order: i
        };
      });
      const now = Date.now();
      this.state.projects.push(this.normalizeProject({
        id: id,
        name: "个人安排",
        personal: true,
        color: "",
        note: "从提醒事项迁入。",
        createdAt: now,
        lastOpenedAt: now,
        categories: this.PERSONAL_CATEGORIES.slice(),
        goals: goals
      }));
      this.save();
      return;
    }
    const byId = {};
    this.personalSeedLegacyRows().forEach(function (row, i) { byId[id + "-" + (i + 1)] = row; });
    let changed = false;
    if (!project.personal) {
      project.personal = true;
      changed = true;
    }
    if (!this.state.seeds.personalNeutral) {
      this.state.seeds.personalNeutral = true;
      if (project.color === "lilac") {
        project.color = "";
        changed = true;
      }
    }
    if (project.note === "从提醒事项迁入。只记一笔的不填下一步。") {
      project.note = "从提醒事项迁入。";
      changed = true;
    }
    (project.goals || []).forEach(function (g) {
      const row = byId[g.id];
      if (!row || g.text !== row.text) return;
      if (!g.category) {
        g.category = row.category;
        changed = true;
      }
      if (row.oldNote && g.note === row.oldNote) {
        g.note = row.note || "";
        changed = true;
      }
    });
    if (changed) this.save();
  },

  isPersonalInbox: function (p) {
    return !!(p && (p.id === "personal-inbox" || p.name === "个人安排"));
  },

  samePersonalDefaults: function (names) {
    const defaults = this.PERSONAL_CATEGORIES;
    if (!Array.isArray(names) || names.length !== defaults.length) return false;
    for (let i = 0; i < defaults.length; i++) {
      if (names[i] !== defaults[i]) return false;
    }
    return true;
  },

  releaseBorrowedPersonalCategories: function () {
    if (!this.state.seeds) this.state.seeds = {};
    if (this.state.seeds.personalCategoriesScoped) return;
    const defaults = {};
    const self = this;
    this.PERSONAL_CATEGORIES.forEach(function (name) { defaults[name] = true; });
    (this.state.projects || []).forEach(function (p) {
      if (!p || !p.personal || self.isPersonalInbox(p)) return;
      const names = p.categories || [];
      if (self.samePersonalDefaults(names)) {
        p.categories = [];
        (p.goals || []).forEach(function (g) {
          if (g && defaults[g.category]) g.category = "";
        });
        return;
      }
      const used = {};
      (p.goals || []).forEach(function (g) {
        if (g && g.category) used[g.category] = true;
      });
      p.categories = names.filter(function (name) { return !defaults[name] || used[name]; });
    });
    this.state.seeds.personalCategoriesScoped = true;
    this.save();
  },

  protonGoalRows: function () {
    return [
      ["样机联调准备", "2026-12"],
      ["剂量验证清单", "2026-12"],
      ["接口字段核对", "2027-01"],
      ["测试环境检查", "2027-01"],
      ["阶段评审材料", "2027-02"],
      ["问题回归", "2027-02"],
      ["发布说明草稿", "2027-03"]
    ];
  },

  ensureProtonPlan: function () {
    if (!this.state.seeds) this.state.seeds = {};
    if (this.state.seeds.proton) return;
    const exists = (this.state.projects || []).some(function (p) {
      return p.id === "proton-plan" || p.name === "质子";
    });
    this.state.seeds.proton = true;
    if (!exists) {
      const id = "proton-plan";
      const goals = this.protonGoalRows().map(function (row, i) {
        return {
          id: id + "-" + (i + 1),
          text: row[0],
          month: row[1],
          done: false,
          order: i
        };
      });
      const now = Date.now();
      this.state.projects.push(this.normalizeProject({
        id: id,
        name: "质子",
        color: "sky",
        planThrough: "2027-03",
        createdAt: now,
        lastOpenedAt: now,
        peopleIds: this.allPeopleIds(),
        goals: goals
      }));
    }
    this.save();
  },

  save: function () {
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.state));
  },

  validColor: function (id) {
    const key = id || "";
    return this.COLORS.some(function (c) { return c.id === key; }) ? key : "";
  },

  normalizeRoleColors: function (v) {
    const self = this;
    const out = {};
    this.ROLE_COLOR_KEYS.forEach(function (row) {
      out[row.key] = self.ROLE_COLOR_DEFAULT[row.key] || "";
    });
    if (v && typeof v === "object") {
      this.ROLE_COLOR_KEYS.forEach(function (row) {
        if (Object.prototype.hasOwnProperty.call(v, row.key)) {
          out[row.key] = self.validColor(v[row.key]);
        }
      });
    }
    return out;
  },

  roleColor: function (project, key) {
    return this.normalizeRoleColors(project && project.roleColors)[key] || "";
  },

  parseRoleCount: function (v) {
    const n = parseInt(String(v == null ? "" : v).trim(), 10);
    if (!n || n < 1) return 1;
    return n > 20 ? 20 : n;
  },

  normalizeRoleCounts: function (v) {
    const self = this;
    const out = {};
    this.ROLE_COUNT_KEYS.forEach(function (row) {
      out[row.key] = self.ROLE_COUNT_DEFAULT[row.key] || 1;
    });
    if (v && typeof v === "object") {
      this.ROLE_COUNT_KEYS.forEach(function (row) {
        if (Object.prototype.hasOwnProperty.call(v, row.key)) {
          out[row.key] = self.parseRoleCount(v[row.key]);
        }
      });
    }
    return out;
  },

  scaleRoleDays: function (days, baseCount, peopleCount) {
    if (!(days > 0)) return 0;
    const base = Math.max(1, baseCount || 1);
    const people = Math.max(1, peopleCount || 1);
    if (people === base) return days;
    return Math.max(1, Math.ceil(days * base / people));
  },

  cardStaffedFold: function (g, month, project, people) {
    if (!g || g.side) return 0;
    const occ = this.occupancyInMonth(g, month, project);
    if (!occ) return 0;
    const e = this.effortInMonth(g, month, project);
    const base = this.normalizeRoleCounts(project && project.roleCounts);
    const use = people || base;
    const self = this;
    let sumRaw = 0;
    let sumScaled = 0;
    let maxScaled = 0;
    this.EFFORT_ROLES.forEach(function (k) {
      const raw = e[k] || 0;
      const key = self.EFFORT_TO_COUNT[k];
      const scaled = self.scaleRoleDays(raw, base[key], use[key]);
      sumRaw += raw;
      sumScaled += scaled;
      if (scaled > maxScaled) maxScaled = scaled;
    });
    const overlap = Math.max(0, sumRaw - occ);
    return Math.max(maxScaled, sumScaled - overlap);
  },

  monthStaffedFold: function (project, month, items, people) {
    const self = this;
    return (items || []).reduce(function (sum, g) {
      return sum + self.cardStaffedFold(g, month, project, people);
    }, 0);
  },

  criticalHireRole: function (project, month, items, people) {
    const list = items || [];
    const base = this.normalizeRoleCounts(project && project.roleCounts);
    const use = people || base;
    const self = this;
    const cur = this.monthStaffedFold(project, month, list, use);
    const best = { key: "", drop: 0, order: 99 };
    this.ROLE_COUNT_KEYS.forEach(function (row) {
      const next = {
        prod: use.prod,
        mid: use.mid,
        dev: use.dev,
        test: use.test
      };
      next[row.key] += 1;
      const drop = cur - self.monthStaffedFold(project, month, list, next);
      const order = self.ROLE_COUNT_HIRE_ORDER.indexOf(row.key);
      if (drop > best.drop || (drop > 0 && drop === best.drop && order >= 0 && order < best.order)) {
        best.key = row.key;
        best.drop = drop;
        best.order = order < 0 ? 99 : order;
      }
    });
    return best.drop > 0 ? best.key : "";
  },

  staffHirePlan: function (project, month, items, loadDays, workdays) {
    const empty = { ok: false, extra: null, text: "" };
    if (!(loadDays > workdays) || !(workdays > 0)) return empty;
    const list = items || [];
    const base = this.normalizeRoleCounts(project && project.roleCounts);
    const self = this;
    const extra = { prod: 0, mid: 0, dev: 0, test: 0 };
    const people = {
      prod: base.prod,
      mid: base.mid,
      dev: base.dev,
      test: base.test
    };
    function fold() {
      return self.monthStaffedFold(project, month, list, people);
    }
    if (!(fold() > workdays)) return empty;
    let guard = 0;
    while (fold() > workdays && guard < 200) {
      guard += 1;
      const pick = self.criticalHireRole(project, month, list, people);
      if (!pick) break;
      people[pick] += 1;
      extra[pick] += 1;
    }
    if (fold() > workdays) {
      return { ok: false, extra: extra, text: "加人解决不了，要拆月或改各人排期" };
    }
    const bits = [];
    this.ROLE_COUNT_KEYS.forEach(function (row) {
      if (extra[row.key] > 0) bits.push(extra[row.key] + " 个" + row.label);
    });
    if (!bits.length) return empty;
    return { ok: true, extra: extra, text: "若加人：再来 " + bits.join("、") };
  },

  current: function () {
    const id = this.currentId;
    return this.state.projects.find(function (p) { return p.id === id; }) || null;
  },

  find: function (id) {
    return this.state.projects.find(function (p) { return p.id === id; }) || null;
  },

  touch: function (id) {
    const p = this.find(id);
    if (!p) return;
    p.lastOpenedAt = Date.now();
    this.state.lastProjectId = id;
    this.save();
  },

  sortedProjects: function () {
    return this.state.projects.slice().sort(function (a, b) {
      const group = (a.personal ? 0 : 1) - (b.personal ? 0 : 1);
      if (group) return group;
      const name = String(a.name || "").localeCompare(String(b.name || ""), "zh-CN");
      if (name) return name;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  },

  uniqueName: function (base) {
    const names = {};
    this.state.projects.forEach(function (p) { names[p.name] = true; });
    if (!names[base]) return base;
    let i = 2;
    while (names[base + " " + i]) i++;
    return base + " " + i;
  },

  createProject: function (name, personal) {
    const title = String(name || "").replace(/\s+/g, " ").trim() || this.uniqueName("新项目");
    const now = Date.now();
    const project = this.normalizeProject({
      id: this.uid(),
      name: title,
      createdAt: now,
      lastOpenedAt: now,
      holdOpen: false,
      color: "",
      note: "",
      personal: !!personal,
      archived: false,
      effortParallel: this.EFFORT_PARALLEL_DEFAULT,
      peopleIds: this.allPeopleIds(),
      defaultPeopleIds: [],
      goals: []
    });
    this.state.projects.push(project);
    this.state.lastProjectId = project.id;
    this.save();
    return project;
  },

  setProjectColor: function (id, color) {
    const p = this.find(id);
    if (!p) return false;
    p.color = this.validColor(color);
    this.save();
    return true;
  },

  setProjectPersonal: function (id, personal) {
    const p = this.find(id);
    if (!p) return false;
    p.personal = !!personal;
    this.save();
    return true;
  },

  setProjectNote: function (id, note) {
    const p = this.find(id);
    if (!p) return false;
    p.note = String(note || "").replace(/\s+/g, " ").trim();
    this.save();
    return true;
  },

  archiveProject: function (id, archived) {
    const p = this.find(id);
    if (!p) return false;
    p.archived = !!archived;
    this.save();
    return true;
  },

  activeProjects: function () {
    return this.sortedProjects().filter(function (p) { return !p.archived; });
  },

  opsBoard: function () {
    const self = this;
    const today = this.isoToday();
    const weekEnd = this.weekEndIso(today);
    const buckets = { follow: [], week: [], waiting: [], push: [] };
    this.activeProjects().forEach(function (p) {
      if (!p.personal) return;
      (p.goals || []).forEach(function (g) {
        if (!g || g.done || !g.text) return;
        const follow = g.followUpDate || "";
        const waiting = g.waitingOn || "";
        const next = g.nextAction || "";
        const end = g.side ? "" : ((self.scheduleOf(g, p).cardEnd) || "");
        let bucket = "";
        if (follow && follow <= today) bucket = "follow";
        else if ((follow && follow <= weekEnd) || (end && end <= weekEnd)) bucket = "week";
        else if (waiting) bucket = "waiting";
        else if (next) bucket = "push";
        if (!bucket) return;
        buckets[bucket].push({
          projectId: p.id,
          projectName: p.name,
          projectColor: p.color || "",
          goalId: g.id,
          category: g.category || "",
          text: g.text,
          nextAction: next,
          waitingOn: waiting,
          followUpDate: follow,
          cardEnd: end,
          lateFollow: !!(follow && follow < today),
          lateEnd: !!(end && end < today)
        });
      });
    });
    function byWhen(a, b) {
      const da = a.followUpDate || a.cardEnd || "9999-99-99";
      const db = b.followUpDate || b.cardEnd || "9999-99-99";
      if (da !== db) return da < db ? -1 : 1;
      return a.text < b.text ? -1 : 1;
    }
    buckets.follow.sort(byWhen);
    buckets.week.sort(byWhen);
    buckets.waiting.sort(byWhen);
    buckets.push.sort(function (a, b) {
      if (a.projectName !== b.projectName) return a.projectName < b.projectName ? -1 : 1;
      return a.text < b.text ? -1 : 1;
    });
    return { today: today, weekEnd: weekEnd, buckets: buckets };
  },

  archivedProjects: function () {
    return this.sortedProjects().filter(function (p) { return p.archived; });
  },

  replaceFromBackup: function (data) {
    this.state.people = this.normalizePeople(data && data.people);
    const projects = (data.projects || []).map(this.normalizeProject.bind(this));
    if (!projects.length) return false;
    this.state = {
      version: 2,
      lastProjectId: data.lastProjectId && projects.some(function (p) { return p.id === data.lastProjectId; })
        ? data.lastProjectId
        : (projects[0] ? projects[0].id : null),
      showArchived: data.showArchived === true,
      layout: this.parseLayout(data.layout),
      personalLayout: this.parsePersonalLayout(data.personalLayout),
      tableHidden: this.parseTableHidden(data.tableHidden),
      ganttZoom: this.parseGanttZoom(data.ganttZoom),
      people: this.state.people,
      projects: projects,
      seeds: this.parseSeeds(data.seeds)
    };
    this.currentId = null;
    this.save();
    this.ensurePersonalInbox();
    this.ensureProtonPlan();
    this.releaseBorrowedPersonalCategories();
    return true;
  },

  exportBackup: function () {
    return {
      kind: "goal-board-backup",
      version: 2,
      exportedAt: new Date().toISOString(),
      lastProjectId: this.state.lastProjectId,
      showArchived: this.state.showArchived === true,
      layout: this.parseLayout(this.state.layout),
      personalLayout: this.parsePersonalLayout(this.state.personalLayout),
      tableHidden: this.parseTableHidden(this.state.tableHidden),
      ganttZoom: this.parseGanttZoom(this.state.ganttZoom),
      people: this.people(),
      projects: this.state.projects,
      seeds: this.parseSeeds(this.state.seeds)
    };
  },

  parseBackup: function (text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.projects) || !data.projects.length) {
      throw new Error("empty");
    }
    if (data.kind && data.kind !== "goal-board-backup") {
      throw new Error("kind");
    }
    return data;
  },

  renameProject: function (id, name) {
    const p = this.find(id);
    if (!p) return false;
    const title = String(name || "").replace(/\s+/g, " ").trim();
    if (!title) return false;
    p.name = title;
    this.save();
    return true;
  },

  deleteProject: function (id) {
    const next = this.state.projects.filter(function (p) { return p.id !== id; });
    if (next.length === this.state.projects.length) return false;
    this.state.projects = next;
    if (this.state.lastProjectId === id) {
      const rest = this.activeProjects();
      this.state.lastProjectId = rest[0] ? rest[0].id : (next[0] ? next[0].id : null);
    }
    if (this.currentId === id) this.currentId = null;
    this.save();
    return true;
  },

  stats: function (p) {
    const now = this.nowKey();
    const goals = (p && p.goals) || [];
    const total = goals.length;
    const done = goals.filter(function (g) { return g.done; }).length;
    const remaining = total - done;
    if (p && p.personal) {
      const today = this.isoToday();
      const weekEnd = this.weekEndIso(today);
      return {
        remaining: remaining,
        done: done,
        overdue: goals.filter(function (g) { return !g.done && g.followUpDate && g.followUpDate < today; }).length,
        dueWeek: goals.filter(function (g) { return !g.done && g.followUpDate && g.followUpDate <= weekEnd; }).length,
        daily: goals.filter(function (g) { return !g.done && g.followDaily; }).length,
        thisMonth: 0,
        nextMonth: null,
        total: total
      };
    }
    const overdue = goals.filter(function (g) {
      return !g.done && g.month && g.month < now;
    }).length;
    const thisMonth = goals.filter(function (g) {
      return !g.done && g.month === now;
    }).length;
    const upcoming = goals
      .filter(function (g) { return !g.done && g.month && g.month >= now; })
      .map(function (g) { return g.month; })
      .sort();
    return {
      remaining: remaining,
      done: done,
      overdue: overdue,
      thisMonth: thisMonth,
      nextMonth: upcoming[0] || null,
      total: total
    };
  }
};

GB.Tip = (function () {
  let box = null;
  let current = null;
  let hideTimer = null;

  function ensure() {
    if (box) return box;
    box = document.createElement("div");
    box.className = "card-tip";
    box.setAttribute("role", "tooltip");
    box.hidden = true;
    box.addEventListener("pointerenter", cancelHide);
    box.addEventListener("pointerleave", function (e) {
      if (current && e.relatedTarget && current.contains(e.relatedTarget)) return;
      hideSoon();
    });
    document.body.appendChild(box);
    return box;
  }

  function cancelHide() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function hideSoon() {
    cancelHide();
    hideTimer = setTimeout(hide, 140);
  }

  function hide() {
    cancelHide();
    if (box) box.hidden = true;
    current = null;
  }

  function show(anchor, text) {
    const tip = String(text || "").trim();
    if (!tip || !anchor) return;
    cancelHide();
    const el = ensure();
    el.textContent = tip;
    el.style.maxHeight = "";
    el.hidden = false;
    const r = anchor.getBoundingClientRect();
    const pad = 8;
    const gap = 6;
    const spaceAbove = Math.max(0, r.top - pad - gap);
    const spaceBelow = Math.max(0, window.innerHeight - r.bottom - pad - gap);
    const avail = Math.max(spaceAbove, spaceBelow, 48);
    el.style.maxHeight = avail + "px";
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    let left = r.left;
    if (left + tw > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - pad - tw);
    let top;
    if (spaceAbove >= th || spaceAbove >= spaceBelow) top = r.top - th - gap;
    else top = r.bottom + gap;
    if (top < pad) top = pad;
    if (top + th > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - pad - th);
    el.style.left = left + "px";
    el.style.top = top + "px";
  }

  function iconOnly(el) {
    const t = (el.textContent || "").replace(/\s+/g, " ").trim();
    return !t || t.length <= 2;
  }

  function readTip(el) {
    if (!el || el.nodeType !== 1) return "";
    if (el === document.documentElement || el === document.body) return "";
    if (el.hasAttribute("title")) {
      const t = el.getAttribute("title");
      el.setAttribute("data-tip", t);
      el.removeAttribute("title");
      return t;
    }
    const stored = el.getAttribute("data-tip");
    if (stored) return stored;
    if (iconOnly(el)) return el.getAttribute("aria-label") || "";
    return "";
  }

  function findNode(start) {
    let n = start && start.nodeType === 1 ? start : (start && start.parentElement);
    while (n && n !== document.body && n !== document.documentElement) {
      if (n.hasAttribute("title") || n.hasAttribute("data-tip")) return n;
      if (n.hasAttribute("aria-label") && iconOnly(n)) return n;
      n = n.parentElement;
    }
    return null;
  }

  function onOver(e) {
    if (box && box.contains(e.target)) {
      cancelHide();
      return;
    }
    const node = findNode(e.target);
    if (!node) {
      if (current) hideSoon();
      return;
    }
    if (node === current) {
      cancelHide();
      return;
    }
    const tip = readTip(node);
    if (!tip) {
      if (current) hideSoon();
      return;
    }
    current = node;
    show(node, tip);
  }

  function onOut(e) {
    if (!current) return;
    if (e.relatedTarget && current.contains(e.relatedTarget)) return;
    if (box && e.relatedTarget && box.contains(e.relatedTarget)) return;
    hideSoon();
  }

  function init() {
    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("pointerdown", function (e) {
      if (box && box.contains(e.target)) return;
      hide();
    });
    document.addEventListener("scroll", function (e) {
      if (box && e.target === box) return;
      hide();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") hide();
    });
  }

  init();
  return { hide: hide, show: show };
})();
