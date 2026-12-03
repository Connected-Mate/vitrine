import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import fs from 'node:fs';

/** The new scenes render real pictures, their points can be dragged, "Au hasard" picks a look. */

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.getByTestId('mode-static').click();
}

const colours = (page: Page) =>
  page.getByTestId('stage-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
    return seen.size;
  });

const NEW = ['gros-plan', 'avant-apres', 'pile', 'bento', 'curseur', 'rognage', 'couleur-auto'];

test('each new scene draws a real picture, also on a split format, and exports', async ({ page }) => {
  await fresh(page);
  for (const id of NEW) {
    await page.locator(`[data-scene="${id}"]`).click();
    await expect(page.locator(`[data-scene="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(150);
    expect(await colours(page), id).toBeGreaterThan(20);
  }
  await page.locator('[data-network-filter="x"]').click();
  await page.locator('[data-format="x-split-2"]').click();
  for (const id of NEW) {
    await page.locator(`[data-scene="${id}"]`).click();
    await page.waitForTimeout(120);
    expect(await colours(page), `${id} ×2`).toBeGreaterThan(20);
  }
  await page.locator('[data-format="x-single"]').click();
  await page.locator('[data-scene="gros-plan"]').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  const png = PNG.sync.read(fs.readFileSync((await dl.path())!));
  expect([png.width, png.height]).toEqual([1600, 900]);
});

test('the loupe target and the cursor point follow the hand; the stage does not move with them', async ({ page }) => {
  await fresh(page);
  for (const [scene, key] of [['gros-plan', 'focus'], ['curseur', 'cursor']] as const) {
    await page.locator(`[data-scene="${scene}"]`).click();
    const h = page.getByTestId(`handle-${key}`);
    await expect(h).toBeAttached();
    const before = await h.getAttribute('aria-valuetext');
    const posX = await page.getByRole('slider', { name: 'Position horizontale', exact: true }).inputValue();
    const b = (await h.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 50, b.y + b.height / 2 + 25, { steps: 5 });
    await page.mouse.up();
    expect(await h.getAttribute('aria-valuetext'), scene).not.toBe(before);
    expect(await page.getByRole('slider', { name: 'Position horizontale', exact: true }).inputValue()).toBe(posX);
  }
});

test('"Au hasard" picks another scene, and the result survives a reload', async ({ page }) => {
  await fresh(page);
  const pressed = () => page.locator('[data-scene][aria-pressed="true"]').getAttribute('data-scene');
  const first = await pressed();
  await page.getByTestId('randomize').click();
  const second = await pressed();
  expect(second).not.toBe(first);
  expect(await colours(page)).toBeGreaterThan(20);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator(`[data-scene="${second}"]`)).toHaveAttribute('aria-pressed', 'true');
});

test('Avant / Après uses the second image of the list when there is one', async ({ page }) => {
  await fresh(page);
  const make = (w: number, h: number, r: number) => {
    const png = new PNG({ width: w, height: h });
    for (let i = 0; i < w * h; i++) {
      png.data[i * 4] = r;
      png.data[i * 4 + 1] = 90;
      png.data[i * 4 + 2] = 255 - r;
      png.data[i * 4 + 3] = 255;
    }
    return PNG.sync.write(png);
  };
  await page.getByTestId('file-input').setInputFiles([
    { name: 'avant.png', mimeType: 'image/png', buffer: make(1200, 800, 240) },
    { name: 'apres.png', mimeType: 'image/png', buffer: make(1200, 800, 20) },
  ]);
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  await page.locator('[data-scene="avant-apres"]').click();
  await page.waitForTimeout(200);
  // left half shows the other image (reddish), right half the selected one (bluish)
  const [left, right] = await page.getByTestId('stage-canvas').evaluate((c: HTMLCanvasElement) => {
    const x = c.getContext('2d')!;
    const px = (fx: number) => Array.from(x.getImageData(Math.round(c.width * fx), Math.round(c.height * 0.5), 1, 1).data);
    return [px(0.3), px(0.7)];
  });
  expect(left[0]).toBeGreaterThan(left[2]);
  expect(right[2]).toBeGreaterThan(right[0]);
});
