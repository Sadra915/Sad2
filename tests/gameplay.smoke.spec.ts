import { expect, test } from "@playwright/test";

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
});
