import { expect, test, type Download, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { unzipSync } from 'fflate';
import fs from 'node:fs';
import { FORMAT_BY_ID, composition } from '../../src/core/formats';

/** Undo / redo, and copying a split post one image at a time (clipboard, badges, slot menu, drag-out strip). */

async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  // a still frame: exports are pixel-stable
  await page.getByTestId('mode-static').click();
  // an image left in the clipboard by an earlier test may be offered on load: put it aside
  await page.waitForTimeout(700);
  for (const close of await page.getByRole('button', { name: 'Ignorer' }).all()) await close.click();
}

const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const num = async (page: Page, name: string) => Number(await slider(page, name).inputValue());

async function pickFormat(page: Page, id: string) {
  await page.locator(`[data-network-filter="${FORMAT_BY_ID[id].network}"]`).click();
  await page.locator(`[data-format="${id}"]`).click();
}

async function readState(page: Page) {
  return {
    scene: await page.locator('[data-scene][aria-pressed="true"]').getAttribute('data-scene'),
    shadow: await num(page, 'Ombre'),
    posX: await num(page, 'Position horizontale'),
    posY: await num(page, 'Position verticale'),
  };
}

/** The clipboard's image, decoded. */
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

async function bytes(d: Download): Promise<Buffer> {
  return fs.readFileSync((await d.path())!);
}

test('undo / redo: scene, slider drag and capture drag are one step each; ⌘Z ×3 restores, ⇧⌘Z redoes', async ({ page }) => {
  await fresh(page);
  const undoBtn = page.getByTestId('undo');
  const redoBtn = page.getByTestId('redo');
  await expect(undoBtn).toBeDisabled();
  await expect(redoBtn).toBeDisabled();
  await expect(undoBtn).toHaveAttribute('data-tip', /Annuler (⌘Z|Ctrl\+Z)/);
  const s0 = await readState(page);
  expect(s0.scene).toBe('fond-ecran');

  // 1. scene
  await page.locator('[data-scene="flottante"]').click();
  await expect(undoBtn).toBeEnabled();
  const s1 = await readState(page);
  expect(s1.scene).toBe('flottante');

  // 2. a slow slider drag (pauses longer than the merge window): still one step
  await slider(page, 'Ombre').scrollIntoViewIfNeeded();
  const sb = (await slider(page, 'Ombre').boundingBox())!;
  // the left part of the row (the right part holds the typed value)
  await page.mouse.move(sb.x + sb.width * 0.12, sb.y + sb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(sb.x + sb.width * (0.12 + i * 0.05), sb.y + sb.height / 2);
    await page.waitForTimeout(i === 3 ? 700 : 60);
  }
  await page.mouse.up();
  const s2 = await readState(page);
  expect(s2.shadow).not.toBe(s1.shadow);

  // 3. move the capture on the canvas
  const fb = (await page.getByTestId('stage-frame').boundingBox())!;
  const cx = fb.x + fb.width / 2;
  const cy = fb.y + fb.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 30, { steps: 10 });
  await page.mouse.up();
  const s3 = await readState(page);
  expect(s3.posX).not.toBe(s2.posX);

  // ⌘Z three times (focus is on the canvas, not in a text field)
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('toast-info').filter({ hasText: 'Annulé : position de la capture' })).toBeVisible();
  expect(await readState(page)).toEqual(s2);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await readState(page)).toEqual(s1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => readState(page)).toEqual(s0);
  await expect(undoBtn).toBeDisabled();
  await expect(redoBtn).toBeEnabled();

  // ⇧⌘Z redoes, in order
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => readState(page)).toEqual(s1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => readState(page)).toEqual(s2);
  await redoBtn.click();
  await expect.poll(() => readState(page)).toEqual(s3);
  await expect(redoBtn).toBeDisabled();
  await expect(page.getByTestId('toast-info').filter({ hasText: 'Rétabli : position de la capture' })).toBeVisible();

  // the button undoes too; a new action clears redo
  await undoBtn.click();
  await expect.poll(() => readState(page)).toEqual(s2);
  await page.locator('[data-scene="couches"]').click();
  await expect(redoBtn).toBeDisabled();
});

test('⌘Z inside a text field is the browser’s own text undo, not the app’s', async ({ page }) => {
  await fresh(page);
  await page.locator('[data-scene="flottante"]').click();
  const caption = page.getByTestId('caption');
  await caption.click();
  await caption.pressSequentially('Bonjour');
  await page.keyboard.press('ControlOrMeta+z');
  // the scene was not undone by the keystroke in the field
  await expect(page.locator('[data-scene="flottante"]')).toHaveAttribute('aria-pressed', 'true');
  // outside the field, the typing is one step, then the scene
  await page.getByTestId('stage-frame').focus();
  await caption.fill('Bonjour');
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(caption).toHaveValue('');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('[data-scene="fond-ecran"]')).toHaveAttribute('aria-pressed', 'true');
});

