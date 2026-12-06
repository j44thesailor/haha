(function () {
  "use strict";
  const Cal = (window.Cal = window.Cal || {});

  const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const MONTH_NAMES = [
    "Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6",
    "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"
  ];

  let openPopover = null;

  function closeAllPopovers() {
    if (openPopover) {
      openPopover.close();
      openPopover = null;
    }
  }

  document.addEventListener("click", function (e) {
    if (openPopover && !openPopover.element.contains(e.target)) {
      closeAllPopovers();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && openPopover) {
      closeAllPopovers();
    }
  });

  function createSVGIcon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.style.display = "block";

    if (name === "calendar") {
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", "3");
      rect.setAttribute("y", "4");
      rect.setAttribute("width", "18");
      rect.setAttribute("height", "18");
      rect.setAttribute("rx", "2");
      rect.setAttribute("ry", "2");
      svg.appendChild(rect);
      const line1 = document.createElementNS(ns, "line");
      line1.setAttribute("x1", "16");
      line1.setAttribute("y1", "2");
      line1.setAttribute("x2", "16");
      line1.setAttribute("y2", "6");
      svg.appendChild(line1);
      const line2 = document.createElementNS(ns, "line");
      line2.setAttribute("x1", "8");
      line2.setAttribute("y1", "2");
      line2.setAttribute("x2", "8");
      line2.setAttribute("y2", "6");
      svg.appendChild(line2);
      const line3 = document.createElementNS(ns, "line");
      line3.setAttribute("x1", "3");
      line3.setAttribute("y1", "10");
      line3.setAttribute("x2", "21");
      line3.setAttribute("y2", "10");
      svg.appendChild(line3);
    } else if (name === "clock") {
      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "10");
      svg.appendChild(circle);
      const line1 = document.createElementNS(ns, "line");
      line1.setAttribute("x1", "12");
      line1.setAttribute("y1", "6");
      line1.setAttribute("x2", "12");
      line1.setAttribute("y2", "12");
      svg.appendChild(line1);
      const line2 = document.createElementNS(ns, "line");
      line2.setAttribute("x1", "12");
      line2.setAttribute("y1", "12");
      line2.setAttribute("x2", "16");
      line2.setAttribute("y2", "14");
      svg.appendChild(line2);
    } else if (name === "chevron-down") {
      const polyline = document.createElementNS(ns, "polyline");
      polyline.setAttribute("points", "6 9 12 15 18 9");
      svg.appendChild(polyline);
    } else if (name === "chevron-left") {
      const polyline = document.createElementNS(ns, "polyline");
      polyline.setAttribute("points", "15 18 9 12 15 6");
      svg.appendChild(polyline);
    } else if (name === "chevron-right") {
      const polyline = document.createElementNS(ns, "polyline");
      polyline.setAttribute("points", "9 18 15 12 9 6");
      svg.appendChild(polyline);
    }
    return svg;
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function formatDateVN(date) {
    const dayNames = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
    const dayName = dayNames[date.getDay()];
    return dayName + ", " + pad(date.getDate()) + "/" + pad(date.getMonth() + 1) + "/" + date.getFullYear();
  }

  function formatDateShort(date) {
    return pad(date.getDate()) + "/" + pad(date.getMonth() + 1) + "/" + date.getFullYear();
  }

  function formatTime(date) {
    return pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function parseISODate(s) {
    if (typeof s !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const y = +m[1], mo = +m[2] - 1, da = +m[3];
    const d = new Date(y, mo, da);
    if (d.getFullYear() !== y || d.getMonth() !== mo || d.getDate() !== da) return null;
    return d;
  }

  function parseTime(s) {
    if (typeof s !== "string") return null;
    const m = /^(\d{2}):(\d{2})$/.exec(s);
    if (!m) return null;
    const h = +m[1], mi = +m[2];
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return h * 60 + mi;
  }

  function toTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return pad(h) + ":" + pad(m);
  }

  function createDatePicker(options) {
    const { id, name, value, ariaDescribedBy, ariaRequired } = options || {};

    const wrapper = document.createElement("div");
    wrapper.className = "picker-wrapper";
    wrapper.style.position = "relative";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "picker-trigger date-picker-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    if (ariaDescribedBy) trigger.setAttribute("aria-describedby", ariaDescribedBy);
    if (ariaRequired) trigger.setAttribute("aria-required", "true");

    const display = document.createElement("span");
    display.className = "picker-display";
    trigger.appendChild(display);
    trigger.appendChild(createSVGIcon("calendar"));

    const hiddenInput = document.createElement("input");
    hiddenInput.type = "hidden";
    if (id) hiddenInput.id = id;
    if (name) hiddenInput.name = name;
    wrapper.appendChild(trigger);
    wrapper.appendChild(hiddenInput);

    let currentValue = value || "";
    let currentDate = currentValue ? parseISODate(currentValue) : null;

    function updateDisplay() {
      if (currentDate) {
        display.textContent = formatDateVN(currentDate);
      } else {
        display.textContent = "Chọn ngày";
        display.style.color = "var(--muted)";
      }
    }

    function setValue(val) {
      currentValue = val || "";
      currentDate = currentValue ? parseISODate(currentValue) : null;
      hiddenInput.value = currentValue;
      updateDisplay();
    }

    function dispatchChange() {
      const event = new Event("change", { bubbles: true });
      wrapper.dispatchEvent(event);
      hiddenInput.dispatchEvent(event);
    }

    updateDisplay();

    const popover = {
      element: null,
      isOpen: false,

      open: function () {
        if (this.isOpen) return;
        closeAllPopovers();

        this.element = document.createElement("div");
        this.element.className = "picker-popover date-picker-popover";
        this.element.setAttribute("role", "dialog");
        this.element.setAttribute("aria-modal", "true");

        const header = document.createElement("div");
        header.className = "picker-popover-header";

        const prevBtn = document.createElement("button");
        prevBtn.type = "button";
        prevBtn.className = "picker-nav-btn";
        prevBtn.setAttribute("aria-label", "Tháng trước");
        prevBtn.appendChild(createSVGIcon("chevron-left"));

        const title = document.createElement("div");
        title.className = "picker-popover-title";

        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "picker-nav-btn";
        nextBtn.setAttribute("aria-label", "Tháng sau");
        nextBtn.appendChild(createSVGIcon("chevron-right"));

        header.appendChild(prevBtn);
        header.appendChild(title);
        header.appendChild(nextBtn);

        const grid = document.createElement("div");
        grid.className = "picker-date-grid";
        grid.setAttribute("role", "grid");
        grid.setAttribute("aria-label", "Chọn ngày");

        const footer = document.createElement("div");
        footer.className = "picker-popover-footer";
        const todayBtn = document.createElement("button");
        todayBtn.type = "button";
        todayBtn.className = "picker-today-btn";
        todayBtn.textContent = "Hôm nay";
        footer.appendChild(todayBtn);

        this.element.appendChild(header);
        this.element.appendChild(grid);
        this.element.appendChild(footer);

        document.body.appendChild(this.element);

        let viewDate = currentDate || new Date();
        viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);

        function render() {
          title.textContent = MONTH_NAMES[viewDate.getMonth()] + " " + viewDate.getFullYear();

          grid.innerHTML = "";

          const weekdays = document.createElement("div");
          weekdays.className = "picker-weekdays";
          WEEKDAY_ORDER.forEach(function (wd) {
            const cell = document.createElement("div");
            cell.className = "picker-weekday";
            cell.textContent = WEEKDAY_SHORT[wd];
            weekdays.appendChild(cell);
          });
          grid.appendChild(weekdays);

          const days = document.createElement("div");
          days.className = "picker-days";

          const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1);
          const startDay = firstDay.getDay();
          const startOffset = WEEKDAY_ORDER.indexOf(startDay);
          const daysInMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate();
          const prevMonthDays = new Date(viewDate.getFullYear(), viewDate.getMonth(), 0).getDate();

          for (let i = startOffset - 1; i >= 0; i--) {
            const cell = document.createElement("button");
            cell.type = "button";
            cell.className = "picker-day other-month";
            cell.textContent = prevMonthDays - i;
            cell.setAttribute("aria-label", (viewDate.getMonth()) + "/" + (prevMonthDays - i) + "/" + viewDate.getFullYear());
            cell.addEventListener("click", function () {
              const d = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, prevMonthDays - i);
              selectDate(d);
            });
            days.appendChild(cell);
          }

          const today = new Date();
          today.setHours(0, 0, 0, 0);

          for (let d = 1; d <= daysInMonth; d++) {
            const cell = document.createElement("button");
            cell.type = "button";
            cell.className = "picker-day";
            cell.textContent = d;
            const cellDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), d);
            cell.setAttribute("aria-label", formatDateVN(cellDate));
            if (currentDate && Cal.date.isSameDay(cellDate, currentDate)) {
              cell.classList.add("selected");
              cell.setAttribute("aria-selected", "true");
            }
            if (Cal.date.isSameDay(cellDate, today)) {
              cell.classList.add("today");
            }
            cell.addEventListener("click", function () {
              selectDate(cellDate);
            });
            days.appendChild(cell);
          }

          const totalCells = startOffset + daysInMonth;
          const nextMonthDays = (7 - (totalCells % 7)) % 7;
          for (let d = 1; d <= nextMonthDays; d++) {
            const cell = document.createElement("button");
            cell.type = "button";
            cell.className = "picker-day other-month";
            cell.textContent = d;
            cell.setAttribute("aria-label", (viewDate.getMonth() + 2) + "/" + d + "/" + viewDate.getFullYear());
            cell.addEventListener("click", function () {
              const nd = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, d);
              selectDate(nd);
            });
            days.appendChild(cell);
          }

          grid.appendChild(days);
        }

        function selectDate(date) {
          setValue(Cal.date.toISODate(date));
          dispatchChange();
          popover.close();
          trigger.focus();
        }

        prevBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          viewDate = Cal.date.addMonths(viewDate, -1);
          render();
        });

        nextBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          viewDate = Cal.date.addMonths(viewDate, 1);
          render();
        });

        todayBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          const today = new Date();
          selectDate(today);
        });

        render();

        const triggerRect = trigger.getBoundingClientRect();
        const popoverRect = this.element.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        let left = triggerRect.left;
        let top = triggerRect.bottom + 4;

        if (left + popoverRect.width > viewportWidth - 8) {
          left = viewportWidth - popoverRect.width - 8;
        }
        if (top + popoverRect.height > viewportHeight - 8) {
          top = triggerRect.top - popoverRect.height - 4;
        }

        this.element.style.left = left + "px";
        this.element.style.top = top + "px";

        this.isOpen = true;
        trigger.setAttribute("aria-expanded", "true");
        openPopover = this;
      },

      close: function () {
        if (!this.isOpen) return;
        if (this.element && this.element.parentNode) {
          this.element.parentNode.removeChild(this.element);
        }
        this.element = null;
        this.isOpen = false;
        trigger.setAttribute("aria-expanded", "false");
        if (openPopover === this) openPopover = null;
      },

      toggle: function () {
        if (this.isOpen) this.close(); else this.open();
      }
    };

    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      popover.toggle();
    });

    trigger.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && popover.isOpen) {
        e.stopPropagation();
        popover.close();
      } else if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        if (!popover.isOpen) {
          e.preventDefault();
          popover.open();
        }
      }
    });

    const api = {
      element: wrapper,
      trigger: trigger,
      hiddenInput: hiddenInput,
      get value() { return currentValue; },
      set value(val) { setValue(val); },
      get id() { return hiddenInput.id; },
      set id(val) { hiddenInput.id = val; if (val) wrapper.id = val; },
      get name() { return hiddenInput.name; },
      set name(val) { hiddenInput.name = val; },
      setAttribute: function (attr, val) {
        if (attr === "id") this.id = val;
        else if (attr === "name") this.name = val;
        else hiddenInput.setAttribute(attr, val);
      },
      focus: function () { trigger.focus(); },
      addEventListener: function (type, handler) { wrapper.addEventListener(type, handler); },
      removeEventListener: function (type, handler) { wrapper.removeEventListener(type, handler); },
      dispatchEvent: function (ev) { return wrapper.dispatchEvent(ev); }
    };

    return api;
  }

  function createTimePicker(options) {
    const { id, name, value, ariaDescribedBy, ariaRequired } = options || {};

    const wrapper = document.createElement("div");
    wrapper.className = "picker-wrapper";
    wrapper.style.position = "relative";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "picker-trigger time-picker-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    if (ariaDescribedBy) trigger.setAttribute("aria-describedby", ariaDescribedBy);
    if (ariaRequired) trigger.setAttribute("aria-required", "true");

    const display = document.createElement("span");
    display.className = "picker-display";
    trigger.appendChild(display);
    trigger.appendChild(createSVGIcon("clock"));

    const hiddenInput = document.createElement("input");
    hiddenInput.type = "hidden";
    if (id) hiddenInput.id = id;
    if (name) hiddenInput.name = name;
    wrapper.appendChild(trigger);
    wrapper.appendChild(hiddenInput);

    let currentValue = value || "";
    let currentTime = currentValue ? parseTime(currentValue) : null;

    function updateDisplay() {
      if (currentTime !== null) {
        display.textContent = toTime(currentTime);
      } else {
        display.textContent = "Chọn giờ";
        display.style.color = "var(--muted)";
      }
    }

    function setValue(val) {
      currentValue = val || "";
      currentTime = currentValue ? parseTime(currentValue) : null;
      hiddenInput.value = currentValue;
      updateDisplay();
    }

    function dispatchChange() {
      const event = new Event("change", { bubbles: true });
      wrapper.dispatchEvent(event);
      hiddenInput.dispatchEvent(event);
    }

    function dispatchInput() {
      const event = new Event("input", { bubbles: true });
      wrapper.dispatchEvent(event);
      hiddenInput.dispatchEvent(event);
    }

    updateDisplay();

    const popover = {
      element: null,
      isOpen: false,

      open: function () {
        if (this.isOpen) return;
        closeAllPopovers();

        this.element = document.createElement("div");
        this.element.className = "picker-popover time-picker-popover";
        this.element.setAttribute("role", "dialog");
        this.element.setAttribute("aria-modal", "true");

        const header = document.createElement("div");
        header.className = "picker-popover-header";
        const title = document.createElement("div");
        title.className = "picker-popover-title";
        title.textContent = "Chọn giờ";
        header.appendChild(title);

        const cols = document.createElement("div");
        cols.className = "time-picker-cols";

        const hourCol = document.createElement("div");
        hourCol.className = "time-picker-col";
        const hourLabel = document.createElement("div");
        hourLabel.className = "time-picker-col-label";
        hourLabel.textContent = "Giờ";
        const hourList = document.createElement("div");
        hourList.className = "time-picker-list";
        hourList.setAttribute("role", "listbox");
        hourList.setAttribute("aria-label", "Chọn giờ");
        for (let h = 0; h <= 23; h++) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = "time-picker-item";
          item.textContent = pad(h);
          item.setAttribute("role", "option");
          item.setAttribute("data-hour", String(h));
          if (currentTime !== null && Math.floor(currentTime / 60) === h) {
            item.classList.add("selected");
            item.setAttribute("aria-selected", "true");
          }
          item.addEventListener("click", function () {
            selectHour(h);
          });
          hourList.appendChild(item);
        }
        hourCol.appendChild(hourLabel);
        hourCol.appendChild(hourList);

        const minuteCol = document.createElement("div");
        minuteCol.className = "time-picker-col";
        const minuteLabel = document.createElement("div");
        minuteLabel.className = "time-picker-col-label";
        minuteLabel.textContent = "Phút";
        const minuteList = document.createElement("div");
        minuteList.className = "time-picker-list";
        minuteList.setAttribute("role", "listbox");
        minuteList.setAttribute("aria-label", "Chọn phút");
        const minuteSteps = [0, 15, 30, 45];
        for (let i = 0; i < minuteSteps.length; i++) {
          const m = minuteSteps[i];
          const item = document.createElement("button");
          item.type = "button";
          item.className = "time-picker-item";
          item.textContent = pad(m);
          item.setAttribute("role", "option");
          item.setAttribute("data-minute", String(m));
          if (currentTime !== null && currentTime % 60 === m) {
            item.classList.add("selected");
            item.setAttribute("aria-selected", "true");
          }
          item.addEventListener("click", function () {
            selectMinute(m);
          });
          minuteList.appendChild(item);
        }
        minuteCol.appendChild(minuteLabel);
        minuteCol.appendChild(minuteList);

        cols.appendChild(hourCol);
        cols.appendChild(minuteCol);

        const footer = document.createElement("div");
        footer.className = "picker-popover-footer";
        const nowBtn = document.createElement("button");
        nowBtn.type = "button";
        nowBtn.className = "picker-today-btn";
        nowBtn.textContent = "Bây giờ";
        footer.appendChild(nowBtn);

        this.element.appendChild(header);
        this.element.appendChild(cols);
        this.element.appendChild(footer);

        document.body.appendChild(this.element);

        function selectHour(h) {
          const m = currentTime !== null ? currentTime % 60 : 0;
          const newTime = h * 60 + m;
          setValue(toTime(newTime));
          updateSelection(hourList, "data-hour", String(h));
          dispatchInput();
          dispatchChange();
        }

        function selectMinute(m) {
          const h = currentTime !== null ? Math.floor(currentTime / 60) : 0;
          const newTime = h * 60 + m;
          setValue(toTime(newTime));
          updateSelection(minuteList, "data-minute", String(m));
          dispatchInput();
          dispatchChange();
        }

        function updateSelection(list, attr, value) {
          list.querySelectorAll("[aria-selected]").forEach(function (el) {
            el.removeAttribute("aria-selected");
            el.classList.remove("selected");
          });
          const selected = list.querySelector("[" + attr + '="' + value + '"]');
          if (selected) {
            selected.setAttribute("aria-selected", "true");
            selected.classList.add("selected");
            selected.scrollIntoView({ block: "nearest" });
          }
        }

        function scrollToCurrent() {
          if (currentTime !== null) {
            const h = Math.floor(currentTime / 60);
            const m = currentTime % 60;
            const hourItem = hourList.querySelector('[data-hour="' + h + '"]');
            const minuteItem = minuteList.querySelector('[data-minute="' + m + '"]');
            if (hourItem) hourItem.scrollIntoView({ block: "center" });
            if (minuteItem) minuteItem.scrollIntoView({ block: "center" });
          }
        }

        nowBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          const now = new Date();
          const newTime = now.getHours() * 60 + now.getMinutes();
          setValue(toTime(newTime));
          updateSelection(hourList, "data-hour", String(now.getHours()));
          updateSelection(minuteList, "data-minute", String(now.getMinutes()));
          dispatchChange();
          popover.close();
          trigger.focus();
        });

        scrollToCurrent();

        const triggerRect = trigger.getBoundingClientRect();
        const popoverRect = this.element.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        let left = triggerRect.left;
        let top = triggerRect.bottom + 4;

        if (left + popoverRect.width > viewportWidth - 8) {
          left = viewportWidth - popoverRect.width - 8;
        }
        if (top + popoverRect.height > viewportHeight - 8) {
          top = triggerRect.top - popoverRect.height - 4;
        }

        this.element.style.left = left + "px";
        this.element.style.top = top + "px";

        this.isOpen = true;
        trigger.setAttribute("aria-expanded", "true");
        openPopover = this;
      },

      close: function () {
        if (!this.isOpen) return;
        if (this.element && this.element.parentNode) {
          this.element.parentNode.removeChild(this.element);
        }
        this.element = null;
        this.isOpen = false;
        trigger.setAttribute("aria-expanded", "false");
        if (openPopover === this) openPopover = null;
        dispatchChange();
      },

      toggle: function () {
        if (this.isOpen) this.close(); else this.open();
      }
    };

    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      popover.toggle();
    });

    trigger.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && popover.isOpen) {
        e.stopPropagation();
        popover.close();
      } else if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        if (!popover.isOpen) {
          e.preventDefault();
          popover.open();
        }
      }
    });

    const api = {
      element: wrapper,
      trigger: trigger,
      hiddenInput: hiddenInput,
      get value() { return currentValue; },
      set value(val) { setValue(val); },
      get id() { return hiddenInput.id; },
      set id(val) { hiddenInput.id = val; if (val) wrapper.id = val; },
      get name() { return hiddenInput.name; },
      set name(val) { hiddenInput.name = val; },
      setAttribute: function (attr, val) {
        if (attr === "id") this.id = val;
        else if (attr === "name") this.name = val;
        else hiddenInput.setAttribute(attr, val);
      },
      focus: function () { trigger.focus(); },
      addEventListener: function (type, handler) { wrapper.addEventListener(type, handler); },
      removeEventListener: function (type, handler) { wrapper.removeEventListener(type, handler); },
      dispatchEvent: function (ev) { return wrapper.dispatchEvent(ev); }
    };

    return api;
  }

  function createSelect(options) {
    const { id, name, options: opts, value, ariaDescribedBy, ariaRequired } = options || {};

    const wrapper = document.createElement("div");
    wrapper.className = "picker-wrapper custom-select-wrapper";
    wrapper.style.position = "relative";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "picker-trigger custom-select-trigger";
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    if (ariaDescribedBy) trigger.setAttribute("aria-describedby", ariaDescribedBy);
    if (ariaRequired) trigger.setAttribute("aria-required", "true");

    const display = document.createElement("span");
    display.className = "picker-display";
    trigger.appendChild(display);
    trigger.appendChild(createSVGIcon("chevron-down"));

    const hiddenInput = document.createElement("input");
    hiddenInput.type = "hidden";
    if (id) hiddenInput.id = id;
    if (name) hiddenInput.name = name;
    wrapper.appendChild(trigger);
    wrapper.appendChild(hiddenInput);

    let currentValue = value || "";
    let currentOption = null;

    function findOption(val) {
      return (opts || []).find(function (o) { return o.value === val; }) || null;
    }

    function updateDisplay() {
      currentOption = findOption(currentValue);
      if (currentOption) {
        display.innerHTML = "";
        if (currentOption.color) {
          const dot = document.createElement("span");
          dot.className = "cat-dot";
          dot.style.background = currentOption.color;
          dot.style.borderColor = currentOption.color;
          display.appendChild(dot);
          display.appendChild(document.createTextNode(" "));
        }
        display.appendChild(document.createTextNode(currentOption.label));
      } else {
        display.textContent = "Chọn";
        display.style.color = "var(--muted)";
      }
    }

    function setValue(val) {
      currentValue = val || "";
      hiddenInput.value = currentValue;
      updateDisplay();
    }

    function dispatchChange() {
      const event = new Event("change", { bubbles: true });
      wrapper.dispatchEvent(event);
      hiddenInput.dispatchEvent(event);
    }

    updateDisplay();

    const popover = {
      element: null,
      isOpen: false,

      open: function () {
        if (this.isOpen) return;
        closeAllPopovers();

        this.element = document.createElement("div");
        this.element.className = "picker-popover custom-select-popover";
        this.element.setAttribute("role", "listbox");
        this.element.setAttribute("aria-modal", "true");

        const list = document.createElement("div");
        list.className = "custom-select-menu";
        list.setAttribute("role", "listbox");

        (opts || []).forEach(function (opt, index) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = "custom-select-item";
          item.setAttribute("role", "option");
          item.setAttribute("data-value", opt.value);
          if (opt.value === currentValue) {
            item.classList.add("selected");
            item.setAttribute("aria-selected", "true");
          }

          if (opt.color) {
            const dot = document.createElement("span");
            dot.className = "cat-dot";
            dot.style.background = opt.color;
            dot.style.borderColor = opt.color;
            item.appendChild(dot);
          }
          item.appendChild(document.createTextNode(opt.label));

          item.addEventListener("click", function () {
            selectOption(opt.value);
          });

          list.appendChild(item);
        });

        this.element.appendChild(list);
        document.body.appendChild(this.element);

        function selectOption(val) {
          setValue(val);
          dispatchChange();
          popover.close();
          trigger.focus();
        }

        const selectedItem = list.querySelector(".selected");
        if (selectedItem) {
          selectedItem.scrollIntoView({ block: "nearest" });
        }

        const triggerRect = trigger.getBoundingClientRect();
        const popoverRect = this.element.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        let left = triggerRect.left;
        let top = triggerRect.bottom + 4;
        const maxWidth = Math.max(triggerRect.width, 200);
        this.element.style.minWidth = maxWidth + "px";

        if (left + popoverRect.width > viewportWidth - 8) {
          left = viewportWidth - popoverRect.width - 8;
        }
        if (top + popoverRect.height > viewportHeight - 8) {
          top = triggerRect.top - popoverRect.height - 4;
        }

        this.element.style.left = left + "px";
        this.element.style.top = top + "px";

        this.isOpen = true;
        trigger.setAttribute("aria-expanded", "true");
        openPopover = this;

        list.querySelectorAll(".custom-select-item").forEach(function (item) {
          item.addEventListener("mouseenter", function () {
            list.querySelectorAll("[aria-selected]").forEach(function (el) {
              if (el !== item) {
                el.removeAttribute("aria-selected");
                el.classList.remove("selected");
              }
            });
            item.setAttribute("aria-selected", "true");
            item.classList.add("selected");
          });
        });
      },

      close: function () {
        if (!this.isOpen) return;
        if (this.element && this.element.parentNode) {
          this.element.parentNode.removeChild(this.element);
        }
        this.element = null;
        this.isOpen = false;
        trigger.setAttribute("aria-expanded", "false");
        if (openPopover === this) openPopover = null;
      },

      toggle: function () {
        if (this.isOpen) this.close(); else this.open();
      }
    };

    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      popover.toggle();
    });

    trigger.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && popover.isOpen) {
        e.stopPropagation();
        popover.close();
      } else if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        if (!popover.isOpen) {
          e.preventDefault();
          popover.open();
        }
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && popover.isOpen) {
        e.preventDefault();
        const list = popover.element.querySelector(".custom-select-menu");
        const items = Array.from(list.querySelectorAll(".custom-select-item"));
        const selectedIndex = items.findIndex(function (item) { return item.classList.contains("selected"); });
        let newIndex = selectedIndex;
        if (e.key === "ArrowUp") {
          newIndex = (selectedIndex - 1 + items.length) % items.length;
        } else {
          newIndex = (selectedIndex + 1) % items.length;
        }
        items.forEach(function (item, i) {
          if (i === newIndex) {
            item.classList.add("selected");
            item.setAttribute("aria-selected", "true");
            item.scrollIntoView({ block: "nearest" });
          } else {
            item.classList.remove("selected");
            item.removeAttribute("aria-selected");
          }
        });
      } else if (e.key === "Enter" && popover.isOpen) {
        e.preventDefault();
        const selectedItem = popover.element.querySelector(".custom-select-item.selected");
        if (selectedItem) {
          const val = selectedItem.getAttribute("data-value");
          setValue(val);
          dispatchChange();
          popover.close();
          trigger.focus();
        }
      }
    });

    const api = {
      element: wrapper,
      trigger: trigger,
      hiddenInput: hiddenInput,
      get value() { return currentValue; },
      set value(val) { setValue(val); },
      get id() { return hiddenInput.id; },
      set id(val) { hiddenInput.id = val; if (val) wrapper.id = val; },
      get name() { return hiddenInput.name; },
      set name(val) { hiddenInput.name = val; },
      setAttribute: function (attr, val) {
        if (attr === "id") this.id = val;
        else if (attr === "name") this.name = val;
        else hiddenInput.setAttribute(attr, val);
      },
      focus: function () { trigger.focus(); },
      addEventListener: function (type, handler) { wrapper.addEventListener(type, handler); },
      removeEventListener: function (type, handler) { wrapper.removeEventListener(type, handler); },
      dispatchEvent: function (ev) { return wrapper.dispatchEvent(ev); }
    };

    return api;
  }

  Cal.pickers = {
    createDatePicker: createDatePicker,
    createTimePicker: createTimePicker,
    createSelect: createSelect
  };
})();