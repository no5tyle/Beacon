// A roundup: a few youth, a themed set of statements from the stages they're working on, worked through
// youth by youth or statement by statement, saving as each is finished with
import { expect, test, type Page } from '@playwright/test';
import { fakeTerrain, logIn, navigate } from './terrain.js';

const saves = (writes: { request: string; body: unknown }[]) =>
	writes.filter(
		(w) => w.request.startsWith('POST achievements') || w.request.startsWith('PUT achievements')
	);
const answered = (body: unknown) =>
	Object.entries((body as { answers?: Record<string, unknown> }).answers ?? {})
		.filter(([key, value]) => value === true && !key.includes('_verif'))
		.map(([key]) => key);

async function chooseStatements(page: Page) {
	await page.getByRole('button', { name: 'Choose statements' }).click();
	await expect(page.locator('.stage-card').first()).toBeVisible();
}

test('works through a theme youth by youth, saving each as they move on', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	await page.getByRole('link', { name: 'Roundup' }).click();
	await expect(page.locator('h2')).toHaveText('Roundup');
	await page.getByLabel('Ava Nguyen').check();
	await page.getByLabel('Liam Smith').check();
	await chooseStatements(page);

	// The stages each is working on: those started and still open, and the next in each core stream
	await expect(page.locator('.stage-head')).toHaveText([
		/Bushcraft Stage 2\s*Liam/,
		/Bushcraft Stage 3\s*Ava/,
		/Bushwalking Stage 3\s*Liam/,
		/Bushwalking Stage 4\s*Ava/,
		/Camping Stage 2\s*Liam/,
		/Camping Stage 4\s*Ava/
	]);
	// Themes are folded away until wanted
	await expect(page.getByRole('button', { name: /^Knots & Lashings/ })).toBeHidden();
	await expect(page.locator('.theme-filter summary')).toContainText('All');
	// A theme shows only its statements anyone still needs (Liam has all of Bushcraft 2), to pick from
	await page.getByText('Show by theme').click();
	await page.getByRole('button', { name: /^Knots & Lashings/ }).click();
	await expect(page.locator('.stage-card .pick-row')).toHaveCount(5);
	await expect(page.locator('.stage-card .pick-row').first()).toContainText('reef knot');
	await expect(page.locator('.theme-filter summary')).toContainText('Knots & Lashings');
	await expect(page.locator('.action-bar')).toContainText('0 statements');
	await page.locator('.stage-card .pick-row input').first().check();
	await expect(page.locator('.action-bar')).toContainText('1 statement');
	await page.getByRole('button', { name: 'Select all shown' }).click();
	await expect(page.locator('.action-bar')).toContainText('5 statements');
	// All shows every statement again, with what's picked kept
	await page.getByRole('button', { name: 'All', exact: true }).click();
	await expect(page.locator('.stage-card .pick-row')).toHaveCount(42);
	await expect(page.locator('.action-bar')).toContainText('5 statements');
	await page.getByRole('button', { name: 'Work through' }).click();

	// Ava first: her three stages' knots
	await page.getByRole('tab', { name: 'By youth' }).click();
	await expect(page.locator('.work-head h3')).toHaveText('Ava Nguyen');
	const rows = page.locator('.pick-row');
	await expect(rows).toHaveCount(3);
	await rows.nth(0).locator('input').check();
	await rows.nth(2).locator('input').check();
	await expect(page.locator('.action-bar')).toContainText('2 ticks to save');
	expect(saves(terrain.writes)).toHaveLength(0);

	// Moving on saves hers: one save for each stage with something ticked
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('.work-head h3')).toHaveText('Liam Smith');
	expect(saves(terrain.writes).map((w) => answered(w.body))).toEqual([
		expect.arrayContaining(['bushcraft_3_knots']),
		expect.arrayContaining(['camping_4_knots'])
	]);

	// Liam: everything, then finish, saving his
	await page.getByRole('button', { name: 'Tick all' }).click();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.summary')).toBeVisible();
	expect(saves(terrain.writes)).toHaveLength(4);
	await expect(page.locator('.summary-youth', { hasText: 'Ava Nguyen' })).toContainText(
		'Bushcraft Stage 3'
	);
	await expect(page.locator('.summary-youth', { hasText: 'Ava Nguyen' })).not.toContainText(
		'Bushwalking Stage 4'
	);
	await expect(page.locator('.summary-youth', { hasText: 'Liam Smith' }).locator('li')).toHaveCount(
		2
	);
	// Liam's Bushcraft 2 was already all done: it can go to the Unit Council from here
	await expect(page.locator('.ready')).toContainText("Liam's Bushcraft Stage 2");
	await page.getByRole('button', { name: 'Submit 1 for review' }).click();
	await expect(page.locator('.result-row')).toContainText('Submitted for review');
});

