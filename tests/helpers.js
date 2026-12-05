const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

function fresh(seed) {
  const data = {};
  if (typeof seed === "string") data["calendar.v1"] = seed;
  else if (seed && typeof seed === "object") Object.assign(data, seed);

  const localStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); },
    removeItem: function (k) { delete data[k]; },
    clear: function () { for (const k in data) delete data[k]; },
    _data: data
  };

  // Minimal window/document mock for calendar-views.js and modal.js
  const document = {
    createElement: function (tag) {
      const el = {
        tagName: tag.toUpperCase(),
        className: "",
        innerHTML: "",
        textContent: "",
        style: {},
        dataset: {},
        children: [],
        attributes: {},
        parentNode: null,
        appendChild: function (child) {
          child.parentNode = this;
          this.children.push(child);
          return child;
        },
        removeChild: function (child) {
          const idx = this.children.indexOf(child);
          if (idx !== -1) this.children.splice(idx, 1);
          child.parentNode = null;
        },
        remove: function () { if (this.parentNode) this.parentNode.removeChild(this); },
        querySelector: function () { return null; },
        querySelectorAll: function () { return []; },
        getBoundingClientRect: function () { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; },
        classList: {
          _classes: [],
          add: function (c) { if (!this._classes.includes(c)) this._classes.push(c); },
          remove: function (c) { const i = this._classes.indexOf(c); if (i !== -1) this._classes.splice(i, 1); },
          contains: function (c) { return this._classes.includes(c); },
          toggle: function (c, force) { if (force === undefined) force = !this.contains(c); if (force) this.add(c); else this.remove(c); return force; }
        },
        setAttribute: function (name, value) { this.attributes[name] = value; },
        getAttribute: function (name) { return this.attributes[name]; },
        addEventListener: function () {},
        focus: function () {}
      };
      // Special handling for input/select/textarea
      if (tag === "input" || tag === "select" || tag === "textarea") {
        el.value = "";
        el.type = "";
        el.name = "";
        el.placeholder = "";
        el.maxLength = 0;
        el.rows = 0;
        el.disabled = false;
        el.offsetParent = el; // for focus trap visibility check
        el.setAttribute = function (name, value) { this.attributes[name] = value; if (name === "value") this.value = value; };
        el.getAttribute = function (name) { return this.attributes[name]; };
      }
      if (tag === "option") {
        el.value = "";
        el.textContent = "";
        el.selected = false;
      }
      return el;
    },
    getElementById: function (id) {
      // Return a mock element for known IDs
      const el = this.createElement("div");
      el.id = id;
      return el;
    },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
    body: {
      appendChild: function () {},
      removeChild: function () {},
      style: { userSelect: "" }
    },
    addEventListener: function () {}
  };

  const window = {
    document: document,
    localStorage: localStorage,
    crypto: crypto.webcrypto,
    innerWidth: 1024,
    innerHeight: 768,
    Intl: Intl,
    Date: Date,
    Event: Event,
    addEventListener: function () {},
    dispatchEvent: function () { return true; },
    navigator: { vibrate: function () {} },
    requestAnimationFrame: function (cb) { return setTimeout(cb, 16); },
    cancelAnimationFrame: function (id) { clearTimeout(id); },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout
  };

  const sandbox = Object.assign({}, global, {
    window: window,
    localStorage: localStorage,
    crypto: crypto.webcrypto,
    console: console,
    document: document,
    Intl: Intl,
    Date: Date,
    Event: Event,
    navigator: window.navigator,
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout
  });
  vm.createContext(sandbox);

  const dateCode = fs.readFileSync(path.join(__dirname, "..", "js", "date.js"), "utf8");
  const storeCode = fs.readFileSync(path.join(__dirname, "..", "js", "store.js"), "utf8");
  const viewsCode = fs.readFileSync(path.join(__dirname, "..", "js", "calendar-views.js"), "utf8");
  const modalCode = fs.readFileSync(path.join(__dirname, "..", "js", "modal.js"), "utf8");
  const interactionsCode = fs.readFileSync(path.join(__dirname, "..", "js", "interactions.js"), "utf8");
  const toastCode = fs.readFileSync(path.join(__dirname, "..", "js", "toast.js"), "utf8");
  vm.runInContext(dateCode, sandbox);
  vm.runInContext(storeCode, sandbox);
  vm.runInContext(viewsCode, sandbox);
  vm.runInContext(modalCode, sandbox);
  vm.runInContext(interactionsCode, sandbox);
  vm.runInContext(toastCode, sandbox);

  return { sandbox: sandbox, data: data, localStorage: localStorage, Cal: sandbox.window.Cal };
}

module.exports = { fresh };
