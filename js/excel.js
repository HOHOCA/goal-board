GB.Excel = (function () {
  function xml(s) {
    return String(s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function u16(n) {
    return new Uint8Array([n & 255, (n >>> 8) & 255]);
  }

  function u32(n) {
    return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
  }

  function concat(parts) {
    const total = parts.reduce(function (n, p) { return n + p.length; }, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  function zipStore(files) {
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const file of files) {
      const name = enc.encode(file.name);
      const data = typeof file.data === "string" ? enc.encode(file.data) : file.data;
      const crc = crc32(data);
      const local = concat([
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
        u32(crc), u32(data.length), u32(data.length),
        u16(name.length), u16(0), name, data
      ]);
      locals.push(local);
      centrals.push(concat([
        new Uint8Array([0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
        u32(crc), u32(data.length), u32(data.length),
        u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0),
        u32(offset), name
      ]));
      offset += local.length;
    }
    const central = concat(centrals);
    const end = concat([
      new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0]),
      u16(files.length), u16(files.length),
      u32(central.length), u32(offset), u16(0)
    ]);
    return concat(locals.concat([central, end]));
  }

  function colorName(id) {
    const found = GB.COLORS.find(function (c) { return c.id === (id || ""); });
    return found ? found.name : "默认";
  }

  function parseColorName(s) {
    const t = String(s || "").trim();
    const found = GB.COLORS.find(function (c) { return c.name === t || c.id === t; });
    return found ? found.id : "";
  }

  function parseDone(s) {
    const t = String(s || "").trim();
    return t === "已完成" || t === "完成" || t === "done" || t === "true" || t === "TRUE" || t === "1";
  }

  function parseSide(s) {
    const t = String(s || "").trim();
    return t === "闲时" || t === "是" || t === "true" || t === "TRUE" || t === "1" || t === "闲";
  }

  function rowToGoal(yearVal, monthVal, text, status, color, link, devStart, testStart, note, effort, effortProd, effortMid, effortDev, effortTest, order, side, nextAction, waitingOn, followUpDate, versionNumber) {
    const title = String(text || "").replace(/\s+/g, " ").trim();
    if (!title) return null;
    const monthStr = String(monthVal || "").trim();
    let month = null;
    if (monthStr && monthStr !== "待分配") {
      const y = parseInt(String(yearVal || "").trim(), 10);
      const m = parseInt(monthStr.replace(/月/g, ""), 10);
      if (!y || !m || m < 1 || m > 12) return null;
      month = GB.monthKey(y, m);
    }
    const raw = {
      effort: effort,
      effortProd: effortProd,
      effortMid: effortMid,
      effortDev: effortDev,
      effortTest: effortTest
    };
    if (effortProd === "" && effortMid === "" && effortDev === "" && effortTest === "") {
      delete raw.effortProd;
      delete raw.effortMid;
      delete raw.effortDev;
      delete raw.effortTest;
    }
    const parts = GB.normalizeEffort(raw);
    return {
      id: GB.uid(),
      text: title,
      month: month,
      done: parseDone(status),
      color: parseColorName(color),
      links: GB.extractUrls(link).map(function (url) {
        return { url: url, title: "", groupId: "" };
      }),
      linkGroupIds: [],
      cardUrls: GB.extractUrls(link),
      note: GB.parseNote(note),
      effort: parts.effort,
      effortProd: parts.effortProd,
      effortMid: parts.effortMid,
      effortDev: parts.effortDev,
      effortTest: parts.effortTest,
      devStart: GB.parseDate(devStart),
      testStart: GB.parseDate(testStart),
      testStartLocked: !!GB.parseDate(testStart),
      side: parseSide(side),
      nextAction: GB.parseLine(nextAction, 80),
      waitingOn: GB.parseLine(waitingOn, 40),
      followUpDate: GB.parseDate(followUpDate),
      versionNumber: GB.parseVersionNumber(versionNumber),
      versionId: "",
      order: order
    };
  }

  function exportRows(goals) {
    const rows = goals.slice().sort(function (a, b) {
      const am = a.month || "9999-99";
      const bm = b.month || "9999-99";
      if (am !== bm) return am < bm ? -1 : 1;
      return a.order - b.order;
    });
    return rows.map(function (g) {
      const e = GB.assigneeEffort(g);
      const days = [
        e.effort ? String(e.effort) : "",
        e.effortProd ? String(e.effortProd) : "",
        e.effortMid ? String(e.effortMid) : "",
        e.effortDev ? String(e.effortDev) : "",
        e.effortTest ? String(e.effortTest) : ""
      ];
      const sched = GB.scheduleOf(g);
      const dates = [
        sched.roleStart.effortDev || "",
        sched.testStart || "",
        sched.predDevEnd || "",
        sched.predTestEnd || "",
        g.note || "",
        g.side ? "闲时" : "",
        GB.assigneeExportText(g),
        g.nextAction || "",
        g.waitingOn || "",
        g.followUpDate || ""
      ];
      const links = GB.normalizeCardUrls(g).join("\n");
      const found = GB.versionById(GB.current(), g.versionId);
      const ver = (found && found.number) || g.versionNumber || "";
      if (!g.month) return ["", "待分配", ver, g.text, g.done ? "已完成" : "未完成", colorName(g.color)].concat(days, [links], dates);
      const parts = g.month.split("-");
      return [parts[0], parseInt(parts[1], 10) + "月", ver, g.text, g.done ? "已完成" : "未完成", colorName(g.color)].concat(days, [links], dates);
    });
  }

  async function inflateRaw(bytes) {
    const ds = new DecompressionStream("deflate-raw");
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function unzip(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    let eocd = -1;
    const min = Math.max(0, u8.length - 22 - 65535);
    for (let i = u8.length - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("not zip");
    const n = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const files = {};
    const dec = new TextDecoder("utf-8");
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) throw new Error("bad zip");
      const method = dv.getUint16(off + 10, true);
      const compSize = dv.getUint32(off + 20, true);
      const nameLen = dv.getUint16(off + 28, true);
      const extraLen = dv.getUint16(off + 30, true);
      const commentLen = dv.getUint16(off + 32, true);
      const localOff = dv.getUint32(off + 42, true);
      const name = dec.decode(u8.slice(off + 46, off + 46 + nameLen));
      off += 46 + nameLen + extraLen + commentLen;
      const lnLen = dv.getUint16(localOff + 26, true);
      const lxLen = dv.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lnLen + lxLen;
      const comp = u8.slice(dataStart, dataStart + compSize);
      let data;
      if (method === 0) data = comp;
      else if (method === 8) data = await inflateRaw(comp);
      else throw new Error("unsupported zip");
      files[name] = dec.decode(data);
    }
    return files;
  }

  function colIndexFromRef(ref) {
    const m = String(ref).match(/^[A-Z]+/i);
    if (!m) return -1;
    let n = 0;
    for (const ch of m[0].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  function parseSharedStrings(xmlText) {
    if (!xmlText) return [];
    const doc = new DOMParser().parseFromString(xmlText, "text/xml");
    return [...doc.getElementsByTagName("si")].map(function (si) {
      return [...si.getElementsByTagName("t")].map(function (t) { return t.textContent; }).join("");
    });
  }

  function cellText(c, sst) {
    const t = c.getAttribute("t");
    if (t === "inlineStr") {
      return [...c.getElementsByTagName("t")].map(function (el) { return el.textContent; }).join("");
    }
    const vs = c.getElementsByTagName("v");
    const raw = vs.length ? vs[0].textContent : "";
    if (t === "s") return sst[parseInt(raw, 10)] || "";
    return raw;
  }

  function sheetToRows(xmlText, sst) {
    const doc = new DOMParser().parseFromString(xmlText, "text/xml");
    const sheetData = doc.getElementsByTagName("sheetData")[0];
    if (!sheetData) return [];
    return [...sheetData.getElementsByTagName("row")].map(function (row) {
      const cells = [];
      [...row.getElementsByTagName("c")].forEach(function (c) {
        const idx = colIndexFromRef(c.getAttribute("r") || "");
        if (idx >= 0) cells[idx] = cellText(c, sst);
      });
      return cells;
    });
  }

  function splitCsvLine(line) {
    const out = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else q = false;
        } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") out.push(cur), cur = "";
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function csvToRows(text) {
    return text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(function (line) {
      return line.trim();
    }).map(splitCsvLine);
  }

  function goalsFromTable(rows) {
    if (!rows.length) return [];
    const header = rows[0].map(function (v) { return String(v || "").trim(); });
    const idx = {
      year: header.findIndex(function (h) { return h === "年份"; }),
      month: header.findIndex(function (h) { return h === "月份"; }),
      text: header.findIndex(function (h) { return h === "目标"; }),
      status: header.findIndex(function (h) { return h === "状态"; }),
      color: header.findIndex(function (h) { return h === "颜色"; }),
      link: header.findIndex(function (h) { return h === "需求卡" || h === "需求卡链接" || h === "链接"; }),
      devStart: header.findIndex(function (h) { return h === "开发开始"; }),
      testStart: header.findIndex(function (h) { return h === "测试开始"; }),
      note: header.findIndex(function (h) { return h === "备注"; }),
      effort: header.findIndex(function (h) { return h === "预估工作量" || h === "工作量"; }),
      effortProd: header.findIndex(function (h) { return h === "产品工作量"; }),
      effortMid: header.findIndex(function (h) { return h === "中间件工作量"; }),
      effortDev: header.findIndex(function (h) { return h === "开发工作量"; }),
      effortTest: header.findIndex(function (h) { return h === "测试工作量"; }),
      side: header.findIndex(function (h) { return h === "闲时"; }),
      nextAction: header.findIndex(function (h) { return h === "下一步"; }),
      waitingOn: header.findIndex(function (h) { return h === "等谁"; }),
      followUp: header.findIndex(function (h) { return h === "跟进日"; }),
      version: header.findIndex(function (h) { return h === "版本"; })
    };
    let start = 0;
    if (idx.text < 0) {
      idx.year = 0;
      idx.month = 1;
      idx.text = 2;
      idx.status = 3;
      idx.color = 4;
      idx.link = 5;
      idx.version = -1;
      idx.devStart = -1;
      idx.testStart = -1;
      idx.note = -1;
      idx.effort = -1;
    } else {
      start = 1;
    }
    const next = [];
    for (let i = start; i < rows.length; i++) {
      const row = rows[i] || [];
      const g = rowToGoal(
        row[idx.year],
        row[idx.month],
        row[idx.text],
        idx.status >= 0 ? row[idx.status] : "",
        idx.color >= 0 ? row[idx.color] : "",
        idx.link >= 0 ? row[idx.link] : "",
        idx.devStart >= 0 ? row[idx.devStart] : "",
        idx.testStart >= 0 ? row[idx.testStart] : "",
        idx.note >= 0 ? row[idx.note] : "",
        idx.effort >= 0 ? row[idx.effort] : "",
        idx.effortProd >= 0 ? row[idx.effortProd] : "",
        idx.effortMid >= 0 ? row[idx.effortMid] : "",
        idx.effortDev >= 0 ? row[idx.effortDev] : "",
        idx.effortTest >= 0 ? row[idx.effortTest] : "",
        next.length,
        idx.side >= 0 ? row[idx.side] : "",
        idx.nextAction >= 0 ? row[idx.nextAction] : "",
        idx.waitingOn >= 0 ? row[idx.waitingOn] : "",
        idx.followUp >= 0 ? row[idx.followUp] : "",
        idx.version >= 0 ? row[idx.version] : ""
      );
      if (g) next.push(g);
    }
    return next;
  }

  async function parseImportFile(file) {
    const name = (file.name || "").toLowerCase();
    if (name.endsWith(".csv") || (file.type || "").includes("csv")) {
      return goalsFromTable(csvToRows(await file.text()));
    }
    const files = await unzip(await file.arrayBuffer());
    const sheetName = Object.keys(files).find(function (k) { return /worksheets\/sheet1\.xml$/i.test(k); })
      || Object.keys(files).find(function (k) { return /worksheets\/sheet\d+\.xml$/i.test(k); });
    if (!sheetName) throw new Error("no sheet");
    const sstName = Object.keys(files).find(function (k) { return /sharedStrings\.xml$/i.test(k); });
    const sst = parseSharedStrings(sstName ? files[sstName] : "");
    return goalsFromTable(sheetToRows(files[sheetName], sst));
  }

  function colRef(col, row) {
    return String.fromCharCode(65 + col) + row;
  }

  function inlineCell(ref, value, style) {
    const s = style ? ' s="' + style + '"' : "";
    return '<c r="' + ref + '" t="inlineStr"' + s + '><is><t xml:space="preserve">' + xml(value) + "</t></is></c>";
  }

  function buildXlsx(rows) {
    const header = ["年份", "月份", "版本", "目标", "状态", "颜色", "预估工作量", "产品工作量", "中间件工作量", "开发工作量", "测试工作量", "链接", "开发开始", "测试开始", "预计开发完", "预计测试完", "备注", "闲时", "人员", "下一步", "等谁", "跟进日"];
    const sheetRows = [header].concat(rows).map(function (row, i) {
      const r = i + 1;
      const style = i === 0 ? 1 : 0;
      return '<row r="' + r + '">' + row.map(function (v, c) {
        return inlineCell(colRef(c, r), v, style);
      }).join("") + "</row>";
    }).join("");

    const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<cols>' +
      '<col min="1" max="1" width="10" customWidth="1"/>' +
      '<col min="2" max="2" width="12" customWidth="1"/>' +
      '<col min="3" max="3" width="48" customWidth="1"/>' +
      '<col min="4" max="4" width="12" customWidth="1"/>' +
      '<col min="5" max="5" width="10" customWidth="1"/>' +
      '<col min="6" max="6" width="10" customWidth="1"/>' +
      '<col min="7" max="7" width="12" customWidth="1"/>' +
      '<col min="8" max="8" width="12" customWidth="1"/>' +
      '<col min="9" max="9" width="12" customWidth="1"/>' +
      '<col min="10" max="10" width="12" customWidth="1"/>' +
      '<col min="11" max="11" width="42" customWidth="1"/>' +
      '<col min="12" max="12" width="14" customWidth="1"/>' +
      '<col min="13" max="13" width="14" customWidth="1"/>' +
      '<col min="14" max="14" width="14" customWidth="1"/>' +
      '<col min="15" max="15" width="14" customWidth="1"/>' +
      '<col min="16" max="16" width="36" customWidth="1"/>' +
      '<col min="17" max="17" width="10" customWidth="1"/>' +
      "</cols><sheetData>" + sheetRows + "</sheetData></worksheet>";

    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="宋体"/></font><font><b/><sz val="11"/><name val="宋体"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border/></borders>' +
      '<cellStyleXfs count="1"><xf/></cellStyleXfs>' +
      '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs>' +
      "</styleSheet>";

    const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="目标" sheetId="1" r:id="rId1"/></sheets></workbook>';

    const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      "</Relationships>";

    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>";

    const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      "</Types>";

    return zipStore([
      { name: "[Content_Types].xml", data: types },
      { name: "_rels/.rels", data: rels },
      { name: "xl/workbook.xml", data: workbook },
      { name: "xl/_rels/workbook.xml.rels", data: wbRels },
      { name: "xl/styles.xml", data: styles },
      { name: "xl/worksheets/sheet1.xml", data: sheet }
    ]);
  }

  function safeFilePart(name) {
    return String(name || "目标看板").replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim() || "目标看板";
  }

  function exportExcel(goals, projectName) {
    const bytes = buildXlsx(exportRows(goals));
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = safeFilePart(projectName) + "-" + stamp + ".xlsx";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function downloadBytes(bytes, filename, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: type }));
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function fileStamp() {
    const d = new Date();
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  }

  function sheetName(name) {
    return String(name || "Sheet").replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
  }

  function worksheetXml(rows, widths) {
    const sheetRows = rows.map(function (row, i) {
      const r = i + 1;
      const style = i === 0 ? 1 : 0;
      return '<row r="' + r + '">' + row.map(function (v, c) {
        return inlineCell(colRef(c, r), v, style);
      }).join("") + "</row>";
    }).join("");
    const cols = (widths || []).map(function (w, i) {
      const n = i + 1;
      return '<col min="' + n + '" max="' + n + '" width="' + w + '" customWidth="1"/>';
    }).join("");
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      "<cols>" + cols + "</cols><sheetData>" + sheetRows + "</sheetData></worksheet>";
  }

  function buildWorkbook(sheets) {
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="宋体"/></font><font><b/><sz val="11"/><name val="宋体"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border/></borders>' +
      '<cellStyleXfs count="1"><xf/></cellStyleXfs>' +
      '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs>' +
      "</styleSheet>";
    const sheetTags = sheets.map(function (sheet, i) {
      return '<sheet name="' + xml(sheetName(sheet.name)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
    }).join("");
    const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      "<sheets>" + sheetTags + "</sheets></workbook>";
    const rels = sheets.map(function (sheet, i) {
      return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
    }).join("") +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
    const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + "</Relationships>";
    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>";
    const overrides = sheets.map(function (sheet, i) {
      return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    }).join("");
    const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      overrides +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      "</Types>";
    const files = [
      { name: "[Content_Types].xml", data: types },
      { name: "_rels/.rels", data: rootRels },
      { name: "xl/workbook.xml", data: workbook },
      { name: "xl/_rels/workbook.xml.rels", data: wbRels },
      { name: "xl/styles.xml", data: styles }
    ];
    sheets.forEach(function (sheet, i) {
      files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: worksheetXml(sheet.rows, sheet.widths) });
    });
    return zipStore(files);
  }

  function mdCell(value) {
    return String(value || "").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  }

  function statusLabel(item) {
    return item && item.done ? "已完成" : "未完成";
  }

  function personalMarkdown(payload) {
    const lines = ["# " + (payload.title || "个人安排"), ""];
    (payload.groups || []).forEach(function (group) {
      lines.push("## " + (group.name || "未分类"), "");
      lines.push("| 事项 | 依赖项 | 跟进日 | 备注 | 状态 |");
      lines.push("| --- | --- | --- | --- | --- |");
      if (!group.items || !group.items.length) {
        lines.push("| （没有事项） |  |  |  |  |");
      } else {
        group.items.forEach(function (item) {
          lines.push("| " + [item.text, item.waitingOn, item.followUpDate, item.note, statusLabel(item)].map(mdCell).join(" | ") + " |");
        });
      }
      lines.push("");
    });
    if (!(payload.groups || []).length) lines.push("没有事项", "");
    return lines.join("\n");
  }

  function zipText(files, suffix) {
    const keys = Object.keys(files);
    const key = keys.find(function (k) {
      const norm = k.replace(/^\/+/, "");
      return norm === suffix || norm.endsWith("/" + suffix);
    });
    return key ? files[key] : "";
  }

  function xmlAttr(el, local) {
    if (!el || !el.attributes) return "";
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      if (a.localName === local || a.name === local) return a.value || "";
    }
    return "";
  }

  function workbookSheets(files) {
    const wb = zipText(files, "xl/workbook.xml");
    const rels = zipText(files, "xl/_rels/workbook.xml.rels");
    if (!wb) return [];
    const targets = {};
    if (rels) {
      const relDoc = new DOMParser().parseFromString(rels, "text/xml");
      [...relDoc.getElementsByTagName("Relationship")].forEach(function (rel) {
        targets[xmlAttr(rel, "Id")] = xmlAttr(rel, "Target");
      });
    }
    const wbDoc = new DOMParser().parseFromString(wb, "text/xml");
    return [...wbDoc.getElementsByTagName("sheet")].map(function (sheet) {
      const target = String(targets[xmlAttr(sheet, "id")] || "").replace(/^\//, "");
      const path = target.indexOf("xl/") === 0 ? target : "xl/" + target.replace(/^\.\//, "");
      return { name: xmlAttr(sheet, "name"), xml: zipText(files, path) };
    }).filter(function (sheet) { return sheet.xml; });
  }

  function personalHeader(rows) {
    const header = (rows[0] || []).map(function (v) { return String(v || "").trim(); });
    return {
      category: header.indexOf("分类"),
      text: header.indexOf("事项"),
      waitingOn: header.indexOf("依赖项"),
      followUp: header.indexOf("跟进日"),
      note: header.indexOf("备注"),
      status: header.indexOf("状态"),
      goal: header.indexOf("目标")
    };
  }

  function sharedStringsOf(files) {
    const name = Object.keys(files).find(function (k) { return /sharedStrings\.xml$/i.test(k); });
    return parseSharedStrings(name ? files[name] : "");
  }

  function personalSheetXml(files) {
    const sst = sharedStringsOf(files);
    const sheets = workbookSheets(files);
    const named = sheets.find(function (sheet) { return sheet.name === "事项"; });
    if (named) return { xml: named.xml, sst: sst };
    let project = false;
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].name === "到期要跟") continue;
      const idx = personalHeader(sheetToRows(sheets[i].xml, sst));
      if (idx.text >= 0 && idx.category >= 0) return { xml: sheets[i].xml, sst: sst };
      if (idx.goal >= 0) project = true;
    }
    if (!sheets.length) {
      const key = Object.keys(files).find(function (k) { return /worksheets\/sheet\d+\.xml$/i.test(k); });
      if (key) {
        const idx = personalHeader(sheetToRows(files[key], sst));
        if (idx.text >= 0 && idx.category >= 0) return { xml: files[key], sst: sst };
        if (idx.goal >= 0) throw new Error("project");
      }
    }
    if (project) throw new Error("project");
    throw new Error("bad");
  }

  function excelSerialDate(value) {
    const parsed = GB.parseDate(value);
    if (parsed) return parsed;
    const raw = String(value || "").trim();
    if (!/^\d+(\.\d+)?$/.test(raw)) return "";
    const n = Number(raw);
    if (n < 20000 || n > 80000) return "";
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
    const y = utc.getUTCFullYear();
    const mo = utc.getUTCMonth() + 1;
    const d = utc.getUTCDate();
    return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function personalRowsToItems(rows) {
    const idx = personalHeader(rows);
    if (idx.text < 0 || idx.category < 0) {
      if (idx.goal >= 0) throw new Error("project");
      throw new Error("bad");
    }
    const categories = [];
    const items = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i] || [];
      const catRaw = String(idx.category >= 0 ? row[idx.category] : "").trim();
      const catName = !catRaw || catRaw === "未分类" ? "" : GB.parseCategory(catRaw);
      if (catName && categories.indexOf(catName) < 0) categories.push(catName);
      const text = String(row[idx.text] || "").replace(/\s+/g, " ").trim();
      if (!text || text === "（没有事项）" || text === "没有事项") continue;
      items.push({
        text: GB.parseLine(text, 200),
        category: catName,
        waitingOn: idx.waitingOn >= 0 ? GB.parseLine(row[idx.waitingOn], 40) : "",
        followUpDate: idx.followUp >= 0 && String(row[idx.followUp] || "").trim() !== "每天" ? excelSerialDate(row[idx.followUp]) : "",
        followDaily: idx.followUp >= 0 && String(row[idx.followUp] || "").trim() === "每天",
        note: idx.note >= 0 ? GB.parseNote(row[idx.note]) : "",
        done: idx.status >= 0 ? parseDone(row[idx.status]) : false
      });
    }
    if (!items.length && !categories.length) throw new Error("empty");
    return { categories: categories, items: items };
  }

  async function parsePersonalImport(file) {
    const name = (file && file.name || "").toLowerCase();
    if (!name.endsWith(".xlsx")) throw new Error("bad");
    const files = await unzip(await file.arrayBuffer());
    const sheet = personalSheetXml(files);
    return personalRowsToItems(sheetToRows(sheet.xml, sheet.sst));
  }

  function personalWorkbook(payload) {
    const itemRows = [["分类", "事项", "依赖项", "跟进日", "备注", "状态"]];
    (payload.groups || []).forEach(function (group) {
      if (!group.items || !group.items.length) {
        itemRows.push([group.name || "未分类", "（没有事项）", "", "", "", ""]);
        return;
      }
      group.items.forEach(function (item) {
        itemRows.push([
          group.name || "未分类",
          item.text || "",
          item.waitingOn || "",
          item.followUpDate || "",
          item.note || "",
          statusLabel(item)
        ]);
      });
    });
    if (itemRows.length === 1) itemRows.push(["", "没有事项", "", "", "", ""]);
    return buildWorkbook([
      { name: "事项", rows: itemRows, widths: [14, 48, 18, 16, 42, 12] }
    ]);
  }

  function exportPersonal(kind, payload) {
    const base = safeFilePart(payload && payload.title) + "-" + fileStamp();
    if (kind === "md") {
      downloadBytes(personalMarkdown(payload), base + ".md", "text/markdown;charset=utf-8");
      return;
    }
    downloadBytes(personalWorkbook(payload), base + ".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  return {
    parseImportFile: parseImportFile,
    exportExcel: exportExcel,
    exportPersonal: exportPersonal,
    parsePersonalImport: parsePersonalImport,
    personalMarkdown: personalMarkdown,
    personalWorkbook: personalWorkbook
  };
})();