test('works through statement by statement, saving them together at the end', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m0/');
	await page.getByRole('tab', { name: 'Records' }).click();
	await page.getByRole('link', { name: 'Roundup' }).click();
	// Ava is already chosen
	await expect(page.getByLabel('Ava Nguyen')).toBeChecked();
	await page.getByLabel('Liam Smith').check();
	await chooseStatements(page);
	const bushwalking = (stage: number) =>
		page.locator('.stage-card', { hasText: `Bushwalking Stage ${stage}` });
	// Picked one by one: the review statement on Ava's Bushwalking 4, and the knots and review ones on
	// Liam's Bushwalking 3. Ava has Bushwalking 4's map statement already, so it can't be picked for her
	await expect(bushwalking(4).getByLabel(/I can use a map and compass/)).toBeDisabled();
	await bushwalking(4)
		.getByLabel(/I can talk about what went well/)
		.check();
	await bushwalking(3)
		.getByLabel(/I can tie a reef knot/)
		.check();
	await bushwalking(3)
		.getByLabel(/I can talk about what went well/)
		.check();
	await page.getByRole('button', { name: 'Work through' }).click();

	await page.getByRole('tab', { name: 'By statement' }).click();
	await expect(page.locator('.statement')).toHaveText('I can tie a reef knot and a clove hitch.');
	await expect(page.locator('.work-head')).toContainText('Bushwalking Stage 3');
	await expect(page.locator('.work-head')).toContainText('1 of 3');
	// Only the youth working on that stage
	await expect(page.locator('.pick-row')).toHaveText([/Liam Smith/]);
	await page.getByRole('button', { name: 'Tick everyone' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('.statement')).toHaveText(
		'I can talk about what went well and what I would change.'
	);
	await page.getByLabel('Liam Smith').check();
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('.work-head')).toContainText('Bushwalking Stage 4');
	await page.getByLabel('Ava Nguyen').check();

	// Nothing's saved while moving between statements: the ticks wait, and going back keeps them
	expect(saves(terrain.writes)).toHaveLength(0);
	await page.getByRole('button', { name: 'Previous' }).click();
	await expect(page.getByLabel('Liam Smith')).toBeChecked();
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByRole('button', { name: 'Save 3 ticks now' })).toBeVisible();

	// Finish saves them together: one save for each youth and stage, Liam's with both statements
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.summary')).toBeVisible();
	const done = saves(terrain.writes);
	expect(done.map((w) => w.request)).toEqual([
		expect.stringContaining('unit-1-m0'),
		expect.stringContaining('unit-1-m1')
	]);
	expect(answered(done[0].body)).toContain('bushwalking_4_review');
	expect(answered(done[1].body)).toEqual(
		expect.arrayContaining(['bushwalking_3_knots', 'bushwalking_3_review'])
	);
	await expect(page.locator('.summary-youth', { hasText: 'Liam Smith' }).locator('li')).toHaveCount(
		2
	);
});

