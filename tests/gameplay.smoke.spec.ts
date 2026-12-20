import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";

test("the 3D world starts and the player responds to keyboard movement", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => (window as unknown as { __CBB_GAME_READY__?: boolean }).__CBB_GAME_READY__ === true,
    null,
    { timeout: 45000 }
  );
  await expect(page.locator("#game-canvas")).toBeVisible();
  await expect(page.locator("#map-panel")).toBeHidden();
  await expect(page.locator("#quick-panel")).toBeHidden();
  const probe = await page.evaluate(() =>
    (window as unknown as { __CBB_GAME__?: { renderProbe: () => unknown } }).__CBB_GAME__?.renderProbe()
  );
  console.log("SCENE_PROBE", JSON.stringify(probe));

  // Capture the actual WebGL canvas and reject a black/empty render.
  await page.waitForTimeout(2200);
  const canvasShot = await page.locator("#game-canvas").screenshot({
    path: "test-results/cbb-desktop-canvas.png"
  });
  await page.screenshot({ path: "test-results/cbb-desktop-full.png" });
  const image = PNG.sync.read(canvasShot);
  let luminanceSum = 0;
  let nonBlackPixels = 0;
  const colors = new Set<number>();
  const xStart = Math.floor(image.width * 0.18);
  const xEnd = Math.floor(image.width * 0.82);
  const yStart = Math.floor(image.height * 0.16);
  const yEnd = Math.floor(image.height * 0.84);
  for (let y = yStart; y < yEnd; y += 2) {
    for (let x = xStart; x < xEnd; x += 2) {
      const i = (y * image.width + x) * 4;
      const r = image.data[i], g = image.data[i + 1], b = image.data[i + 2];
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      luminanceSum += luminance;
      if (Math.max(r, g, b) > 24) nonBlackPixels++;
      colors.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
    }
  }
  const sampleCount = Math.ceil((yEnd - yStart) / 2) * Math.ceil((xEnd - xStart) / 2);
  const averageLuminance = luminanceSum / sampleCount;
  const visibleRatio = nonBlackPixels / sampleCount;
  console.log("RENDER_DIAGNOSTICS", JSON.stringify({
    width: image.width, height: image.height,
    averageLuminance: Number(averageLuminance.toFixed(2)),
    visibleRatio: Number(visibleRatio.toFixed(3)),
    colorBuckets: colors.size
  }));
  expect(averageLuminance, "the rendered WebGL image must not be black").toBeGreaterThan(14);
  expect(visibleRatio, "the rendered world must contain visible pixels").toBeGreaterThan(0.35);
  expect(colors.size, "the world render must contain scene color variation").toBeGreaterThan(12);

  const before = await page.evaluate(() =>
    (window as unknown as { __CBB_GAME__?: { playerPosition: () => { x: number; y: number; z: number }; meshCount: () => number } })
      .__CBB_GAME__?.playerPosition()
  );
  const meshes = await page.evaluate(() =>
    (window as unknown as { __CBB_GAME__?: { meshCount: () => number } }).__CBB_GAME__?.meshCount() ?? 0
  );
  expect(before).toBeTruthy();
  expect(meshes).toBeGreaterThan(100);

  await page.keyboard.down("w");
  try {
    await page.waitForFunction(
      (startZ) => {
        const game = (window as unknown as {
          __CBB_GAME__?: { playerPosition: () => { x: number; y: number; z: number } }
        }).__CBB_GAME__;
        return !!game && game.playerPosition().z > startZ + 0.2;
      },
      before!.z,
      { timeout: 8000, polling: "raf" }
    );
  } finally {
    await page.keyboard.up("w");
  }
  const after = await page.evaluate(() =>
    (window as unknown as { __CBB_GAME__?: { playerPosition: () => { x: number; y: number; z: number } } })
      .__CBB_GAME__?.playerPosition()
  );

  expect(after).toBeTruthy();
  expect(after!.z).toBeGreaterThan(before!.z + 0.2);

  await page.locator("#activities-toggle").click();
  await page.locator('[data-mini="math"]').click();
  await expect(page.locator("#minigame-panel")).toBeVisible();
  await expect(page.locator("#minigame-panel h2")).toContainText("چالش ریاضی");
  await page.waitForTimeout(300);
  expect(pageErrors).toEqual([]);
});

test("mobile touch movement controls are visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => (window as unknown as { __CBB_GAME_READY__?: boolean }).__CBB_GAME_READY__ === true,
    null,
    { timeout: 45000 }
  );
  await expect(page.locator(".touch-controls")).toBeVisible();
  await expect(page.locator('[data-move="forward"]')).toBeVisible();
  await expect(page.locator('[data-action="interact"]')).toBeVisible();
  await expect(page.locator("#map-panel")).toBeHidden();
  await expect(page.locator("#quick-panel")).toBeHidden();
  await page.screenshot({ path: "test-results/cbb-mobile-full.png" });
  await page.locator("#map-toggle-button").click();
  await expect(page.locator("#map-panel")).toBeVisible();
  await page.locator('[data-close="map-panel"]').click();
  await expect(page.locator("#map-panel")).toBeHidden();
  await page.locator("#systems-toggle-button").click();
  await expect(page.locator("#quick-panel")).toBeVisible();
});
