GB.Drop = (function () {
  let open = null;

  function selectedOption(sel) {
    return sel.options[sel.selectedIndex] || null;
  }

  function labelOf(sel) {
    const opt = selectedOption(sel);
    return opt ? opt.textContent : "";
  }

  function syncButton(sel) {
    const btn = sel._dropBtn;
    if (!btn) return;
    btn.textContent = labelOf(sel);
    btn.disabled = !!sel.disabled;
    btn.title = sel.title || labelOf(sel);
    if (sel.dataset.hue) btn.dataset.hue = sel.dataset.hue;
    else delete btn.dataset.hue;
    const empty = !sel.value;
    btn.classList.toggle("is-placeholder", empty);
  }

  function park(menu) {
    if (!menu) return;
    menu.hidden = true;
    menu.style.top = "";
    menu.style.left = "";
    menu.style.bottom = "";
    menu.style.width = "";
    menu.style.maxHeight = "";
    if (menu._dropHost && menu.parentElement !== menu._dropHost) {
      menu._dropHost.appendChild(menu);
    }
  }

  function close() {
    if (!open) return;
    const current = open;
    open = null;
    if (current.btn) current.btn.setAttribute("aria-expanded", "false");
    park(current.menu);
    if (current.onClose) current.onClose();
  }

  function place(anchor, menu) {
    const pad = 8;
    const gap = 4;
    const rect = anchor.getBoundingClientRect();
    const width = Math.max(rect.width, menu._dropMinWidth || 0, 148);
    menu.style.position = "fixed";
    menu.style.right = "auto";
    menu.style.bottom = "auto";
    menu.style.width = width + "px";
    menu.style.maxHeight = Math.min(280, window.innerHeight - pad * 2) + "px";
    let left = rect.left;
    if (left + width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - pad - width);
    if (left < pad) left = pad;
    menu.style.left = left + "px";
    menu.style.top = (rect.bottom + gap) + "px";
    const box = menu.getBoundingClientRect();
    if (box.bottom > window.innerHeight - pad && rect.top - gap - box.height >= pad) {
      menu.style.top = "auto";
      menu.style.bottom = (window.innerHeight - rect.top + gap) + "px";
    }
  }

  function show(anchor, menu, btn, onClose) {
    close();
    menu._dropHost = menu._dropHost || menu.parentElement;
    document.body.appendChild(menu);
    menu.hidden = false;
    if (btn) btn.setAttribute("aria-expanded", "true");
    place(anchor, menu);
    open = { anchor: anchor, menu: menu, btn: btn, onClose: onClose };
  }

  function paintSelectMenu(sel, menu) {
    menu.innerHTML = "";
    Array.prototype.forEach.call(sel.options, function (opt) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "ui-drop-item";
      item.setAttribute("role", "option");
      item.textContent = opt.textContent;
      item.disabled = !!opt.disabled;
      if (opt.value === sel.value) item.classList.add("on");
      item.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      item.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (opt.disabled) return;
        if (sel.value !== opt.value) {
          sel.value = opt.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
        }
        syncButton(sel);
        close();
        if (sel._dropBtn) sel._dropBtn.focus();
      });
      menu.appendChild(item);
    });
  }

  function enhance(sel) {
    if (!sel || sel._dropBtn) {
      if (sel) syncButton(sel);
      return sel;
    }
    const wrap = document.createElement("div");
    wrap.className = "ui-drop";
    if (sel.parentNode) sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.classList.add("ui-drop-native");
    sel.tabIndex = -1;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = (sel.className.replace(/\bui-drop-native\b/g, "").trim() + " ui-drop-btn").trim();
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    if (sel.getAttribute("aria-label")) btn.setAttribute("aria-label", sel.getAttribute("aria-label"));
    const menu = document.createElement("div");
    menu.className = "ui-drop-menu";
    menu.hidden = true;
    menu.setAttribute("role", "listbox");
    menu._dropHost = wrap;
    menu._dropMinWidth = 148;
    sel._dropBtn = btn;
    sel._dropMenu = menu;
    wrap.append(btn, menu);
    syncButton(sel);

    btn.addEventListener("mousedown", function (e) { e.stopPropagation(); });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (sel.disabled) return;
      if (open && open.menu === menu) {
        close();
        return;
      }
      paintSelectMenu(sel, menu);
      show(btn, menu, btn);
      const current = menu.querySelector(".ui-drop-item.on") || menu.querySelector(".ui-drop-item");
      if (current) current.focus();
    });
    btn.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        btn.click();
      }
    });
    menu.addEventListener("keydown", function (e) {
      const items = Array.prototype.slice.call(menu.querySelectorAll(".ui-drop-item:not(:disabled)"));
      const idx = items.indexOf(document.activeElement);
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        btn.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        (items[idx + 1] || items[0]).focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        (items[idx - 1] || items[items.length - 1]).focus();
      }
    });
    sel.addEventListener("change", function () { syncButton(sel); });
    const observer = new MutationObserver(function () { syncButton(sel); });
    observer.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "data-hue", "title"] });
    return sel;
  }

  function enhanceAll(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll("select"), enhance);
  }

  document.addEventListener("pointerdown", function (e) {
    if (!open) return;
    if (e.target.closest(".ui-drop-menu, .req-drop-menu, .ui-drop-btn, .req-drop-btn")) return;
    close();
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    e.stopPropagation();
    const btn = open.btn;
    close();
    if (btn) btn.focus();
  }, true);
  window.addEventListener("resize", close);
  window.addEventListener("scroll", function (e) {
    if (!open) return;
    if (e.target && e.target.closest && e.target.closest(".ui-drop-menu, .req-drop-menu")) return;
    close();
  }, true);

  return {
    enhance: enhance,
    enhanceAll: enhanceAll,
    show: show,
    close: close,
    place: place,
    isOpen: function () { return !!open; }
  };
})();
