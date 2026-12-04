import { chromium, expect, test, type Page } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { composition, FORMAT_BY_ID } from '../../src/core/formats';
import { buildPrompt } from '../../src/agent/prompt';
import { TOOLS } from '../../src/agent/tools';

/** A fake "screenshot": a light app window with a dark header and a few bars. */
function screenshotDataUrl(w = 1440, h = 900): string {
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const header = y < 70;
      const bar = y > 200 && y < 700 && x > 120 && x < 1320 && Math.floor((x - 120) / 150) % 2 === 0 && y > 700 - ((x * 7) % 480);
      const [r, g, b] = header ? [24, 26, 34] : bar ? [70, 110, 240] : [246, 247, 250];
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = 255;
    }
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
}

const pngSize = (dataUrl: string) => {
  const png = PNG.sync.read(Buffer.from(dataUrl.split(',')[1], 'base64'));
  return [png.width, png.height];
};

async function fresh(page: Page) {
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { vitrine?: unknown }).vitrine);
}

type V = Record<string, (i?: unknown) => Promise<unknown>>;

test('window.vitrine: list formats, load a screenshot, render a split at exact sizes', async ({ page }) => {
  await fresh(page);
  const formats = (await page.evaluate(() => (window as unknown as { vitrine: V }).vitrine.list_formats())) as { formats: { id: string; width: number; height: number; images: number }[] };
  expect(formats.formats.length).toBeGreaterThan(10);
  const tools = await page.evaluate(() => (window as unknown as { vitrine: { tools: { name: string }[] } }).vitrine.tools.map((t) => t.name));
  expect(tools).toEqual(TOOLS.map((t) => t.name));

  const loaded = (await page.evaluate((d) => (window as unknown as { vitrine: V }).vitrine.load_image({ data_url: d, name: 'tableau-de-bord' }), screenshotDataUrl())) as {
    image: { width: number; height: number };
  };
  expect(loaded.image).toMatchObject({ width: 1440, height: 900 });
  // the app itself shows the new image, as after a paste
  await expect(page.getByTestId('image-row').first()).toContainText('tableau-de-bord');

  const split = formats.formats.find((f) => f.images === 3)!;
  await page.evaluate((id) => (window as unknown as { vitrine: V }).vitrine.set_format({ format: id }), split.id);
  const r = (await page.evaluate(() => (window as unknown as { vitrine: V }).vitrine.render())) as { files: { name: string; data_url: string; width: number; height: number }[] };
  const f = FORMAT_BY_ID[split.id];
  expect(r.files).toHaveLength(3);
  // each image at its own size, in post order (X 3 images: the tall one, then the two stacked)
  const tiles = composition(f).tiles;
  r.files.forEach((file, i) => expect(pngSize(file.data_url)).toEqual([tiles[i].w, tiles[i].h]));
  expect(r.files.map((x) => x.name)).toEqual([1, 2, 3].map((n) => `${f.id}_${n}.png`));

  // the preview follows: active format in the UI is the split
  await expect(page.locator(`[data-format="${split.id}"]`)).toHaveAttribute('aria-pressed', 'true');

  const preview = (await page.evaluate(() => (window as unknown as { vitrine: V }).vitrine.render({ format: 'linkedin-square', max_width: 400 }))) as { files: { data_url: string }[] };
  expect(pngSize(preview.files[0].data_url)).toEqual([400, 400]);

  // errors are clear and bilingual
  const err = await page.evaluate(() =>
    (window as unknown as { vitrine: V }).vitrine.set_format({ format: 'tiktok' }).then(
      () => 'no error',
      (e: Error) => e.message,
    ),
  );
  expect(err).toMatch(/inconnue.*\/.*unknown/);
});

test('export_all with download gives a zip and the data', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => (window as unknown as { vitrine: V }).vitrine.set_text({ caption: 'Légende de test' }));
  const dl = page.waitForEvent('download');
  const r = (await page.evaluate(() => (window as unknown as { vitrine: V }).vitrine.export_all({ formats: ['x-single', 'linkedin-square'], download: true }))) as {
    count: number;
    files: { data_url: string }[];
  };
  expect(r.count).toBe(2);
  expect(pngSize(r.files[1].data_url)).toEqual([1200, 1200]);
  expect((await dl).suggestedFilename()).toBe('vitrine-export.zip');
});

test('agent popover: logos, copy prompt to clipboard, prompt not shown, Escape closes', async ({ page }) => {
  await fresh(page);
  const btn = page.getByTestId('agent-button');
  await expect(btn).toHaveAttribute('aria-label', 'Pour les agents');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await btn.click();
  const pop = page.getByTestId('agent-popover');
  await expect(pop).toBeVisible();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(pop.getByRole('listitem')).toHaveCount(7);
  await expect(pop.getByTestId('agent-copy')).toBeFocused();
  await expect(pop).not.toContainText('list_formats');
  await expect(page.getByTestId('agent-status')).toContainText(/WebMCP (actif|non disponible)/);
  await page.screenshot({ path: test.info().outputPath('popover.png'), clip: { x: 900, y: 0, width: 540, height: 360 } });

  await pop.getByTestId('agent-copy').click();
  await expect(pop.getByTestId('agent-copy')).toHaveText('Copié ✓');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toBe(buildPrompt());

  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(btn).toBeFocused();
  // keyboard opens it too
  await page.keyboard.press('Enter');
  await expect(pop).toBeVisible();
  await page.mouse.click(700, 500);
  await expect(pop).toBeHidden();
});

test.describe('native WebMCP (Chrome flag)', () => {
  test('tools are registered on document.modelContext and run', async ({ baseURL }) => {
    const browser = await chromium.launch({
      executablePath: path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
      args: ['--enable-unsafe-swiftshader', '--enable-features=WebMCP', '--enable-experimental-web-platform-features'],
    });
    const page = await (await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })).newPage();
    test.info().attach('browser', { body: browser.version() });
    await fresh(page);
    const has = await page.evaluate(() => 'modelContext' in document);
    test.skip(!has, 'document.modelContext is not available in this Chromium build');
    await page.getByTestId('agent-button').click();
    await expect(page.getByTestId('agent-status')).toHaveText('WebMCP actif');
    const names = await page.evaluate(async () => {
      const mc = (document as unknown as { modelContext: { getTools(): Promise<{ name: string }[]> } }).modelContext;
      return (await mc.getTools()).map((t) => t.name).sort();
    });
    expect(names).toEqual(TOOLS.map((t) => t.name).sort());
    const out = await page.evaluate(async () => {
      const mc = (document as unknown as { modelContext: { getTools(): Promise<{ name: string }[]>; executeTool(t: unknown, i: unknown): Promise<string> } }).modelContext;
      const tools = await mc.getTools();
      const byName = (n: string) => tools.find((t) => t.name === n);
      await mc.executeTool(byName('set_format'), { format: 'linkedin-portrait' });
      const state = JSON.parse(await mc.executeTool(byName('get_state'), {}));
      const bad = JSON.parse(await mc.executeTool(byName('set_format'), { format: 'zzz' }));
      const rendered = JSON.parse(await mc.executeTool(byName('render'), { max_width: 200 }));
      return { active: state.format.id, bad, n: rendered.files.length, w: rendered.files[0].width };
    });
    expect(out.active).toBe('linkedin-portrait');
    expect(out.bad.ok).toBe(false);
    expect(out.bad.error.message).toMatch(/inconnue/);
    expect([out.n, out.w]).toEqual([1, 200]);
    await expect(page.locator('[data-format="linkedin-portrait"]')).toHaveAttribute('aria-pressed', 'true');
    await browser.close();
  });
});
