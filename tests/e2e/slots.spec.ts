import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

/** Image slots: drop on one screenshot, click one to choose another, one capture per slide. */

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

/** Centre of the badge of slot `index` (0-based), in page coordinates. */
async function slotCentre(page: Page, index: number) {
  const b = (await page.locator(`[data-slot-badge="${index}"]`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 + 24 };
}

/** Colour of the stage canvas under a page point. */
async function colourAt(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByTestId('stage-canvas').evaluate(
    (c: HTMLCanvasElement, [x, y]) => {
      const r = c.getBoundingClientRect();
      const px = Math.round(((x - r.left) / r.width) * c.width);
      const py = Math.round(((y - r.top) / r.height) * c.height);
      return Array.from(c.getContext('2d')!.getImageData(px, py, 1, 1).data);
    },
    [x, y],
  );
}

async function dropOn(page: Page, x: number, y: number, name: string, rgb: [number, number, number]) {
  const b64 = solid(900, 600, rgb).toString('base64');
  await page.evaluate(
    async ({ b64, x, y, name }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin], name, { type: 'image/png' }));
      const el = document.elementFromPoint(x, y)!;
      for (const type of ['dragenter', 'dragover']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 60));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    },
    { b64, x, y, name },
  );
}

const reddish = (c: number[]) => c[0] > 150 && c[0] > c[2] + 60;

test('Avant / Après: numbered in reading order; a file dropped on Avant goes there only', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="avant-apres"]').click();
  await expect(page.getByTestId('stage-frame')).toHaveAttribute('data-slots', '2');
  // left (Avant) reads "Image 1", right (Après) "Image 2"
  const badges = page.locator('[data-slot-badge]');
  const boxes = await Promise.all([0, 1].map(async (i) => ({ text: await badges.nth(i).textContent(), x: (await badges.nth(i).boundingBox())!.x })));
  boxes.sort((a, b) => a.x - b.x);
  expect(boxes.map((b) => b.text)).toEqual(['Image 1', 'Image 2']);
  const s1 = await slotCentre(page, 0);
  const s2 = await slotCentre(page, 1);
  const before1 = await colourAt(page, s1.x, s1.y);
  expect(reddish(await colourAt(page, s2.x, s2.y))).toBe(false);

  await dropOn(page, s2.x, s2.y, 'rouge.png', [230, 40, 40]);
  await expect.poll(async () => reddish(await colourAt(page, s2.x, s2.y))).toBe(true);
  expect(await colourAt(page, s1.x, s1.y)).toEqual(before1);
  // the example stays image 1, the new file is listed as image 2
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  await expect(page.getByTestId('image-row').filter({ hasText: 'rouge.png' }).getByTestId('slot-badges')).toHaveText('1');
  await expect(page.getByTestId('image-row').filter({ hasText: 'Exemple' }).getByTestId('slot-badges')).toHaveText('2');
});

test('a click on a screenshot opens its menu; "Choisir un fichier" opens the file picker for that slot', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="avant-apres"]').click();
  const s2 = await slotCentre(page, 1);
  await page.mouse.click(s2.x, s2.y);
  const menu = page.getByTestId('slot-menu');
  await expect(menu).toBeVisible();
  // the left screenshot (Avant) is image 1 of 2
  await expect(menu).toContainText('Image 1 sur 2');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('slot-pick-file').click()]);
  await chooser.setFiles({ name: 'choisie.png', mimeType: 'image/png', buffer: solid(900, 600, [230, 40, 40]) });
  await expect.poll(async () => reddish(await colourAt(page, s2.x, s2.y))).toBe(true);
  await expect(menu).toHaveCount(0);

  // choosing from "Mes images" puts the example back; Escape closes the menu
  await page.mouse.click(s2.x, s2.y);
  await page.locator('[data-slot-choice="exemple"]').click();
  await expect.poll(async () => reddish(await colourAt(page, s2.x, s2.y))).toBe(false);
  await page.mouse.click(s2.x, s2.y);
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('single image: a click on the capture offers to replace it; a drag does not', async ({ page }) => {
  await fresh(page);
  const f = (await page.getByTestId('stage-frame').boundingBox())!;
  const cx = f.x + f.width / 2;
  const cy = f.y + f.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 40, cy, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await expect(page.getByTestId('slot-menu')).toHaveCount(0);
  await page.mouse.click(cx + 40, cy);
  await expect(page.getByTestId('slot-menu')).toContainText('Capture');
  // a double-click resets instead of opening the menu
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(cx, cy);
  await page.waitForTimeout(400);
  await expect(page.getByTestId('slot-menu')).toHaveCount(0);
});

test('split ×2, one capture per image: two different images, one per slide', async ({ page }) => {
  await fresh(page);
  // first images first: the first capture of a session proposes formats
  await page.getByTestId('file-input').setInputFiles([
    { name: 'bleue.png', mimeType: 'image/png', buffer: solid(1200, 800, [40, 60, 230]) },
    { name: 'rouge.png', mimeType: 'image/png', buffer: solid(1200, 800, [230, 40, 40]) },
  ]);
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  await page.locator('[data-network-filter="x"]').click();
  await page.locator('[data-format="x-split-2"]').click();
  // one card per slide exists for the single-card scenes
  await page.locator('[data-scene="inclinee"]').click();
  await page.getByTestId('per-slide').click();
  await expect(page.getByTestId('stage-frame')).toHaveAttribute('data-slots', '2');
  // the last added image is selected: it is image 1, the other one image 2
  const s1 = await slotCentre(page, 0);
  const s2 = await slotCentre(page, 1);
  const c1 = await colourAt(page, s1.x, s1.y);
  const c2 = await colourAt(page, s2.x, s2.y);
  expect(reddish(c1)).toBe(true);
  expect(c2[2]).toBeGreaterThan(c2[0] + 60);
  // and the tiles really are left and right
  const fb = (await page.getByTestId('stage-frame').boundingBox())!;
  expect(s1.x).toBeLessThan(fb.x + fb.width / 2);
  expect(s2.x).toBeGreaterThan(fb.x + fb.width / 2);
});
