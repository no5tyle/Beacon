import { expect, test } from '@playwright/test';
import { fakeTerrain, logIn, navigate } from './terrain.js';

test('Youth lists the youth by patrol, leaders first, and each opens their details', async ({
	page
}) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	await expect(page.locator('h2')).toHaveText('Youth');
	await expect(page.locator('.unit-line')).toHaveText('Mt Example Scouts · 4 youth');
	const patrols = page.locator('section.patrol');
	await expect(patrols.locator('h3')).toHaveText(['Kookaburra', 'Wombat']);
	const kookaburra = patrols.filter({ hasText: 'Kookaburra' });
	await expect(kookaburra.locator('.patrol-head')).toContainText('2 youth');
	await expect(kookaburra.locator('.youth .strong')).toHaveText(['Ava Nguyen', 'Liam Smith']);
	await expect(patrols.filter({ hasText: 'Wombat' }).locator('.youth .strong')).toHaveText([
		'Mia Brown',
		'Noah Jones'
	]);
	const cards = page.locator('.youth');
	await expect(cards.first().locator('.duty')).toHaveText('PL');
	// On the Unit Council: spelt out where there's room, shortened on a phone so the move up badge fits
	const council = cards.first().locator('.council');
	await expect(council).toHaveAccessibleName('On the Unit Council');
	await expect(council).toHaveText(page.viewportSize()!.width <= 480 ? 'UC' : 'Council', {
		useInnerText: true
	});
	// The patrol's average and who's moving up, once the unit's progress has loaded
	await expect(kookaburra.locator('.summary')).toContainText('1 moving up within 6 months');
	await expect(kookaburra.locator('.summary')).toContainText(/Australian Scout Award average \d+%/);

	await cards.first().click();
	await expect(page.locator('h2')).toHaveText('Ava Nguyen');
	await expect(page).toHaveURL(/\/progress\/unit-1-m0\/$/);
});

test("each youth's award progress and logbook show once the unit's progress has loaded", async ({
	page
}) => {
	await fakeTerrain(page);
	await logIn(page);
	// Insights loads the unit's progress; the list then has it without asking Terrain again
	await navigate(page, 'insights/');
	await expect(page.locator('.insights-summary')).toContainText('4 youth');
	await navigate(page, 'progress/');
	const ava = page.locator('.youth', { hasText: 'Ava Nguyen' });
	await expect(ava.locator('.award')).toContainText('Australian Scout Award 48%');
	await expect(ava.getByLabel('9 nights camped')).toBeVisible();
	await expect(ava.getByLabel('42 km hiked')).toBeVisible();
	// The same as on her details
	await ava.click();
	await expect(page.locator('.summary-tile').first()).toContainText('48%');
});

