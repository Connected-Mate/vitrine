import { expect, test, type Page } from '@playwright/test';

/** X crops its previews: the part it really shows is lit, the capture is kept inside it. */

async function boxes(page: Page) {
  return page.evaluate(() => {
    const poly = document.querySelector('.stage-outline') as SVGPolygonElement | null;
    const pts = (poly?.getAttribute('points') ?? '').trim().split(/\s+/).map((p) => p.split(',').map(Number));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const r = [...document.querySelectorAll('[data-crop-rect]')].map((e) => {
      const g = e as SVGRectElement;
      return { x: +g.getAttribute('x')!, y: +g.getAttribute('y')!, w: +g.getAttribute('width')!, h: +g.getAttribute('height')! };
    });
    const f = document.querySelector('[data-testid="stage-frame"]') as HTMLElement;
    return { cap: { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }, rects: r, W: f.clientWidth, H: f.clientHeight };
  });
}

test('X 2 images: the visible zone is shown and the capture is fitted inside it', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.locator('[data-network-filter="x"]').click();
  await page.locator('[data-format="x-split-2"]').click();
  const toggle = page.getByTestId('crop-guide-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toContainText('Zone visible sur X');
  await expect(page.getByTestId('crop-guide')).toHaveCount(2);
  // make the capture as big as it goes: auto-fit must still keep it inside
  await page.locator('[data-format="x-single"]').click();
  await expect(page.getByTestId('crop-guide')).toHaveCount(0);
  await page.locator('[data-format="x-split-2"]').click();
  await expect(page.getByTestId('crop-guide')).toHaveCount(2);
  await expect
    .poll(async () => {
      const b = await boxes(page);
      const left = b.rects[0].x;
      const right = b.rects[1].x + b.rects[1].w;
      const top = b.rects[0].y;
      const bottom = b.rects[0].y + b.rects[0].h;
      // a side the scene makes bleed out of the visual on purpose is not fitted
      const ok = (bleeds: boolean, inside: boolean) => bleeds || inside;
      return (
        ok(b.cap.x0 < -1, b.cap.x0 >= left - 1.5) &&
        ok(b.cap.x1 > b.W + 1, b.cap.x1 <= right + 1.5) &&
        ok(b.cap.y0 < -1, b.cap.y0 >= top - 1.5) &&
        ok(b.cap.y1 > b.H + 1, b.cap.y1 <= bottom + 1.5)
      );
    }, { timeout: 4000 })
    .toBe(true);
  // turning it off removes the overlay and is remembered
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('crop-guide')).toHaveCount(0);
  await page.reload();
  await page.locator('[data-network-filter="x"]').click();
  await page.locator('[data-format="x-split-2"]').click();
  await expect(page.getByTestId('crop-guide-toggle')).toHaveAttribute('aria-pressed', 'false');
});

test('turning the guide on pulls a capture back inside; ⌘Z puts it back; a drag snaps to the zone edge', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  await page.locator('[data-network-filter="x"]').click();
  await page.locator('[data-format="x-split-2"]').click();
  const toggle = page.getByTestId('crop-guide-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  // drag the capture left, into the band X crops (still inside the visual)
  const frame = page.getByTestId('stage-frame');
  const fb = (await frame.boundingBox())!;
  const outline = async () => (await boxes(page)).cap;
  const c0 = await outline();
  const sx = fb.x + (c0.x0 + c0.x1) / 2;
  const sy = fb.y + (c0.y0 + c0.y1) / 2;
  const target = c0.x0 - 10; // capture left edge 10px from the visual's left edge
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx - (c0.x0 - 10) / 2, sy, { steps: 4 });
  await page.mouse.move(sx - target, sy, { steps: 6 });
  await page.mouse.up();
  const moved = await outline();
  expect(moved.x0).toBeLessThan(30);
  expect(moved.x0).toBeGreaterThan(-1);
  // guide on: the capture comes back inside the visible zone
  await toggle.click();
  await expect.poll(async () => {
    const b = await boxes(page);
    return b.rects.length === 2 && b.cap.x0 >= b.rects[0].x - 1.5;
  }).toBe(true);
  // one undo step gives the dragged placement back
  await page.getByTestId('undo').click();
  await expect.poll(async () => Math.round((await outline()).x0)).toBe(Math.round(moved.x0));
  // a slow drag near the zone edge snaps onto it
  const b2 = await boxes(page);
  const edge = b2.rects[0].x;
  const c2 = b2.cap;
  const mx = fb.x + (c2.x0 + c2.x1) / 2;
  await page.mouse.move(mx, sy);
  await page.mouse.down();
  await page.mouse.move(mx + (edge - c2.x0 + 3) / 2, sy, { steps: 3 });
  await page.mouse.move(mx + (edge - c2.x0 + 3), sy, { steps: 3 });
  await page.mouse.up();
  expect(Math.abs((await outline()).x0 - edge)).toBeLessThan(1.5);
});
