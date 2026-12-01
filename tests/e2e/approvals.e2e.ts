import { expect, test, type Locator } from '@playwright/test';
import { fakeTerrain, logIn, navigate } from './terrain.js';

/** Ticks a submission and opens the confirm for approving what's ticked */
async function tickToApprove(card: Locator) {
	await card.getByRole('checkbox', { name: /^Approve / }).check();
	await card
		.locator('xpath=ancestor::section[contains(@class, "approval-section")]')
		.getByRole('button', { name: /^Approve \d+$/ })
		.click();
}

test('Approve, Award and Submit tabs list what waits, with who has voted', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	await expect(page.locator('h2')).toHaveText('Approvals');
	await expect(page.locator('.summary')).toHaveText(
		'Mt Example Scouts · 4 to approve · 1 to award'
	);
	await expect(page.getByRole('tab')).toHaveText([
		/^Approve\s+4$/,
		/^Ready to submit\s+2$/,
		/^Award\s+1$/
	]);

	// Reviews to approve, grouped by youth and named for what it is
	const toApprove = page.getByRole('region', { name: /^To approve/ });
	await expect(toApprove.locator('.group-heading')).toHaveText([
		'Ava Nguyen (1)',
		'Liam Smith (1)',
		'Mia Brown (1)',
		'Noah Jones (1)'
	]);
	await expect(toApprove.getByRole('region', { name: 'Noah Jones' }).locator('.strong')).toHaveText(
		'Intro To Section'
	);
	const milestone = toApprove.getByRole('region', { name: 'Liam Smith' }).locator('.approval-card');
	await expect(milestone).toContainText('Review · submitted 3 days ago');
	await expect(milestone).toContainText('1 of 2 approved (Kim Leader)');
	await expect(milestone.getByRole('checkbox', { name: /^Approve / })).toBeVisible();
	// Already voted on, or not this leader's to action: nothing to tick
	const voted = toApprove.getByRole('region', { name: 'Ava Nguyen' }).locator('.approval-card');
	await expect(voted).toContainText("You've voted on this one.");
	await expect(voted.getByRole('checkbox', { name: /^Approve / })).toHaveCount(0);
	await expect(page.getByRole('region', { name: /^Ready to award/ })).toHaveCount(0);

	// Awards on their own tab
	await page.getByRole('tab', { name: /^Award/ }).click();
	const toAward = page.getByRole('region', { name: /^Ready to award/ });
	await expect(toAward.locator('.group-heading')).toHaveText(['Noah Jones (1)']);
	await expect(toAward.getByRole('region', { name: 'Noah Jones' }).locator('.strong')).toHaveText(
		'OAS Bushcraft 1'
	);
	await expect(toApprove).toHaveCount(0);

	// The filters: grouping, a pick of youth, and the history
	await page.getByRole('tab', { name: /^Approve/ }).click();
	await page.getByRole('button', { name: 'Filters' }).click();
	await page.selectOption('#groupBy', 'achievement');
	await expect(toApprove.locator('.group-heading')).toHaveText([
		'Adventure Sport (1)',
		'Intro To Section (1)',
		'Milestone 1 (1)',
		'OAS Camping 1 (1)'
	]);
	await expect(
		toApprove.getByRole('region', { name: 'Milestone 1' }).locator('.approval-card .strong')
	).toHaveText('Liam Smith');
	const youth = page.getByRole('button', { name: 'Youth' });
	await youth.click();
	await page.getByRole('listbox', { name: 'Youth' }).getByLabel('Liam Smith').check();
	await page.keyboard.press('Escape');
	await expect(toApprove.locator('.approval-card')).toHaveCount(1);
	await expect(page.getByRole('tab')).toHaveText([
		/^Approve\s+1$/,
		/^Ready to submit\s+1$/,
		/^Award$/
	]);
	await page.getByRole('link', { name: 'View history' }).click();
	await expect(page).toHaveURL(/\/approvals\/history\/$/);
});

