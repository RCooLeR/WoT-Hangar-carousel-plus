"use strict";

// Exercise only the narrow patched expressions, never the full client bundle.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const stage = path.resolve(process.argv[2] || "build/stage");
const modern = fs.existsSync(path.join(stage, "res/gui/gameface/_dist/production/mono/hangar/main/bundle.js"));
const resourcePath = value => modern ? value.replace("views/main/main.html/", "main/").replace("views/vehicle_tooltip/vehicle_tooltip.html/", "vehicle_tooltip/").replace("views/hangar/hangar.html/", "hangar/") : value;
const standard = "res/gui/gameface/_dist/production/mono/hangar/views/main/main.html/bundle.js";
const modes = ["comp7_light", "comp7", "frontline", "fun_random", "last_stand"];
let hasFortRush = modern;
if (process.argv[3]) {
  const profiles = JSON.parse(fs.readFileSync(path.join(__dirname, "../tools/client-profiles.json"), "utf8"));
  const profile = profiles[process.argv[3]];
  assert(profile, `No reviewed HCP resource profile for client ${process.argv[3]}`);
  hasFortRush = Boolean(profile.fort_rush);
}
if (hasFortRush) modes.push("fort_rush");
else assert(!fs.existsSync(path.join(stage, "res/fort_rush")), "Unexpected Black Signal resources for this client");
const bundles = [standard, ...modes.map(mode =>
  `res/${mode}/gui/gameface/_dist/production/mono/lobby/views/hangar/hangar.html/bundle.js`)];

function one(source, pattern, label) {
  const matches = [...source.matchAll(pattern)];
  assert.strictEqual(matches.length, 1, `${label}: expected one expression, got ${matches.length}`);
  return matches[0].groups;
}

