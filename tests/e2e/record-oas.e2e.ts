import { expect, test } from '@playwright/test';
import { fakeTerrain, logIn, navigate } from './terrain.js';

test('records the rest of a stage for one youth, then submits it for review', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	// Leaders sign off from a youth's page now (see the next test); the page for one youth and stage is
	// still reached by its address, and is how youth record their own
	await navigate(page, 'progress/unit-1-m0/record-oas/?stream=bushwalking&stage=4');
	await expect(page.locator('h2')).toHaveText('Record OAS for Ava Nguyen');
	await expect(page.locator('#stage option:checked')).toHaveText('Bushwalking 4');
	await expect(page.getByText('4 of 7 done in Terrain')).toBeVisible();
	await expect(page.getByText('- verified by Sam Leader 01/09/2026').first()).toBeVisible();
	await expect(page.getByRole('button', { name: 'Submit for review' })).toBeDisabled();

	await page.getByRole('button', { name: 'Tick all remaining' }).click();
	await page.getByRole('button', { name: 'Save 3 to Terrain' }).click();
	await expect(page.locator('.confirm-box')).toContainText('Save to Terrain as Ava?');
	await expect(page.locator('.confirm-box')).toContainText(
		'Verified by Sam Leader (sam@example.com)'
	);
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Saved 3 statements to Terrain.');
	await expect(page.getByText('7 of 7 done in Terrain')).toBeVisible();

	// Saved as the youth: switched to their profile, then the record updated with every statement
	const save = terrain.writes.find((w) =>
		w.request.startsWith('PUT achievements/members/unit-1-m0')
	);
	expect(save, 'the record was updated').toBeTruthy();
	const answers = (save!.body as { answers: Record<string, unknown> }).answers;
	expect(answers['bushwalking_4_review']).toBe(true);
	expect(answers['bushwalking_4_review_verifierName']).toBe('Sam Leader');
	expect(answers['logbook_up_to_date']).toBe(true);
	expect(terrain.requests).toContain('POST members/members/unit-1-m0/assume-profiles');

	await page.getByRole('button', { name: 'Submit for review' }).click();
	await page.getByRole('button', { name: 'Yes, submit' }).click();
	await expect(page.locator('.alert-success')).toHaveText(
		'Submitted. It now needs approval by the Unit Council in Terrain.'
	);
	await expect(page.locator('.card-head .badge')).toHaveText(
		'Submitted, waiting for Unit Council review'
	);
	expect(terrain.writes.some((w) => w.request.endsWith('/submit-on-behalf'))).toBe(true);
});

test('a leader signs off one youth from their page: the statements ticked are signed off', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/');
	await page.locator('.youth').first().click();
	// Next steps' Record statements on a stage opens Sign off with them, on their stages
	await page.getByRole('link', { name: 'Record statements' }).first().click();
	await expect(page.locator('h2')).toHaveText('Sign off');
	await expect(page.locator('.subtitle')).toHaveText('For Ava');
	await page.getByRole('button', { name: 'Select all of Bushwalking Stage 4' }).click();
	// One youth: no working through, the statements picked are the ones they've shown
	await page.getByRole('button', { name: 'Sign off 3 statements' }).click();
	await expect(page.locator('.summary-youth', { hasText: 'Ava Nguyen' }).locator('li')).toHaveCount(
		3
	);
	const save = terrain.writes.find((w) =>
		w.request.startsWith('PUT achievements/members/unit-1-m0')
	);
	expect((save!.body as { answers: Record<string, unknown> }).answers).toMatchObject({
		bushwalking_4_knots: true,
		bushwalking_4_review: true,
		logbook_up_to_date: true
	});
	// Now complete, it can go to the Unit Council
	await expect(page.locator('.ready')).toContainText("Ava's Bushwalking Stage 4");
	await page.getByRole('button', { name: 'Submit 1 for review' }).click();
	await expect(page.locator('.result-row')).toContainText('Submitted for review');
	expect(terrain.writes.some((w) => w.request.endsWith('/submit-on-behalf'))).toBe(true);
});

test('starts a stage a youth has no record for', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m3/record-oas/');
	await page.selectOption('#stage', { label: 'Camping 1' });
	await expect(page.getByText('0 of 7 done in Terrain')).toBeVisible();
	await expect(page.locator('.card-head .badge')).toHaveText('Not started');
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await expect(page.getByText('- to save')).toBeVisible();
	await page.getByRole('button', { name: 'Save 1 to Terrain' }).click();
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Saved 1 statement to Terrain.');
	const created = terrain.writes.find(
		(w) => w.request === 'POST achievements/members/unit-1-m3/achievements'
	);
	expect(created?.body).toMatchObject({
		achievement_meta: { stage: 1, stream: 'camping', branch: 'camping' },
		section: 'scout',
		answers: { camping_1_knots: true }
	});
	await expect(page.getByText('1 of 7 done in Terrain')).toBeVisible();
});

