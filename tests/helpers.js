const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

function makeElement(tag, doc) {
  const el = {
    innerHTML: "",
    textContent: "",
    style: {},
    dataset: {},
    children: [],
    attributes: {},
    parentNode: null,
    _listeners: {},
    id: "",
    value: "",
    type: "",
    name: "",
    placeholder: "",
    maxLength: 0,
    rows: 0,
    disabled: false,
    offsetParent: null,
    tagName: tag.toUpperCase(),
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
    getBoundingClientRect: function () { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; },
    classList: null,
    setAttribute: function (name, value) { this.attributes[name] = value; if (name === "id") this.id = value; if (name.startsWith("data-")) this.dataset[name.slice(5)] = value; },
    getAttribute: function (name) { return this.attributes[name] !== undefined ? this.attributes[name] : (name === "id" ? this.id : undefined); },
    addEventListener: function (type, cb) { if (!this._listeners[type]) this._listeners[type] = []; this._listeners[type].push(cb); },
    removeEventListener: function (type, cb) { if (!this._listeners[type]) return; this._listeners[type] = this._listeners[type].filter(function (f) { return f !== cb; }); },
    dispatchEvent: function (ev) {
      const t = ev && ev.type;
      if (t && this._listeners[t]) this._listeners[t].forEach(function (cb) { try { cb(ev); } catch (e) {} });
      if (typeof this.onkeydown === "function" && t === "keydown") this.onkeydown(ev);
      if (typeof this.onclick === "function" && t === "click") this.onclick(ev);
      if (typeof this.onsubmit === "function" && t === "submit") this.onsubmit(ev);
      return true;
    },
    focus: function () { if (doc) doc.activeElement = this; },
    querySelector: function (sel) { if (sel.indexOf(":last-child") !== -1) { const base = sel.replace(":last-child","").trim(); const kids = this.children.filter(function(n){return matches(n,base);}); return kids.length ? kids[kids.length-1] : null; } const all = collect(this); return matchSelector(all, sel)[0] || null; },
    querySelectorAll: function (sel) { const all = collect(this); return matchSelector(all, sel); }
  };
  el.classList = {
    _classes: [],
    add: function (c) { if (!this._classes.includes(c)) this._classes.push(c); },
    remove: function (c) { const i = this._classes.indexOf(c); if (i !== -1) this._classes.splice(i, 1); },
    contains: function (c) { return this._classes.includes(c); },
    toggle: function (c, force) { if (force === undefined) force = !this.contains(c); if (force) this.add(c); else this.remove(c); return force; }
  };
  // id setter registration
  Object.defineProperty(el, "id", {
    get: function () { return this._id || ""; },
    set: function (v) {
      this._id = v;
      if (doc && v) doc._byId[v] = this;
      this.attributes.id = v;
    }
  });
  el._id = "";
  if (tag === "input" || tag === "select" || tag === "textarea") {
    el.value = "";
    el.type = "";
    el.name = "";
    el.placeholder = "";
    el.maxLength = 0;
    el.rows = 0;
    el.disabled = false;
    el.offsetParent = el;
  }
  if (tag === "option") {
    el.value = "";
    el.textContent = "";
    el.selected = false;
  }
  // sync initial id if passed? none
  return el;
}

function collect(root) {
  const out = [];
  function walk(node) {
    if (!node || !node.children) return;
    for (const c of node.children) { out.push(c); walk(c); }
  }
  walk(root);
  return out;
}

function matchSelector(nodes, sel) {
  sel = sel.trim();
  const res = [];
  for (const node of nodes) {
    if (matches(node, sel)) res.push(node);
  }
  return res;
}

function matches(node, sel) {
  // support simple selectors: .class, tag, [attr], combinations space? We just check each node
  // Handle compound like "button, [href], input, ..." by splitting comma
  // But querySelectorAll called with full selector string may include commas. Handle in caller? We'll split here if contains comma.
  // Actually matchSelector receives full sel; if comma, split and any.
  if (sel.indexOf(",") !== -1) {
    return sel.split(",").some(function (s) { return matches(node, s.trim()); });
  }
  // attribute selector [name]
  let m;
  if ((m = sel.match(/^\[([^\]]+)\]$/))) {
    const attr = m[1];
    return node.getAttribute && node.getAttribute(attr) !== undefined && node.getAttribute(attr) !== null;
  }
  if (sel.startsWith(".")) {
    const cls = sel.slice(1);
    if (node.classList && node.classList.contains(cls)) return true;
    return (" " + (node.className || "") + " ").indexOf(" " + cls + " ") !== -1;
  }
  if (sel.startsWith("#")) {
    return node.id === sel.slice(1);
  }
  // tag with :not([tabindex="-1"]) etc - ignore pseudo
  const tagMatch = sel.match(/^([a-zA-Z0-9]+)(.*)$/);
  if (tagMatch) {
    const tag = tagMatch[1].toUpperCase();
    if (node.tagName !== tag) return false;
    const rest = tagMatch[2];
    if (rest.indexOf(":not") !== -1) {
      // handle [tabindex="-1"] exclusion
      if (/\[tabindex="-1"\]/.test(rest) && node.getAttribute("tabindex") === "-1") return false;
    }
    return true;
  }
  // attribute contains
  const attrSel = sel.match(/^\[([^\]=]+)([~|^$*]?=)?(.*)\]$/);
  if (attrSel) {
    const attr = attrSel[1];
    const val = (attrSel[3] || "").replace(/"/g, "");
    const actual = node.getAttribute(attr);
    if (attrSel[2]) return String(actual) === val;
    return actual !== undefined && actual !== null;
  }
  return false;
}

