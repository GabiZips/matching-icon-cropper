import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import {
  constrainCrop,
  cropsOverlap,
  fitCrop,
  fitJoinedCrops,
  joinCrops,
  outputSize,
  safeFilename,
  separateCrops,
} from "../src/crop.ts";
const require = createRequire(import.meta.url);
const { validateFiles, atomicWrite } = require("../electron/files.cjs");

test("proportions stay inside small, portrait and landscape images", () => {
  for (const bounds of [
    { width: 1, height: 1 },
    { width: 100, height: 800 },
    { width: 1200, height: 200 },
  ]) {
    for (const ratio of [1, 3 / 4, 4 / 3, 9 / 16, 16 / 9]) {
      const crop = fitCrop(
        { x: 9999, y: -20, width: 2000, height: 4 },
        bounds,
        ratio,
      );
      assert.ok(crop.width >= 1 && crop.height >= 1);
      assert.ok(crop.x >= 0 && crop.y >= 0);
      assert.ok(
        crop.x + crop.width <= bounds.width &&
          crop.y + crop.height <= bounds.height,
      );
      assert.ok(Math.abs(crop.width - crop.height * ratio) <= ratio + 1);
    }
  }
});
test("a crop can touch its neighbor while moving or resizing", () => {
  const bounds = { width: 120, height: 80 };
  const first = { x: 0, y: 20, width: 30, height: 30 };
  const second = { x: 50, y: 20, width: 50, height: 50 };
  assert.deepEqual(
    constrainCrop({ ...first, x: 40 }, first, second, bounds, null),
    { ...first, x: 20 },
  );
  const inset = { ...first, x: 10 };
  assert.deepEqual(
    constrainCrop({ ...inset, width: 60, height: 60 }, inset, second, bounds, 1),
    { ...inset, width: 40, height: 40 },
  );
  const above = { ...first, x: 70, y: 0, width: 20, height: 20 };
  assert.equal(cropsOverlap(above, second), false);
  assert.deepEqual(constrainCrop(above, first, second, bounds, null), above);
});
test("overlapping square pairs separate inside wide, tall and two-pixel images", () => {
  const ratios = { icon1: 1, icon2: 1 };
  for (const bounds of [
    { width: 100, height: 40 },
    { width: 28, height: 40 },
    { width: 1, height: 2 },
  ]) {
    const side = Math.min(bounds.width, bounds.height);
    const crop = { x: 0, y: 0, width: side, height: side };
    const pair = separateCrops({ icon1: crop, icon2: crop }, bounds, ratios);
    assert.equal(cropsOverlap(pair.icon1, pair.icon2), false);
    for (const result of Object.values(pair)) {
      assert.equal(result.width, result.height);
      assert.deepEqual(result, fitCrop(result, bounds, 1));
      assert.ok(result.width >= Math.max(1, Math.floor(side / 2)));
    }
    assert.strictEqual(separateCrops(pair, bounds, ratios), pair);
  }
});
test("joined squares preserve their order and move or resize as one pair", () => {
  const bounds = { width: 200, height: 100 };
  const pair = joinCrops({
    icon1: { x: 130, y: 30, width: 30, height: 30 },
    icon2: { x: 10, y: 20, width: 50, height: 50 },
  }, bounds);
  assert.deepEqual(pair, {
    layout: { axis: "x", first: "icon2" },
    crops: {
      icon1: { x: 90, y: 25, width: 40, height: 40 },
      icon2: { x: 50, y: 25, width: 40, height: 40 },
    },
  });
  assert.deepEqual(
    fitJoinedCrops({ ...pair.crops.icon1, x: 200, y: -10 }, bounds, pair.layout, "icon1"),
    {
      icon1: { x: 160, y: 0, width: 40, height: 40 },
      icon2: { x: 120, y: 0, width: 40, height: 40 },
    },
  );
  assert.deepEqual(
    fitJoinedCrops({ ...pair.crops.icon2, width: 120 }, bounds, pair.layout),
    {
      icon1: { x: 100, y: 0, width: 100, height: 100 },
      icon2: { x: 0, y: 0, width: 100, height: 100 },
    },
  );
});
test("joined crops can stack on narrow images and require at least two pixels", () => {
  const pixel = { x: 0, y: 0, width: 1, height: 1 };
  const crops = { icon1: pixel, icon2: pixel };
  assert.equal(joinCrops(crops, { width: 1, height: 1 }), null);
  assert.deepEqual(joinCrops(crops, { width: 1, height: 2 }), {
    layout: { axis: "y", first: "icon1" },
    crops: { icon1: pixel, icon2: { ...pixel, y: 1 } },
  });
});
test("output longest side preserves rectangle and original size", () => {
  assert.deepEqual(outputSize({ width: 300, height: 400 }, 512), {
    width: 384,
    height: 512,
  });
  assert.deepEqual(outputSize({ width: 1600, height: 900 }, 1024), {
    width: 1024,
    height: 576,
  });
  assert.deepEqual(outputSize({ width: 81, height: 127 }, 0), {
    width: 81,
    height: 127,
  });
});
test("filenames cannot escape target directory", () => {
  assert.equal(safeFilename("../../Ícone azul?!", "icon1"), "icone-azul");
  assert.equal(safeFilename("🎨", "icon1"), "icon1");
  assert.throws(() =>
    validateFiles([{ name: "../other.png", bytes: new Uint8Array([1]) }]),
  );
  assert.throws(() =>
    validateFiles([{ name: "valid.png", bytes: new Uint8Array([1]) }]),
  );
});
test("saving replaces only chosen output and leaves no partial file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cropper-test-"));
  try {
    const file = join(dir, "output.png");
    await atomicWrite(file, Buffer.from("old"));
    await atomicWrite(file, Buffer.from("new"));
    assert.equal(await readFile(file, "utf8"), "new");
  } finally {
    await rm(dir, { recursive: true });
  }
});
