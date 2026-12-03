import { expect, test, type Page } from '@playwright/test';

/** Split posts: the canvas shows one clean block per exported image, nothing else on it. */

async function open(page: Page, id: string) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.locator('[data-network-filter="x"]').click();
  await page.locator(`[data-format="${id}"]`).click();
}

test('X 2 images: two blocks, no zone guide, no labels, no gap switch', async ({ page }) => {
  await open(page, 'x-split-2');
  const frame = page.getByTestId('stage-frame');
  await expect(frame).toHaveAttribute('data-blocks', '2');
  await expect(page.getByTestId('stage-block')).toHaveCount(2);
  // the two blocks have a gap between them and match the 7:8 images
  const b = await page.getByTestId('stage-block').evaluateAll((els) => els.map((e) => ({ x: +e.getAttribute('x')!, w: +e.getAttribute('width')!, h: +e.getAttribute('height')! })));
  expect(b[1].x - (b[0].x + b[0].w)).toBeGreaterThan(4);
  expect(b[0].w / b[0].h).toBeCloseTo(1080 / 1234, 1);
  // the canvas itself is cut into the blocks (mask), not covered by guides
  const mask = await page.getByTestId('stage-canvas').evaluate((c) => getComputedStyle(c).maskImage || getComputedStyle(c).webkitMaskImage);
  expect(mask).toContain('svg');
  await expect(page.getByTestId('crop-guide-toggle')).toHaveCount(0);
  await expect(page.getByTestId('crop-guide')).toHaveCount(0);
  await expect(page.locator('.stage-crop-label, .stage-crop-line, .stage-crop-dim, .stage-tile, .stage-safe-label')).toHaveCount(0);
  await expect(page.getByText('Zone visible', { exact: false })).toHaveCount(0);
  await expect(page.getByText('Compenser', { exact: false })).toHaveCount(0);
  await expect(page.getByTestId('stage-frame')).toContainText('1'); // copy numbers exist…
  await page.mouse.move(2, 2);
  // …but only show on hover, like the handles
  await expect.poll(() => page.getByTestId('slide-copy-1').evaluate((e) => getComputedStyle(e).opacity)).toBe('0');
  await expect.poll(() => page.getByTestId('handle-scale').evaluate((e) => getComputedStyle(e).opacity)).toBe('0');
  await frame.hover();
  await expect.poll(() => page.getByTestId('handle-scale').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
});

test('X 2 images: auto-fit keeps the capture inside what X shows (silently)', async ({ page }) => {
  await open(page, 'x-single');
  await page.locator('[data-format="x-split-2"]').click();
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const poly = document.querySelector('.stage-outline') as SVGPolygonElement | null;
        const pts = (poly?.getAttribute('points') ?? '').trim().split(/\s+/).map((p) => p.split(',').map(Number));
        const xs = pts.map((p) => p[0]);
        const W = (document.querySelector('[data-testid="stage-frame"]') as HTMLElement).clientWidth;
        const k = W / 2160;
        const side = ((1080 - 1234 * 0.86) / 2) * k; // what X's composer trims on each side
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        return (x0 < -1 || x0 >= side - 1.5) && (x1 > W + 1 || x1 <= W - side + 1.5);
      }),
    )
    .toBe(true);
});

test('X 3 images: three blocks; a single image: one plain visual', async ({ page }) => {
  await open(page, 'x-split-3');
  await expect(page.getByTestId('stage-block')).toHaveCount(3);
  await page.locator('[data-format="x-single"]').click();
  await expect(page.getByTestId('stage-block')).toHaveCount(0);
  await expect(page.getByTestId('stage-frame')).not.toHaveAttribute('data-blocks', /./);
});

test('the copy steps and the drag strip sit on one compact line', async ({ page }) => {
  await open(page, 'x-split-2');
  const strip = page.getByTestId('slide-strip');
  await expect(strip).toBeVisible();
  const h = (await strip.boundingBox())!.height;
  expect(h).toBeLessThan(60);
});
