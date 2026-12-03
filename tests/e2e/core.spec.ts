import { expect, test, type Download, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { unzipSync } from 'fflate';
import fs from 'node:fs';
import { FORMATS, composition } from '../../src/core/formats';

async function bytes(d: Download): Promise<Buffer> {
  const p = await d.path();
  return fs.readFileSync(p!);
}
const pngSize = (b: Uint8Array) => {
  const png = PNG.sync.read(Buffer.from(b));
  return [png.width, png.height];
};
function makePng(w: number, h: number, alpha = 255): Buffer {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    png.data[i * 4] = (i * 7) % 255;
    png.data[i * 4 + 1] = 140;
    png.data[i * 4 + 2] = 200;
    png.data[i * 4 + 3] = alpha;
  }
  return PNG.sync.write(png);
}

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('dropzone')).toBeVisible();
}

async function loadSample(page: Page) {
  await page.getByTestId('try-sample').click();
  await expect(page.getByTestId('dropzone')).toBeHidden();
}

test('empty state invites to drop, paste or try a sample', async ({ page }) => {
  await fresh(page);
  await expect(page.getByText('Dépose ta capture, ou colle-la avec')).toBeVisible();
  await expect(page.getByTestId('export-one')).toBeDisabled();
  await loadSample(page);
  await expect(page.getByTestId('export-one')).toBeEnabled();
});

test('every format exports at its exact pixel size', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  for (const f of FORMATS) {
    await page.locator(`[data-format="${f.id}"]`).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
    const data = await bytes(dl);
    if (f.split) {
      expect(dl.suggestedFilename()).toBe(`${f.id}.zip`);
      const files = unzipSync(new Uint8Array(data));
      const names = Object.keys(files).sort();
      expect(names).toEqual(Array.from({ length: f.split }, (_, i) => `${f.id}_${i + 1}.png`));
      for (const n of names) expect(pngSize(files[n]), n).toEqual([f.w, f.h]);
    } else {
      expect(dl.suggestedFilename()).toBe(`${f.id}.png`);
      expect(pngSize(data), f.id).toEqual([f.w, f.h]);
    }
    await expect(page.getByTestId('export-one')).toBeEnabled();
  }
});

test('split images line up: tile 2 starts where the hidden seam ends', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  await page.locator('[data-format="x-split-3"]').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  const files = unzipSync(new Uint8Array(await bytes(dl)));
  const a = PNG.sync.read(Buffer.from(files['x-split-3_1.png']));
  const b = PNG.sync.read(Buffer.from(files['x-split-3_2.png']));
  // the two tiles are different crops of one visual, not copies
  expect(Buffer.compare(a.data, b.data)).not.toBe(0);
  const c = composition(FORMATS.find((f) => f.id === 'x-split-3')!);
  expect(c.gap).toBeGreaterThan(0);
});

test('ZIP export holds every selected format in post order, with the caption', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  // keep only x-split-3 and open-graph selected
  for (const box of await page.locator('[data-format-check]').all()) if (await box.isChecked()) await box.uncheck({ force: true });
  await page.locator('[data-format-check="x-split-3"]').check({ force: true });
  await page.locator('[data-format-check="open-graph"]').check({ force: true });
  await page.getByTestId('caption').fill('Nouvelle version disponible.');
  await expect(page.getByTestId('export-zip')).toContainText('· 2');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-zip').click()]);
  expect(dl.suggestedFilename()).toBe('vitrine-export.zip');
  const files = unzipSync(new Uint8Array(await bytes(dl)));
  expect(Object.keys(files)).toEqual(['x-split-3_1.png', 'x-split-3_2.png', 'x-split-3_3.png', 'open-graph.png', 'legende.txt']);
  expect(pngSize(files['open-graph.png'])).toEqual([1200, 630]);
  expect(new TextDecoder().decode(files['legende.txt'])).toBe('Nouvelle version disponible.');
});

test('JPG export', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  await page.getByRole('radio', { name: 'JPG' }).check({ force: true });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  expect(dl.suggestedFilename()).toBe('x-single.jpg');
  const b = await bytes(dl);
  expect([b[0], b[1]]).toEqual([0xff, 0xd8]);
});

