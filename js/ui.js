GB.UI = (function () {
  let confirmResolve = null;
  let confirmExtraValue = null;
  let noticeResolve = null;
  let busyLabels = new WeakMap();

  function byId(id) {
    return document.getElementById(id);
  }

  function isOpen(id) {
    const el = byId(id);
    return el && !el.hidden;
  }

  function finishConfirm(ok) {
    const wrap = byId("confirmDialog");
    if (wrap) wrap.hidden = true;
    const extra = byId("confirmExtra");
    if (extra) extra.hidden = true;
    const fn = confirmResolve;
    confirmResolve = null;
    confirmExtraValue = null;
    if (fn) fn(ok);
  }

  function finishNotice() {
    const wrap = byId("noticeDialog");
    if (wrap) wrap.hidden = true;
    const fn = noticeResolve;
    noticeResolve = null;
    if (fn) fn();
  }

  function confirm(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (confirmResolve) finishConfirm(false);
      confirmResolve = resolve;
      byId("confirmTitle").textContent = opts.title || "确认";
      const lead = byId("confirmLead");
      lead.textContent = opts.lead || "";
      lead.hidden = !opts.lead;
      const ok = byId("confirmOk");
      const cancel = byId("confirmCancel");
      ok.textContent = opts.ok || "确定";
      ok.classList.toggle("danger-btn", !!opts.danger);
      ok.classList.toggle("now-btn", !opts.danger);
      const extra = byId("confirmExtra");
      confirmExtraValue = opts.extra ? (opts.extraValue || "extra") : null;
      if (extra) {
        extra.hidden = !opts.extra;
        extra.textContent = opts.extra || "";
        extra.classList.toggle("danger-btn", !!opts.extraDanger);
        extra.classList.toggle("now-btn", !opts.extraDanger);
      }
      cancel.hidden = false;
      byId("confirmDialog").hidden = false;
      (opts.danger ? cancel : ok).focus();
    });
  }

  function notice(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (noticeResolve) finishNotice();
      noticeResolve = resolve;
      byId("noticeTitle").textContent = opts.title || "提示";
      const lead = byId("noticeLead");
      lead.textContent = opts.lead || "";
      lead.hidden = !opts.lead;
      byId("noticeDialog").hidden = false;
      byId("noticeOk").focus();
    });
  }

  function setBusy(el, on, label) {
    if (!el) return;
    if (on) {
      if (!busyLabels.has(el)) busyLabels.set(el, el.textContent);
      el.setAttribute("aria-busy", "true");
      el.disabled = true;
      if (label) el.textContent = label;
    } else {
      el.removeAttribute("aria-busy");
      el.disabled = false;
      const prev = busyLabels.get(el);
      if (prev != null) {
        el.textContent = prev;
        busyLabels.delete(el);
      }
    }
  }

  function closeAny() {
    if (isOpen("confirmDialog")) {
      finishConfirm(false);
      return true;
    }
    if (isOpen("noticeDialog")) {
      finishNotice();
      return true;
    }
    if (GB.People && GB.People.isOpen()) {
      GB.People.close();
      return true;
    }
    return false;
  }

  function init() {
    byId("confirmCancel").addEventListener("click", function () { finishConfirm(false); });
    byId("confirmOk").addEventListener("click", function () { finishConfirm(true); });
    byId("confirmExtra").addEventListener("click", function () {
      finishConfirm(confirmExtraValue || "extra");
    });
    byId("confirmDialog").addEventListener("click", function (e) {
      if (e.target.id === "confirmDialog") finishConfirm(false);
    });
    byId("noticeOk").addEventListener("click", finishNotice);
    byId("noticeDialog").addEventListener("click", function (e) {
      if (e.target.id === "noticeDialog") finishNotice();
    });
  }

  return {
    init: init,
    confirm: confirm,
    notice: notice,
    setBusy: setBusy,
    closeAny: closeAny,
    isBlocking: function () {
      return isOpen("confirmDialog") || isOpen("noticeDialog");
    }
  };
})();