test('approves after confirming, sending what Terrain’s Approvals tab sends', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	const card = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Mia Brown' })
		.locator('.approval-card');
	await tickToApprove(card);
	await expect(page.locator('.confirm-box')).toContainText('Approve OAS Camping 1 for Mia Brown?');
	await expect(page.locator('.confirm-box')).toContainText('this would be approval 1 of 2');
	await page.locator('.confirm-box').getByRole('button', { name: 'Cancel' }).click();
	expect(terrain.writes).toEqual([]);

	await tickToApprove(card);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(page.locator('.alert-success')).toHaveText(
		'Approved OAS Camping 1 for Mia Brown. It needs 1 more Unit Council member to approve.'
	);
	expect(terrain.writes).toEqual([
		{
			request: 'POST achievements/submissions/sub-2/assessments',
			body: { outcome: 'approved', comment: '' }
		}
	]);
	// The list is loaded again and shows the vote
	await expect(card).toContainText('1 of 2 approved (Sam Leader)');
	await expect(card).toContainText("You've voted on this one.");
});

test('the second approval sends it through, and it leaves the list', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	const card = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Liam Smith' })
		.locator('.approval-card');
	await tickToApprove(card);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Approved Milestone 1 for Liam Smith.');
	await expect(
		page
			.getByRole('region', { name: /^To approve/ })
			.getByRole('region', { name: 'Liam Smith' })
			.locator('.approval-card')
	).toHaveCount(0);
	await expect(page.locator('.summary')).toHaveText(
		'Mt Example Scouts · 3 to approve · 1 to award'
	);
});

test('youth members don’t see Approvals', async ({ page, isMobile }) => {
	await fakeTerrain(page, { youth: true });
	await logIn(page);
	if (isMobile) await page.getByRole('button', { name: 'More' }).click();
	await expect(page.getByRole('link', { name: 'Approvals' })).toHaveCount(0);
});

test('a badge on Approvals counts all three tabs, ready to submit found before the page opens', async ({
	page,
	isMobile
}) => {
	await fakeTerrain(page);
	await logIn(page);
	// Four to approve and Noah's bushcraft to award, and ready to submit: Liam's Bushcraft 2 and Mia's
	// Milestone 3, found in the background without opening Approvals
	// In the bar on phones, its own tab rather than More
	const badge = isMobile
		? page.locator('.tab-bar .tab', { hasText: 'Approvals' }).locator('.tab-badge')
		: page.locator('.side-link', { hasText: 'Approvals' }).locator('.nav-badge');
	await expect(badge).toHaveText(isMobile ? '7' : /^7/);
	if (isMobile) {
		await expect(page.getByRole('button', { name: /^More/ })).toHaveAccessibleName('More');
		await page.locator('.tab-bar a', { hasText: 'Approvals' }).click();
	} else await navigate(page, 'approvals/');

	// The Submit tab is ready straight away
	await expect(page.getByRole('tab', { name: /^Ready to submit/ })).toContainText('2');
	await page.getByRole('tab', { name: /^Ready to submit/ }).click();
	const ready = page.locator('section[aria-label="Ready to submit"]');
	await ready.getByLabel('Submit Milestone 3 for Mia Brown').check();
	await ready.getByRole('button', { name: 'Submit 1' }).click();
	await ready.getByRole('button', { name: 'Yes, submit' }).click();
	await expect(page.locator('.alert-success')).toContainText('Submitted Milestone 3');
	// Submitted, it's off the Submit tab and the badge, until Terrain lists it to approve
	await expect(page.getByRole('tab', { name: /^Ready to submit/ })).toContainText('1');
	await expect(badge).toHaveText(isMobile ? '6' : /^6/);
});

test('no badge when nothing waits for the leader', async ({ page }) => {
	await fakeTerrain(page, { youth: true });
	await logIn(page);
	await expect(page.locator('.tab-badge, .nav-badge')).toHaveCount(0);
});

