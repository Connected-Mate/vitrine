import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import fs from 'node:fs';

/** Scenes from the best-performing posts (Fond d'écran, Épuré, Paysage…) and background families. */

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.getByTestId('mode-static').click();
}

function solid(w: number, h: number, rgb: [number, number, number]): Buffer {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = rgb[0];
    png.data[i * 4 + 1] = rgb[1];
    png.data[i * 4 + 2] = rgb[2];
    png.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

/** Colour of the stage canvas at a fraction of its size. */
const colourAt = (page: Page, fx: number, fy: number) =>
  page.getByTestId('stage-canvas').evaluate(
    (c: HTMLCanvasElement, [fx, fy]) => Array.from(c.getContext('2d')!.getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data),
    [fx, fy],
  );

const varied = (page: Page) =>
  page.getByTestId('stage-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
    return seen.size;
  });

const RECIPES = ['fond-ecran', 'epure', 'paysage', 'serie', 'affiche', 'detail', 'avant-apres', 'spectaculaire', 'trame'];

test('a new session opens on "Fond d’écran", first of the tiles, with no text', async ({ page }) => {
  await fresh(page);
  await expect(page.locator('[data-scene="fond-ecran"]')).toHaveAttribute('aria-pressed', 'true');
  const order = await page.locator('[data-scene]').evaluateAll((els) => els.map((e) => e.getAttribute('data-scene')));
  expect(order.slice(0, 3)).toEqual(['fond-ecran', 'epure', 'paysage']);
  expect(order).toContain('inclinee');
  await expect(page.getByTestId('text-on')).not.toBeChecked();
});

test('each recipe scene draws a picture and exports at the right size (X 16:9 and X square)', async ({ page }) => {
  await fresh(page);
  for (const [format, size] of [['x-single', [1600, 900]], ['x-square', [1080, 1080]]] as const) {
    const f = page.locator(`[data-format="${format}"]`);
    if (!(await f.isVisible())) await page.locator('[data-network-filter="x"]').click();
    await f.click();
    for (const id of RECIPES) {
      await page.locator(`[data-scene="${id}"]`).click();
      await expect(page.locator(`[data-scene="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(150);
      expect(await varied(page), `${id} ${format}`).toBeGreaterThan(20);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
      const png = PNG.sync.read(fs.readFileSync((await dl.path())!));
      expect([png.width, png.height], `${id} ${format}`).toEqual(size);
    }
  }
});

test('Paysage: an image dropped on the background becomes the background', async ({ page }) => {
  await fresh(page);
  const f = page.locator('[data-format="x-square"]');
  if (!(await f.isVisible())) await page.locator('[data-network-filter="x"]').click();
  await f.click();
  await page.locator('[data-scene="paysage"]').click();
  await page.waitForTimeout(300);
  // the top shows the background picture, above the window (a first image may switch the format: stay near the top)
  const before = await colourAt(page, 0.5, 0.02);
  const box = (await page.getByTestId('stage-canvas').boundingBox())!;
  const x = box.x + box.width * 0.5, y = box.y + box.height * 0.02;
  const b64 = solid(800, 600, [230, 30, 40]).toString('base64');
  await page.evaluate(
    async ({ b64, x, y }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin], 'mon-fond.png', { type: 'image/png' }));
      const el = document.elementFromPoint(x, y)!;
      for (const type of ['dragenter', 'dragover']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 60));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    },
    { b64, x, y },
  );
  // the dropped red fills the background
  await expect.poll(async () => { const [r, g] = await colourAt(page, 0.5, 0.02); return r > 200 && g < 80; }, { timeout: 8000 }).toBe(true);
  expect(await colourAt(page, 0.5, 0.02)).not.toEqual(before);
  await expect(page.getByTestId('bg-current')).toContainText('Ton image');
  // the window still shows the screenshot (not the dropped image)
  const mid = await colourAt(page, 0.5, 0.75);
  expect(mid[0] > 200 && mid[1] < 80).toBe(false);
});

test('backgrounds: any family on any scene; a chosen background stays when the scene changes', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="avant-apres"]').click();
  await page.waitForTimeout(200);
  const before = await colourAt(page, 0.04, 0.5);
  await page.locator('[data-bg-family="trame"]').click();
  await page.locator('[data-bg-variant="halftone:Blanc sur noir"]').click();
  await page.waitForTimeout(200);
  const after = await colourAt(page, 0.04, 0.5);
  expect(after).not.toEqual(before);
  // Duo is still the scene: two screens, the "Avant" side shows the grey copy
  await expect(page.locator('[data-scene="avant-apres"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('stage-frame')).toHaveAttribute('data-slots', /^[2-9]/);
  await page.getByTestId('bg-back').click();
  await expect(page.getByTestId('bg-current')).toContainText('Trame · Blanc sur noir');
  await page.locator('[data-scene="epure"]').click();
  await expect(page.getByTestId('bg-current')).toContainText('Trame · Blanc sur noir');
  // undo brings back the previous background choice too
  await page.getByTestId('undo').click();
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('bg-current')).not.toContainText('Blanc sur noir');
});

test('a fresh session: changing scene brings that scene’s recommended background', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('bg-current')).toContainText('Fonds d’écran');
  await page.locator('[data-scene="paysage"]').click();
  await expect(page.getByTestId('bg-current')).toContainText('Photos et peintures');
  await page.locator('[data-scene="epure"]').click();
  await expect(page.getByTestId('bg-current')).toContainText('Unis');
});
