(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const SNAP_STEP = 15;
  const MIN_DURATION = 15;
  const EDGE_SCROLL_ZONE = 40;
  const CLICK_THRESHOLD = 5;
  const LONG_PRESS_MS = 300;

  let dragState = null;
  let ghostEl = null;
  let labelEl = null;
  let scrollTimer = null;
  let longPressTimer = null;
  let potentialDrag = null;

  function getPxPerHour() {
    return Cal.views.HOUR_HEIGHT;
  }

  function createGhost(colEl, startMin, endMin) {
    const pxPerHour = getPxPerHour();
    const top = startMin / 60 * pxPerHour;
    const height = Math.max(MIN_DURATION / 60 * pxPerHour, (endMin - startMin) / 60 * pxPerHour);

    ghostEl = document.createElement("div");
    ghostEl.className = "tg-ghost";
    const defaultColor = Cal.store.CATEGORIES[0].color;
    ghostEl.style.background = defaultColor + "99";
    ghostEl.style.borderLeftColor = defaultColor;
    ghostEl.style.top = top + "px";
    ghostEl.style.height = height + "px";
    ghostEl.style.left = "2px";
    ghostEl.style.right = "2px";

    labelEl = document.createElement("div");
    labelEl.className = "tg-ghost-label";
    updateLabel(startMin, endMin);
    ghostEl.appendChild(labelEl);

    colEl.appendChild(ghostEl);
  }

  function updateGhost(startMin, endMin) {
    if (!ghostEl) return;
    const pxPerHour = getPxPerHour();
    const top = Math.max(0, Math.min(24 * 60 - MIN_DURATION, startMin)) / 60 * pxPerHour;
    const clampedEnd = Math.min(24 * 60, Math.max(startMin + MIN_DURATION, endMin));
    const height = (clampedEnd - startMin) / 60 * pxPerHour;
    ghostEl.style.top = top + "px";
    ghostEl.style.height = height + "px";
    updateLabel(startMin, clampedEnd);
  }

  function updateLabel(startMin, endMin) {
    if (!labelEl) return;
    const displayEnd = endMin === 24 * 60 ? 24 * 60 - 1 : endMin;
    labelEl.textContent = Cal.date.minutesToHHmm(startMin) + " – " + Cal.date.minutesToHHmm(displayEnd);
  }

  function removeGhost() {
    if (ghostEl) {
      ghostEl.remove();
      ghostEl = null;
      labelEl = null;
    }
  }

  function getDayColFromPoint(x, y) {
    const body = document.querySelector(".tg-body");
    if (!body) return null;
    const cols = body.querySelectorAll(".tg-daycol");
    for (const col of cols) {
      const rect = col.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        return col;
      }
    }
    return null;
  }

  function getMinutesFromY(colEl, clientY) {
    const rect = colEl.getBoundingClientRect();
    const y = clientY - rect.top;
    return Cal.date.yToMinutes(y, getPxPerHour());
  }

  function isOverEvent(colEl, clientY) {
    const events = colEl.querySelectorAll(".tg-event");
    for (const ev of events) {
      const rect = ev.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return true;
      }
    }
    return false;
  }

  function startAutoScroll(colEl, clientY) {
    stopAutoScroll();
    const body = document.querySelector(".tg-body");
    if (!body) return;

    const rect = body.getBoundingClientRect();
    const distanceFromTop = clientY - rect.top;
    const distanceFromBottom = rect.bottom - clientY;

    scrollTimer = setInterval(function () {
      if (distanceFromTop < EDGE_SCROLL_ZONE) {
        body.scrollTop -= 10;
      } else if (distanceFromBottom < EDGE_SCROLL_ZONE) {
        body.scrollTop += 10;
      }
    }, 16);
  }

  function stopAutoScroll() {
    if (scrollTimer) {
      clearInterval(scrollTimer);
      scrollTimer = null;
    }
  }

  function openQuickCreate(date, startMin, endMin, anchorRect) {
    const displayEnd = endMin === 24 * 60 ? 24 * 60 - 1 : endMin;
    const startStr = Cal.date.minutesToHHmm(startMin);
    const endStr = Cal.date.minutesToHHmm(displayEnd);
    const d = Cal.date.parseISODate(date);
    const dayName = new Intl.DateTimeFormat("vi-VN", { weekday: "long" }).format(d);
    const dayNum = d.getDate();
    const monthNum = d.getMonth() + 1;
    const dateLabel = dayName + ", " + dayNum + " tháng " + monthNum + " · " + startStr + " – " + endStr;

    Cal.modal.openQuick({
      date: date,
      start: startStr,
      end: endStr,
      anchorRect: anchorRect,
      dateLabel: dateLabel
    });
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;

    const colEl = getDayColFromPoint(e.clientX, e.clientY);
    if (!colEl) return;

    if (isOverEvent(colEl, e.clientY)) return;

    const target = e.target;
    if (target.closest(".tg-event") || target.closest(".tg-nowline")) return;

    potentialDrag = {
      colEl: colEl,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      isTouch: e.pointerType === "touch"
    };

    if (potentialDrag.isTouch) {
      longPressTimer = setTimeout(function () {
        beginDrag(e);
      }, LONG_PRESS_MS);
    } else {
      beginDrag(e);
    }
  }

  function beginDrag(e) {
    if (!potentialDrag) return;

    const colEl = potentialDrag.colEl;
    const startMin = getMinutesFromY(colEl, e.clientY);
    const snappedStart = Cal.date.snapMinutes(startMin, SNAP_STEP);

    dragState = {
      colEl: colEl,
      date: colEl.dataset.iso,
      anchorMin: snappedStart,
      currentMin: snappedStart,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false
    };

    createGhost(colEl, snappedStart, snappedStart + MIN_DURATION);

    e.target.setPointerCapture(e.pointerId);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
    document.addEventListener("keydown", onKeyDown);

    document.body.style.userSelect = "none";
    document.body.style.touchAction = "none";
    colEl.style.touchAction = "none";

    potentialDrag = null;
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function onPointerMove(e) {
    if (!dragState) return;

    const dx = e.clientX - dragState.startClientX;
    const dy = e.clientY - dragState.startClientY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (!dragState.moved && distance >= CLICK_THRESHOLD) {
      dragState.moved = true;
    }

    if (!dragState.moved) return;

    const colEl = dragState.colEl;
    let currentMin = getMinutesFromY(colEl, e.clientY);
    currentMin = Cal.date.snapMinutes(currentMin, SNAP_STEP);
    currentMin = Math.max(0, Math.min(24 * 60, currentMin));

    const startMin = Math.min(dragState.anchorMin, currentMin);
    const endMin = Math.max(dragState.anchorMin, currentMin);

    if (endMin - startMin < MIN_DURATION) {
      if (currentMin >= dragState.anchorMin) {
        dragState.currentMin = startMin + MIN_DURATION;
      } else {
        dragState.currentMin = Math.max(MIN_DURATION, endMin);
      }
    } else {
      dragState.currentMin = currentMin;
    }

    const finalStart = Math.min(dragState.anchorMin, dragState.currentMin);
    const finalEnd = Math.max(dragState.anchorMin, dragState.currentMin);

    updateGhost(finalStart, finalEnd);
    startAutoScroll(colEl, e.clientY);
  }

  function onPointerUp(e) {
    if (!dragState) {
      cleanup();
      return;
    }

    e.target.releasePointerCapture(e.pointerId);
    stopAutoScroll();

    const colEl = dragState.colEl;
    const anchorMin = dragState.anchorMin;
    const currentMin = dragState.currentMin;
    const moved = dragState.moved;

    cleanup();

    if (!moved) {
      const snappedStart = Cal.date.snapMinutes(anchorMin, 30);
      const start = Cal.date.minutesToHHmm(snappedStart);
      const end = Cal.date.minutesToHHmm(snappedStart + 60);
      Cal.modal.openNew({ date: colEl.dataset.iso, start: start, end: end });
      return;
    }

    const startMin = Math.min(anchorMin, currentMin);
    let endMin = Math.max(anchorMin, currentMin);

    if (endMin - startMin < MIN_DURATION) {
      endMin = startMin + MIN_DURATION;
    }
    if (endMin > 24 * 60) endMin = 24 * 60;

    const ghostRect = ghostEl ? ghostEl.getBoundingClientRect() : colEl.getBoundingClientRect();
    openQuickCreate(colEl.dataset.iso, startMin, endMin, ghostRect);

    // Swallow the next click after a real drag
    window.addEventListener("click", function swallowClick(ev) {
      ev.stopPropagation();
      ev.preventDefault();
    }, { capture: true, once: true });
  }

  function onPointerCancel(e) {
    if (!dragState) return;
    e.target.releasePointerCapture(e.pointerId);
    stopAutoScroll();
    removeGhost();
    cleanup();
  }

  function cancelGhost() {
    removeGhost();
    cleanup();
  }

  function onKeyDown(e) {
    if (e.key === "Escape" && dragState) {
      cancelGhost();
    }
  }

  function cleanup() {
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("pointercancel", onPointerCancel);
    document.removeEventListener("keydown", onKeyDown);
    document.body.style.userSelect = "";
    document.body.style.touchAction = "";
    if (dragState && dragState.colEl) {
      dragState.colEl.style.touchAction = "";
    }
    dragState = null;
    potentialDrag = null;
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function init() {
    const vc = document.getElementById("view-container");
    vc.addEventListener("pointerdown", onPointerDown);
  }

  Cal.interactions = { init: init, cancelGhost: cancelGhost };
})();