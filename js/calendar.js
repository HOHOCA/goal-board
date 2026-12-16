GB.Workdays = (function () {
  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function ymd(y, m, d) {
    return y + "-" + pad(m) + "-" + pad(d);
  }

  function addDays(from, n) {
    const p = from.split("-").map(Number);
    const dt = new Date(p[0], p[1] - 1, p[2] + n);
    return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }

  function fillRange(start, end) {
    const out = [];
    let cur = start;
    while (cur <= end) {
      out.push(cur);
      cur = addDays(cur, 1);
    }
    return out;
  }

  function yearPack(offRanges, workDays) {
    const off = {};
    offRanges.forEach(function (pair) {
      fillRange(pair[0], pair[1]).forEach(function (d) { off[d] = true; });
    });
    const work = {};
    workDays.forEach(function (d) { work[d] = true; });
    return { off: off, work: work, official: true };
  }

  // 国务院办公厅通知：2025 国办发明电〔2024〕12号；2026 国办发明电〔2025〕7号
  const YEARS = {
    2025: yearPack(
      [
        ["2025-01-01", "2025-01-01"],
        ["2025-01-28", "2025-02-04"],
        ["2025-04-04", "2025-04-06"],
        ["2025-05-01", "2025-05-05"],
        ["2025-05-31", "2025-06-02"],
        ["2025-10-01", "2025-10-08"]
      ],
      ["2025-01-26", "2025-02-08", "2025-04-27", "2025-09-28", "2025-10-11"]
    ),
    2026: yearPack(
      [
        ["2026-01-01", "2026-01-03"],
        ["2026-02-15", "2026-02-23"],
        ["2026-04-04", "2026-04-06"],
        ["2026-05-01", "2026-05-05"],
        ["2026-06-19", "2026-06-21"],
        ["2026-09-25", "2026-09-27"],
        ["2026-10-01", "2026-10-07"]
      ],
      ["2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10"]
    )
  };

  function packFor(y) {
    return YEARS[y] || { off: {}, work: {}, official: false };
  }

  function parseIso(iso) {
    const t = String(iso || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
    const y = parseInt(t.slice(0, 4), 10);
    const m = parseInt(t.slice(5, 7), 10);
    const d = parseInt(t.slice(8, 10), 10);
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
    return { y: y, m: m, d: d };
  }

  function overrideOf(overrides, key) {
    if (!overrides || typeof overrides !== "object") return "";
    const v = overrides[key];
    return v === "work" || v === "off" ? v : "";
  }

  function officialIsWorkday(y, m, d) {
    const key = ymd(y, m, d);
    const pack = packFor(y);
    if (pack.work[key]) return true;
    if (pack.off[key]) return false;
    const dow = new Date(y, m - 1, d).getDay();
    return dow !== 0 && dow !== 6;
  }

  function officialIsWorkdayIso(iso) {
    const p = parseIso(iso);
    return !!(p && officialIsWorkday(p.y, p.m, p.d));
  }

  function isWorkday(y, m, d, overrides) {
    const ov = overrideOf(overrides, ymd(y, m, d));
    if (ov === "work") return true;
    if (ov === "off") return false;
    return officialIsWorkday(y, m, d);
  }

  function isWorkdayIso(iso, overrides) {
    const p = parseIso(iso);
    return !!(p && isWorkday(p.y, p.m, p.d, overrides));
  }

  function dayMeta(iso, overrides) {
    const p = parseIso(iso);
    if (!p) return null;
    const official = officialIsWorkday(p.y, p.m, p.d);
    const override = overrideOf(overrides, iso);
    const work = override === "work" ? true : override === "off" ? false : official;
    return { iso: iso, official: official, override: override, work: work };
  }

  function snapWorkday(iso, dir, overrides) {
    const step = dir < 0 ? -1 : 1;
    let cur = iso;
    let guard = 0;
    while (cur && !isWorkdayIso(cur, overrides) && guard < 400) {
      cur = addDays(cur, step);
      guard++;
    }
    return isWorkdayIso(cur, overrides) ? cur : "";
  }

  function addWorkdays(from, n, overrides) {
    const days = parseInt(n, 10);
    if (!from || !days || days < 1) return "";
    let cur = snapWorkday(from, 1, overrides);
    if (!cur) return "";
    let left = days - 1;
    let guard = 0;
    while (left > 0 && guard < 800) {
      cur = addDays(cur, 1);
      if (isWorkdayIso(cur, overrides)) left--;
      guard++;
    }
    return left === 0 ? cur : "";
  }

  function subtractWorkdays(end, n, overrides) {
    const days = parseInt(n, 10);
    if (!end || !days || days < 1) return "";
    let cur = snapWorkday(end, -1, overrides);
    if (!cur) return "";
    let left = days - 1;
    let guard = 0;
    while (left > 0 && guard < 800) {
      cur = addDays(cur, -1);
      if (isWorkdayIso(cur, overrides)) left--;
      guard++;
    }
    return left === 0 ? cur : "";
  }

  function nextWorkday(iso, overrides) {
    if (!iso) return "";
    let cur = addDays(iso, 1);
    let guard = 0;
    while (!isWorkdayIso(cur, overrides) && guard < 400) {
      cur = addDays(cur, 1);
      guard++;
    }
    return isWorkdayIso(cur, overrides) ? cur : "";
  }

  function prevWorkday(iso, overrides) {
    if (!iso) return "";
    let cur = addDays(iso, -1);
    let guard = 0;
    while (!isWorkdayIso(cur, overrides) && guard < 400) {
      cur = addDays(cur, -1);
      guard++;
    }
    return isWorkdayIso(cur, overrides) ? cur : "";
  }

  function eachWorkday(start, end, fn, overrides) {
    if (!start || !end || start > end) return;
    let cur = start;
    let guard = 0;
    while (cur <= end && guard < 800) {
      if (isWorkdayIso(cur, overrides)) fn(cur);
      cur = addDays(cur, 1);
      guard++;
    }
  }

  function monthInfo(key, overrides) {
    if (!key || !/^\d{4}-\d{2}$/.test(key)) return null;
    const y = parseInt(key.slice(0, 4), 10);
    const m = parseInt(key.slice(5), 10);
    const last = new Date(y, m, 0).getDate();
    let days = 0;
    let patched = 0;
    for (let d = 1; d <= last; d++) {
      if (isWorkday(y, m, d, overrides)) days++;
      if (overrideOf(overrides, ymd(y, m, d))) patched++;
    }
    const official = packFor(y).official;
    return { key: key, year: y, month: m, days: days, official: official, patched: patched };
  }

  return {
    isWorkday: isWorkday,
    isWorkdayIso: isWorkdayIso,
    officialIsWorkday: officialIsWorkday,
    officialIsWorkdayIso: officialIsWorkdayIso,
    dayMeta: dayMeta,
    monthInfo: monthInfo,
    ymd: ymd,
    addDays: addDays,
    addWorkdays: addWorkdays,
    subtractWorkdays: subtractWorkdays,
    nextWorkday: nextWorkday,
    prevWorkday: prevWorkday,
    snapWorkday: snapWorkday,
    eachWorkday: eachWorkday
  };
})();
