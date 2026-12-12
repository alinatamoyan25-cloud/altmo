import assert from "node:assert/strict";
import test from "node:test";
import {
  getCoatingFilterOptions,
  getMaterialFilterOptions,
} from "./material-filter.ts";

test("a finish-only product is available under Metal and its finish", () => {
  for (const finish of ["Посеребрение", "Посеребрение 90", "Посеребрение 100"]) {
    assert.deepEqual(getMaterialFilterOptions([finish]), ["Металл"]);
    assert.deepEqual(getCoatingFilterOptions([finish]), ["Посеребрение"]);
  }

  assert.deepEqual(getMaterialFilterOptions(["Позолота"]), ["Металл"]);
  assert.deepEqual(getCoatingFilterOptions(["Позолота"]), ["Позолота"]);
});

test("a main material with a finish stays out of the Metal filter", () => {
  assert.deepEqual(
    getMaterialFilterOptions(["Фарфор", "Позолота"]),
    ["Фарфор"],
  );
  assert.deepEqual(
    getMaterialFilterOptions(["Хрусталь", "Посеребрение"]),
    ["Хрусталь", "Стекло"],
  );
  assert.deepEqual(
    getMaterialFilterOptions(["Фарфор", "Серебряное покрытие"]),
    ["Фарфор"],
  );
  assert.deepEqual(
    getMaterialFilterOptions(["Фарфор", "Металл", "Позолота"]),
    ["Фарфор"],
  );
  assert.deepEqual(
    getCoatingFilterOptions(["Фарфор", "Серебряное покрытие"]),
    ["Посеребрение"],
  );
});

test("an explicitly listed metal material remains in the Metal filter", () => {
  assert.deepEqual(
    getMaterialFilterOptions(["Металл", "Позолота"]),
    ["Металл"],
  );
});

test("vitreous porcelain products appear under Porcelain only", () => {
  assert.deepEqual(getMaterialFilterOptions(["Витрофарфор"]), ["Фарфор"]);
  assert.deepEqual(
    getMaterialFilterOptions(["Витрофарфор", "Металл"]),
    ["Фарфор", "Металл"],
  );
  assert.ok(!getMaterialFilterOptions(["Витрофарфор"]).includes("Витрофарфор"));
});