test('leaders can record Stage 6 and above, once they tick that the verifier holds what NAAF asks', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m1/record-oas/');
	await page.selectOption('#stage', { label: 'Bushwalking 6' });
	await expect(page.getByText("Adult leaders can't verify")).toHaveCount(0);
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await expect(page.locator('.saving .verifier-levels')).toContainText(
		'Bushwalking Stage 6 needs Trained Participant (TP)'
	);
	// Beyond SA the verifier isn't assumed to be the leader; for the logbook alone it is again
	await expect(page.locator('#verifierName')).toHaveValue('');
	await page.getByLabel('I can tie a reef knot and a clove hitch.').uncheck();
	await page.getByLabel('My logbook is up to date.').check();
	await expect(page.locator('#verifierName')).toHaveValue('Sam Leader');
	await page.getByLabel('My logbook is up to date.').uncheck();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: 'Save 1 to Terrain' }).click();
	await expect(page.locator('.alert-danger')).toContainText("Enter the verifier's name");
	await page.locator('#verifierName').fill('Jo Guide');
	await page.locator('#verifierContact').fill('jo@example.com');
	await page.getByRole('button', { name: 'Save 1 to Terrain' }).click();
	await expect(page.locator('.alert-danger')).toContainText('Check the verifier holds');
	await page.getByLabel('Jo Guide holds this, or a youth two stages ahead verified them').check();
	await page.getByRole('button', { name: 'Save 1 to Terrain' }).click();
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Saved 1 statement to Terrain.');
	expect(terrain.writes.some((w) => w.request.includes('members/unit-1-m1'))).toBe(true);

	// The verifier entered is kept for the next; a different one needs checking again
	await page.getByLabel('I can treat a blister and a minor cut with first aid.').check();
	await expect(page.locator('#verifierName')).toHaveValue('Jo Guide');
	await page.locator('#verifierName').fill('Kim Leader');
	await expect(
		page.getByLabel('Kim Leader holds this, or a youth two stages ahead verified them')
	).not.toBeChecked();
});

test('saves to a record that has no last_updated, without sending one', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m2/record-oas/');
	await page.selectOption('#stage', { label: 'Bushcraft 1' });
	await expect(page.getByText('3 of 7 done in Terrain')).toBeVisible();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: 'Save 1 to Terrain' }).click();
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Saved 1 statement to Terrain.');
	const save = terrain.writes.find((w) =>
		w.request.startsWith('PUT achievements/members/unit-1-m2')
	);
	expect(save?.body).not.toHaveProperty('last_updated');
	expect(save?.body).toMatchObject({ answers: { bushcraft_1_knots: true } });
});

test('ticks on several stages are kept, and saved together', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m3/record-oas/');
	await page.selectOption('#stage', { label: 'Camping 1' });
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.selectOption('#stage', { label: 'Bushwalking 1' });
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByLabel('I can treat a blister and a minor cut with first aid.').check();

	// Back on Camping 1, its tick is still there
	await page.selectOption('#stage', { label: 'Camping 1 · 1 ticked' });
	await expect(page.getByLabel('I can tie a reef knot and a clove hitch.')).toBeChecked();
	await expect(page.locator('.picked-row')).toHaveText([
		/Bushwalking Stage 1 · 2 statements/,
		/Camping Stage 1 · 1 statement/
	]);

	await page.getByRole('button', { name: 'Save 3 to Terrain' }).click();
	await expect(page.locator('.confirm-box')).toContainText('to 2 stages');
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Saved 3 statements to Terrain.');
	await expect(page.locator('.picked')).toHaveCount(0);
	await expect(page.getByText('1 of 7 done in Terrain')).toBeVisible();
	const created = terrain.writes.filter(
		(w) => w.request === 'POST achievements/members/unit-1-m3/achievements'
	);
	expect(created).toHaveLength(2);
});