for (const relative of bundles) {
  const filename = path.join(stage, resourcePath(relative));
  const source = fs.readFileSync(filename, "utf8");
  const syntax = spawnSync(process.execPath, ["--check", filename], { encoding: "utf8" });
  assert.strictEqual(syntax.status, 0, `${relative}: ${syntax.stderr}`);

  // Neon Dash's page declares `e` as navigation, shadowing the React import
  // used by another component. Exercise the injected hook with that shadow.
  const hook = one(source,
    /(?<call>hcpReact\.useEffect\(\(\)=>\{if\(!hcpAuto\|\|hcpAmount<=0\)return;.*?\},\[hcpAuto,hcpAmount,(?<rows>[\w$]+),(?<filter>[\w$]+)\.controls\]\))/g,
    `${relative} automatic row effect`);
  let shadow;
  if (!source.includes(" as hcpReact}")) {
    shadow = one(source,
      /(?<original>[\w$]+)=[\w$]+\([\w$]+\(\)\),hcpReact=\k<original>,/g,
      `${relative} isolated module React namespace`).original;
  } else {
    const reactImport = one(source,
      /import\{(?<exported>[\w$]+) as hcpReact\}from"(?<path>[^"]+)";/g,
      `${relative} isolated React import`);
    const originalImport = [...source.matchAll(/import\{([^}]+)\}from"([^"]+)";/g)]
      .find(match => match[2] === reactImport.path && match[1].split(",")
        .some(binding => binding.startsWith(`${reactImport.exported} as `) && !binding.endsWith(" as hcpReact")));
    assert(originalImport, `${relative}: React alias must use the native import`);
    shadow = originalImport[1].split(",")
      .find(binding => binding.startsWith(`${reactImport.exported} as `)).split(" as ")[1];
  }
  const effects = [], changes = [], timers = [];
  const runEffect = new Function("hcpReact", "hcpAuto", "hcpAmount", hook.rows, hook.filter,
    "setTimeout", "clearTimeout", `const ${shadow}={location:"hangar"};return ${hook.call};`);
  const react = { useEffect: effect => effects.push(effect) };
  const filter = { controls: { carouselTypeChange: value => changes.push(value) } };
  const schedule = (callback, delay) => { assert.strictEqual(delay, 200); timers.push(callback); return 1; };
  runEffect(react, true, 25, 2, filter, schedule, () => {});
  assert.strictEqual(effects.length, 1);
  const cleanup = effects.pop()();
  assert.strictEqual(typeof cleanup, "function");
  timers.pop()();
  assert.deepStrictEqual(changes, [{ rowCount: 4, hcpAuto: true }]);
  for (const [enabled, amount] of [[false, 25], [true, 0]]) {
    runEffect(react, enabled, amount, 2, filter, schedule, () => {});
    assert.strictEqual(effects.pop()(), undefined);
    assert.strictEqual(timers.length, 0);
  }

  const chunk = one(source,
    /(?<body>const e=\[\];for\(let t=0;t<(?<list>[\w$]+)\.length;t\+=(?<rows>[\w$]+)\)e\.push\(\k<list>\.slice\(t,t\+\k<rows>\)\);const a=e\.at\(-1\);if\(a\)for\(;a\.length<\k<rows>;\)a\.push\((?<empty>[\w$]+)\);return e)/g,
    `${relative} chunker`);
  const chunker = new Function(chunk.list, chunk.rows, chunk.empty, chunk.body);
  for (let rows = 1; rows <= 4; rows++) {
    for (let count = 0; count <= 35; count++) {
      const vehicles = Array.from({ length: count }, (_, id) => id + 1);
      const result = chunker(vehicles, rows, null);
      assert.strictEqual(result.length, Math.ceil(count / rows));
      assert(result.every(column => column.length === rows));
      assert.deepStrictEqual(result.flat().filter(value => value !== null), vehicles);
    }
  }

  const auto = one(source,
    /const hcpRows=(?<amount>hcpAmount|m)<=8\?1:\k<amount><=16\?2:\k<amount><=24\?3:4/g,
    `${relative} automatic thresholds`);
  const chooseRows = new Function(auto.amount,
    `return ${auto.amount}<=8?1:${auto.amount}<=16?2:${auto.amount}<=24?3:4`);
  for (const [count, expected] of [[1, 1], [8, 1], [9, 2], [16, 2], [17, 3], [24, 3], [25, 4], [366, 4]]) {
    assert.strictEqual(chooseRows(count), expected);
  }
  assert(source.includes("hcpAuto:!0})},200);return()=>clearTimeout(hcpTimer)"));
  assert(source.includes("m<=0)return;") || source.includes("hcpAmount<=0)return;"));
  one(source, /function\(e,t,a,s,n\)\{const (?<flag>[\w$]+)=1<s;function/g,
    `${relative} multi-row keyboard branch`);
  assert(!source.includes("totalElements:2==="));

  const sort = one(source,
    /\.sort\(\(e,t\)=>\{(?<body>const a=Number\(hcp.values\[e.id\]\?\?0\),s=Number\(hcp.values\[t.id\]\?\?0\);return a===s\?0:\(hcp.descending\?-1:1\)\*\(a-s\))\}/g,
    `${relative} comparator`);
  const compare = new Function("hcp", "e", "t", sort.body);
  const randomOrder = { mode: "random", descending: false, values: { 1: 2, 2: 0, 3: 3, 4: 1 } };
  assert.deepStrictEqual([1, 2, 3, 4].map(id => ({ id }))
    .sort((a, b) => compare(randomOrder, a, b)).map(v => v.id), [2, 4, 1, 3]);
  assert.deepStrictEqual([1, 3, 4].map(id => ({ id }))
    .sort((a, b) => compare(randomOrder, a, b)).map(v => v.id), [4, 1, 3]);
  const records = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  for (const [descending, expected] of [[false, [2, 4, 1, 3]], [true, [3, 1, 2, 4]]]) {
    const hcp = { values: { 1: 20, 2: 0, 3: 30, 4: 0 }, descending };
    assert.deepStrictEqual(records.slice().sort((a, b) => compare(hcp, a, b)).map(v => v.id), expected);
  }

  for (const anchor of ["vehicleCard-", "Card_content_", "Information_identifier_", "Information_text_", "FilterPopover_popover_", "FilterPopover_category_", "FilterPopover_scroll_"]) {
    assert(source.includes(anchor), `${relative}: DOM anchor changed: ${anchor}`);
  }
  process.stdout.write(`PASS ${relative}: syntax, 144 chunk cases, automatic rows, sorting, DOM anchors\n`);
}

const tooltip = path.join(stage, resourcePath("res/gui/gameface/_dist/production/mono/hangar/views/vehicle_tooltip/vehicle_tooltip.html/bundle.js"));
const tooltipSource = fs.readFileSync(tooltip, "utf8");
const tooltipSyntax = spawnSync(process.execPath, ["--check", tooltip], { encoding: "utf8" });
assert.strictEqual(tooltipSyntax.status, 0, tooltipSyntax.stderr);
assert(tooltipSource.includes("Tooltip_status_") && tooltipSource.includes("Tooltip_section_"));
process.stdout.write("PASS tooltip: syntax and DOM anchors\n");

// Execute the actual startup callback on special-mode URLs. No observers,
// event subscriptions or polling should be started on these pages.
const controls = fs.readFileSync(path.join(stage,
  "res/gui/gameface/mods/rcooler/hangar_carousel_plus/hangar_carousel_plus.js"), "utf8");
const startupMarker = "engine.whenReady.then(() => {";
const startup = controls.slice(controls.lastIndexOf(startupMarker) + startupMarker.length).replace(/\}\);\s*$/, "");
const boot = new Function("window", "MutationObserver", startup);
for (const [mode, page] of [
  ["fort_rush", "battle/fort_rush_vehicle_selector/fort_rush_vehicle_selector.html"],
  ["fort_rush", "battle/fort_rush_hud/fort_rush_hud.html"],
  ["halloween", "lobby/hangar/hangar.html"],
  ["battle_royale", "lobby/hangar/hangar.html"]
]) {
  const forbidden = () => { throw new Error(`${mode}: HCP must not start UI observers`); };
  boot({ location: { href: `coui://${mode}/gui/gameface/_dist/production/mono/${page}` },
    engine: { on: forbidden }, setInterval: forbidden }, forbidden);
}
// Black Signal's lobby must reach enabled UI setup, unlike its battle pages.
const enabledSentinel = new Error("enabled lobby");
const lobbyBoot = new Function("window", "document", startup);
assert.throws(() => lobbyBoot({ location: {
  href: "coui://fort_rush/gui/gameface/_dist/production/mono/lobby/hangar/hangar.html"
}}, { documentElement: { classList: { add(name) {
  assert.strictEqual(name, "hcp-enabled"); throw enabledSentinel;
}}}}), error => error === enabledSentinel);
console.log("PASS event UI: Black Signal lobby enabled; Babylon, Steel Hunter and battle respawn stay native");