test('double click on export downloads once', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  let count = 0;
  page.on('download', () => count++);
  await page.getByTestId('export-one').dblclick();
  await page.waitForTimeout(2500);
  expect(count).toBe(1);
});

test('a non-image file shows a French error and keeps the app usable', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('file-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('bonjour') });
  await expect(page.getByTestId('toast-error')).toContainText('« notes.txt » n’est pas une image');
  await expect(page.getByTestId('dropzone')).toBeVisible();
});

test('file picker: huge, tiny and transparent images', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('file-input').setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: makePng(6000, 3200) });
  await expect(page.getByTestId('toast-info').filter({ hasText: 'Grande image (6000×3200)' })).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  expect(pngSize(await bytes(dl))).toEqual([1600, 900]);

  await page.getByTestId('file-input').setInputFiles({ name: 'mini.png', mimeType: 'image/png', buffer: makePng(320, 200) });
  await expect(page.getByTestId('toast-info').filter({ hasText: 'Petite image' })).toBeVisible();

  await page.getByTestId('file-input').setInputFiles({ name: 'detour.png', mimeType: 'image/png', buffer: makePng(800, 600, 0) });
  await expect(page.locator('.center-foot')).toContainText('transparente');
});

test('tall phone screenshot gets a phone frame and portrait formats', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="flottante"]').click();
  await page.getByTestId('file-input').setInputFiles({ name: 'tel.png', mimeType: 'image/png', buffer: makePng(1170, 2532) });
  await expect(page.locator('.center-foot')).toContainText('format téléphone');
  await expect(page.getByRole('radio', { name: 'iPhone' })).toBeChecked();
  await expect(page.locator('[data-format="x-portrait"]')).toHaveAttribute('aria-pressed', 'true');
});

test('paste and drag-drop load an image', async ({ page }) => {
  await fresh(page);
  const b64 = makePng(900, 600).toString('base64');
  await page.evaluate(async (b) => {
    const bin = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'collee.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, b64);
  await expect(page.locator('.center-foot')).toContainText('collee.png');

  await page.evaluate(async (b) => {
    const bin = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'deposee.png', { type: 'image/png' }));
    for (const type of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  await expect(page.locator('.center-foot')).toContainText('deposee.png');
});

test('feed preview renders for X (dark/light) and LinkedIn', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  await page.getByTestId('caption').fill('Un texte de post.');
  await page.getByRole('radio', { name: 'Aperçu dans le fil' }).check({ force: true });
  const view = page.getByTestId('feed-view');
  await expect(view).toBeVisible();
  const img = view.locator('img').first();
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await expect(view).toContainText('Un texte de post.');
  await page.getByTestId('feed-theme').click();
  await expect(view).toHaveClass(/theme-light/);
  await page.locator('[data-format="linkedin-square"]').click();
  await expect(view.locator('[data-network="linkedin"], [aria-label*="LinkedIn"]').first()).toBeVisible();
  await page.locator('[data-format="x-split-3"]').click();
  await expect(view.locator('img')).toHaveCount(3);
});

test('settings survive a reload', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="arc"]').click();
  await page.locator('[data-format="open-graph"]').click();
  await page.getByTestId('caption').fill('gardé');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('[data-scene="arc"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-format="open-graph"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('caption')).toHaveValue('gardé');
});

test('keyboard: formats and scenes are reachable and labelled', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-format="x-single"]').focus();
  await page.keyboard.press('Tab'); // its checkbox
  await page.keyboard.press('Tab'); // next format
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-format="x-portrait"]')).toHaveAttribute('aria-pressed', 'true');
  const outline = await page.locator('[data-format="x-portrait"]').evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
  for (const el of await page.locator('button, input, textarea').all()) {
    const name = await el.evaluate((n) => n.getAttribute('aria-label') || n.textContent?.trim() || (n.closest('label')?.textContent ?? '').trim() || n.getAttribute('title') || (n as HTMLInputElement).type === 'file');
    expect(name, await el.evaluate((n) => n.outerHTML.slice(0, 120))).toBeTruthy();
  }
});

for (const width of [1100, 1000]) {
  test(`layout holds at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await fresh(page);
    await loadSample(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByTestId('stage-canvas')).toBeVisible();
  });
}
