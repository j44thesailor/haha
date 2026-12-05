(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});
  let container = null;
  function ensure() {
    if (container) return container;
    container = document.createElement("div");
    container.className = "toast-container";
    container.setAttribute("role", "status");
    container.setAttribute("aria-live", "polite");
    document.body.appendChild(container);
    return container;
  }
  function show(message, opts) {
    opts = opts || {};
    const type = opts.type || "info";
    const timeout = (opts.timeout == null) ? 6000 : opts.timeout;
    const c = ensure();
    const t = document.createElement("div");
    t.className = "toast toast-" + type;
    t.setAttribute("role", "status");
    const msg = document.createElement("span");
    msg.className = "toast-msg";
    msg.textContent = message;
    t.appendChild(msg);
    if (opts.actionLabel && typeof opts.onAction === "function") {
      const btn = document.createElement("button");
      btn.className = "toast-action";
      btn.textContent = opts.actionLabel;
      btn.addEventListener("click", function () { opts.onAction(); dismiss(); });
      t.appendChild(btn);
    }
    const closeBtn = document.createElement("button");
    closeBtn.className = "toast-close";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", dismiss);
    t.appendChild(closeBtn);
    c.appendChild(t);
    let timer = null;
    function startTimer() {
      if (timeout > 0) timer = setTimeout(dismiss, timeout);
    }
    function dismiss() { if (timer) clearTimeout(timer); if (t.parentNode) t.parentNode.removeChild(t); }
    t.addEventListener("mouseenter", function () { if (timer) { clearTimeout(timer); timer = null; } });
    t.addEventListener("mouseleave", function () { startTimer(); });
    startTimer();
    return { dismiss: dismiss };
  }
  Cal.toast = { show: show };
})();