function fresh(seed) {
  const data = {};
  if (typeof seed === "string") data["calendar.v1"] = seed;
  else if (seed && typeof seed === "object") Object.assign(data, seed);

  const localStorage = {
    quotaExceeded: false,
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) {
      if (this.quotaExceeded) { const err = new Error("Quota exceeded"); err.name = "QuotaExceededError"; throw err; }
      data[k] = String(v);
    },
    removeItem: function (k) { delete data[k]; },
    clear: function () { for (const k in data) delete data[k]; },
    key: function (i) { return Object.keys(data)[i] || null; },
    get length() { return Object.keys(data).length; },
    _data: data
  };

  const doc = {
    _byId: {},
    activeElement: null,
    createElement: function (tag) { return makeElement(tag, this); },
    createElementNS: function (ns, tag) { 
      const el = makeElement(tag, this);
      el.namespaceURI = ns;
      return el; 
    },
    createTextNode: function (text) {
      return {
        textContent: text,
        nodeType: 3,
        parentNode: null
      };
    },
    getElementById: function (id) {
      if (this._byId[id]) return this._byId[id];
      const el = this.createElement("div");
      el.id = id;
      return el;
    },
    querySelector: function (sel) {
      // search whole document: treat body as root? We'll search all registered + created? Simpler: return null
      return null;
    },
    querySelectorAll: function (sel) { return []; },
    removeEventListener: function () {},
    body: {
      appendChild: function (child) { return child; },
      removeChild: function () {},
      style: { userSelect: "" }
    },
    addEventListener: function () {}
  };

  // patch querySelector on doc to search a virtual root? We'll store created elements in _byId only.
  // Override createElement to register? no.

  const window = {
    document: doc,
    localStorage: localStorage,
    crypto: crypto.webcrypto,
    innerWidth: 1024,
    innerHeight: 768,
    Intl: Intl,
    Date: Date,
    Event: (typeof Event !== "undefined") ? Event : function (type) { this.type = type; },
    KeyboardEvent: function (type, init) { this.type = type; Object.assign(this, init || {}); },
    addEventListener: function () {},
    dispatchEvent: function () { return true; },
    navigator: { vibrate: function () {} },
    requestAnimationFrame: function (cb) { return setTimeout(cb, 16); },
    cancelAnimationFrame: function (id) { clearTimeout(id); },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout
  };
  doc.defaultView = window;

  const sandbox = Object.assign({}, global, {
    window: window,
    localStorage: localStorage,
    crypto: crypto.webcrypto,
    console: console,
    document: doc,
    Intl: Intl,
    Date: Date,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    navigator: window.navigator,
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    AbortController: AbortController
  });
  vm.createContext(sandbox);

  const dateCode = fs.readFileSync(path.join(__dirname, "..", "js", "date.js"), "utf8");
  const storeCode = fs.readFileSync(path.join(__dirname, "..", "js", "store.js"), "utf8");
  const viewsCode = fs.readFileSync(path.join(__dirname, "..", "js", "calendar-views.js"), "utf8");
  const modalCode = fs.readFileSync(path.join(__dirname, "..", "js", "modal.js"), "utf8");
  const interactionsCode = fs.readFileSync(path.join(__dirname, "..", "js", "interactions.js"), "utf8");
  const toastCode = fs.readFileSync(path.join(__dirname, "..", "js", "toast.js"), "utf8");
  const pickersCode = fs.readFileSync(path.join(__dirname, "..", "js", "pickers.js"), "utf8");
  const aiCode = fs.readFileSync(path.join(__dirname, "..", "js", "ai.js"), "utf8");
  const syncCode = fs.readFileSync(path.join(__dirname, "..", "js", "sync-core.js"), "utf8");
  vm.runInContext(dateCode, sandbox);
  vm.runInContext(storeCode, sandbox);
  vm.runInContext(viewsCode, sandbox);
  vm.runInContext(modalCode, sandbox);
  vm.runInContext(interactionsCode, sandbox);
  vm.runInContext(toastCode, sandbox);
  vm.runInContext(pickersCode, sandbox);
  vm.runInContext(aiCode, sandbox);
  vm.runInContext(syncCode, sandbox);

  return { sandbox: sandbox, data: data, localStorage: localStorage, Cal: sandbox.window.Cal, document: doc };
}

module.exports = { fresh };

// fix localStorage.length getter issue: define as property already
// helper collect for doc-level search not needed
function collectWrapper() {}
