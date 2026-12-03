import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

/**
 * Rotate / tilt handles on the capture, the first-time hint, and adding images
 * without ever losing one (paste, pick, drop; drop on a slot replaces that slot only).
 */

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.getByTestId('mode-static').click();
}

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const num = async (page: Page, name: string) => Number(await slider(page, name).inputValue());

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
const BLUE: [number, number, number] = [40, 60, 230];
const RED: [number, number, number] = [230, 40, 40];
const GREEN: [number, number, number] = [30, 200, 60];

/** Paste a PNG with ⌘V (a real paste event carrying a file). */
async function paste(page: Page, name: string, rgb: [number, number, number]) {
  const b64 = solid(1000, 640, rgb).toString('base64');
  await page.evaluate(
    ({ b64, name }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin], name, { type: 'image/png' }));
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
    },
    { b64, name },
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

async function slotCentre(page: Page, index: number) {
  const b = (await page.locator(`[data-slot-badge="${index}"]`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 + 24 };
}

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
const reddish = (c: number[]) => c[0] > 150 && c[0] > c[2] + 60;
const bluish = (c: number[]) => c[2] > 150 && c[2] > c[0] + 60;
const greenish = (c: number[]) => c[1] > 150 && c[1] > c[0] + 60;

async function hoverCapture(page: Page) {
  const f = (await page.getByTestId('stage-frame').boundingBox())!;
  await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
  return f;
}

async function centreOf(page: Page, testId: string) {
  const b = (await page.getByTestId(testId).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test('rotate handle turns the capture (Axe Z), Shift snaps to 15°, ⌘Z restores in one step', async ({ page }) => {
  await fresh(page);
  await hoverCapture(page);
  const h = page.getByTestId('handle-rotate');
  await expect(h).toBeVisible();
  await expect(h).toHaveAttribute('data-tip', /Tourner/);
  const z0 = await num(page, 'Axe Z');
  const f = (await page.getByTestId('stage-frame').boundingBox())!;
  const c = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
  const p = await centreOf(page, 'handle-rotate');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  // turn clockwise around the centre: move the pointer down along the circle
  const r = Math.hypot(p.x - c.x, p.y - c.y);
  const a0 = Math.atan2(p.y - c.y, p.x - c.x);
  for (let i = 1; i <= 8; i++) {
    const a = a0 + (i / 8) * 0.35;
    await page.mouse.move(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
  }
  await expect(page.getByTestId('stage-readout')).toContainText('Axe Z');
  await page.mouse.up();
  const z1 = await num(page, 'Axe Z');
  expect(z1).toBeGreaterThan(z0 + 10);
  await expect(page.getByTestId('stage-readout')).toHaveCount(0);

  // Shift: steps of 15°
  await hoverCapture(page);
  const p2 = await centreOf(page, 'handle-rotate');
  await page.keyboard.down('Shift');
  await page.mouse.move(p2.x, p2.y);
  await page.mouse.down();
  await page.mouse.move(p2.x - 12, p2.y + 30, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect((await num(page, 'Axe Z')) % 15).toBe(0);

  // two gestures, two undo steps: back to where it started
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('Meta+z');
  await expect.poll(() => num(page, 'Axe Z')).toBe(z1);
  await page.keyboard.press('Meta+z');
  await expect.poll(() => num(page, 'Axe Z')).toBe(z0);
});

test('edge handles tilt in perspective: right edge = Axe Y, top edge = Axe X; ⌘Z restores', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('balance').click();
  await hoverCapture(page);
  const right = page.getByTestId('handle-edge-right');
  await expect(right).toBeVisible();
  await expect(right).toHaveAttribute('data-tip', /Incliner/);
  expect(await right.evaluate((el) => getComputedStyle(el).cursor)).toBe('ew-resize');
  const y0 = await num(page, 'Axe Y');
  const x0 = await num(page, 'Axe X');
  const p = await centreOf(page, 'handle-edge-right');
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  // pulled outwards: that edge comes closer
  await page.mouse.move(p.x + 60, p.y, { steps: 6 });
  await page.mouse.up();
  const y1 = await num(page, 'Axe Y');
  expect(y1).toBeLessThan(y0 - 10);
  expect(await num(page, 'Axe X')).toBe(x0);

  await hoverCapture(page);
  const t = await centreOf(page, 'handle-edge-top');
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x, t.y - 50, { steps: 6 });
  await page.mouse.up();
  expect(await num(page, 'Axe X')).toBeLessThan(x0 - 10);

  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('Meta+z');
  await expect.poll(() => num(page, 'Axe X')).toBe(x0);
  await page.keyboard.press('Meta+z');
  await expect.poll(() => num(page, 'Axe Y')).toBe(y0);

  // Shift + drag anywhere still tilts
  const f = await hoverCapture(page);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(f.x + f.width / 2 + 60, f.y + f.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect(await num(page, 'Axe Y')).toBeGreaterThan(y0 + 10);
});

test('first-time hint: shown near the capture, gone after the first gesture, not shown again', async ({ page }) => {
  await fresh(page);
  const hint = page.getByTestId('stage-hint');
  await expect(hint).toContainText('pour tourner');
  await expect(hint).toContainText('bords pour incliner');
  // a plain click does not count, a real drag does
  const f = await hoverCapture(page);
  await page.mouse.down();
  await page.mouse.move(f.x + f.width / 2 + 50, f.y + f.height / 2 + 10, { steps: 5 });
  await page.mouse.up();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('stage-hint')).toHaveCount(0);
});

test('Images: "+ Ajouter" at the top, drop card and muted example until the first real image', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('add-image')).toHaveText(/Ajouter/);
  await expect(page.getByTestId('drop-card')).toContainText('Dépose ou colle tes captures ici');
  await expect(page.getByTestId('drop-card-pick')).toHaveText('Choisir…');
  await expect(page.getByTestId('image-row')).toHaveCount(1);
  await expect(page.getByTestId('image-row')).toHaveClass(/is-example/);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('drop-card-pick').click()]);
  await chooser.setFiles({ name: 'accueil.png', mimeType: 'image/png', buffer: solid(1200, 800, BLUE) });
  await expect(page.getByTestId('image-row')).toHaveCount(1);
  await expect(page.getByTestId('image-row')).toContainText('accueil.png');
  await expect(page.getByTestId('image-row')).not.toHaveClass(/is-example/);
  await expect(page.getByTestId('drop-card')).toHaveCount(0);
});

