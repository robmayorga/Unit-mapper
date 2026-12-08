import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTestPng } from './png';

const dot = '\u00b7';
const dash = '\u2013';
const artifacts = join(dirname(fileURLToPath(import.meta.url)), '..', 'artifacts');

test.beforeAll(() => {
  mkdirSync(artifacts, { recursive: true });
});

test('operator can map a unit, span decks, search, and round-trip a backup', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('./');
  await expect(page.getByText('UNIT MAPPER')).toBeVisible();
  await expect(page.getByText(/example data/i)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Grade' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Deck 1' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Deck 2' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Deck 3' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Roof' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Legend' })).toContainText('Pump');
  await expect(page.getByRole('list', { name: 'Legend' })).toContainText('Stairs');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 1 ${dot} Grade`);

  await test.step('rename the module and a deck', async () => {
    await openModules(page);
    await page.getByRole('button', { name: 'Rename module' }).click();
    await page.getByRole('dialog', { name: 'Rename module' }).getByLabel('Name').fill('Module 3');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Grade`);

    await openModules(page);
    await page.getByRole('button', { name: 'Rename Deck 2' }).click();
    await page.getByRole('dialog', { name: 'Rename deck' }).getByLabel('Name').fill('Deck 2 (Mezzanine)');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Deck 2 (Mezzanine)`);
  });

  await test.step('edit a side name and keep it across reload', async () => {
    await page.getByRole('button', { name: 'South side, Road side' }).click();
    const dialog = page.getByRole('dialog', { name: 'Side names' });
    await dialog.getByLabel('South').fill('Cooling bay');
    await dialog.getByRole('button', { name: 'Save side names' }).click();
    await expect(page.getByRole('button', { name: 'South side, Cooling bay' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Deck 2 (Mezzanine)`);
    await expect(page.getByRole('button', { name: 'South side, Cooling bay' })).toBeVisible();
    await page.getByRole('button', { name: 'South side, Cooling bay' }).click();
    const again = page.getByRole('dialog', { name: 'Side names' });
    await again.getByLabel('South').fill('Road side');
    await again.getByRole('button', { name: 'Save side names' }).click();
    await expect(page.getByRole('button', { name: 'South side, Road side' })).toBeVisible();
  });

  await test.step('reject an empty tag, then place the deck', async () => {
    await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
    await expect(page.getByText('Tap the map to place it')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel adding equipment' }).click();
    await expect(page.getByText('Tap the map to place it')).toBeHidden();

    await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
    await clickMap(page, 0.2, 0.22);
    await expect(page.getByRole('dialog', { name: 'New equipment' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Instrument', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Other', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stairs / ladder', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Add a tag, like P-301A.');
    await page.getByLabel('Tag').fill('SS-210');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Pick a type.');
    await page.getByRole('button', { name: 'Safety shower', exact: true }).click();
    await page.getByLabel('Description').fill('Safety shower');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(marker(page, 'SS-210')).toBeVisible();

    await addEquipment(page, { x: 0.4, y: 0.34, tag: 'E-302', type: 'Exchanger', description: 'Condenser' });
    await addEquipment(page, {
      x: 0.7,
      y: 0.24,
      tag: 'P-301A',
      type: 'Pump',
      description: 'Feed pump',
      note: 'Spare P-301B sits beside it.',
    });
    await addEquipment(page, { x: 0.84, y: 0.36, tag: 'P-301B', type: 'Pump', description: 'Spare' });
    await addEquipment(page, { x: 0.55, y: 0.5, tag: 'FV-310', type: 'Control valve', description: 'Feed control' });
    await addEquipment(page, { x: 0.26, y: 0.56, tag: 'V-303', type: 'Vessel / drum', description: 'Reflux drum' });
    await addEquipment(page, { x: 0.68, y: 0.64, tag: 'FE-210', type: 'Fire protection', description: 'Extinguisher' });
    await addEquipment(page, { x: 0.16, y: 0.78, tag: 'FM-210', type: 'Fire protection', description: 'Firewater monitor' });
    await addEquipment(page, { x: 0.8, y: 0.78, tag: 'ST-1', type: 'Stairs / ladder', description: 'Stairway' });
  });

  await test.step('a column is one record across Grade through Deck 3', async () => {
    await page.getByRole('tab', { name: 'Grade', exact: true }).click();
    await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
    await clickMap(page, 0.5, 0.16);
    await page.getByLabel('Tag').fill('C-101');
    await page.getByRole('button', { name: 'Vessel / drum', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Spans decks' }).check();
    await page.getByRole('radio', { name: 'From Grade' }).click();
    await page.getByRole('radio', { name: 'Through Deck 3' }).click();
    await expect(page.locator('#span-summary')).toContainText(`G${dash}D3`);
    await expect(page.locator('#span-summary')).toContainText('Drawn solid on Grade');
    await page.getByLabel('Description').fill('Fractionator column');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const home = marker(page, 'C-101');
    await expect(home).toHaveAttribute('data-passthrough', '0');
    await expect(home.locator('.marker-badge')).toHaveCount(0);
    await expect(page.locator('#detail-span')).toHaveText(`Spans Grade${dash}Deck 3`);
    await expect(page.locator('#detail-zone')).toHaveText('Grade, North side');

    await page.getByRole('tab', { name: 'Deck 1', exact: true }).click();
    const passing = marker(page, 'C-101');
    await expect(passing).toHaveAttribute('data-passthrough', '1');
    await expect(passing.locator('.marker-badge')).toHaveText(`G${dash}D3`);
    await selectMarker(page, 'C-101');
    await expect(page.locator('#detail-span')).toHaveText(`Passes through ${dot} Grade${dash}Deck 3`);
    await expect(page.locator('#detail-tag')).toHaveText('C-101');

    await page.getByRole('tab', { name: 'Deck 3', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '1');
    await page.getByRole('tab', { name: 'Roof', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveCount(0);

    const copies = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('unit-mapper');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const items = await new Promise<Array<{ tag: string }>>((resolve, reject) => {
        const tx = db.transaction('equipment');
        const req = tx.objectStore('equipment').getAll();
        req.onsuccess = () => resolve(req.result as Array<{ tag: string }>);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return items.filter((item) => item.tag === 'C-101').length;
    });
    expect(copies).toBe(1);
  });

  await test.step('editing or moving the column updates every deck', async () => {
    await page.getByRole('tab', { name: 'Deck 1', exact: true }).click();
    await selectMarker(page, 'C-101');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Description').fill('Fractionator column A');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('tab', { name: 'Grade', exact: true }).click();
    await selectMarker(page, 'C-101');
    await expect(page.locator('#detail-desc')).toHaveText('Fractionator column A');
  });

  await test.step('a deck added between the ends is part of the span', async () => {
    await openModules(page);
    await page.getByRole('button', { name: 'Add deck' }).click();
    await page.getByRole('dialog', { name: 'New deck' }).getByLabel('Name').fill('Platform');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await openModules(page);
    await page.getByRole('button', { name: 'Move Platform up' }).click();
    await expect.poll(async () => page.locator('.deck-admin-name').allTextContents()).toEqual([
      'Grade',
      'Deck 1',
      'Deck 2 (Mezzanine)',
      'Deck 3',
      'Platform',
      'Roof',
    ]);
    await page.getByRole('button', { name: 'Move Platform up' }).click();
    await expect.poll(async () => page.locator('.deck-admin-name').allTextContents()).toEqual([
      'Grade',
      'Deck 1',
      'Deck 2 (Mezzanine)',
      'Platform',
      'Deck 3',
      'Roof',
    ]);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('tab', { name: 'Platform', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '1');
    await expect(marker(page, 'C-101').locator('.marker-badge')).toHaveText(`G${dash}D3`);
    await openModules(page);
    await page.getByRole('button', { name: 'Remove Platform' }).click();
    await expect(page.getByRole('dialog')).toContainText(/span/i);
    await page.getByRole('button', { name: 'Remove deck' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('tab', { name: 'Platform' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Deck 3', exact: true }).click();
    await expect(marker(page, 'C-101').locator('.marker-badge')).toHaveText(`G${dash}D3`);
  });

  await test.step('edit a pump, attach a resized photo, and shoot the main screens', async () => {
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await selectMarker(page, 'P-301A');
    await expect(page.locator('#detail-zone')).toContainText('NE corner');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Description').fill('Feed pump A');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('#detail-desc')).toHaveText('Feed pump A');

    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add photo' }).click();
    await page.getByRole('button', { name: 'Choose from library' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'column-shot.png',
      mimeType: 'image/png',
      buffer: makeTestPng(2000, 1000),
    });
    await expect(page.locator('.detail img')).toBeVisible();
    await expect(page.getByText('Photo saved on this phone.')).toBeHidden();
    const photos = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('unit-mapper');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const rows = await new Promise<Array<{ blob: Blob }>>((resolve, reject) => {
        const tx = db.transaction('photos');
        const req = tx.objectStore('photos').getAll();
        req.onsuccess = () => resolve(req.result as Array<{ blob: Blob }>);
        req.onerror = () => reject(req.error);
      });
      const info = [];
      for (const row of rows) {
        const bitmap = await createImageBitmap(row.blob);
        info.push({ w: bitmap.width, h: bitmap.height, type: row.blob.type });
        bitmap.close();
      }
      db.close();
      return info;
    });
    expect(photos).toHaveLength(1);
    expect(photos[0].type).toBe('image/jpeg');
    expect(photos[0].w).toBe(1280);
    expect(photos[0].h).toBe(640);

    await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
    await expect(page.getByText('Tap the map to place it')).toBeVisible();
    await page.screenshot({ path: join(artifacts, 'deck-map.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Cancel adding equipment' }).click();

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Search equipment').fill('30');
    await expect(page.getByText('4 RESULTS')).toBeVisible();
    await page.getByRole('button', { name: `P-301A ${dot} Module 3 ${dot} Deck 2 (Mezzanine)`, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Open full map' })).toBeVisible();
    await page.screenshot({ path: join(artifacts, 'search.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Open full map' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Deck 2 (Mezzanine)`);
    await expect(page.locator('#detail-tag')).toHaveText('P-301A');

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Search equipment').fill('C-101');
    const columnResult = `C-101 ${dot} Module 3 ${dot} Grade${dash}Deck 3`;
    await expect(page.getByRole('button', { name: columnResult, exact: true })).toBeVisible();
    await page.screenshot({ path: join(artifacts, 'search-span.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Open full map' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Grade`);
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '0');

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByLabel('Search equipment').fill('ladder');
    await expect(page.getByRole('button', { name: new RegExp(`ST-1 ${dot}`) })).toBeVisible();
    await page.getByLabel('Search equipment').fill('vessel');
    await expect(page.getByRole('button', { name: new RegExp(`V-303 ${dot}`) })).toBeVisible();
    await expect(page.getByRole('button', { name: columnResult, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back to map' }).click();

    await page.getByRole('tab', { name: 'Deck 1', exact: true }).click();
    await selectMarker(page, 'C-101');
    await expect(page.locator('#detail-span')).toContainText('Passes through');
    await page.screenshot({ path: join(artifacts, 'passes-through.png'), animations: 'disabled' });
  });

  await test.step('move a pump, switch decks, and reload', async () => {
    await page.getByRole('tab', { name: 'Deck 1', exact: true }).click();
    const before = await marker(page, 'C-101').getAttribute('data-x');
    await dragMarker(page, 'C-101', 0.48, 0.42);
    await expect.poll(async () => marker(page, 'C-101').getAttribute('data-x')).not.toBe(before);
    const columnX = await marker(page, 'C-101').getAttribute('data-x');
    const columnY = await marker(page, 'C-101').getAttribute('data-y');
    expect(Number(columnX)).toBeGreaterThan(0.4);
    expect(Number(columnX)).toBeLessThan(0.56);
    expect(Number(columnY)).toBeGreaterThan(0.34);
    expect(Number(columnY)).toBeLessThan(0.5);
    await page.getByRole('tab', { name: 'Grade', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveAttribute('data-x', columnX!);
    await expect(marker(page, 'C-101')).toHaveAttribute('data-y', columnY!);
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '0');

    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await selectMarker(page, 'P-301A');
    await dragMarker(page, 'P-301A', 0.5, 0.5);
    await expect(page.locator('#detail-zone')).toContainText('Center');
    const pumpX = await marker(page, 'P-301A').getAttribute('data-x');
    await page.getByRole('tab', { name: 'Deck 1', exact: true }).click();
    await expect(marker(page, 'P-301A')).toHaveCount(0);
    await expect(marker(page, 'C-101')).toBeVisible();
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await expect(marker(page, 'P-301A')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Deck 2 (Mezzanine)`);
    await expect(page.getByRole('button', { name: 'South side, Road side' })).toBeVisible();
    await expect(marker(page, 'P-301A')).toHaveAttribute('data-x', pumpX!);
    await expect(page.locator('#detail-tag')).toHaveText('P-301A');
    await expect(page.locator('#detail-desc')).toHaveText('Feed pump A');
    await expect(page.locator('.detail img')).toBeVisible();
    await expect(page.locator('#detail-zone')).toContainText('Center');
  });

  await test.step('export, merge, and replace', async () => {
    await openModules(page);
    await page.getByRole('button', { name: 'Back up this phone' }).click();
    await expect(page.getByRole('button', { name: 'Save or share' })).toBeVisible({ timeout: 20_000 });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save or share' }).click();
    const download = await downloadPromise;
    const backupPath = test.info().outputPath('backup.json');
    await download.saveAs(backupPath);
    const raw = JSON.parse(readFileSync(backupPath, 'utf8')) as {
      app: string;
      version: number;
      modules: Array<{ name: string; decks: Array<{ id: string; name: string }> }>;
      equipment: Array<{ tag: string; deckId: string; spanStartDeckId: string; spanEndDeckId: string }>;
      photos: unknown[];
    };
    expect(raw.app).toBe('unit-mapper');
    expect(raw.version).toBe(1);
    expect(raw.photos.length).toBeGreaterThan(0);
    const column = raw.equipment.find((item) => item.tag === 'C-101');
    const module = raw.modules.find((entry) => entry.name === 'Module 3');
    expect(column && module).toBeTruthy();
    const deckName = (id: string) => module!.decks.find((deck) => deck.id === id)?.name;
    expect(deckName(column!.spanStartDeckId)).toBe('Grade');
    expect(deckName(column!.spanEndDeckId)).toBe('Deck 3');
    expect(column!.deckId).toBe(column!.spanStartDeckId);
    expect(raw.equipment.filter((item) => item.tag === 'C-101')).toHaveLength(1);

    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await addEquipment(page, { x: 0.42, y: 0.84, tag: 'TEMP-9', type: 'Other', description: 'Temporary' });
    await openModules(page);
    await chooseBackup(page, backupPath);
    await page.getByRole('button', { name: 'Merge', exact: true }).click();
    await expect(page.getByText('Backup merged.')).toBeVisible();
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await expect(marker(page, 'TEMP-9')).toBeVisible();
    await expect(marker(page, 'C-101')).toBeVisible();

    await openModules(page);
    await chooseBackup(page, backupPath);
    await page.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(page.getByText('Backup loaded.')).toBeVisible();
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await expect(marker(page, 'TEMP-9')).toHaveCount(0);
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '1');
    await expect(marker(page, 'C-101').locator('.marker-badge')).toHaveText(`G${dash}D3`);
    await selectMarker(page, 'P-301A');
    await expect(page.locator('.detail img')).toBeVisible();
    await expect(page.locator('#detail-desc')).toHaveText('Feed pump A');
  });

  await test.step('extend the column to the roof, then remove that deck', async () => {
    await page.getByRole('tab', { name: 'Grade', exact: true }).click();
    await selectMarker(page, 'C-101');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('radio', { name: 'Through Roof' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('tab', { name: 'Roof', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '1');
    await expect(marker(page, 'C-101').locator('.marker-badge')).toHaveText(`G${dash}R`);
    await openModules(page);
    await page.getByRole('button', { name: 'Remove Roof' }).click();
    await page.getByRole('button', { name: 'Remove deck' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('tab', { name: 'Roof' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Deck 3', exact: true }).click();
    await expect(marker(page, 'C-101').locator('.marker-badge')).toHaveText(`G${dash}D3`);
    await page.getByRole('tab', { name: 'Grade', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveAttribute('data-passthrough', '0');
  });

  await test.step('delete equipment and a module', async () => {
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await selectMarker(page, 'ST-1');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Delete item' }).click();
    await expect(marker(page, 'ST-1')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Deck 1', exact: true }).click();
    await selectMarker(page, 'C-101');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText(`Grade${dash}Deck 3`);
    await page.getByRole('button', { name: 'Delete item' }).click();
    await expect(marker(page, 'C-101')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await expect(marker(page, 'C-101')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Grade', exact: true }).click();
    await expect(marker(page, 'C-101')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Deck 2 (Mezzanine)' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Deck 2 (Mezzanine)`);
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Module 3 ${dot} Deck 2 (Mezzanine)`);
    await expect(marker(page, 'ST-1')).toHaveCount(0);
    await expect(marker(page, 'C-101')).toHaveCount(0);
    await expect(marker(page, 'P-301A')).toBeVisible();

    await openModules(page);
    await page.getByRole('button', { name: 'New module' }).click();
    await page.getByRole('dialog', { name: 'New module' }).getByLabel('Name').fill('Temp module');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(new RegExp(`Temp module ${dot}`));
    await openModules(page);
    await page.getByRole('button', { name: 'Delete module' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete Temp module?' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete module' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Module 3');
    await openModules(page);
    await expect(page.getByRole('button', { name: 'Temp module', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Done' }).click();
  });
});

function marker(page: Page, tag: string): Locator {
  return page.locator(`#map-plot .marker[data-tag="${tag}"]`);
}

/** Open a tag's card. A second tap on the open tag closes it, so don't tap again when it is already open. */
async function selectMarker(page: Page, tag: string): Promise<void> {
  const open = (await page.locator('#detail-tag').count()) > 0
    ? await page.locator('#detail-tag').textContent()
    : '';
  if (open !== tag) await marker(page, tag).click();
  await expect(page.locator('#detail-tag')).toHaveText(tag);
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
  item: { x: number; y: number; tag: string; type: string; description: string; note?: string },
): Promise<void> {
  await page.getByRole('button', { name: '+ Add equipment', exact: true }).click();
  await clickMap(page, item.x, item.y);
  await page.getByLabel('Tag').fill(item.tag);
  await page.getByRole('button', { name: item.type, exact: true }).click();
  await page.getByLabel('Description').fill(item.description);
  if (item.note) await page.getByLabel('Note').fill(item.note);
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

async function chooseBackup(page: Page, backupPath: string): Promise<void> {
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(backupPath);
  await expect(page.getByRole('dialog', { name: 'Restore backup' })).toBeVisible();
}