test('History lists what the Unit Council has finished with, most recent first', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/history/');
	await expect(page.locator('h2')).toHaveText('History');
	await expect
		.poll(() => terrain.requests.some((r) => r.includes('submissions?status=finalised')))
		.toBe(true);

	const cards = page.locator('.history-card');
	await expect(cards).toHaveCount(2);
	await expect(cards.nth(0)).toContainText('Ava Nguyen');
	await expect(cards.nth(0)).toContainText('Approved');
	await expect(cards.nth(0)).toContainText('OAS Bushwalking 3');
	await expect(cards.nth(0)).toContainText(/decided 10 days ago · submitted \d{1,2} \w+ \d{4}/);
	await expect(cards.nth(0)).toContainText('Approved by Kim Leader, Sam Leader');
	await expect(cards.nth(1)).toContainText('Liam Smith');
	await expect(cards.nth(1)).toContainText('Needs improvement');
	await expect(cards.nth(1)).toContainText('Improvement asked by Kim Leader');

	// Older than 90 days only on request
	await page.getByRole('button', { name: 'Show older (1)' }).click();
	await expect(cards).toHaveCount(3);
	await expect(cards.nth(2)).toContainText('Mia Brown');
	await expect(cards.nth(2)).toContainText('Intro To Scouting');

	// A compact pick of youth: closed, it says who's shown
	const youth = page.getByRole('button', { name: 'Youth' });
	await expect(youth).toHaveText('Everyone');
	await youth.click();
	const list = page.getByRole('listbox', { name: 'Youth' });
	await list.getByLabel('Liam Smith').check();
	await expect(cards).toHaveCount(1);
	await expect(youth).toHaveText('Liam Smith');
	await list.getByLabel('Mia Brown').check();
	await expect(cards).toHaveCount(2);
	await expect(youth).toHaveText('2 youth');
	// Closes on Escape, and Everyone shows them all again
	await page.keyboard.press('Escape');
	await expect(list).toHaveCount(0);
	await youth.click();
	await list.getByLabel('Everyone').check();
	await expect(cards).toHaveCount(3);
	await expect(youth).toHaveText('Everyone');
});

test('something approved through shows in the History', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/history/');
	await expect(page.locator('.history-card')).toHaveCount(2);

	await page.locator('.back-link', { hasText: 'Approvals' }).click();
	const card = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Liam Smith' })
		.locator('.approval-card');
	await tickToApprove(card);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Approved Milestone 1 for Liam Smith.');

	await page.getByRole('button', { name: 'Filters' }).click();
	await page.getByRole('link', { name: 'View history' }).click();
	const first = page.locator('.history-card').first();
	await expect(first).toContainText('Liam Smith');
	await expect(first).toContainText('Milestone 1');
	await expect(first).toContainText('decided today');
});

test('what the leader did shows at once, even while Terrain is slow to list it', async ({
	page
}) => {
	const terrain = await fakeTerrain(page, { staleReads: 2 });
	await logIn(page);
	await navigate(page, 'approvals/');
	// A first approval: the vote shows although Terrain's next reads still have none
	const mia = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Mia Brown' })
		.locator('.approval-card');
	await tickToApprove(mia);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(mia).toContainText('1 of 2 approved (Sam Leader)');
	await expect(mia).toContainText("You've voted on this one.");
	// The deciding approval: it leaves the list straight away and stays gone
	const liam = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Liam Smith' })
		.locator('.approval-card');
	await tickToApprove(liam);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(liam).toHaveCount(0);
	await expect(page.locator('.summary')).toHaveText(
		'Mt Example Scouts · 3 to approve · 1 to award'
	);
	// Terrain is checked again until it catches up
	await expect
		.poll(() => terrain.requests.filter((r) => r.includes('/submissions?status=pending')).length)
		.toBeGreaterThanOrEqual(5);
	await expect(liam).toHaveCount(0);
	await expect(mia).toContainText('1 of 2 approved (Sam Leader)');
});

test('an award leaves the list at once, even while Terrain is slow to list it', async ({
	page
}) => {
	await fakeTerrain(page, { staleReads: 1 });
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Award/ }).click();
	const award = page.locator('.approval-card', { hasText: 'Award ·' });
	await page.getByLabel('Award OAS Bushcraft 1 to Noah Jones').check();
	await page.getByRole('button', { name: /^Award 1$/ }).click();
	await page.getByRole('button', { name: 'Yes, award' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Awarded OAS Bushcraft 1 to Noah Jones.');
	await expect(award).toHaveCount(0);
	await expect(page.getByRole('region', { name: /^Ready to award/ })).toHaveCount(0);
});

