// Sign off from Record: the statements first, stage by stage, then the youth, then working through
import { expect, test } from '@playwright/test';
import { fakeTerrain, logIn, navigate } from './terrain.js';

const saves = (writes: { request: string }[]) =>
	writes.filter(
		(w) => w.request.startsWith('POST achievements') || w.request.startsWith('PUT achievements')
	);

test('signs off statements for several youth at once, statements first', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await expect(page.locator('h2')).toHaveText('Sign off');
	await expect(page.getByRole('tab', { name: 'Statements first' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByLabel('I can treat a blister and a minor cut with first aid.').check();
	await page.getByRole('button', { name: 'Choose youth' }).click();

	// Ava has the stage, so she can't be picked
	await expect(page.locator('.subtitle')).toHaveText('Camping Stage 2 · 2 statements');
	await expect(
		page.locator('.pick-row', { hasText: 'Ava Nguyen' }).locator('input')
	).toBeDisabled();
	await page.getByRole('button', { name: 'Everyone who needs them' }).click();
	await expect(page.locator('.action-bar')).toContainText('3 youth');
	await page.getByRole('button', { name: 'Work through' }).click();

	// By statement, as suits signing off a group, ticking everyone who did it
	await expect(page.getByRole('tab', { name: 'By statement' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await page.getByRole('button', { name: 'Tick everyone' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Tick everyone' }).click();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.summary-youth')).toHaveCount(3);
	await expect(page.locator('.summary-youth', { hasText: 'Noah Jones' }).locator('li')).toHaveCount(
		2
	);
	// One save for each youth
	expect(saves(terrain.writes)).toHaveLength(3);
	await expect(page.getByRole('button', { name: 'New sign off' })).toBeVisible();
});

test('signs off statements from more than one stream together', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: /^Bushwalking/ }).click();
	await page.getByRole('button', { name: 'Stage 4', exact: true }).click();
	// The stage's statements replace the last stage's once loaded
	await expect(page.locator('.stage-head strong')).toHaveText('Bushwalking Stage 4');
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByLabel('I can treat a blister and a minor cut with first aid.').check();

	// Both stages stay picked, and each stream and stage shows how many
	await expect(page.locator('.picked-row')).toHaveText([
		/Bushwalking Stage 4 · 2 statements/,
		/Camping Stage 2 · 1 statement/
	]);
	await expect(page.getByRole('button', { name: 'Camping 1 picked' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Stage 4 2 picked' })).toBeVisible();
	await expect(page.locator('.action-bar').getByText('3 statements')).toBeVisible();
	await page.getByRole('button', { name: 'Choose youth' }).click();

	// Ava has Camping Stage 2, but Bushwalking Stage 4 is still open
	await expect(page.locator('.pick-row', { hasText: 'Ava Nguyen' }).locator('input')).toBeEnabled();
	await page.getByRole('button', { name: 'Everyone who needs them' }).click();
	await page.getByRole('button', { name: 'Work through' }).click();
	for (let i = 0; i < 3; i++) {
		await page.getByRole('button', { name: 'Tick everyone' }).click();
		await page.getByRole('button', { name: i < 2 ? 'Next' : 'Finish' }).click();
	}
	await expect(page.locator('.summary')).toBeVisible();
	// One save for each youth and stage with something new: Ava only needed Bushwalking
	expect(saves(terrain.writes)).toHaveLength(7);
	await expect(page.locator('.summary-youth', { hasText: 'Ava Nguyen' })).not.toContainText(
		'Camping Stage 2'
	);
});

test('picked statements can be cleared by stream, or all at once', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: /^Bushwalking/ }).click();
	await page.getByRole('button', { name: 'Stage 4', exact: true }).click();
	await expect(page.locator('.stage-head strong')).toHaveText('Bushwalking Stage 4');
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();

	await expect(page.locator('.picked-row')).toHaveCount(2);
	await page.getByRole('button', { name: 'Clear Camping' }).click();
	await expect(page.locator('.picked-row')).toHaveText([/Bushwalking Stage 4/]);
	await page.getByRole('button', { name: 'Clear all' }).click();
	await expect(page.locator('.picked')).toHaveCount(0);
	await expect(page.getByLabel('I can tie a reef knot and a clove hitch.')).not.toBeChecked();
	await expect(page.getByRole('button', { name: 'Choose youth' })).toBeDisabled();
});

test('back is top left, naming the step it goes back to; the action bar only moves forward', async ({
	page
}) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await expect(page.locator('.back-link')).toHaveCount(0);
	await expect(page.locator('.record-switch')).toBeVisible();
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: 'Choose youth' }).click();

	await expect(page.locator('.record-switch')).toHaveCount(0);
	await page.locator('.pick-row', { hasText: 'Noah Jones' }).locator('input').check();
	await page.locator('.back-link', { hasText: 'Statements' }).click();
	await expect(page.getByLabel('I can tie a reef knot and a clove hitch.')).toBeChecked();
	await expect(page.locator('.record-switch')).toBeVisible();
	await page.getByRole('button', { name: 'Choose youth' }).click();
	await expect(page.locator('.pick-row', { hasText: 'Noah Jones' }).locator('input')).toBeChecked();
});

