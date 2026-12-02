"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const nameSelector = '[class*="Information_identifier_"] > [class*="Information_text_"]';
const cardSelector = '[data-test-id^="vehicleCard-"]';

function element(color = "", priority = "") {
  const values = new Map(color ? [["color", color], ["colorPriority", priority]] : []);
  values.set("opacity", "0.9");
  return {
    getAttribute(key) {
      assert.strictEqual(key, "style");
      return Array.from(values).filter(([name]) => !name.endsWith("Priority"))
        .map(([name, value]) => `${name}: ${value}${values.get(`${name}Priority`) ? " !important" : ""};`).join(" ");
    },
    style: {
      // Match Gameface: getPropertyPriority is deliberately unavailable.
      getPropertyValue: key => values.get(key) || "",
      setProperty(key, value, rank = "") { values.set(key, value); values.set(`${key}Priority`, rank); },
      removeProperty(key) { values.delete(key); values.delete(`${key}Priority`); }
    }
  };
}

function card(id, name = element()) {
  return {
    id, name, tier: element(),
    getAttribute(key) { assert.strictEqual(key, "data-test-id"); return `vehicleCard-${this.id}`; },
    querySelector(selector) { assert.strictEqual(selector, nameSelector); return this.name; }
  };
}

const cards = [card(1), card(2, element("#112233", "important")), card(3, null)];
const context = vm.createContext({
  window: {}, console,
  document: { querySelectorAll(selector) { assert.strictEqual(selector, cardSelector); return cards; } },
  engine: { whenReady: { then() {} } }
});
const source = process.argv[2] || path.join(__dirname, "../src/gameface/hangar_carousel_plus.js");
vm.runInContext(fs.readFileSync(source, "utf8"), context);
function render(colors, enabled = true) {
  context.nextState = { enabled, nameColors: colors, statsConfig: { enabled: false, minimumBattles: 1000 } };
  vm.runInContext("state = nextState; renderVehicleNameColors();", context);
}
const color = node => node.style.getPropertyValue("color");

render({ 1: "#AABBCC", 2: "#010203", 3: "#010203" });
assert.strictEqual(color(cards[0].name), "#AABBCC");
assert.strictEqual(color(cards[1].name), "#010203");
assert.strictEqual(color(cards[0].tier), "");
assert.strictEqual(cards[0].name.style.getPropertyValue("opacity"), "0.9");
// Applying repeatedly or changing the selected color must retain the original style.
render({ 1: "#102030", 2: "#040506" });
render({ 1: "#102030", 2: "#040506" });
render({});
assert.strictEqual(color(cards[0].name), "");
assert.strictEqual(color(cards[1].name), "#112233");
assert(cards[1].name.getAttribute("style").includes("color: #112233 !important;"));

// A recycled vehicle card must never retain the previous vehicle's color.
render({ 1: "#123456" });
cards[0].id = 4;
render({ 1: "#123456" });
assert.strictEqual(color(cards[0].name), "");
render({ 4: "#654321" });
assert.strictEqual(color(cards[0].name), "#654321");
cards[0].name = element();
render({ 4: "#654321" });
assert.strictEqual(color(cards[0].name), "#654321");

// Disabling HCP restores native styling even while a color map remains in state.
render({ 4: "#654321" }, false);
assert.strictEqual(color(cards[0].name), "");
for (const invalid of [null, 1, {}, "red", "#abc", "#12345678", "#123456;opacity:0"]) {
  render({ 4: "#654321" });
  render({ 4: invalid });
  assert.strictEqual(color(cards[0].name), "");
}
render(undefined);
assert.strictEqual(color(cards[0].name), "");
console.log("PASS name colors: stats-independent rendering, category disable, card reuse, node replacement, native style restoration, input validation");