test('by statement, Save now saves the ticks so far', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/roundup/?ids=unit-1-m1');
	await chooseStatements(page);
	await page.getByText('Show by theme').click();
	await page.getByRole('button', { name: /^Knots & Lashings/ }).click();
	await page.getByRole('button', { name: 'Select all shown' }).click();
	await page.getByRole('button', { name: 'Work through' }).click();
	await page.getByRole('tab', { name: 'By statement' }).click();
	await page.getByLabel('Liam Smith').check();
	await page.getByRole('button', { name: 'Save 1 tick now' }).click();
	await expect(page.locator('.pick-row', { hasText: 'Liam Smith' })).toContainText('Saved');
	expect(saves(terrain.writes)).toHaveLength(1);
	await expect(page.locator('.action-bar')).not.toContainText('to save');
});

test('a stage none of them is working on can be added, for all of them', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/roundup/?ids=unit-1-m0');
	await chooseStatements(page);
	await page.getByLabel('Add another stage').selectOption({ label: 'Cycling 2' });
	await expect(page.locator('.stage-card', { hasText: 'Cycling Stage 2' })).toBeVisible();
});

test('leaving with ticks not yet saved asks first', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/roundup/?ids=unit-1-m1');
	await chooseStatements(page);
	await page.getByText('Show by theme').click();
	await page.getByRole('button', { name: /^Knots & Lashings/ }).click();
	await page.getByRole('button', { name: 'Select all shown' }).click();
	await page.getByRole('button', { name: 'Work through' }).click();
	await page.getByRole('tab', { name: 'By statement' }).click();
	await page.getByLabel('Liam Smith').check();
	// Staying keeps the roundup and its tick
	page.once('dialog', (dialog) => {
		expect(dialog.message()).toContain('1 tick not saved to Terrain yet');
		void dialog.dismiss();
	});
	await page.evaluate(() => {
		const home = document.querySelector('a.brand')?.getAttribute('href') ?? '/';
		const link = document.createElement('a');
		link.href = home + 'insights/';
		document.body.appendChild(link);
		link.click();
		link.remove();
	});
	await expect(page.locator('h2')).toHaveText('Roundup');
	await expect(page.getByLabel('Liam Smith')).toBeChecked();
});

test('after finishing, the same statements with other youth, or the same youth with new statements', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/roundup/?ids=unit-1-m1');
	await chooseStatements(page);
	// Liam's Bushwalking 3 review statement
	await page
		.locator('.stage-card', { hasText: 'Bushwalking Stage 3' })
		.getByLabel(/I can talk about what went well/)
		.check();
	await page.getByRole('button', { name: 'Work through' }).click();
	await page.getByRole('tab', { name: 'By youth' }).click();
	await page.getByRole('button', { name: 'Tick all' }).click();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.summary')).toBeVisible();

	// The same statement, for Mia, who isn't working on that stage: it's offered for her all the same
	await page.getByRole('button', { name: 'Same statements, other youth' }).click();
	await expect(page.locator('.kept')).toContainText('Keeping the 1 statement');
	await expect(page.getByLabel('Liam Smith')).not.toBeChecked();
	await page.getByLabel('Mia Brown').check();
	await page.getByRole('button', { name: 'Work through' }).click();
	await expect(page.locator('.work-head h3')).toHaveText('Mia Brown');
	await expect(page.locator('.group-title')).toHaveText(['Bushwalking Stage 3']);
	await expect(page.locator('.pick-row')).toHaveText([/I can talk about what went well/]);
	await page.getByRole('button', { name: 'Tick all' }).click();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.summary-youth')).toHaveText([/Mia Brown/]);
	expect(saves(terrain.writes).map((w) => w.request)).toEqual([
		expect.stringContaining('unit-1-m1'),
		expect.stringContaining('unit-1-m2')
	]);

	// The same youth, Mia, choosing afresh from her stages as they now stand
	await page.getByRole('button', { name: 'Same youth, new statements' }).click();
	await expect(page.locator('.subtitle')).toHaveText('For Mia');
	await expect(page.locator('.action-bar')).toContainText('0 statements');
	await expect(
		page
			.locator('.stage-card', { hasText: 'Bushwalking Stage 3' })
			.getByLabel(/I can talk about what went well/)
	).toBeDisabled();
});