test('the deciding approval of a special interest area plan can move it on to the review', async ({
	page
}) => {
	const terrain = await fakeTerrain(page, { siaPlan: true });
	await logIn(page);
	await navigate(page, 'approvals/');
	const card = page.getByRole('region', { name: 'Ava Nguyen' }).locator('.approval-card');
	await tickToApprove(card);
	// Named for the project, with its area underneath
	await expect(card.locator('.strong')).toHaveText('Bracelet making business');
	await expect(card.locator('.subtitle')).toHaveText('Adventure Sport · Plan');
	await expect(page.locator('.confirm-box')).toContainText(
		'Approve Bracelet making business for Ava Nguyen?'
	);
	const box = page.getByLabel("If it's the plan, move it on to the review for Ava Nguyen");
	await expect(box).toBeChecked();
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(page.locator('.alert-success')).toHaveText(
		'Approved Bracelet making business for Ava Nguyen. Moved it on to the review.'
	);
	expect(terrain.writes).toEqual([
		{
			request: 'POST achievements/submissions/sub-3/assessments',
			body: { outcome: 'approved', comment: '' }
		},
		{
			request: 'PUT achievements/members/unit-1-m0/achievements/ach-sub-3',
			body: {
				achievement_type: 'special_interest_area',
				template: 'sia/scout/plan',
				version: 2,
				section: 'scout',
				answers: {
					attach_documentation: [],
					project_name: 'Bracelet making business',
					special_interest_area_selection: 'sia_adventure_sport'
				},
				uploads: [],
				reset_to_draft: false
			}
		}
	]);
	// Sent as Ava, and switched back afterwards
	const put = terrain.requests.indexOf('PUT achievements/members/unit-1-m0/achievements/ach-sub-3');
	expect(terrain.requests.slice(0, put)).toContain(
		'POST members/members/unit-1-m0/assume-profiles'
	);
	expect(terrain.requests.slice(put)).toContain('POST members/revoke-assumed-profiles');
});

test('unticked, the deciding approval of a plan only approves', async ({ page }) => {
	const terrain = await fakeTerrain(page, { siaPlan: true });
	await logIn(page);
	await navigate(page, 'approvals/');
	const card = page.getByRole('region', { name: 'Ava Nguyen' }).locator('.approval-card');
	await tickToApprove(card);
	await page.getByLabel("If it's the plan, move it on to the review for Ava Nguyen").uncheck();
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(page.locator('.alert-success')).toHaveText(
		'Approved Bracelet making business for Ava Nguyen.'
	);
	expect(terrain.writes.map((w) => w.request)).toEqual([
		'POST achievements/submissions/sub-3/assessments'
	]);
});

test('no move-on box on a first approval', async ({ page }) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	const card = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Mia Brown' })
		.locator('.approval-card');
	await tickToApprove(card);
	await expect(page.locator('.move-to-review')).toHaveCount(0);
});

test('awards after confirming the date, sending what Terrain’s Approvals tab sends', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Award/ }).click();
	const section = page.getByRole('region', { name: /^Ready to award/ });
	await expect(section).toContainText('Approved by the Unit Council.');
	const award = section.locator('.approval-card');
	await expect(award).toContainText('Award · submitted 2 days ago');
	await expect(award).not.toContainText('of 2 approved');
	await expect(award.getByRole('checkbox', { name: /^Approve / })).toHaveCount(0);
	// Nothing ticked, nothing to award
	await expect(section.getByRole('button', { name: /^Award/ })).toBeDisabled();

	await section.getByLabel('Award OAS Bushcraft 1 to Noah Jones').check();
	await section.getByRole('button', { name: 'Award 1' }).click();
	const confirm = page.locator('.confirm-box');
	await expect(confirm).toContainText('Award OAS Bushcraft 1 to Noah Jones?');
	const date = confirm.getByLabel('Date awarded');
	const today = await page.evaluate(() => {
		const d = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	});
	await expect(date).toHaveValue(today);
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	expect(terrain.writes).toEqual([]);

	await section.getByRole('button', { name: 'Award 1' }).click();
	await confirm.getByLabel('Date awarded').fill('2026-01-15');
	await confirm.getByRole('button', { name: 'Yes, award' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Awarded OAS Bushcraft 1 to Noah Jones.');
	expect(terrain.writes).toEqual([
		{
			request: 'POST achievements/submissions/sub-5/assessments',
			body: { outcome: 'awarded', date_awarded: '2026-01-15' }
		}
	]);
	// Awarded, it leaves the list, and with nothing left to award so does the section
	await expect(section).toHaveCount(0);
	await expect(page.locator('.summary')).toHaveText('Mt Example Scouts · 4 to approve');
});

