(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const SNAP_STEP = 15;
  const MIN_DURATION = 15;
  const EDGE_SCROLL_ZONE = 40;
  const CLICK_THRESHOLD = 5;
  const LONG_PRESS_MS = 300;
  const LONG_PRESS_MOVE_THRESHOLD = 10;

  let dragState = null;
  let ghostEl = null;
  let labelEl = null;
  let scrollTimer = null;
  let longPressTimer = null;
  let potentialDrag = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let touchMoveHandler = null;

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
    labelEl.textContent = Cal.date.minutesToHHmm(startMin) + " \u2013 " + Cal.date.minutesToHHmm(displayEnd);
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

  function isOverEvent(colEl, clientX, clientY) {
    const events = colEl.querySelectorAll(".tg-event");
    for (const ev of events) {
      const rect = ev.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return true;
      }
    }
    return false;
  }

  function getEventTimes(eventEl) {
    if (!eventEl) return null;
    let startStr = eventEl.dataset.start;
    let endStr = eventEl.dataset.end;
    if (!startStr || !endStr) {
      const timeEl = eventEl.querySelector(".tg-event-time");
      if (timeEl && timeEl.textContent) {
        const parts = timeEl.textContent.split(" \u2013 ");
        if (parts.length === 2) { startStr = parts[0]; endStr = parts[1]; }
      }
    }
    if ((!startStr || !endStr) && eventEl.dataset.eventId && Cal.store) {
      const found = Cal.store.allEvents().find(function (ev) { return ev.id === eventEl.dataset.eventId; });
      if (found) { startStr = found.start; endStr = found.end; }
    }
    const startMin = Cal.date.parseTime(startStr);
    const endMin = Cal.date.parseTime(endStr);
    if (startMin === null || endMin === null) return null;
    return { startMin: startMin, endMin: endMin };
  }

  function armSwallowClick() {
    const swallow = function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(function () {
      window.removeEventListener("click", swallow, { capture: true });
    }, 50);
  }

  function startAutoScroll(colEl, clientX, clientY) {
    lastPointerX = clientX;
    lastPointerY = clientY;
    if (scrollTimer) return;
    scrollTimer = requestAnimationFrame(autoScrollTick);
  }

  function stopAutoScroll() {
    if (scrollTimer) {
      cancelAnimationFrame(scrollTimer);
      scrollTimer = null;
    }
  }

  function autoScrollTick() {
    if (!dragState) {
      scrollTimer = null;
      return;
    }
    const body = document.querySelector(".tg-body");
    if (!body) {
      scrollTimer = null;
      return;
    }
    const clientX = lastPointerX;
    const clientY = lastPointerY;
    const rect = body.getBoundingClientRect();
    const distanceFromTop = clientY - rect.top;
    const distanceFromBottom = rect.bottom - clientY;
    let scrolled = false;

    if (distanceFromTop < EDGE_SCROLL_ZONE) {
      body.scrollTop -= 10;
      scrolled = true;
    } else if (distanceFromBottom < EDGE_SCROLL_ZONE) {
      body.scrollTop += 10;
      scrolled = true;
    }

    if (scrolled) {
      const syntheticEv = { clientX: clientX, clientY: clientY };
      if (dragState.type === "create") {
        handleCreateMove(syntheticEv);
      } else if (dragState.type === "resize") {
        handleResizeMove(syntheticEv);
      } else if (dragState.type === "move") {
        handleEventMove(syntheticEv);
      }
    }

    scrollTimer = requestAnimationFrame(autoScrollTick);
  }

  function openQuickCreate(date, startMin, endMin, anchorRect) {
    const displayEnd = endMin === 24 * 60 ? 24 * 60 - 1 : endMin;
    const startStr = Cal.date.minutesToHHmm(startMin);
    const endStr = Cal.date.minutesToHHmm(displayEnd);
    const d = Cal.date.parseISODate(date);
    const dayName = new Intl.DateTimeFormat("vi-VN", { weekday: "long" }).format(d);
    const dayNum = d.getDate();
    const monthNum = d.getMonth() + 1;
    const dateLabel = dayName + ", " + dayNum + " th\u00e1ng " + monthNum + " \u00b7 " + startStr + " \u2013 " + endStr;

    Cal.modal.openQuick({
      date: date,
      start: startStr,
      end: endStr,
      anchorRect: anchorRect,
      dateLabel: dateLabel
    });
  }

  function setupLongPressTouch(e, triggerFn) {
    const startX = e.clientX;
    const startY = e.clientY;
    let timer = null;
    let cancelled = false;
    const onMove = function (ev) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > LONG_PRESS_MOVE_THRESHOLD) {
        if (timer) { clearTimeout(timer); timer = null; }
        remove();
        cancelled = true;
      }
    };
    const onUp = function () {
      if (timer) { clearTimeout(timer); timer = null; }
      remove();
    };
    function remove() {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);

    timer = setTimeout(function () {
      if (cancelled) return;
      remove();
      navigator.vibrate?.(10);
      triggerFn();
    }, LONG_PRESS_MS);
  }

  function onPointerDown(e) {
    if (Cal.store.isReadOnly()) return;
    if (e.button !== 0) return;

    const target = e.target;
    const resizeHandle = target.closest(".tg-resize-handle");
    const eventEl = target.closest(".tg-event");

    if (resizeHandle) {
      e.stopPropagation();
      if (e.pointerType === "touch") {
        setupLongPressTouch(e, function () { beginResizeDrag(e, resizeHandle.parentElement); });
      } else {
        beginResizeDrag(e, resizeHandle.parentElement);
      }
      return;
    }

    if (eventEl) {
      if (e.pointerType === "touch") {
        setupLongPressTouch(e, function () { beginMoveDrag(e, eventEl); });
      } else {
        beginMoveDrag(e, eventEl);
      }
      return;
    }

    if (target.closest(".tg-nowline") || target.closest(".tg-timecol")) return;

    const colEl = getDayColFromPoint(e.clientX, e.clientY);
    if (!colEl) return;

    if (isOverEvent(colEl, e.clientX, e.clientY)) return;

    potentialDrag = {
      colEl: colEl,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      isTouch: e.pointerType === "touch",
      longPressTriggered: false
    };

    if (potentialDrag.isTouch) {
      const onTempMove = function (ev) {
        if (!potentialDrag) { removeTemp(); return; }
        const dx = ev.clientX - potentialDrag.startX;
        const dy = ev.clientY - potentialDrag.startY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance > LONG_PRESS_MOVE_THRESHOLD) {
          if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
          removeTemp();
          potentialDrag = null;
        }
      };
      const onTempUp = function () {
        if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
        removeTemp();
        potentialDrag = null;
      };
      const onTempCancel = onTempUp;
      function removeTemp() {
        document.removeEventListener("pointermove", onTempMove);
        document.removeEventListener("pointerup", onTempUp);
        document.removeEventListener("pointercancel", onTempCancel);
      }
      potentialDrag._removeTemp = removeTemp;
      document.addEventListener("pointermove", onTempMove);
      document.addEventListener("pointerup", onTempUp);
      document.addEventListener("pointercancel", onTempCancel);

      longPressTimer = setTimeout(function () {
        if (!potentialDrag) return;
        potentialDrag.longPressTriggered = true;
        navigator.vibrate?.(10);
        if (potentialDrag._removeTemp) potentialDrag._removeTemp();
        beginDrag(e);
      }, LONG_PRESS_MS);
    } else {
      beginDrag(e);
    }
  }

  function beginDrag(e) {
    if (!potentialDrag) return;

    if (potentialDrag._removeTemp) { potentialDrag._removeTemp(); potentialDrag._removeTemp = null; }

    removeGhost();

    const colEl = potentialDrag.colEl;
    const startMin = getMinutesFromY(colEl, e.clientY);
    const snappedStart = Cal.date.snapMinutes(startMin, SNAP_STEP);

    dragState = {
      type: "create",
      colEl: colEl,
      date: colEl.dataset.iso,
      anchorMin: snappedStart,
      currentMin: snappedStart,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false
    };

    createGhost(colEl, snappedStart, snappedStart + MIN_DURATION);

    try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
    document.addEventListener("keydown", onKeyDown);

    document.body.style.userSelect = "none";

    if (potentialDrag.isTouch && potentialDrag.longPressTriggered) {
      touchMoveHandler = function (te) {
        te.preventDefault();
      };
      document.addEventListener("touchmove", touchMoveHandler, { passive: false });
    }

    potentialDrag = null;
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function beginResizeDrag(e, eventEl) {
    const colEl = eventEl.closest(".tg-daycol");
    if (!colEl) return;

    const times = getEventTimes(eventEl);
    if (!times) return;
    const startMin = times.startMin;
    const endMin = times.endMin;
    const eventId = eventEl.dataset.eventId;
    const occDate = eventEl.dataset.occDate;

    dragState = {
      type: "resize",
      colEl: colEl,
      originalColEl: colEl,
      eventEl: eventEl,
      eventId: eventId,
      occDate: occDate,
      date: colEl.dataset.iso,
      originalStartMin: startMin,
      originalEndMin: endMin,
      anchorMin: endMin,
      currentMin: endMin,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
      eventTop: parseFloat(eventEl.style.top) || 0,
      eventHeight: parseFloat(eventEl.style.height) || 0
    };

    try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
    document.addEventListener("keydown", onKeyDown);

    document.body.style.userSelect = "none";

    if (e.pointerType === "touch") {
      touchMoveHandler = function (te) {
        te.preventDefault();
      };
      document.addEventListener("touchmove", touchMoveHandler, { passive: false });
    }

    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function beginMoveDrag(e, eventEl) {
    const colEl = eventEl.closest(".tg-daycol");
    if (!colEl) return;

    const times = getEventTimes(eventEl);
    if (!times) return;
    const startMin = times.startMin;
    const endMin = times.endMin;
const duration = endMin - startMin;
const eventId = eventEl.dataset.eventId;
const occDate = eventEl.dataset.occDate;
const grabOffsetMin = getMinutesFromY(colEl, e.clientY) - startMin;

dragState = {
  type: "move",
  colEl: colEl,
  originalColEl: colEl,
  eventEl: eventEl,
  eventId: eventId,
  occDate: occDate,
  date: colEl.dataset.iso,
  originalDate: colEl.dataset.iso,
  originalStartMin: startMin,
  originalEndMin: endMin,
  duration: duration,
  grabOffsetMin: grabOffsetMin,
  anchorMin: startMin,
  currentMin: startMin,
  startClientX: e.clientX,
  startClientY: e.clientY,
  moved: false,
  eventTop: parseFloat(eventEl.style.top) || 0,
  eventHeight: parseFloat(eventEl.style.height) || 0,
  eventLeft: parseFloat(eventEl.style.left) || 0,
  eventWidth: parseFloat(eventEl.style.width) || 0
};

    try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
    document.addEventListener("keydown", onKeyDown);

    document.body.style.userSelect = "none";

    if (e.pointerType === "touch") {
      touchMoveHandler = function (te) {
        te.preventDefault();
      };
      document.addEventListener("touchmove", touchMoveHandler, { passive: false });
    }

    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function onPointerMove(e) {
    if (!dragState) return;

    if (potentialDrag && !potentialDrag.longPressTriggered) {
      const dx = e.clientX - potentialDrag.startX;
      const dy = e.clientY - potentialDrag.startY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > LONG_PRESS_MOVE_THRESHOLD) {
        if (longPressTimer) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        potentialDrag = null;
        return;
      }
    }

    const dx = e.clientX - dragState.startClientX;
    const dy = e.clientY - dragState.startClientY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (!dragState.moved && distance >= CLICK_THRESHOLD) {
      dragState.moved = true;
    }

    if (!dragState.moved) return;

    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    if (dragState.type === "create") {
      handleCreateMove(e);
    } else if (dragState.type === "resize") {
      handleResizeMove(e);
    } else if (dragState.type === "move") {
      handleEventMove(e);
    }

    startAutoScroll(dragState.colEl, e.clientX, e.clientY);
  }

  function handleCreateMove(e) {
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
  }

  function handleResizeMove(e) {
    const colEl = dragState.colEl;
    let currentMin = getMinutesFromY(colEl, e.clientY);
    currentMin = Cal.date.snapMinutes(currentMin, SNAP_STEP);
    currentMin = Math.max(0, Math.min(24 * 60, currentMin));

    const newEndMin = currentMin;
    const startMin = dragState.originalStartMin;

    let finalEndMin = newEndMin;
    if (finalEndMin - startMin < MIN_DURATION) {
      finalEndMin = startMin + MIN_DURATION;
    }
    if (finalEndMin > 24 * 60) finalEndMin = 24 * 60;

    dragState.currentMin = finalEndMin;

    const pxPerHour = getPxPerHour();
    const newTop = startMin / 60 * pxPerHour;
    const newHeight = Math.max(MIN_DURATION / 60 * pxPerHour, (finalEndMin - startMin) / 60 * pxPerHour);

    dragState.eventEl.style.top = newTop + "px";
    dragState.eventEl.style.height = newHeight + "px";
    const timeEl = dragState.eventEl.querySelector(".tg-event-time");
    if (timeEl) {
      const dispEnd = finalEndMin === 24 * 60 ? 24 * 60 - 1 : finalEndMin;
      timeEl.textContent = Cal.date.minutesToHHmm(startMin) + " \u2013 " + Cal.date.minutesToHHmm(dispEnd);
    }
  }

  function handleEventMove(e) {
    const body = document.querySelector(".tg-body");
    if (!body) return;

    const colEls = body.querySelectorAll(".tg-daycol");
    let targetCol = null;
    for (const col of colEls) {
      const rect = col.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        targetCol = col;
        break;
      }
    }

    if (!targetCol) targetCol = dragState.colEl;

let currentMin = getMinutesFromY(targetCol, e.clientY) - (dragState.grabOffsetMin || 0);
currentMin = Cal.date.snapMinutes(currentMin, SNAP_STEP);
currentMin = Math.max(0, Math.min(24 * 60 - dragState.duration, currentMin));

    const newStartMin = currentMin;
    const newEndMin = newStartMin + dragState.duration;

    dragState.currentMin = newStartMin;
    dragState.date = targetCol.dataset.iso;

    const pxPerHour = getPxPerHour();
    const newTop = newStartMin / 60 * pxPerHour;

    if (targetCol !== dragState.colEl) {
      targetCol.appendChild(dragState.eventEl);
      dragState.colEl = targetCol;
    }

    dragState.eventEl.style.top = newTop + "px";
    const timeEl = dragState.eventEl.querySelector(".tg-event-time");
    if (timeEl) {
      const dispEnd = newEndMin === 24 * 60 ? 24 * 60 - 1 : newEndMin;
      timeEl.textContent = Cal.date.minutesToHHmm(newStartMin) + " \u2013 " + Cal.date.minutesToHHmm(dispEnd);
    }
  }

  function onPointerUp(e) {
    if (!dragState) {
      cleanup();
      return;
    }

    try { e.target.releasePointerCapture(e.pointerId); } catch (_) {}
    stopAutoScroll();

    if (dragState.type === "create") {
      handleCreateUp(e);
    } else if (dragState.type === "resize") {
      handleResizeUp(e);
    } else if (dragState.type === "move") {
      handleMoveUp(e);
    }
  }

  function handleCreateUp(e) {
    const colEl = dragState.colEl;
    const anchorMin = dragState.anchorMin;
    const currentMin = dragState.currentMin;
    const moved = dragState.moved;

    if (!moved) {
      let snappedStart = Cal.date.snapMinutes(anchorMin, 30);
      if (snappedStart > 23 * 60 + 45) snappedStart = 23 * 60 + 45;
      // also snap to 30 boundary? Actually spec says clamp max 23:45
      const endMin = Math.min(24 * 60, snappedStart + 60);
      const ghostRect = ghostEl ? ghostEl.getBoundingClientRect() : colEl.getBoundingClientRect();
      updateGhost(snappedStart, endMin);
      cleanup();
      openQuickCreate(colEl.dataset.iso, snappedStart, endMin, ghostRect);
      return;
    }

    const startMin = Math.min(anchorMin, currentMin);
    let endMin = Math.max(anchorMin, currentMin);

    if (endMin - startMin < MIN_DURATION) {
      endMin = startMin + MIN_DURATION;
    }
    if (endMin > 24 * 60) endMin = 24 * 60;

    const ghostRect = ghostEl ? ghostEl.getBoundingClientRect() : colEl.getBoundingClientRect();
    cleanup();
    openQuickCreate(colEl.dataset.iso, startMin, endMin, ghostRect);
    armSwallowClick();
  }

  function handleResizeUp(e) {
    const eventId = dragState.eventId;
    const occDate = dragState.occDate;
    const newEndMin = dragState.currentMin;
    const startMin = dragState.originalStartMin;

    let finalEndMin = newEndMin;
    if (finalEndMin - startMin < MIN_DURATION) {
      finalEndMin = startMin + MIN_DURATION;
    }
    if (finalEndMin > 24 * 60) finalEndMin = 24 * 60;

    const newStart = Cal.date.minutesToHHmm(startMin);
    const newEnd = Cal.date.minutesToHHmm(finalEndMin === 24 * 60 ? 24 * 60 - 1 : finalEndMin);

const moved = dragState.moved;
cleanup();

if (moved) {
  Cal.interactions.commitResize({
    eventId: eventId,
    occDate: occDate,
    startMin: startMin,
    endMin: finalEndMin
  });
  armSwallowClick();
}
}

  function handleMoveUp(e) {
    const eventId = dragState.eventId;
    const occDate = dragState.occDate;
    const newDate = dragState.date;
    const newStartMin = dragState.currentMin;
    const newEndMin = newStartMin + dragState.duration;

    const newStart = Cal.date.minutesToHHmm(newStartMin);
    const newEnd = Cal.date.minutesToHHmm(newEndMin === 24 * 60 ? 24 * 60 - 1 : newEndMin);

    const moved = dragState.moved;
    const dateChanged = newDate !== dragState.originalDate;
    const timeChanged = newStartMin !== dragState.originalStartMin;

cleanup();

if (moved || dateChanged || timeChanged) {
  Cal.interactions.commitMove({
    eventId: eventId,
    occDate: occDate,
    date: newDate,
    startMin: newStartMin,
    endMin: newEndMin
  });
  armSwallowClick();
}
}

  function commitMove(params) {
  const eventId = params.eventId;
  const occDate = params.occDate;
  const date = params.date;
  const startMin = params.startMin;
  const endMin = params.endMin;
  const displayEnd = endMin === 24 * 60 ? 24 * 60 - 1 : endMin;
  const newStart = Cal.date.minutesToHHmm(startMin);
  const newEnd = Cal.date.minutesToHHmm(displayEnd);

  const master = Cal.store.allEvents().find(function (e) { return e.id === eventId; });
  if (master && master.recurrence && occDate) {
    const created = Cal.store.createEvent({
      title: master.title,
      date: date,
      start: newStart,
      end: newEnd,
      categoryId: master.categoryId,
      description: master.description || "",
      recurrence: null
    });
    if (created) {
      const excluded = Cal.store.excludeOccurrence(eventId, occDate);
      if (!excluded) {
        Cal.store.deleteEvent(created.id);
        Cal.toast.show("Không thể di chuyển sự kiện", { type: "error" });
      } else if (Cal.toast) {
        Cal.toast.show("Đã di chuyển sự kiện", {
          type: "info",
          timeout: 7000,
          actionLabel: "Hoàn tác",
          onAction: function () {
            Cal.store.deleteEvent(created.id);
            Cal.store.unexcludeOccurrence(eventId, occDate);
          }
        });
      }
    } else {
      Cal.toast.show("Không thể di chuyển sự kiện", { type: "error" });
    }
  } else {
    const prev = master ? { date: master.date, start: master.start, end: master.end } : null;
    const res = Cal.store.updateEvent(eventId, { date: date, start: newStart, end: newEnd });
    if (!res) {
      Cal.toast.show("Không thể di chuyển sự kiện", { type: "error" });
    } else if (prev && Cal.toast) {
      Cal.toast.show("Đã di chuyển sự kiện", {
        type: "info",
        timeout: 7000,
        actionLabel: "Hoàn tác",
        onAction: function () { Cal.store.updateEvent(eventId, prev); }
      });
    }
  }
}

function commitResize(params) {
  const eventId = params.eventId;
  const occDate = params.occDate;
  const startMin = params.startMin;
  const endMin = params.endMin;
  const displayEnd = endMin === 24 * 60 ? 24 * 60 - 1 : endMin;
  const newStart = Cal.date.minutesToHHmm(startMin);
  const newEnd = Cal.date.minutesToHHmm(displayEnd);

  const master = Cal.store.allEvents().find(function (e) { return e.id === eventId; });
  if (master && master.recurrence && occDate) {
    const created = Cal.store.createEvent({
      title: master.title,
      date: occDate,
      start: newStart,
      end: newEnd,
      categoryId: master.categoryId,
      description: master.description || "",
      recurrence: null
    });
    if (created) {
      const excluded = Cal.store.excludeOccurrence(eventId, occDate);
      if (!excluded) {
        Cal.store.deleteEvent(created.id);
        Cal.toast.show("Không thể đổi thời lượng sự kiện", { type: "error" });
      } else if (Cal.toast) {
        Cal.toast.show("Đã đổi thời lượng sự kiện", {
          type: "info",
          timeout: 7000,
          actionLabel: "Hoàn tác",
          onAction: function () {
            Cal.store.deleteEvent(created.id);
            Cal.store.unexcludeOccurrence(eventId, occDate);
          }
        });
      }
    } else {
      Cal.toast.show("Không thể đổi thời lượng sự kiện", { type: "error" });
    }
  } else {
    const prevEnd = master ? master.end : null;
    const res = Cal.store.updateEvent(eventId, { end: newEnd });
    if (!res) {
      Cal.toast.show("Không thể đổi thời lượng sự kiện", { type: "error" });
    } else if (prevEnd && Cal.toast) {
      Cal.toast.show("Đã đổi thời lượng sự kiện", {
        type: "info",
        timeout: 7000,
        actionLabel: "Hoàn tác",
        onAction: function () { Cal.store.updateEvent(eventId, { end: prevEnd }); }
      });
    }
  }
}

  function revertEventDom() {
    if (!dragState || !dragState.eventEl) return;
    const timeEl = dragState.eventEl.querySelector(".tg-event-time");
    if (timeEl && typeof dragState.originalStartMin === "number" && typeof dragState.originalEndMin === "number") {
      timeEl.textContent = Cal.date.minutesToHHmm(dragState.originalStartMin) + " \u2013 " + Cal.date.minutesToHHmm(dragState.originalEndMin);
    }
    if (dragState.type === "move") {
      if (dragState.originalColEl && dragState.eventEl.parentElement !== dragState.originalColEl) {
        dragState.originalColEl.appendChild(dragState.eventEl);
      }
      dragState.eventEl.style.top = dragState.eventTop + "px";
    } else if (dragState.type === "resize") {
      dragState.eventEl.style.top = dragState.eventTop + "px";
      dragState.eventEl.style.height = dragState.eventHeight + "px";
    }
  }

function onPointerCancel(e) {
    if (!dragState) return;
    try { e.target.releasePointerCapture(e.pointerId); } catch (_) {}
    stopAutoScroll();
    revertEventDom();
    removeGhost();
    cleanup();
  }

  function cancelGhost() {
    stopAutoScroll();
    revertEventDom();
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
    if (touchMoveHandler) {
      document.removeEventListener("touchmove", touchMoveHandler, { passive: false });
      touchMoveHandler = null;
    }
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

  let monthDragPayload = null;

  function initMonthDrag(vc) {
    vc.addEventListener("dragstart", function (e) {
      if (Cal.store.isReadOnly()) { e.preventDefault(); return; }
      const evEl = e.target.closest(".month-event");
      if (!evEl) return;
      monthDragPayload = {
        eventId: evEl.dataset.eventId,
        occDate: evEl.dataset.occDate || null,
        fromDate: evEl.dataset.date || null
      };
      evEl.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", monthDragPayload.eventId); } catch (_) {}
      }
    });
    vc.addEventListener("dragover", function (e) {
      if (!monthDragPayload) return;
      const cell = e.target.closest(".month-cell");
      if (!cell) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      vc.querySelectorAll(".month-cell.drag-over").forEach(function (c) { if (c !== cell) c.classList.remove("drag-over"); });
      cell.classList.add("drag-over");
    });
    vc.addEventListener("dragleave", function (e) {
      const cell = e.target.closest(".month-cell");
      if (cell && !cell.contains(e.relatedTarget)) cell.classList.remove("drag-over");
    });
    vc.addEventListener("dragend", function () {
      monthDragPayload = null;
      vc.querySelectorAll(".month-cell.drag-over").forEach(function (c) { c.classList.remove("drag-over"); });
      vc.querySelectorAll(".month-event.dragging").forEach(function (el) { el.classList.remove("dragging"); });
    });
    vc.addEventListener("drop", function (e) {
      if (!monthDragPayload) return;
      const cell = e.target.closest(".month-cell");
      if (!cell) return;
      e.preventDefault();
      cell.classList.remove("drag-over");
      const targetDate = cell.dataset.iso;
      const payload = monthDragPayload;
      monthDragPayload = null;
      if (!targetDate || targetDate === payload.fromDate) return;
      const master = Cal.store.allEvents().find(function (ev) { return ev.id === payload.eventId; });
      if (!master) return;
      if (master.recurrence && payload.occDate) {
        const created = Cal.store.createEvent({
          title: master.title,
          date: targetDate,
          start: master.start,
          end: master.end,
          allDay: master.allDay === true,
          categoryId: master.categoryId,
          description: master.description || "",
          recurrence: null
        });
        if (created) {
          const ex = Cal.store.excludeOccurrence(master.id, payload.occDate);
          if (!ex) {
            Cal.store.deleteEvent(created.id);
            Cal.toast.show("Không thể di chuyển sự kiện", { type: "error" });
          } else if (Cal.toast) {
            Cal.toast.show("Đã chuyển sang ngày " + targetDate, {
              type: "info",
              timeout: 7000,
              actionLabel: "Hoàn tác",
              onAction: function () {
                Cal.store.deleteEvent(created.id);
                Cal.store.unexcludeOccurrence(master.id, payload.occDate);
              }
            });
          }
        }
      } else {
        const prev = { date: master.date, endDate: master.endDate || null };
        let nextEndDate = null;
        if (master.endDate && master.endDate > master.date) {
          const span = Cal.date.daysBetween(Cal.date.parseISODate(master.date), Cal.date.parseISODate(master.endDate));
          nextEndDate = Cal.date.toISODate(Cal.date.addDays(Cal.date.parseISODate(targetDate), span));
        }
        const ok = Cal.store.updateEvent(master.id, { date: targetDate, endDate: nextEndDate });
        if (ok && Cal.toast) {
          Cal.toast.show("Đã chuyển sự kiện sang " + targetDate, {
            type: "info",
            timeout: 7000,
            actionLabel: "Hoàn tác",
            onAction: function () { Cal.store.updateEvent(master.id, prev); }
          });
        }
      }
    });
  }

  function init() {
    const vc = document.getElementById("view-container");
    vc.addEventListener("pointerdown", onPointerDown);
    initMonthDrag(vc);
  }

  Cal.interactions = { init: init, cancelGhost: cancelGhost, commitMove: commitMove, commitResize: commitResize };
})();