test('youth are listed by patrol, a whole patrol picked at once', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/roundup/');
	await expect(page.getByRole('tab', { name: 'By patrol' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	const wombat = page.getByRole('region', { name: 'Wombat' });
	await expect(page.locator('.patrol .group-title')).toHaveText(['Kookaburra', 'Wombat']);
	await expect(wombat.locator('.pick-row')).toHaveText([/Mia Brown/, /Noah Jones/]);
	await wombat.getByRole('button', { name: 'All Wombat' }).click();
	await expect(page.getByLabel('Mia Brown')).toBeChecked();
	await expect(page.getByLabel('Noah Jones')).toBeChecked();
	await expect(page.getByLabel('Ava Nguyen')).not.toBeChecked();
	await expect(page.locator('.action-bar')).toContainText('2 youth');
	// And again for none of them
	await wombat.getByRole('button', { name: 'None' }).click();
	await expect(page.locator('.action-bar')).toContainText('0 youth');

	// By name, everyone in one list, remembered for next time
	await page.getByRole('tab', { name: 'By name' }).click();
	await expect(page.locator('.pick-row')).toHaveText([
		/Ava Nguyen\s*Kookaburra/,
		/Liam Smith/,
		/Mia Brown\s*Wombat/,
		/Noah Jones/
	]);
	await navigate(page, 'insights/');
	await navigate(page, 'progress/roundup/');
	await expect(page.getByRole('tab', { name: 'By name' })).toHaveAttribute('aria-selected', 'true');
});

test('a whole stage can be picked at once, and unpicked', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/roundup/?ids=unit-1-m0');
	await chooseStatements(page);
	// Ava's Bushwalking 4 has three statements still to do of its seven
	await page.getByRole('button', { name: 'Select all of Bushwalking Stage 4' }).click();
	await expect(page.locator('.action-bar')).toContainText('3 statements');
	await expect(
		page.locator('.stage-card', { hasText: 'Bushwalking Stage 4' }).locator('input:checked')
	).toHaveCount(3);
	await page.getByRole('button', { name: 'Select none of Bushwalking Stage 4' }).click();
	await expect(page.locator('.action-bar')).toContainText('0 statements');
	// Within a theme filter, only the statements it shows
	await page.getByText('Show by theme').click();
	await page.getByRole('button', { name: /^Knots & Lashings/ }).click();
	await page.getByRole('button', { name: 'Select all of Bushwalking Stage 4' }).click();
	await expect(page.locator('.action-bar')).toContainText('1 statement');
});

test('Roundup is under Youth, and an old Record link still finds it', async ({
	page,
	isMobile
}) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'record/roundup/?ids=unit-1-m0');
	await expect(page).toHaveURL(/\/progress\/roundup\/\?ids=unit-1-m0$/);
	await expect(page.getByLabel('Ava Nguyen')).toBeChecked();
	// The Youth tab is current, and back goes to the Youth list
	const current = isMobile
		? page.locator('.tab-bar .tab.active')
		: page.locator('.side-link.active');
	await expect(current).toHaveText('Youth');
	await page.locator('.back-link', { hasText: 'Youth' }).click();
	await expect(page).toHaveURL(/\/progress\/$/);
});

test('Sign off on a youth’s page goes straight to their statements', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m0/');
	await page.getByRole('link', { name: 'Sign off' }).click();
	await expect(page).toHaveURL(/\/progress\/roundup\/\?ids=unit-1-m0&start=statements$/);
	await expect(page.locator('.subtitle')).toHaveText('For Ava');
	await expect(page.locator('.stage-head').first()).toContainText('Bushcraft Stage 3');
});
