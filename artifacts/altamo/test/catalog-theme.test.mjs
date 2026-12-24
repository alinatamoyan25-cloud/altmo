import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";

const source = readFileSync(
  fileURLToPath(new URL("../public/catalog-theme.js", import.meta.url)),
  "utf8",
);

function createBrowserHarness({ instant, pathname = "/catalog", search = "" }) {
  let now = new Date(instant).getTime();
  let nextTimerId = 1;
  const timers = new Map();
  const windowListeners = new Map();
  const documentListeners = new Map();
  const classes = new Set();
  const metaThemeColor = { content: "#141210" };
  const root = {
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
    },
    dataset: {},
    style: {},
  };

  class TestDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(now);
      else super(...args);
    }
  }

  const createEventMethods = (listeners) => ({
    addEventListener(name, callback) {
      const callbacks = listeners.get(name) ?? new Set();
      callbacks.add(callback);
      listeners.set(name, callbacks);
    },
    removeEventListener(name, callback) {
      listeners.get(name)?.delete(callback);
    },
  });
  const window = {
    ...createEventMethods(windowListeners),
    location: { pathname, search },
    setTimeout(callback, delay) {
      const id = nextTimerId++;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  const document = {
    ...createEventMethods(documentListeners),
    documentElement: root,
    visibilityState: "visible",
    querySelector(selector) {
      return selector === 'meta[name="theme-color"]' ? metaThemeColor : null;
    },
  };

  vm.runInNewContext(source, { window, document, Date: TestDate, Intl, URLSearchParams });

  function dispatch(listeners, name) {
    for (const callback of listeners.get(name) ?? []) callback();
  }

  return {
    document,
    metaThemeColor,
    root,
    timers,
    window,
    setNow(value) {
      now = new Date(value).getTime();
    },
    dispatchDocument(name) {
      dispatch(documentListeners, name);
    },
    dispatchWindow(name) {
      dispatch(windowListeners, name);
    },
  };
}

const cases = [
  ["07:59 Moscow is dark", "2026-12-24T04:59:00.000Z", "dark"],
  ["08:00 Moscow is light", "2026-12-24T05:00:00.000Z", "light"],
  ["19:59 Moscow is light", "2026-12-24T16:59:00.000Z", "light"],
  ["20:00 Moscow is dark", "2026-12-24T17:00:00.000Z", "dark"],
  ["midnight Moscow is dark", "2026-12-24T21:00:00.000Z", "dark"],
];

for (const [name, instant, expectedTheme] of cases) {
  test(name, () => {
    const browser = createBrowserHarness({ instant });
    assert.equal(browser.root.dataset.altamoTheme, expectedTheme);
    assert.equal(browser.root.classList.contains("dark"), expectedTheme === "dark");
    assert.equal(
      browser.metaThemeColor.content,
      expectedTheme === "dark" ? "#121110" : "#F3EEE5",
    );
    assert.equal(browser.timers.size, 1);
  });
}

test("the scheduled timer switches at 08:00 without a page reload", () => {
  const browser = createBrowserHarness({ instant: "2026-12-24T04:59:30.000Z" });
  const [{ callback, delay }] = browser.timers.values();

  assert.ok(delay >= 30_000 && delay <= 30_100);
  browser.setNow(new Date("2026-12-24T04:59:30.000Z").getTime() + delay);
  browser.timers.clear();
  callback();

  assert.equal(browser.root.dataset.altamoTheme, "light");
  assert.equal(browser.root.classList.contains("dark"), false);
});

test("the scheduled timer switches at 20:00 without a page reload", () => {
  const browser = createBrowserHarness({ instant: "2026-12-24T16:59:30.000Z" });
  const [{ callback, delay }] = browser.timers.values();

  assert.ok(delay >= 30_000 && delay <= 30_100);
  browser.setNow(new Date("2026-12-24T16:59:30.000Z").getTime() + delay);
  browser.timers.clear();
  callback();

  assert.equal(browser.root.dataset.altamoTheme, "dark");
  assert.equal(browser.root.classList.contains("dark"), true);
});

test("visibility and pageshow recalculate Moscow time after a background pause", () => {
  const browser = createBrowserHarness({ instant: "2026-12-24T04:00:00.000Z" });
  assert.equal(browser.root.dataset.altamoTheme, "dark");

  browser.setNow("2026-12-24T05:00:00.000Z");
  browser.dispatchDocument("visibilitychange");
  assert.equal(browser.root.dataset.altamoTheme, "light");

  browser.setNow("2026-12-24T17:00:00.000Z");
  browser.dispatchWindow("pageshow");
  assert.equal(browser.root.dataset.altamoTheme, "dark");
});

test("the temporary dark preview changes only this browser and leaves the schedule intact", () => {
  const browser = createBrowserHarness({
    instant: "2026-12-24T09:00:00.000Z",
    search: "?altamoThemePreview=dark",
  });
  assert.equal(browser.root.dataset.altamoTheme, "dark");
  assert.equal(browser.timers.size, 0);

  browser.setNow("2026-12-24T10:00:00.000Z");
  browser.dispatchWindow("focus");
  assert.equal(browser.root.dataset.altamoTheme, "dark");

  browser.window.location.search = "";
  browser.dispatchWindow("popstate");
  assert.equal(browser.root.dataset.altamoTheme, "light");

  browser.window.altamoCatalogTheme.setActive(false);
  assert.equal(browser.root.classList.contains("dark"), false);
  assert.equal(browser.root.dataset.altamoTheme, undefined);
  assert.equal(browser.metaThemeColor.content, "#141210");
});

test("outside the catalog the night theme applies and the day look stays untouched", () => {
  const night = createBrowserHarness({ instant: "2026-12-24T17:00:00.000Z", pathname: "/" });
  assert.equal(night.root.dataset.altamoTheme, "dark");
  assert.equal(night.root.classList.contains("dark"), true);
  assert.equal(night.metaThemeColor.content, "#121110");

  const day = createBrowserHarness({ instant: "2026-12-24T09:00:00.000Z", pathname: "/cart" });
  assert.equal(day.root.dataset.altamoTheme, undefined);
  assert.equal(day.root.classList.contains("dark"), false);
  assert.equal(day.metaThemeColor.content, "#141210");
});