test('either way round: youth first from Record too', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await page.getByRole('tab', { name: 'Youth first' }).click();
	await expect(page.getByRole('button', { name: 'Patrol', exact: true })).toBeVisible();
	await page.getByLabel('Ava Nguyen').check();
	await page.getByRole('button', { name: 'Choose statements' }).click();
	await expect(page.locator('.subtitle')).toHaveText('For Ava');
	// Record's switch stays for the way back
	await page.locator('.back-link', { hasText: 'Choose youth' }).click();
	await expect(page.locator('.record-switch')).toBeVisible();
});

test('warns which verifier each stage needs when it is more than Scouting Adventure', async ({
	page
}) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');

	// Camping is SA throughout: no note
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await expect(page.locator('.verifier-levels')).toHaveCount(0);

	// Paddling needs more from Stage 2, noted at the top until a stage says which
	await page.getByRole('button', { name: 'More streams' }).click();
	await page.getByRole('button', { name: 'Paddling', exact: true }).click();
	await expect(page.locator('.verifier-levels')).toContainText(
		'Paddling from Stage 2 needs a verifier with more than Scouting Adventure (SA)'
	);
	await page.getByRole('button', { name: 'Stage 3', exact: true }).click();
	await expect(page.locator('.verifier-levels')).toContainText(
		'Verifying Paddling Stage 3 needs Trained Participant (TP) or above.'
	);
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	// The Verifier step is shown coming
	await expect(page.locator('.step-bar')).toContainText('Verifier');
	await page.getByRole('button', { name: 'Choose youth' }).click();
	await page.locator('.pick-row', { hasText: 'Noah Jones' }).locator('input').check();
	await page.getByRole('button', { name: 'Sign off 3 statements' }).click();

	// Checked after choosing the youth, before anything is saved
	const warning = page.locator('.verifier-levels');
	await expect(warning).toContainText('These need more than Scouting Adventure (SA) to verify:');
	await expect(warning.locator('li')).toHaveText([
		'Paddling Stage 2: Safe Participant (SP)',
		'Paddling Stage 3: Trained Participant (TP)'
	]);
	// Not assumed to be the signed in leader: whoever holds it is entered
	await expect(page.locator('#verifierName')).toHaveValue('');
	await expect(page.locator('#verifierContact')).toHaveValue('');
	const next = page.getByRole('button', { name: 'Sign off 3 statements' });
	await expect(next).toBeDisabled();
	await page.locator('#verifierName').fill('Jo Guide');
	await page.locator('#verifierContact').fill('jo@example.com');
	await expect(next).toBeDisabled();
	await page.getByLabel('Jo Guide holds these, or a youth two stages ahead verified them').check();
	await expect(next).toBeEnabled();
	// Back from the verifier goes to the youth
	await expect(page.locator('.back-link')).toHaveText(/Choose youth/);
});

test('signs off Stage 6 and above, with no verifier step where SA is enough', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 7', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	await expect(page.locator('.step-bar')).not.toContainText('Verifier');
	await page.getByRole('button', { name: 'Choose youth' }).click();
	await page.getByRole('button', { name: 'Everyone who needs them' }).click();
	await page.getByRole('button', { name: 'Work through' }).click();
	await page.getByRole('button', { name: 'Tick everyone' }).click();
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.locator('.summary-youth').first()).toContainText('Camping Stage 7');
	expect(saves(terrain.writes).length).toBeGreaterThan(0);
});

test('each step says what it is for: statements covered first, then who, then tick off', async ({
	page
}) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'oas/sign-off/');
	await expect(page.locator('.step-guide')).toContainText('Which "I" statements were covered?');
	await expect(page.locator('.step-guide')).toContainText('then tick off who showed each one');
	await expect(page.locator('.step-bar')).toContainText('Pick statements');
	await page.getByRole('button', { name: 'Camping', exact: true }).click();
	await page.getByRole('button', { name: 'Stage 2', exact: true }).click();
	await page.getByLabel('I can tie a reef knot and a clove hitch.').check();
	// Still said once a stage is open
	await expect(page.locator('.step-guide')).toBeVisible();
	await page.getByRole('button', { name: 'Choose youth' }).click();
	await expect(page.locator('.step-guide')).toContainText('Who was there?');
	await page.getByRole('button', { name: 'Everyone who needs them' }).click();
	await page.getByRole('button', { name: 'Work through' }).click();
	await expect(page.locator('.step-bar')).toContainText('Tick off youth');
	await expect(page.locator('.tick-hint')).toHaveText('Tick everyone who showed this.');
});