test('two pastes in a row: both kept, a toast says what happened, Duo shows both', async ({ page }) => {
  await fresh(page);
  await paste(page, 'bleue.png', BLUE);
  await expect(page.getByTestId('image-row')).toHaveCount(1);
  await expect(page.getByTestId('image-row')).toContainText('bleue.png');
  await paste(page, 'rouge.png', RED);
  const rows = page.getByTestId('image-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'bleue.png' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'rouge.png' })).toHaveCount(1);
  // single-image scene: the new one is shown, the toast says so and offers to undo
  const toast = page.getByTestId('toast-ok').filter({ hasText: 'remplace l’image 1' });
  await expect(toast).toBeVisible();
  await expect(page.locator('.center-foot')).toContainText('rouge.png');
  // and a hint offers the scenes that show several images
  await expect(page.getByTestId('multi-hint')).toContainText('2 images');
  await page.getByTestId('multi-hint-avant-apres').click();
  await expect(page.getByTestId('stage-frame')).toHaveAttribute('data-slots', '2');
  await expect(page.getByTestId('multi-hint')).toHaveCount(0);
  const s1 = await slotCentre(page, 0);
  const s2 = await slotCentre(page, 1);
  const cs = [await colourAt(page, s1.x, s1.y), await colourAt(page, s2.x, s2.y)];
  expect(cs.some(reddish)).toBe(true);
  expect(cs.some(bluish)).toBe(true);
});

test('on Duo, a paste fills the free slot; "Annuler" in the toast brings slot 1 back', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="avant-apres"]').click();
  await paste(page, 'bleue.png', BLUE);
  await expect(page.getByTestId('image-row')).toHaveCount(1);
  await paste(page, 'rouge.png', RED);
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image ajoutée dans l’image' })).toBeVisible();
  const s1 = await slotCentre(page, 0);
  const s2 = await slotCentre(page, 1);
  let cs = [await colourAt(page, s1.x, s1.y), await colourAt(page, s2.x, s2.y)];
  expect(cs.some(reddish) && cs.some(bluish)).toBe(true);

  // a third one: no free slot, it takes slot 1, the toast offers to undo
  await paste(page, 'verte.png', GREEN);
  await expect(page.getByTestId('image-row')).toHaveCount(3);
  const t = page.getByTestId('toast-ok').filter({ hasText: 'remplace l’image' });
  await expect(t).toBeVisible();
  await expect.poll(async () => greenish(await colourAt(page, s1.x, s1.y)) || greenish(await colourAt(page, s2.x, s2.y))).toBe(true);
  await t.getByTestId('toast-action').click();
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  cs = [await colourAt(page, s1.x, s1.y), await colourAt(page, s2.x, s2.y)];
  expect(cs.some(reddish) && cs.some(bluish)).toBe(true);
});

