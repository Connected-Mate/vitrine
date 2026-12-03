import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { unzipSync } from 'fflate';
import fs from 'node:fs';

/**
 * A split post copied one image at a time must line up: every copy comes from one
 * frozen render, even while the background is animated. And the copy steps show it.
 */

async function clipboardPng(page: Page): Promise<PNG> {
  const b64 = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const blob = await items[0].getType('image/png');
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return PNG.sync.read(Buffer.from(b64, 'base64'));
}

/** Mean absolute difference, per channel, between column x1 of a and column x2 of b. */
function columnDiff(a: PNG, x1: number, b: PNG, x2: number): number {
  let sum = 0;
  for (let y = 0; y < a.height; y++) {
    const i = (y * a.width + x1) * 4;
    const j = (y * b.width + x2) * 4;
    for (let c = 0; c < 3; c++) sum += Math.abs(a.data[i + c] - b.data[j + c]);
  }
  return sum / (a.height * 3);
}

test('split ×2 with the background playing: image 1 and image 2 line up and equal the export; steps show progress', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  // an animated background, playing
  await page.locator('[data-scene="arc"]').click();
  await expect(page.getByTestId('mode-play')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-network-filter="x"]').click();
  await page.locator('[data-format="x-split-2"]').click();
  await expect(page.getByTestId('copy-steps')).toBeVisible();
  await expect(page.getByTestId('copy-step-1')).toHaveAttribute('data-state', 'next');
  await expect(page.getByTestId('copy-step-1')).toContainText('Copier l’image 1');

  await page.getByTestId('copy-step-1').click();
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image 1 sur 2 copiée' })).toBeVisible();
  const c1 = await clipboardPng(page);
  await expect(page.getByTestId('copy-step-1')).toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('copy-step-1')).toContainText('Copiée');
  await expect(page.getByTestId('copy-step-2')).toHaveAttribute('data-state', 'next');
  await expect(page.getByTestId('slide-copy-1')).toHaveAttribute('data-copied', 'true');
  await expect(page.getByTestId('copy-steps-live')).toContainText('Prochaine : image 2');

  // the background keeps moving meanwhile
  await page.waitForTimeout(1500);
  await page.getByTestId('copy-step-2').click();
  await expect(page.getByTestId('copy-steps-all')).toContainText('Toutes les images sont copiées');
  const c2 = await clipboardPng(page);
  expect([c1.width, c1.height]).toEqual([1260, 1071]);
  expect([c2.width, c2.height]).toEqual([1260, 1071]);

  // continuity across the seam: no bigger jump than inside one image
  const seam = columnDiff(c1, c1.width - 1, c2, 0);
  const inside = Math.max(columnDiff(c1, c1.width - 2, c1, c1.width - 1), columnDiff(c2, 0, c2, 1));
  expect(seam).toBeLessThan(inside * 3 + 6);

  // both are exactly the slices of one export
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  const files = unzipSync(new Uint8Array(fs.readFileSync((await dl.path())!)));
  const e1 = PNG.sync.read(Buffer.from(files['x-split-2_1.png']));
  const e2 = PNG.sync.read(Buffer.from(files['x-split-2_2.png']));
  expect(Buffer.compare(c1.data, e1.data)).toBe(0);
  expect(Buffer.compare(c2.data, e2.data)).toBe(0);

  // any change of the visual starts the steps over
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('+');
  await expect(page.getByTestId('copy-step-1')).toHaveAttribute('data-state', 'next');
  await expect(page.getByTestId('copy-step-2')).toHaveAttribute('data-state', 'todo');
  await expect(page.getByTestId('slide-copy-1')).not.toHaveAttribute('data-copied', 'true');
});