test("lists the chosen unit's approvals, and switching units switches the list", async ({
	page,
	isMobile
}) => {
	const units = [
		{ id: 'unit-1', name: 'Mt Example Scouts', section: 'scout' },
		{ id: 'unit-2', name: 'Mt Example Cubs', section: 'cub' },
		{ id: 'unit-3', name: 'Mt Example Joeys', section: 'joey' }
	];
	const terrain = await fakeTerrain(page, { units, refuseApprovals: ['unit-3'] });
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.selectOption('#page-unit', 'unit-2');
	await expect(page.locator('.summary')).toHaveText('Mt Example Cubs · 4 to approve · 1 to award');
	await expect(page.locator('.unit-heading')).toHaveCount(0);
	expect(terrain.requests.some((r) => r.includes('units/unit-1/submissions'))).toBe(false);

	// Approving votes in the chosen unit
	const mia = page
		.getByRole('region', { name: /^To approve/ })
		.getByRole('region', { name: 'Mia Brown' })
		.locator('.approval-card');
	await tickToApprove(mia);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(mia).toContainText("You've voted on this one.");
	expect(terrain.writes.map((w) => w.request)).toEqual([
		'POST achievements/submissions/unit-2-sub-2/assessments'
	]);

	// Another unit, its own list: the Joeys refuse, as the leader isn't on its Unit Council
	const picker = async () => {
		if (!isMobile) return page.locator('#side-unit');
		// The More menu may still be open from the last switch; scrolled down, the tabs shrink away
		if (!(await page.locator('#menu-unit').isVisible())) {
			await page.evaluate(() => window.scrollTo(0, 0));
			await page.locator('.tab-bar button', { hasText: 'More' }).click();
		}
		return page.locator('#menu-unit');
	};
	await (await picker()).selectOption('unit-3');
	await expect(page.locator('.approvals-empty')).toContainText("Terrain doesn't list approvals");
	await (await picker()).selectOption('unit-1');
	await expect(page.locator('.summary')).toHaveText(
		'Mt Example Scouts · 4 to approve · 1 to award'
	);
	await expect(
		page
			.getByRole('region', { name: /^To approve/ })
			.getByRole('region', { name: 'Mia Brown' })
			.getByRole('checkbox', { name: /^Approve / })
	).toBeVisible();
});

test('a leader on no Unit Council is told why nothing is listed', async ({ page }) => {
	await fakeTerrain(page, { refuseApprovals: ['unit-1'] });
	await logIn(page);
	await navigate(page, 'approvals/');
	await expect(page.locator('.approvals-empty')).toContainText(
		"Terrain doesn't list approvals for you in this unit"
	);
});

