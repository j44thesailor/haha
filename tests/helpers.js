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

  const sandbox = Object.assign({}, global, {
    window: {},
    localStorage: localStorage,
    crypto: crypto.webcrypto,
    console: console
  });
  vm.createContext(sandbox);

  const dateCode = fs.readFileSync(path.join(__dirname, "..", "js", "date.js"), "utf8");
  const storeCode = fs.readFileSync(path.join(__dirname, "..", "js", "store.js"), "utf8");
  vm.runInContext(dateCode, sandbox);
  vm.runInContext(storeCode, sandbox);

  return { sandbox: sandbox, data: data, localStorage: localStorage, Cal: sandbox.window.Cal };
}

module.exports = { fresh };
