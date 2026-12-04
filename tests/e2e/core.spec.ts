import { expect, test, type Download, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { unzipSync } from 'fflate';
import fs from 'node:fs';
import { FORMATS, FORMAT_BY_ID, composition } from '../../src/core/formats';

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

/** Format tiles are filtered by network: show that format's network first, then pick it. */
async function pickFormat(page: Page, id: string) {
  await page.locator(`[data-network-filter="${FORMAT_BY_ID[id].network}"]`).click();
  await page.locator(`[data-format="${id}"]`).click();
}

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
}

/** The sample is already there on first load: nothing to click. */
async function loadSample(page: Page) {
  await expect(page.getByTestId('image-row')).toHaveCount(1);
  await expect(page.getByTestId('image-row')).toContainText('Exemple');
}

test('first load shows a finished example: sample, scene Fond d’écran, X 16:9', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  await expect(page.locator('[data-scene="fond-ecran"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-format="x-single"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('drop-card')).toContainText('Dépose ou colle tes captures ici');
  await expect(page.getByTestId('add-image')).toBeVisible();
  await expect(page.getByTestId('export-one')).toBeEnabled();
  // the stage really draws something (not a blank canvas)
  const varied = await page.getByTestId('stage-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
    return seen.size;
  });
  expect(varied).toBeGreaterThan(20);
});

test('every format exports at its exact pixel size', async ({ page }) => {
  test.setTimeout(300_000); // ~36 formats exported one by one
  await fresh(page);
  await loadSample(page);
  for (const f of FORMATS) {
    await pickFormat(page, f.id);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
    const data = await bytes(dl);
    if (f.split) {
      expect(dl.suggestedFilename()).toBe(`${f.id}.zip`);
      const files = unzipSync(new Uint8Array(data));
      const names = Object.keys(files).sort();
      expect(names).toEqual(Array.from({ length: f.split }, (_, i) => `${f.id}_${i + 1}.png`));
      // each image at its own size, in post order (an X grid: the tall image 1, then the short ones)
      const tiles = composition(f).tiles;
      names.forEach((n, i) => expect(pngSize(files[n]), n).toEqual([tiles[i].w, tiles[i].h]));
    } else {
      expect(dl.suggestedFilename()).toBe(`${f.id}.png`);
      expect(pngSize(data), f.id).toEqual([f.w, f.h]);
    }
    await expect(page.getByTestId('export-one')).toBeEnabled();
  }
});

test('split images are different crops of one visual', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  await pickFormat(page, 'x-split-2');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  const files = unzipSync(new Uint8Array(await bytes(dl)));
  const a = PNG.sync.read(Buffer.from(files['x-split-2_1.png']));
  const b = PNG.sync.read(Buffer.from(files['x-split-2_2.png']));
  // the two tiles are different crops of one visual, not copies
  expect(Buffer.compare(a.data, b.data)).not.toBe(0);
});

test('ZIP export holds every selected format in post order, with the caption', async ({ page }) => {
  await fresh(page);
  await loadSample(page);
  // show every format, then keep only x-split-3 and open-graph selected
  await page.getByTestId('export-add').click();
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
  // X 3 images: the tall left image, then right-top and right-bottom
  expect(['x-split-3_1.png', 'x-split-3_2.png', 'x-split-3_3.png'].map((n) => pngSize(files[n]))).toEqual([[1080, 1243], [1080, 596], [1080, 596]]);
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
  await loadSample(page);
  await expect(page.getByTestId('export-one')).toBeEnabled();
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
  await page.getByTestId('view-feed').click();
  await expect(page.getByTestId('view-feed')).toHaveAttribute('aria-pressed', 'true');
  const view = page.getByTestId('feed-view');
  await expect(view).toBeVisible();
  const img = view.locator('img').first();
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await expect(view).toContainText('Un texte de post.');
  await page.getByTestId('feed-theme').click();
  await expect(view).toHaveClass(/theme-light/);
  await pickFormat(page, 'linkedin-square');
  await expect(view.locator('[data-network="linkedin"], [aria-label*="LinkedIn"]').first()).toBeVisible();
  await pickFormat(page, 'x-split-3');
  await expect(view.locator('img')).toHaveCount(3);
});

test('settings survive a reload', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="arc"]').click();
  await pickFormat(page, 'open-graph');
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
  await page.keyboard.press('Tab'); // next format
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-format="x-square"]')).toHaveAttribute('aria-pressed', 'true');
  const outline = await page.locator('[data-format="x-square"]').evaluate((el) => getComputedStyle(el).outlineStyle);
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

test('images: add several, pick one, remove them; the example comes back', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('file-input').setInputFiles([
    { name: 'accueil.png', mimeType: 'image/png', buffer: makePng(1200, 800) },
    { name: 'reglages.png', mimeType: 'image/png', buffer: makePng(1000, 700) },
  ]);
  const rows = page.getByTestId('image-row');
  await expect(rows).toHaveCount(2);
  // the last of the batch is image 1; the example has left the list
  await expect(rows.nth(1)).toHaveAttribute('data-selected', 'true');
  await expect(page.locator('.center-foot')).toContainText('reglages.png');
  await page.getByRole('button', { name: 'Utiliser accueil.png' }).click();
  await expect(page.locator('.center-foot')).toContainText('accueil.png');
  await page.getByRole('button', { name: 'Supprimer accueil.png' }).click({ force: true });
  await page.getByRole('button', { name: 'Supprimer reglages.png' }).click({ force: true });
  await loadSample(page);
});

test('a pasted image replaces the example and is named Capture 01', async ({ page }) => {
  await fresh(page);
  const b64 = makePng(900, 600).toString('base64');
  await page.evaluate(async (b) => {
    const bin = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'image.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, b64);
  await expect(page.getByTestId('image-row')).toHaveCount(1);
  await expect(page.getByTestId('image-row')).toContainText('Capture 01');
});

test('unlinked formats keep their own style; linked share one', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="inclinee"]').click();
  const zoom = page.getByRole('slider', { name: 'Zoom' });
  await page.getByTestId('link-formats').click();
  await expect(page.getByTestId('link-formats')).toHaveAttribute('aria-checked', 'false');
  await page.getByLabel('Zoom : valeur').fill('80');
  await page.getByLabel('Zoom : valeur').press('Enter');
  await expect(zoom).toHaveValue('80');
  await pickFormat(page, 'open-graph');
  await expect(zoom).toHaveValue('150');
  await pickFormat(page, 'x-single');
  await expect(zoom).toHaveValue('80');
  await page.getByTestId('link-formats').click();
  await pickFormat(page, 'open-graph');
  await expect(zoom).toHaveValue('80');
});

test('dragging the visual moves the capture, no mode to pick first', async ({ page }) => {
  await fresh(page);
  const before = await page.getByRole('slider', { name: 'Position horizontale' }).inputValue();
  const box = (await page.getByTestId('stage-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const after = await page.getByRole('slider', { name: 'Position horizontale' }).inputValue();
  expect(Number(after)).toBeGreaterThan(Number(before) + 5);
});

test('shortcut ⌘⇧E exports, and panels fold and come back', async ({ page }) => {
  await fresh(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Meta+Shift+E')]);
  expect(dl.suggestedFilename()).toBe('x-single.png');
  await page.getByRole('button', { name: 'Masquer le panneau Style' }).click();
  await expect(page.getByTestId('export-one')).toHaveCount(0);
  await page.getByRole('button', { name: 'Afficher le panneau Style' }).click();
  await expect(page.getByTestId('export-one')).toBeVisible();
});