test('a file dropped on slot 2 replaces only slot 2; the old image stays in the list; ⌘Z undoes', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('file-input').setInputFiles([
    { name: 'bleue.png', mimeType: 'image/png', buffer: solid(1200, 800, BLUE) },
    { name: 'rouge.png', mimeType: 'image/png', buffer: solid(1200, 800, RED) },
  ]);
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  await page.locator('[data-scene="avant-apres"]').click();
  await expect(page.getByTestId('stage-frame')).toHaveAttribute('data-slots', '2');
  // the slot read as "Image 2"
  const badges = page.locator('[data-slot-badge]');
  const idx = (await badges.nth(0).textContent()) === 'Image 2' ? Number(await badges.nth(0).getAttribute('data-slot-badge')) : Number(await badges.nth(1).getAttribute('data-slot-badge'));
  const other = idx === 0 ? 1 : 0;
  const s2 = await slotCentre(page, idx);
  const s1 = await slotCentre(page, other);
  const before1 = await colourAt(page, s1.x, s1.y);
  const before2 = await colourAt(page, s2.x, s2.y);
  await dropOn(page, s2.x, s2.y, 'verte.png', GREEN);
  await expect.poll(async () => greenish(await colourAt(page, s2.x, s2.y))).toBe(true);
  expect(await colourAt(page, s1.x, s1.y)).toEqual(before1);
  await expect(page.getByTestId('image-row')).toHaveCount(3);
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image 2 remplacée' })).toBeVisible();
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('Meta+z');
  await expect(page.getByTestId('image-row')).toHaveCount(2);
  await expect.poll(async () => colourAt(page, s2.x, s2.y)).toEqual(before2);
});

test('"Remplacer" on a row swaps that image in place; "Supprimer" removes it', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('file-input').setInputFiles([
    { name: 'bleue.png', mimeType: 'image/png', buffer: solid(1200, 800, BLUE) },
    { name: 'rouge.png', mimeType: 'image/png', buffer: solid(1200, 800, RED) },
  ]);
  const rows = page.getByTestId('image-row');
  await expect(rows).toHaveCount(2);
  await rows.first().hover();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Remplacer bleue.png' }).click()]);
  await chooser.setFiles({ name: 'verte.png', mimeType: 'image/png', buffer: solid(1200, 800, GREEN) });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('verte.png');
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'remplacée par verte.png' })).toBeVisible();
  await rows.first().hover();
  await page.getByRole('button', { name: 'Supprimer verte.png' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('rouge.png');
});

test('toasts never cover the size line under the visual', async ({ page }) => {
  await fresh(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  expect(dl.suggestedFilename()).toBeTruthy();
  const t = (await page.getByTestId('toast-ok').first().boundingBox())!;
  // the first-time hint takes the size line's place: put it away to see the line
  await page.getByTestId('stage-hint-close').click();
  const foot = (await page.locator('.center-foot').boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(foot.y);
});

test.describe('iPhone width (390 × 844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the canvas hugs the visual (no big empty bands) and toasts stay off the size line', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('stage-hint-close').click();
    const canvas = (await page.locator('main.canvas').boundingBox())!;
    const frame = (await page.getByTestId('stage-frame').boundingBox())!;
    // toolbar above (74) and the size line below (52): nothing much more
    expect(canvas.height - frame.height).toBeLessThan(140);
    expect(frame.y - canvas.y).toBeLessThan(90);
    expect(canvas.y + canvas.height - (frame.y + frame.height)).toBeLessThan(64);
    await page.getByTestId('stage-frame').focus();
    await page.keyboard.press('Meta+Shift+E');
    const toast = page.getByTestId('toast-ok');
    await expect(toast).toContainText('exporté');
    const t = (await toast.boundingBox())!;
    const foot = (await page.locator('.center-foot').boundingBox())!;
    const overlap = !(t.y >= foot.y + foot.height || t.y + t.height <= foot.y || t.x >= foot.x + foot.width || t.x + t.width <= foot.x);
    expect(overlap).toBe(false);
    // "À propos" is still there and does not sit on the visual
    const about = (await page.getByTestId('about-link').boundingBox())!;
    expect(about.y).toBeGreaterThanOrEqual(frame.y + frame.height);
  });
});
