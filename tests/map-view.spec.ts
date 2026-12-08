import { expect, test, type Locator, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';

test('zoom, deck shape, and an old backup keep fractions', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Grade' })).toBeVisible();
  await expect(page.locator('#map-card')).toHaveAttribute('data-shape', 'square');
  await expect(page.locator('#map-plot')).toHaveAttribute('data-zoom', '1.00');

  await addEquipment(page, { x: 0.2, y: 0.3, tag: 'P-KEEP', type: 'Pump', description: 'Stays put' });
  const before = await marker(page, 'P-KEEP').getAttribute('data-x');

  await pinch(page, 2);
  await expect.poll(async () => page.locator('#map-plot').getAttribute('data-zoom')).toBe('2.00');
  await page.waitForTimeout(200);
  await expect(marker(page, 'P-KEEP')).toHaveAttribute('data-x', before!);

  await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
  await clickMap(page, 0.25, 0.5);
  await page.getByLabel('Tag').fill('P-ZOOM');
  await page.getByRole('button', { name: 'Pump', exact: true }).click();
  await page.getByLabel('Description').fill('Placed while zoomed');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const zoomedX = Number(await marker(page, 'P-ZOOM').getAttribute('data-x'));
  const zoomedY = Number(await marker(page, 'P-ZOOM').getAttribute('data-y'));
  expect(zoomedX).toBeGreaterThan(0.34);
  expect(zoomedX).toBeLessThan(0.42);
  expect(zoomedY).toBeGreaterThan(0.45);
  expect(zoomedY).toBeLessThan(0.55);

  await dragMarker(page, 'P-ZOOM', 0.5, 0.5);
  await expect.poll(async () => Number(await marker(page, 'P-ZOOM').getAttribute('data-x'))).toBeGreaterThan(0.45);
  await expect.poll(async () => Number(await marker(page, 'P-ZOOM').getAttribute('data-x'))).toBeLessThan(0.55);
  await expect.poll(async () => Number(await marker(page, 'P-ZOOM').getAttribute('data-y'))).toBeGreaterThan(0.45);
  await expect.poll(async () => Number(await marker(page, 'P-ZOOM').getAttribute('data-y'))).toBeLessThan(0.55);
  await expect(marker(page, 'P-KEEP')).toHaveAttribute('data-x', before!);
  const afterDrag = Number(await marker(page, 'P-ZOOM').getAttribute('data-x'));

  await page.getByRole('button', { name: /Fit map/ }).click();
  await expect(page.locator('#map-plot')).toHaveAttribute('data-zoom', '1.00');

  const square = await page.locator('#map-card').boundingBox();
  if (!square) throw new Error('missing map');
  expect(square.width / square.height).toBeGreaterThan(0.9);
  expect(square.width / square.height).toBeLessThan(1.1);

  await openModules(page);
  await page.getByRole('radio', { name: 'Wide shape for Grade' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#map-card')).toHaveAttribute('data-shape', 'wide');
  const wide = await page.locator('#map-card').boundingBox();
  if (!wide) throw new Error('missing wide map');
  expect(wide.width / wide.height).toBeGreaterThan(1.8);
  expect(wide.width / wide.height).toBeLessThan(2.2);
  const wideX = await marker(page, 'P-ZOOM').getAttribute('data-x');
  expect(Number(wideX)).toBeCloseTo(afterDrag, 4);

  await openModules(page);
  await page.getByRole('radio', { name: 'Tall shape for Grade' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#map-card')).toHaveAttribute('data-shape', 'tall');
  const tall = await page.locator('#map-card').boundingBox();
  if (!tall) throw new Error('missing tall map');
  expect(tall.width / tall.height).toBeGreaterThan(0.45);
  expect(tall.width / tall.height).toBeLessThan(0.6);
  expect(Number(await marker(page, 'P-ZOOM').getAttribute('data-x'))).toBeCloseTo(afterDrag, 4);

  const backupPath = test.info().outputPath('old-backup.json');
  writeFileSync(backupPath, JSON.stringify(oldBackup()));
  await openModules(page);
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  await (await chooserPromise).setFiles(backupPath);
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Old module \u00b7 Grade');
  await expect(page.locator('#map-card')).toHaveAttribute('data-shape', 'square');
  await expect(marker(page, 'P-OLD')).toHaveAttribute('data-x', '0.2');
  await expect(marker(page, 'P-OLD')).toHaveAttribute('data-y', '0.8');
  const restored = await page.locator('#map-card').boundingBox();
  if (!restored) throw new Error('missing restored map');
  expect(restored.width / restored.height).toBeGreaterThan(0.9);
  expect(restored.width / restored.height).toBeLessThan(1.1);
});

function oldBackup(): unknown {
  return {
    app: 'unit-mapper',
    version: 1,
    exportedAt: '2024-06-01T00:00:00.000Z',
    modules: [
      {
        id: 'mod-old',
        name: 'Old module',
        order: 0,
        edges: { north: 'North', east: 'East', south: 'South', west: 'West' },
        decks: [{ id: 'deck-old', name: 'Grade', order: 0 }],
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    equipment: [
      {
        id: 'item-old',
        moduleId: 'mod-old',
        deckId: 'deck-old',
        tag: 'P-OLD',
        type: 'pump',
        description: 'Old pump',
        note: '',
        x: 0.2,
        y: 0.8,
        photoIds: [],
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    photos: [],
  };
}

function marker(page: Page, tag: string): Locator {
  return page.locator(`#map-plot .marker[data-tag="${tag}"]`);
}

async function openModules(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Module menu/ }).click();
  await expect(page.getByRole('dialog', { name: 'Modules' })).toBeVisible();
}

async function clickMap(page: Page, x: number, y: number): Promise<void> {
  const box = await page.getByTestId('map-plot').boundingBox();
  if (!box) throw new Error('Map plot has no box');
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
}

async function addEquipment(
  page: Page,
  item: { x: number; y: number; tag: string; type: string; description: string },
): Promise<void> {
  await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
  await clickMap(page, item.x, item.y);
  await page.getByLabel('Tag').fill(item.tag);
  await page.getByRole('button', { name: item.type, exact: true }).click();
  await page.getByLabel('Description').fill(item.description);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(marker(page, item.tag)).toBeVisible();
}

async function dragMarker(page: Page, tag: string, x: number, y: number): Promise<void> {
  const handle = marker(page, tag);
  const plot = page.getByTestId('map-plot');
  const mb = await handle.boundingBox();
  const pb = await plot.boundingBox();
  if (!mb || !pb) throw new Error(`Cannot drag ${tag}`);
  await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.move(pb.x + pb.width * x, pb.y + pb.height * y, { steps: 12 });
  await page.mouse.up();
}

async function pinch(page: Page, factor: number): Promise<void> {
  await page.evaluate((scale) => {
    const plot = document.getElementById('map-plot');
    if (!plot) throw new Error('missing plot');
    const rect = plot.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const start = 36;
    const end = start * scale;
    const fire = (type: string, id: number, x: number, y: number) => {
      plot.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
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
