import { describe, expect, it } from 'vitest';
import {
	isActive,
	mainPages,
	moreBadge,
	morePages,
	phoneTabs,
	profilePages,
	signedOutPages
} from './navigation.js';

const leader = { signedIn: true, isYouth: false, logging: false };
const youth = { signedIn: true, isYouth: true, logging: false };

describe('navigation', () => {
	it('gives leaders every main page, in tab order', () => {
		expect(mainPages(leader).map((p) => p.shortTitle)).toEqual([
			'Insights',
			'Record',
			'Youth',
			'Approvals'
		]);
	});

	it('gives youth Record and Progress, then Reference or, on the Unit Council, Approvals', () => {
		const own = { ...youth, memberId: 'm1' };
		expect(mainPages(own).map((p) => p.shortTitle)).toEqual(['Record', 'Progress', 'Reference']);
		expect(mainPages(own).map((p) => p.href)).toEqual([
			'progress/m1/record-oas/',
			'progress/m1/',
			'oas-reference/'
		]);
		expect(mainPages({ ...own, onUnitCouncil: true }).map((p) => p.shortTitle)).toEqual([
			'Record',
			'Progress',
			'Approvals'
		]);
		// Recording isn't their Progress, though it's under it
		const [record, progress] = mainPages(own);
		expect(isActive(record, '/progress/m1/record-oas/')).toBe(true);
		expect(isActive(progress, '/progress/m1/record-oas/')).toBe(false);
		expect(isActive(record, '/record/sia-plan/')).toBe(true);
	});

	it('puts Reference (leaders) under More, with logging left to the version', () => {
		expect(morePages(leader).map((p) => p.title)).toEqual(['Reference']);
		expect(morePages({ ...leader, logging: true }).map((p) => p.title)).toEqual(['Reference']);
		expect(morePages(youth).map((p) => p.title)).toEqual([]);
		expect(morePages({ ...youth, onUnitCouncil: true }).map((p) => p.title)).toEqual(['Reference']);
	});

	it('puts Info and Logout in the profile menu, for leaders and youth alike', () => {
		expect(profilePages().map((p) => p.title)).toEqual(['Info', 'Logout']);
		expect(profilePages().map((p) => p.href)).toEqual(['info/', 'logout/']);
	});

	it('shows how many approvals wait for the leader on Approvals, in the bar rather than on More', () => {
		const main = mainPages({ ...leader, approvalsWaiting: 3 });
		expect(main.find((p) => p.title === 'Approvals')?.badge).toBe(3);
		expect(moreBadge(morePages({ ...leader, approvalsWaiting: 3 }))).toBe(0);
	});

	it('has no Log an issue link any more', () => {
		const all = [...morePages(leader), ...morePages(youth), ...profilePages()];
		expect(all.some((p) => p.title === 'Log an issue' || p.external)).toBe(false);
	});

	it('offers only Login and the Reference when signed out', () => {
		expect(signedOutPages().map((p) => p.title)).toEqual(['Login', 'Reference']);
	});

	it('marks a page active only on exactly its address when it says so', () => {
		const page = { href: '', icon: 'home', title: 'Top', shortTitle: 'Top', exact: true } as const;
		expect(isActive(page, '/')).toBe(true);
		expect(isActive(page, '/insights/')).toBe(false);
	});

	it('marks a page active on its own address and anything under it', () => {
		const progress = mainPages(leader).find((p) => p.shortTitle === 'Youth')!;
		expect(isActive(progress, '/progress/')).toBe(true);
		expect(isActive(progress, '/progress/m1/record-oas')).toBe(true);
		expect(isActive(progress, '/oas/sign-off/')).toBe(false);
	});

	describe('phone tabs', () => {
		const titles = ({ main, more }: ReturnType<typeof phoneTabs>) => ({
			main: main.map((p) => p.shortTitle),
			more: more.map((p) => p.title)
		});

		it('give leaders Insights, Record, Youth and Approvals, the same whichever page is open', () => {
			for (const path of [
				'/insights/',
				'/progress/m1/',
				'/approvals/',
				'/oas-reference/',
				'/info/'
			])
				expect(titles(phoneTabs(leader, path))).toEqual({
					main: ['Insights', 'Record', 'Youth', 'Approvals'],
					more: ['Reference', 'Info', 'Logout']
				});
		});

		it('give youth Record, Progress and Reference in the bar, or Approvals on the Unit Council', () => {
			expect(titles(phoneTabs(youth, '/progress/'))).toEqual({
				main: ['Record', 'Progress', 'Reference'],
				more: ['Info', 'Logout']
			});
			expect(titles(phoneTabs({ ...youth, onUnitCouncil: true }, '/info/'))).toEqual({
				main: ['Record', 'Progress', 'Approvals'],
				more: ['Reference', 'Info', 'Logout']
			});
		});

		it('leave the bar as it is on the logging page', () => {
			expect(titles(phoneTabs(leader, '/logging/')).main).toEqual([
				'Insights',
				'Record',
				'Youth',
				'Approvals'
			]);
		});
	});
});