test('split post: copy goes image 1, then 2 — exact exported pixels; badges, slot menu and ⌘C too', async ({ page }) => {
  await fresh(page);
  // a card that crosses both slides (the tilted scene)
  await page.locator('[data-scene="inclinee"]').click();
  await pickFormat(page, 'x-split-2');
  const tile = composition(FORMAT_BY_ID['x-split-2'], false).tiles[0];
  const copy = page.getByTestId('copy-image');
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image 1 sur 2');

  // the exported files, for comparison
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-one').click()]);
  const files = unzipSync(new Uint8Array(await bytes(dl)));
  const ex1 = PNG.sync.read(Buffer.from(files['x-split-2_1.png']));
  const ex2 = PNG.sync.read(Buffer.from(files['x-split-2_2.png']));

  await copy.click();
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image 1 sur 2 copiée' })).toBeVisible();
  const c1 = await clipboardPng(page);
  expect([c1.width, c1.height]).toEqual([tile.w, tile.h]);
  expect([c1.width, c1.height]).toEqual([ex1.width, ex1.height]);
  expect(Buffer.compare(c1.data, ex1.data)).toBe(0);
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image 2 sur 2');

  await copy.click();
  // the last one: the steps say every image is copied
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Toutes les images sont copiées' })).toBeVisible();
  const c2 = await clipboardPng(page);
  expect([c2.width, c2.height]).toEqual([tile.w, tile.h]);
  expect(Buffer.compare(c2.data, c1.data)).not.toBe(0);
  expect(Buffer.compare(c2.data, ex2.data)).toBe(0);
  // cycles back to 1
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image 1 sur 2');

  // ⌘C follows the same cycle
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('ControlOrMeta+c');
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image 2 sur 2');
  expect(Buffer.compare((await clipboardPng(page)).data, ex1.data)).toBe(0);

  // the number on slide 2 copies slide 2
  await page.getByTestId('slide-copy-2').click();
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image 1 sur 2');
  expect(Buffer.compare((await clipboardPng(page)).data, ex2.data)).toBe(0);
  await page.getByTestId('slide-copy-1').click();
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image 2 sur 2');
  expect(Buffer.compare((await clipboardPng(page)).data, ex1.data)).toBe(0);

  // the slot menu: "Copier cette image" copies the slide under the click
  const outline = await page.locator('.stage-outline').getAttribute('points');
  const pts = outline!.split(' ').map((p) => p.split(',').map(Number));
  const fb = (await page.getByTestId('stage-frame').boundingBox())!;
  // a point inside the card, in the right half (slide 2) when the card reaches it
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  await page.mouse.click(fb.x + mx, fb.y + my);
  await expect(page.getByTestId('slot-menu')).toBeVisible();
  await page.getByTestId('slot-copy').click();
  await expect(page.getByTestId('slot-menu')).toHaveCount(0);
  const expected = mx > fb.width / 2 ? ex2 : ex1;
  await expect(copy).toHaveAttribute('aria-label', `Copier l’image ${expected === ex2 ? 1 : 2} sur 2`);
  expect(Buffer.compare((await clipboardPng(page)).data, expected.data)).toBe(0);

  // back to a single-image format: copy copies the one image
  await pickFormat(page, 'x-single');
  await expect(copy).toHaveAttribute('aria-label', 'Copier l’image');
  await copy.click();
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image copiée' })).toBeVisible();
  const one = await clipboardPng(page);
  expect([one.width, one.height]).toEqual([1600, 900]);
});

test('split post: strip of images to drag out, each carrying its own PNG file', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('slide-strip')).toHaveCount(0);
  await pickFormat(page, 'x-split-2');
  const strip = page.getByTestId('slide-strip');
  await expect(strip).toBeVisible();
  await expect(strip).toContainText('Glisser vers X');
  await expect(page.getByTestId('strip-img-2')).toBeVisible();

  const info = await page.evaluate(async () => {
    const img = document.querySelector('[data-testid="strip-img-2"]') as HTMLImageElement;
    const dt = new DataTransfer();
    img.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    // dragging over our own page: no "drop here" veil
    window.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 100));
    const veil = document.querySelectorAll('.drop-veil').length;
    img.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    const f = dt.files[0];
    const bmp = f ? await createImageBitmap(f) : null;
    return {
      downloadUrl: dt.getData('DownloadURL'),
      types: Array.from(dt.types),
      file: f ? { name: f.name, type: f.type, w: bmp!.width, h: bmp!.height } : null,
      veil,
      draggable: img.draggable,
    };
  });
  expect(info.draggable).toBe(true);
  expect(info.downloadUrl).toMatch(/^image\/png:x-split-2_2\.png:blob:http/);
  expect(info.types).toContain('Files');
  const tile = composition(FORMAT_BY_ID['x-split-2'], false).tiles[1];
  expect(info.file).toEqual({ name: 'x-split-2_2.png', type: 'image/png', w: tile.w, h: tile.h });
  expect(info.veil).toBe(0);

  // a click on a thumbnail copies it
  await page.getByTestId('strip-slide-1').click();
  await expect(page.getByTestId('toast-ok').filter({ hasText: 'Image 1 sur 2 copiée' })).toBeVisible();

  // the strip follows the visual: undo brings back the single-image format and hides it
  await page.getByTestId('stage-frame').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('slide-strip')).toHaveCount(0);
});
