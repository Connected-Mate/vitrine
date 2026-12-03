import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import fs from 'node:fs';

/** Direct manipulation on the canvas, clipboard, export 2×, transparent background. */

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  // a still frame: easier to compare, and the stage settles at once
  await page.getByTestId('mode-static').click();
  // these tests were written on the tilted scene (no longer the default)
  await page.locator('[data-scene="inclinee"]').click();
}

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const num = async (page: Page, name: string) => Number(await slider(page, name).inputValue());

async function centre(page: Page) {
  const b = (await page.getByTestId('stage-frame').boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
}

test('drag moves the capture with the default pointer; near the centre it snaps', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('mode-move')).toHaveCount(0);
  const c = await centre(page);
  const x0 = await num(page, 'Position horizontale');
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 90, c.y + 40, { steps: 8 });
  // the guide shows only while snapped; here we are far from the centre
  await page.mouse.up();
  expect(await num(page, 'Position horizontale')).toBeGreaterThan(x0 + 5);
  expect(await num(page, 'Position verticale')).toBeGreaterThan(-14 + 2);

  // drag so that posX lands within the snap distance of 0
  await page.getByRole('button', { name: 'Équilibrer les marges' }).click();
  const box = page.getByRole('textbox', { name: 'Position horizontale : valeur' });
  await box.fill('3');
  await box.press('Enter');
  const before = await num(page, 'Position horizontale');
  const w = c.b.width;
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  // 3% of the visual ≈ 0.03 * w pixels to the left, plus a hair
  await page.mouse.move(c.x - 0.03 * w + 2, c.y, { steps: 6 });
  // an SVG line has an empty box, so count it rather than ask if it is visible
  await expect(page.locator('.stage-guide')).not.toHaveCount(0);
  await page.mouse.up();
  expect(before).toBe(3);
  expect(await num(page, 'Position horizontale')).toBe(0);
  await expect(page.locator('.stage-guide')).toHaveCount(0);
});

test('wheel zooms, Shift+drag tilts, the corner handle scales, double-click resets', async ({ page }) => {
  await fresh(page);
  const c = await centre(page);
  const z0 = await num(page, 'Zoom');
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -300);
  await expect.poll(() => num(page, 'Zoom')).toBeGreaterThan(z0);
  const z1 = await num(page, 'Zoom');
  await page.mouse.wheel(0, 400);
  await expect.poll(() => num(page, 'Zoom')).toBeLessThan(z1);
  // the page itself did not scroll
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  const ry0 = await num(page, 'Axe Y');
  await page.keyboard.down('Shift');
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect(await num(page, 'Axe Y')).toBeGreaterThan(ry0 + 10);
  // tilting did not move the capture
  expect(await num(page, 'Position horizontale')).toBe(-16);

  // corner handle: drag away from the centre to enlarge
  await page.getByTestId('balance').click();
  await page.mouse.move(c.x, c.y);
  const h = page.getByTestId('handle-scale');
  await expect(h).toBeVisible();
  const hb = (await h.boundingBox())!;
  const z2 = await num(page, 'Zoom');
  const hx = hb.x + hb.width / 2;
  const hy = hb.y + hb.height / 2;
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx + (hx - c.x) * 0.3, hy + (hy - c.y) * 0.3, { steps: 6 });
  await page.mouse.up();
  expect(await num(page, 'Zoom')).toBeGreaterThan(z2 + 5);

  // double-click: back to the scene's own placement (Inclinée)
  await page.mouse.dblclick(c.x, c.y);
  await expect.poll(() => num(page, 'Zoom')).toBe(150);
  expect(await num(page, 'Axe Y')).toBe(20);
  expect(await num(page, 'Position horizontale')).toBe(-16);
});

test('keyboard on the canvas: arrows move, + zooms, 0 resets', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  expect(await num(page, 'Position horizontale')).toBe(-10);
  await page.keyboard.press('+');
  expect(await num(page, 'Zoom')).toBeGreaterThan(150);
  await page.keyboard.press('0');
  expect(await num(page, 'Zoom')).toBe(150);
});