test('ticks can be cleared for a stage, a stream, or all of them', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m3/record-oas/');
	for (const stage of ['Camping 1', 'Camping 2', 'Bushwalking 1']) {
		await page.selectOption('#stage', { label: stage });
		await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	}
	await expect(page.getByRole('button', { name: 'Save 3 to Terrain' })).toBeVisible();

	await page.getByRole('button', { name: 'Clear Camping' }).click();
	await expect(page.locator('.picked-row')).toHaveText([/Bushwalking Stage 1/]);
	await page.selectOption('#stage', { label: 'Camping 2' });
	await expect(page.getByLabel('I can tie a reef knot and a clove hitch.')).not.toBeChecked();

	await page.getByRole('button', { name: 'Remove Bushwalking Stage 1' }).click();
	await expect(page.locator('.picked')).toHaveCount(0);

	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: 'Clear all' }).click();
	await expect(page.getByRole('button', { name: 'Save 0 to Terrain' })).toBeDisabled();
});

test("back goes to the youth's progress, top left", async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m0/record-oas/');
	await page.locator('.back-link', { hasText: 'Ava' }).click();
	await expect(page).toHaveURL(/\/progress\/unit-1-m0\/$/);
});

test('a youth records their own OAS from Record, naming who verified it', async ({
	page,
	isMobile
}) => {
	const terrain = await fakeTerrain(page, { youth: true });
	await logIn(page);
	const record = isMobile
		? page.locator('.tab-bar .tab', { hasText: 'Record' })
		: page.locator('.side-link', { hasText: 'Record' });
	await record.click();
	await expect(page).toHaveURL(/\/progress\/unit-1-m0\/record-oas\/$/);
	await expect(page.locator('h2')).toHaveText('Record OAS');
	await expect(page.getByRole('navigation', { name: 'Record' }).getByRole('link')).toHaveText([
		'OAS',
		'SIA'
	]);

	await page.selectOption('#stage', { label: 'Bushwalking 4' });
	await page.getByRole('button', { name: 'Tick all remaining' }).click();
	// No verifier yet: they enter who verified it
	await expect(page.locator('#verifierName')).toHaveValue('');
	await page.getByRole('button', { name: 'Save 3 to Terrain' }).click();
	await expect(page.locator('.alert-danger')).toHaveText(
		"Enter the verifier's name and email or phone."
	);
	await page.locator('#verifierName').fill('Jo Leader');
	await page.locator('#verifierContact').fill('jo@example.com');
	await page.getByRole('button', { name: 'Save 3 to Terrain' }).click();
	await expect(page.locator('.confirm-box')).toContainText('Save to Terrain?');
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Saved 3 statements to Terrain.');

	const save = terrain.writes.find((w) =>
		w.request.startsWith('PUT achievements/members/unit-1-m0')
	);
	const answers = (save!.body as { answers: Record<string, unknown> }).answers;
	expect(answers['bushwalking_4_review_verifierName']).toBe('Jo Leader');
	expect(answers['bushwalking_4_review_verifierContact']).toBe('jo@example.com');
	// As themselves: no switching profile
	expect(terrain.requests.some((r) => r.includes('assume-profiles'))).toBe(false);
	// Submitting is done in Terrain
	await expect(page.getByRole('button', { name: 'Submit for review' })).toHaveCount(0);
	await expect(page.locator('main')).toContainText('submit it for review in Terrain');
});

test('a leader can change the verifier from themselves', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'progress/unit-1-m0/record-oas/?stream=bushwalking&stage=4');
	await expect(page.locator('#verifierName')).toHaveValue('Sam Leader');
	await page.getByRole('button', { name: 'Tick all remaining' }).click();
	await page.locator('#verifierName').fill('Kim Leader');
	await page.getByRole('button', { name: 'Save 3 to Terrain' }).click();
	await expect(page.locator('.confirm-box')).toContainText('Verified by Kim Leader');
	await page.getByRole('button', { name: 'Yes, save' }).click();
	await expect(page.locator('.alert-success')).toBeVisible();
	const save = terrain.writes.find((w) =>
		w.request.startsWith('PUT achievements/members/unit-1-m0')
	);
	const answers = (save!.body as { answers: Record<string, unknown> }).answers;
	expect(answers['bushwalking_4_review_verifierName']).toBe('Kim Leader');
});

test('a youth recording a stage that needs more than SA is told what their verifier needs', async ({
	page
}) => {
	await fakeTerrain(page, { youth: true });
	await logIn(page);
	await navigate(page, 'progress/unit-1-m0/record-oas/');
	await page.getByLabel('Include non-core OAS').check();
	await page.selectOption('#stage', { label: 'Vertical 3' });
	await expect(page.locator('.verifier-levels').first()).toContainText(
		'Verifying Vertical Stage 3 needs Safe Participant (SP) or above.'
	);
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	// Beside the verifier too, as they enter who verified it
	await expect(page.locator('.saving .verifier-levels')).toContainText(
		'Vertical Stage 3 needs Safe Participant (SP)'
	);
});
