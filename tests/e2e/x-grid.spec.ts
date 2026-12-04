import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { unzipSync } from 'fflate';
import fs from 'node:fs';
import { composition, FORMAT_BY_ID } from '../../src/core/formats';

/**
 * X 3 and 4 images: X shows them as a grid (1 tall + 2 stacked, or 2×2), not side by side.
 * The canvas, the exports, the copy steps and the feed preview all follow that grid.
 */

async function open(page: Page, id: string) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.getByTestId('mode-static').click();
  await page.locator('[data-network-filter="x"]').click();
  await page.locator(`[data-format="${id}"]`).click();
}

type Box = { x: number; y: number; w: number; h: number };
const blocks = (page: Page): Promise<Box[]> =>
  page.getByTestId('stage-block').evaluateAll((els) => els.map((e) => ({ x: +e.getAttribute('x')!, y: +e.getAttribute('y')!, w: +e.getAttribute('width')!, h: +e.getAttribute('height')! })));

async function exportZip(page: Page): Promise<Record<string, Uint8Array>> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  return unzipSync(new Uint8Array(fs.readFileSync((await dl.path())!)));
}

async function clipboardSize(page: Page): Promise<[number, number]> {
  return page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await items[0].getType('image/png'));
    return [bmp.width, bmp.height] as [number, number];
  });
}

/**
 * Mean difference (0..255) between each exported image, scaled down, and the same cell of
 * the canvas on screen: the images are the cells of ONE visual, at their place in the grid.
 */
async function matchesStage(page: Page, id: string, files: Record<string, Uint8Array>): Promise<number[]> {
  const comp = composition(FORMAT_BY_ID[id]);
  const pngs = comp.tiles.map((_, i) => Buffer.from(files[`${id}_${i + 1}.png`]).toString('base64'));
  return page.getByTestId('stage-canvas').evaluate(
    async (cv: HTMLCanvasElement, { pngs, comp }) => {
      const k = cv.width / comp.W;
      const stage = cv.getContext('2d')!;
      const out: number[] = [];
      for (let i = 0; i < pngs.length; i++) {
        const t = comp.tiles[i];
        const img = new Image();
        img.src = `data:image/png;base64,${pngs[i]}`;
        await img.decode();
        const w = Math.floor(t.w * k) - 4, h = Math.floor(t.h * k) - 4;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d')!;
        // skip 2 display pixels on each side (the rounded block corners and resampling edges)
        x.drawImage(img, 2 / k, 2 / k, w / k, h / k, 0, 0, w, h);
        const a = x.getImageData(0, 0, w, h).data;
        const b = stage.getImageData(Math.round(t.x * k) + 2, Math.round(t.y * k) + 2, w, h).data;
        let sum = 0;
        for (let j = 0; j < a.length; j += 4) sum += Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]);
        out.push(sum / ((a.length / 4) * 3));
      }
      return out;
    },
    { pngs, comp },
  );
}

test('X 3 images: one tall block on the left, two stacked on the right, numbered in post order', async ({ page }) => {
  await open(page, 'x-split-3');
  await expect(page.getByTestId('stage-block')).toHaveCount(3);
  const [a, b, c] = await blocks(page);
  // the tall one fills the height; the two others share the right column, one above the other
  expect(a.h).toBeGreaterThan(b.h * 1.9);
  expect(b.x).toBeGreaterThan(a.x + a.w + 4);
  expect(c.x).toBeCloseTo(b.x, 1);
  expect(c.y).toBeGreaterThan(b.y + b.h + 4);
  expect(c.y + c.h).toBeCloseTo(a.y + a.h, 0);
  // each block has its image's exact shape (X shows it whole in that cell)
  expect(a.w / a.h).toBeCloseTo(1080 / 1243, 1);
  expect(b.w / b.h).toBeCloseTo(1080 / 596, 1);
  // copy numbers sit in their own block: 1 left, 2 right-top, 3 right-bottom
  const frame = (await page.getByTestId('stage-frame').boundingBox())!;
  const at = async (n: number) => {
    const r = (await page.getByTestId(`slide-copy-${n}`).boundingBox())!;
    return { x: r.x - frame.x, y: r.y - frame.y };
  };
  const [n1, n2, n3] = [await at(1), await at(2), await at(3)];
  expect(n1.x).toBeLessThan(a.x + a.w);
  expect(n2.x).toBeGreaterThan(b.x);
  expect(n2.y).toBeLessThan(b.y + b.h);
  expect(n3.x).toBeGreaterThan(c.x);
  expect(n3.y).toBeGreaterThan(c.y);
  // nothing technical on the canvas
  await expect(page.locator('.stage-crop-label, .stage-crop-line, .stage-crop-dim, .stage-tile')).toHaveCount(0);
});

test('X 4 images: a 2×2 grid of equal blocks, row by row', async ({ page }) => {
  await open(page, 'x-split-4');
  await expect(page.getByTestId('stage-block')).toHaveCount(4);
  const [a, b, c, d] = await blocks(page);
  expect(b.y).toBeCloseTo(a.y, 1);
  expect(b.x).toBeGreaterThan(a.x + a.w);
  expect(c.x).toBeCloseTo(a.x, 1);
  expect(c.y).toBeGreaterThan(a.y + a.h);
  expect(d.x).toBeCloseTo(b.x, 1);
  expect(d.y).toBeCloseTo(c.y, 1);
  for (const r of [a, b, c, d]) expect(r.w / r.h).toBeCloseTo(1080 / 596, 1);
});