test('youth details: who they are, next steps, awards and records', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	await page.locator('.youth').first().click();

	await expect(page.locator('.person-facts')).toContainText(
		'Kookaburra · PL · Unit Council · No. 100'
	);
	await expect(page.locator('.summary-tile').nth(1)).toContainText('Milestone 2');
	await expect(page.locator('.summary-tile').nth(3)).toContainText(/Nights camped\s*9/);
	await expect(page.locator('.summary-tile').nth(3)).toContainText('42 km hiked');

	// Next steps: what's outstanding, each stage with its own way to record it
	await expect(page.getByRole('tab', { name: 'Next steps' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	// By stream, then stage, lowest first
	await expect(page.locator('.stage-detail summary')).toHaveText([
		/Bushcraft 3\s*not started/,
		/Bushwalking 4\s*4\/7 done/,
		/Camping 4\s*not started/
	]);
	await expect(page.getByRole('heading', { name: "Themes in what's missing" })).toBeVisible();

	// Awards: each milestone once, its activities folded away, and the award as one checklist
	await page.getByRole('tab', { name: 'Awards' }).click();
	const milestones = page.locator('.milestone');
	await expect(milestones.first()).toContainText(/Milestone 1\s*Awarded \d\d\/\d\d\/\d\d/);
	await expect(milestones.nth(1)).toContainText('In Progress');
	await expect(milestones.nth(1).locator('.need-row')).toHaveCount(5);
	// The award shows its percentage and checklist, without a points breakdown
	await expect(page.locator('.tab-panel.shown')).not.toContainText(/Essentials [\d.]+\/[\d.]+/);
	await milestones.nth(1).getByText('Activities (8)').click();
	await expect(milestones.nth(1)).toContainText('Cooking night 1');
	await expect(milestones.nth(1)).toContainText('Personal Growth');
	const checklist = page.locator('.checklist');
	await expect(
		checklist.locator('.task.done', { hasText: 'Personal development course' })
	).toContainText(/\d\d\/\d\d\/\d\d/);
	await expect(
		checklist.locator('.task:not(.done)', { hasText: 'Adventurous Journey' })
	).toHaveCount(1);

	// Records: OAS stages as a grid, special interest areas and the logbook
	await page.getByRole('tab', { name: 'Records' }).click();
	await expect(
		page.getByRole('img', { name: /^Bushwalking Stage 1, Awarded, \d\d\/\d\d\/\d\d$/ })
	).toBeVisible();
	await expect(page.getByRole('img', { name: 'Bushwalking Stage 4, Started' })).toBeVisible();
	// Non-core streams show once asked for
	await expect(page.locator('.oas-stream', { hasText: 'Cycling' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Options' }).click();
	await page.getByLabel('Include non-core OAS').check();
	await expect(page.locator('.oas-stream', { hasText: 'Cycling' })).toHaveCount(1);
	await expect(page.locator('.sia')).toHaveCount(2);
	await expect(page.locator('.stats')).toContainText(/Kilometres hiked\s*42/);

	await page.locator('.back-link', { hasText: 'Youth' }).click();
	await expect(page.locator('h2')).toHaveText('Youth');
});

test('milestones just say Completed once all three are awarded', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m3/');
	await expect(page.locator('.summary-tile').nth(1)).toHaveText(/Milestones\s*Completed/);
	await page.getByRole('tab', { name: 'Awards' }).click();
	const milestones = page.locator('.tab-panel.shown section').first();
	await expect(milestones).toHaveText(/^\s*Completed\s*$/);
	await expect(page.locator('.milestone')).toHaveCount(0);
});

test('a youth member sees their own progress, and can record their own OAS from it', async ({
	page
}) => {
	await fakeTerrain(page, { youth: true });
	await logIn(page);
	// Straight to their own page, not a list
	await expect(page).toHaveURL(/\/progress\/unit-1-m0\/$/);
	await expect(page.locator('h2')).toHaveText('Ava Nguyen');
	await expect(page.locator('.stage-detail').first()).toBeVisible();
	await expect(page.locator('main a[href$="/progress/unit-1-m0/record-oas/"]')).toHaveCount(1);
	await expect(page.getByRole('link', { name: 'Record statements' }).first()).toBeVisible();
});

test("the list shows the same award progress as each youth's own page", async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	const cards = page.locator('.youth');
	// Mia's Milestones 1 and 2 aren't required of her, and count as done on both
	await expect(cards.locator('.award')).toHaveCount(4);
	const names = await cards.locator('.strong').allInnerTexts();
	for (const name of names) {
		const card = cards.filter({ hasText: name });
		const listed = (await card.locator('.award').innerText()).match(/(\d+)%/)?.[1];
		await card.click();
		await expect(page.locator('.summary-value').first()).toHaveText(`${listed}%`);
		await page.goBack();
	}
});

test('every milestone in progress shows what it still needs', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m1/');
	await page.getByRole('tab', { name: 'Awards' }).click();
	const milestones = page.locator('.milestone');
	await expect(milestones).toHaveCount(2);
	const first = milestones.filter({ hasText: 'Milestone 1' });
	const second = milestones.filter({ hasText: 'Milestone 2' });
	await expect(first.locator('.need-row')).toHaveCount(5);
	await expect(first.locator('.need-row', { hasText: 'Outdoors' })).toContainText('1/6');
	await expect(second.locator('.need-row')).toHaveCount(5);
	await expect(second.locator('.need-row', { hasText: 'Community' })).toContainText('2/5');
	await expect(second.locator('.need-row', { hasText: 'Lead' })).toContainText('1/4');
});

test('each youth shows how long until they move up', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	// Ava is 14 years 10 months: two months to go, so it stands out
	const ava = page.locator('.youth', { hasText: 'Ava Nguyen' }).locator('.move-up');
	await expect(ava).toHaveText(/^Moves up in (1|2)m$/);
	await expect(ava).not.toHaveClass(/badge-plain|badge-warning|badge-info/);
	// Further off, it's quieter
	await expect(page.locator('.youth', { hasText: 'Noah Jones' }).locator('.move-up')).toHaveClass(
		/badge-plain/
	);
});

test("while the unit's progress loads, Progress shows how far through the youth it is", async ({
	page
}) => {
	await fakeTerrain(page);
	// Each youth's records come slowly, so the load can be seen
	await page.route('**/members/*/achievements*', async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 400));
		await route.fallback();
	});
	await logIn(page);
	await navigate(page, 'progress/');
	const loading = page.locator('.youth-load');
	await expect(loading).toContainText(/Loading award progress for youth \d of 4 from Terrain/);
	// Gone once loaded, with each youth's award progress showing
	await expect(loading).toHaveCount(0, { timeout: 20000 });
	await expect(page.locator('.youth .award')).toHaveCount(4);
});

test('a move up badge without room beside the name shows just the time', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	const ava = page.locator('.youth', { hasText: 'Ava Nguyen' }).locator('.move-up');
	await expect(ava).toHaveText(/^Moves up in (1|2)m$/);
	// Narrow enough that "Ava Nguyen PL UC" leaves no room for the full badge
	await page.setViewportSize({ width: 280, height: 700 });
	await expect(ava).toHaveText(/^(1|2)m$/);
	await expect(ava).toHaveAttribute('title', /^Moves up in (1|2)m$/);
	await page.setViewportSize({ width: 1000, height: 700 });
	await expect(ava).toHaveText(/^Moves up in (1|2)m$/);
});

test("a youth's page shares a Reference link listing every statement they still have to do", async ({
	page
}) => {
	await page.addInitScript(() => {
		const win = window as unknown as { shared?: ShareData };
		navigator.share = (data?: ShareData) => {
			win.shared = data;
			return Promise.resolve();
		};
	});
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m0/');
	await page.getByRole('button', { name: "Share what's missing" }).click();
	const shared = await page.waitForFunction(
		() => (window as unknown as { shared?: ShareData }).shared
	);
	const data = (await shared.jsonValue()) as ShareData;
	expect(data.title).toBe('Ava\'s "I" statements to do');
	const count = Number(/^(\d+) "I" statements Ava still has to do/.exec(data.text ?? '')?.[1]);
	expect(count).toBeGreaterThan(0);
	// Only the statements in the link, nothing about Ava
	expect(data.url).toMatch(/\/reference\/\?list=/);
	expect(data.url).not.toMatch(/Ava|unit-1-m0/);

	// Opened, the Reference lists just those statements
	await page.goto(data.url!);
	await expect(page.locator('.statement')).toHaveCount(count);
	await expect(page.locator('.statement').first()).toContainText('I can');
});