test('auto-balance keeps the tilted capture inside the visual with even margins', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('balance').click();
  const z = await num(page, 'Zoom');
  expect(z).toBeLessThan(150);
  expect(z).toBeGreaterThanOrEqual(40);
  // the outline of the capture sits inside the visual
  const pts = await page.locator('.stage-outline').getAttribute('points');
  const frame = (await page.getByTestId('stage-frame').boundingBox())!;
  const xy = pts!.split(' ').map((p) => p.split(',').map(Number));
  for (const [x, y] of xy) {
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeLessThan(frame.width);
    expect(y).toBeLessThan(frame.height);
  }
  const xs = xy.map((p) => p[0]);
  const left = Math.min(...xs);
  const right = frame.width - Math.max(...xs);
  expect(Math.abs(left - right)).toBeLessThan(frame.width * 0.03);
});

async function putImageInClipboard(page: Page, w: number, h: number) {
  await page.evaluate(
    async ([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#3a7bd5';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      ctx.fillRect(40, 40, w / 2, h / 3);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    },
    [w, h],
  );
}

test('"Coller" reads the clipboard image; refusal is explained in French', async ({ page }) => {
  await fresh(page);
  await putImageInClipboard(page, 1000, 640);
  await page.getByTestId('paste-image').click();
  await expect(page.locator('.center-foot')).toContainText('Capture 01 · 1000×640');

  // the browser says no
  await page.evaluate(() => {
    navigator.clipboard.read = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.getByTestId('paste-image').click();
  await expect(page.getByTestId('toast-error')).toContainText('refusé l’accès au presse-papier');
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
});

test('an image waiting in the clipboard is offered once when the page gets focus', async ({ page }) => {
  await fresh(page);
  // an image left in the clipboard by an earlier test may be offered on load: put it aside
  await page.waitForTimeout(700);
  for (const close of await page.getByRole('button', { name: 'Ignorer' }).all()) await close.click();
  await putImageInClipboard(page, 1200, 700);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const t = page.getByTestId('toast-info').filter({ hasText: 'presse-papier' });
  await expect(t).toBeVisible();
  await t.getByTestId('toast-action').click();
  await expect(page.locator('.center-foot')).toContainText('1200×700');
  // same image, focus again: not offered a second time
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(600);
  await expect(page.getByTestId('toast-info').filter({ hasText: 'presse-papier' })).toHaveCount(0);
});

test('⌘C copies the current visual as a PNG, and is not offered back', async ({ page }) => {
  await fresh(page);
  // an image left in the clipboard by an earlier test may be offered on load: put it aside
  await page.waitForTimeout(700);
  for (const close of await page.getByRole('button', { name: 'Ignorer' }).all()) await close.click();
  await page.getByTestId('stage-frame').click();
  await page.keyboard.press('Meta+C');
  await expect(page.getByTestId('toast-ok')).toContainText('Image copiée');
  const size = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const blob = await items[0].getType('image/png');
    const bmp = await createImageBitmap(blob);
    return [bmp.width, bmp.height];
  });
  expect(size).toEqual([1600, 900]);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(600);
  await expect(page.getByTestId('toast-info').filter({ hasText: 'presse-papier' })).toHaveCount(0);
});

test('a file dragged anywhere on the window shows the drop veil over the whole window', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'a.png', { type: 'image/png' }));
    document.querySelector('.panel-right')!.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  const veil = page.locator('.drop-veil');
  await expect(veil).toBeVisible();
  const b = (await veil.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(b.width).toBeGreaterThan(vp.width - 40);
  expect(b.height).toBeGreaterThan(vp.height - 40);
});

test('export 2× doubles the pixels; transparent background keeps alpha in PNG', async ({ page }) => {
  await fresh(page);
  await page.getByRole('radio', { name: '2× net' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  expect(dl.suggestedFilename()).toBe('x-single@2x.png');
  const png = PNG.sync.read(fs.readFileSync((await dl.path())!));
  expect([png.width, png.height]).toEqual([3200, 1800]);

  await page.getByRole('radio', { name: '1×' }).click();
  // the capture well inside the visual, so the corners show the background (or its absence)
  await page.getByTestId('balance').click();
  await page.getByTestId('transparent-bg').click();
  await expect(page.getByTestId('stage-frame')).toHaveClass(/is-transparent/);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  const t = PNG.sync.read(fs.readFileSync((await dl2.path())!));
  expect([t.width, t.height]).toEqual([1600, 900]);
  // a corner far from the capture is fully transparent; the middle is not
  expect(t.data[3]).toBe(0);
  const mid = ((t.height >> 1) * t.width + (t.width >> 1)) * 4;
  expect(t.data[mid + 3]).toBeGreaterThan(200);
});