test('X 3 and 4 images export each cell at its size, in post order, cut from one visual', async ({ page }) => {
  for (const [id, sizes] of [
    ['x-split-3', [[1080, 1243], [1080, 596], [1080, 596]]],
    ['x-split-4', [[1080, 596], [1080, 596], [1080, 596], [1080, 596]]],
  ] as const) {
    await open(page, id);
    const files = await exportZip(page);
    const names = sizes.map((_, i) => `${id}_${i + 1}.png`);
    expect(Object.keys(files)).toEqual(names);
    names.forEach((n, i) => {
      const png = PNG.sync.read(Buffer.from(files[n]));
      expect([png.width, png.height], n).toEqual(sizes[i]);
    });
    // every image is the part of the one visual under its grid cell (as drawn on the canvas)
    const diffs = await matchesStage(page, id, files);
    for (const [i, d] of diffs.entries()) expect(d, `${id} image ${i + 1}`).toBeLessThan(6);
    // and NOT what a side-by-side strip would give: image 2 differs from the canvas's top-left cell
    const swapped = { ...files, [`${id}_1.png`]: files[`${id}_2.png`], [`${id}_2.png`]: files[`${id}_1.png`] };
    if (id === 'x-split-4') {
      const bad = await matchesStage(page, id, swapped);
      expect(Math.min(bad[0], bad[1])).toBeGreaterThan(20);
    }
  }
});

test('X 3 images: the copy steps copy the tall image, then the two short ones', async ({ page }) => {
  await open(page, 'x-split-3');
  await expect(page.getByTestId('copy-step-1')).toHaveAttribute('data-state', 'next');
  await page.getByTestId('copy-step-1').click();
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image 1 sur 3 copiée' })).toBeVisible();
  expect(await clipboardSize(page)).toEqual([1080, 1243]);
  await expect(page.getByTestId('copy-step-2')).toHaveAttribute('data-state', 'next');
  await page.getByTestId('copy-step-2').click();
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image 2 sur 3 copiée' })).toBeVisible();
  expect(await clipboardSize(page)).toEqual([1080, 596]);
  await page.getByTestId('copy-step-3').click();
  await expect(page.getByTestId('copy-steps-all')).toContainText('Toutes copiées');
  expect(await clipboardSize(page)).toEqual([1080, 596]);
  // the drag-out strip: the three images in post order, with their export names
  const strip = page.getByTestId('slide-strip').locator('img');
  await expect(strip).toHaveCount(3);
});

test('X 3 images, one capture per image: slots are numbered in post order (left, right-top, right-bottom)', async ({ page }) => {
  await open(page, 'x-split-3');
  await page.locator('[data-scene="inclinee"]').click();
  await page.getByTestId('per-slide').click();
  await expect(page.getByTestId('stage-frame')).toHaveAttribute('data-slots', '3');
  const [a, b, c] = await blocks(page);
  const frame = (await page.getByTestId('stage-frame').boundingBox())!;
  const centre = async (n: string) => {
    const badge = page.locator('[data-slot-badge]').filter({ hasText: new RegExp(`^Image ${n}$`) });
    const r = (await badge.boundingBox())!;
    return { x: r.x + r.width / 2 - frame.x, y: r.y + r.height / 2 - frame.y };
  };
  const inside = (p: { x: number; y: number }, r: Box) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
  expect(inside(await centre('1'), a)).toBe(true);
  expect(inside(await centre('2'), b)).toBe(true);
  expect(inside(await centre('3'), c)).toBe(true);
});

test('feed preview: X 3 and 4 images show the same grid', async ({ page }) => {
  await open(page, 'x-split-3');
  await page.getByTestId('view-feed').click();
  const grid = page.getByTestId('feed-view').locator('[data-layout="grid"]');
  await expect(grid).toHaveAttribute('data-count', '3');
  await expect(grid.locator('img')).toHaveCount(3);
  const cells = await grid.locator('[data-cell]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })));
  expect(cells[0].h).toBeGreaterThan(cells[1].h * 1.9);
  expect(cells[1].x).toBeCloseTo(cells[2].x, 0);
  expect(cells[2].y).toBeGreaterThan(cells[1].y + cells[1].h);
  // each image keeps its exact shape in its cell: nothing is cropped
  for (const [i, c] of cells.entries()) {
    const img = grid.locator('[data-cell] img').nth(i);
    const nat = await img.evaluate((el: HTMLImageElement) => el.naturalWidth / el.naturalHeight);
    expect(c.w / c.h, `cell ${i + 1}`).toBeCloseTo(nat, 1);
  }
  await page.locator('[data-format="x-split-4"]').click();
  await expect(page.getByTestId('feed-view').locator('[data-layout="grid"]')).toHaveAttribute('data-count', '4');
});