test('awards several together, on one date', async ({ page }) => {
	const terrain = await fakeTerrain(page, { moreAwards: true });
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Award/ }).click();
	const section = page.getByRole('region', { name: /^Ready to award/ });
	await expect(section.locator('.group-heading')).toHaveText([
		'Liam Smith (1)',
		'Mia Brown (1)',
		'Noah Jones (1)'
	]);
	await section.getByRole('button', { name: 'Tick all' }).click();
	await section.getByLabel('Award Milestone 1 to Liam Smith').uncheck();
	await section.getByRole('button', { name: 'Award 2' }).click();
	const confirm = page.locator('.confirm-box');
	await expect(confirm).toContainText('Award these 2?');
	await expect(confirm.locator('li')).toHaveText([
		'OAS Camping 1, Mia Brown',
		'OAS Bushcraft 1, Noah Jones'
	]);
	await confirm.getByLabel('Date awarded').fill('2026-10-01');
	await confirm.getByRole('button', { name: 'Yes, award' }).click();
	await expect(page.locator('.alert-success')).toHaveText('Awarded 2.');
	expect(terrain.writes).toEqual([
		{
			request: 'POST achievements/submissions/sub-7/assessments',
			body: { outcome: 'awarded', date_awarded: '2026-10-01' }
		},
		{
			request: 'POST achievements/submissions/sub-5/assessments',
			body: { outcome: 'awarded', date_awarded: '2026-10-01' }
		}
	]);
	// Only the unticked one is left
	await expect(section.locator('.group-heading')).toHaveText(['Liam Smith (1)']);
	await expect(section.getByRole('button', { name: 'Tick all' })).toBeVisible();
});

test('milestones and OAS stages with every requirement done but not yet submitted show', async ({
	page
}) => {
	await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Ready to submit/ }).click();
	const ready = page.locator('section[aria-label="Ready to submit"]');
	// Liam has ticked all of Bushcraft 2, and Mia's Milestone 3 has every participate and lead
	await expect(ready.locator('.group-heading')).toHaveText([/Liam Smith/, /Mia Brown/]);
	await expect(ready.locator('.approval-card').nth(1)).toContainText('Milestone 3');
	await expect(ready.locator('.approval-card').first()).toContainText('OAS Bushcraft 2');
	await expect(ready.locator('.approval-card').first()).toContainText(
		'Every statement and the logbook ticked'
	);
	await expect(ready.getByRole('button', { name: 'Submit' })).toBeDisabled();
});

test('ready milestones are ticked and submitted for review together, as the youth, each lead reviewed', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Ready to submit/ }).click();
	const ready = page.locator('section[aria-label="Ready to submit"]');
	await ready.getByLabel('Submit Milestone 3 for Mia Brown').check();
	await ready.getByRole('button', { name: 'Submit 1' }).click();
	await expect(page.locator('.confirm-box')).toContainText(
		'Submit Milestone 3 for Mia Brown for review?'
	);
	await ready.getByRole('button', { name: 'Yes, submit' }).click();
	await expect(page.locator('.alert-success')).toContainText(
		'Submitted Milestone 3 for Mia Brown.'
	);
	await expect(ready.locator('.approval-card', { hasText: 'Milestone 3' })).toHaveCount(0);

	// As Terrain's Milestones page does: the leads reviewed on the record, then submitted on her behalf
	const writes = terrain.writes.filter((w) => w.request.includes('unit-1-m2/achievements'));
	expect(writes.map((w) => w.request.replace(/\/achievements\/[^/]+/, '/achievements/ID'))).toEqual(
		[
			'PUT achievements/members/unit-1-m2/achievements/ID',
			'POST achievements/members/unit-1-m2/achievements/ID/submit-on-behalf'
		]
	);
	expect(writes[0].body).toMatchObject({
		achievement_type: 'milestone',
		// Terrain's page uses the first review template for every milestone
		template: 'milestone/scout/review/1',
		version: 3,
		section: 'scout',
		answers: {
			'leader_review_leader-community-0': ' ',
			'leader_review_leader-creative-4': ' ',
			'assist_review_assistant-personal_growth-0': ' ',
			supporting_files: []
		},
		uploads: [],
		reset_to_draft: false
	});
	expect(Object.keys((writes[0].body as { answers: object }).answers)).toHaveLength(8);
	expect(writes[1].body).toMatchObject({ type: 'review', unit_id: 'unit-1' });
	expect(terrain.requests).toContain('POST members/members/unit-1-m2/assume-profiles');
});

