import { expect, test, type Locator, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';

test('resize handles, rotate, the form, and old backups', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Grade' })).toBeVisible();

  await addEquipment(page, { x: 0.5, y: 0.45, tag: 'E-LONG', type: 'Exchanger', description: 'Long exchanger' });
  await expect(marker(page, 'E-LONG')).toHaveAttribute('data-footprint', 'icon');
  await expect(marker(page, 'E-LONG')).not.toHaveAttribute('data-w', /.+/);

  // Saving leaves the new tag selected. Tap it off, then on, so selection is a real tap.
  await marker(page, 'E-LONG').click();
  await expect(page.getByRole('button', { name: 'Resize e' })).toHaveCount(0);
  await marker(page, 'E-LONG').click();
  await expect(page.getByRole('button', { name: 'Resize e' })).toBeVisible();
  await dragHandle(page, 'Resize e', 0.82, 0.45);
  await expect(marker(page, 'E-LONG')).toHaveAttribute('data-footprint', 'shape');
  const wide = Number(await marker(page, 'E-LONG').getAttribute('data-w'));
  const mid = Number(await marker(page, 'E-LONG').getAttribute('data-x'));
  expect(wide).toBeGreaterThan(0.28);
  expect(mid).toBeGreaterThan(0.55);

  await pinch(page, 2);
  await expect(page.locator('#map-plot')).toHaveAttribute('data-zoom', '2.00');
  await page.waitForTimeout(200);
  const beforeH = Number(await marker(page, 'E-LONG').getAttribute('data-h'));
  await expect(page.getByRole('button', { name: 'Resize s', exact: true })).toBeVisible();
  await dragHandle(page, 'Resize s', 0.5, 0.85);
  const afterH = Number(await marker(page, 'E-LONG').getAttribute('data-h'));
  expect(afterH).toBeGreaterThan(beforeH + 0.05);
  expect(afterH).toBeLessThan(0.7);

  await page.getByRole('button', { name: 'Rotate 90 degrees' }).click();
  await expect.poll(async () => Number(await marker(page, 'E-LONG').getAttribute('data-w'))).not.toBeCloseTo(wide, 1);

  await page.getByRole('button', { name: 'Fit map' }).click();
  if ((await page.locator('#detail-tag').textContent()) !== 'E-LONG') await marker(page, 'E-LONG').click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit equipment' });
  await dialog.getByRole('spinbutton', { name: 'Width' }).fill('50');
  await dialog.getByRole('spinbutton', { name: 'Height' }).fill('30');
  await dialog.getByRole('checkbox', { name: 'Round footprint' }).check();
  await dialog.getByRole('button', { name: 'Rotate 90 degrees' }).click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => Number(await marker(page, 'E-LONG').getAttribute('data-w'))).toBeCloseTo(0.3, 2);
  await expect.poll(async () => Number(await marker(page, 'E-LONG').getAttribute('data-h'))).toBeCloseTo(0.5, 2);
  await expect(marker(page, 'E-LONG')).toHaveClass(/is-round/);

  const backupPath = test.info().outputPath('old-no-size.json');
  writeFileSync(backupPath, JSON.stringify({
    app: 'unit-mapper',
    version: 1,
    exportedAt: '2024-01-01T00:00:00.000Z',
    modules: [{
      id: 'mod-old',
      name: 'Old module',
      order: 0,
      edges: { north: 'North', east: 'East', south: 'South', west: 'West' },
      decks: [{ id: 'deck-old', name: 'Grade', order: 0 }],
      createdAt: 1,
      updatedAt: 1,
    }],
    equipment: [{
      id: 'item-old',
      moduleId: 'mod-old',
      deckId: 'deck-old',
      tag: 'P-OLD',
      type: 'pump',
      description: 'Old pump',
      note: '',
      x: 0.25,
      y: 0.7,
      photoIds: [],
      createdAt: 1,
      updatedAt: 1,
    }],
    photos: [],
  }));
  await page.getByRole('button', { name: /Module menu/ }).click();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  await (await chooserPromise).setFiles(backupPath);
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(marker(page, 'P-OLD')).toHaveAttribute('data-footprint', 'icon');
  await expect(marker(page, 'P-OLD')).toHaveAttribute('data-x', '0.25');
  await expect(marker(page, 'P-OLD')).toHaveAttribute('data-y', '0.7');
  await expect(marker(page, 'P-OLD')).not.toHaveAttribute('data-w', /.+/);
});

function marker(page: Page, tag: string): Locator {
  return page.locator(`#map-plot .marker[data-tag="${tag}"]`);
}

async function addEquipment(
  page: Page,
  item: { x: number; y: number; tag: string; type: string; description: string },
): Promise<void> {
  await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
  const box = await page.getByTestId('map-plot').boundingBox();
  if (!box) throw new Error('map');
  await page.mouse.click(box.x + box.width * item.x, box.y + box.height * item.y);
  await page.getByLabel('Tag').fill(item.tag);
  await page.getByRole('button', { name: item.type, exact: true }).click();
  await page.getByLabel('Description').fill(item.description);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function dragHandle(page: Page, name: string, x: number, y: number): Promise<void> {
  await page.evaluate(({ handleName, fx, fy }) => {
    const plot = document.getElementById('map-plot');
    const handle = document.querySelector<HTMLElement>(`[aria-label="${handleName}"]`);
    if (!plot || !handle) throw new Error(`missing ${handleName}`);
    const plotRect = plot.getBoundingClientRect();
    const handleRect = handle.getBoundingClientRect();
    const fire = (type: string, cx: number, cy: number) => {
      handle.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 3,
        pointerType: 'touch',
        clientX: cx,
        clientY: cy,
        isPrimary: true,
      }));
    };
    fire('pointerdown', handleRect.left + handleRect.width / 2, handleRect.top + handleRect.height / 2);
    fire('pointermove', plotRect.left + plotRect.width * fx, plotRect.top + plotRect.height * fy);
    fire('pointerup', plotRect.left + plotRect.width * fx, plotRect.top + plotRect.height * fy);
  }, { handleName: name, fx: x, fy: y });
  await page.waitForTimeout(50);
}

async function pinch(page: Page, factor: number): Promise<void> {
  await page.evaluate((scale) => {
    const plot = document.getElementById('map-plot');
    if (!plot) throw new Error('missing plot');
    const rect = plot.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const start = 30;
    const end = start * scale;
    const fire = (type: string, id: number, px: number, py: number) => {
      plot.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: 'touch',
        clientX: px,
        clientY: py,
        isPrimary: id === 1,
      }));
    };
    fire('pointerdown', 1, cx - start, cy);
    fire('pointerdown', 2, cx + start, cy);
    fire('pointermove', 1, cx - end, cy);
    fire('pointermove', 2, cx + end, cy);
    fire('pointerup', 1, cx - end, cy);
    fire('pointerup', 2, cx + end, cy);
  }, factor);
}