test("a milestone Terrain won't submit says which step failed and Terrain's reason", async ({
	page
}) => {
	await fakeTerrain(page, { refuseSubmit: 'Milestone 2 must be awarded first' });
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Ready to submit/ }).click();
	const ready = page.locator('section[aria-label="Ready to submit"]');
	await ready.getByLabel('Submit Milestone 3 for Mia Brown').check();
	await ready.getByRole('button', { name: 'Submit 1' }).click();
	await ready.getByRole('button', { name: 'Yes, submit' }).click();
	await expect(page.locator('.alert-danger')).toHaveText(
		"Milestone 3 for Mia Brown: Terrain didn't accept submitting it (response 400): Milestone 2 must be awarded first"
	);
	// Still there to try again
	await expect(ready.locator('.approval-card', { hasText: 'Milestone 3' })).toHaveCount(1);
});

test('an OAS stage with everything ticked is submitted for review from Approvals', async ({
	page
}) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	await page.getByRole('tab', { name: /^Ready to submit/ }).click();
	const ready = page.locator('section[aria-label="Ready to submit"]');
	await ready.getByRole('button', { name: 'Tick all' }).click();
	await ready.getByRole('button', { name: 'Submit 2' }).click();
	await expect(ready.locator('.confirm-box li')).toHaveText([
		'OAS Bushcraft 2, Liam Smith',
		'Milestone 3, Mia Brown'
	]);
	await ready.getByRole('button', { name: 'Yes, submit' }).click();
	await expect(page.locator('.alert-success')).toContainText('Submitted 2.');
	await expect(ready).toHaveCount(0);
	// Liam's stage submitted on his behalf, as Record OAS does
	const submit = terrain.writes.find((w) =>
		/^POST achievements\/members\/unit-1-m1\/achievements\/[^/]+\/submit-on-behalf$/.test(w.request)
	);
	expect(submit?.body).toMatchObject({ type: 'review', unit_id: 'unit-1' });
	expect(terrain.requests).toContain('POST members/members/unit-1-m1/assume-profiles');
});

test('flags a youth who is also in another of the leader’s units, in case it is still signing them off', async ({
	page
}) => {
	await fakeTerrain(page, {
		units: [
			{ id: 'unit-1', name: 'Mt Example Scouts', section: 'scout' },
			{ id: 'cub-1', name: 'Mt Example Cubs', section: 'cub' }
		]
	});
	await logIn(page);
	await page.selectOption('#page-unit', 'unit-1');
	await navigate(page, 'approvals/');
	// Noah is linking from the Cubs, so he's in both
	await page.getByRole('tab', { name: /^Award/ }).click();
	const noah = page
		.getByRole('region', { name: 'Ready to award' })
		.getByRole('region', { name: 'Noah Jones' });
	await expect(noah.locator('.also-in')).toHaveText(
		"Noah is also in Mt Example Cubs. Check that section isn't still signing off their records."
	);
	await page.getByRole('tab', { name: /^Approve/ }).click();
	await expect(
		page.getByRole('region', { name: 'Liam Smith' }).locator('.approval-card').first()
	).toBeVisible();
	await expect(page.getByRole('region', { name: 'Liam Smith' }).locator('.also-in')).toHaveCount(0);
});

test('several are approved together after one confirm, as Award does', async ({ page }) => {
	const terrain = await fakeTerrain(page);
	await logIn(page);
	await navigate(page, 'approvals/');
	const section = page.getByRole('region', { name: /^To approve/ });
	// Nothing ticked, nothing to approve
	await expect(section.getByRole('button', { name: /^Approve/ })).toBeDisabled();
	await section.getByRole('button', { name: 'Tick all' }).click();
	// Ava's has this leader's vote already, and Noah's isn't one Beacon approves, so two can be ticked
	await expect(section.getByRole('checkbox', { name: /^Approve / })).toHaveCount(2);
	await section.getByRole('button', { name: 'Approve 2' }).click();
	await expect(page.locator('.confirm-box')).toContainText('Approve these 2?');
	await expect(page.locator('.confirm-box li')).toHaveCount(2);
	expect(terrain.writes).toEqual([]);
	await page.getByRole('button', { name: 'Yes, approve' }).click();
	await expect(page.locator('.alert-success')).toContainText('Approved 2.');
	expect(
		terrain.writes.filter((w) => w.request.endsWith('/assessments')).map((w) => w.request)
	).toHaveLength(2);
});
