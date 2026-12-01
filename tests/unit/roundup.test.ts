import { describe, expect, it } from 'vitest';
import { themeFromTitle, themeOf, workingStages } from '#lib/model/oas/roundup.js';

describe('workingStages', () => {
	it('takes stages started and still open, and the next core stage above the highest completed', () => {
		expect(
			workingStages([
				{ stream: 'bushcraft', stage: 1, status: 'awarded' },
				{ stream: 'bushcraft', stage: 2, status: 'in_progress' },
				{ stream: 'bushwalking', stage: 1, status: 'awarded' },
				{ stream: 'bushwalking', stage: 2, status: 'approved' },
				{ stream: 'camping', stage: 1, status: 'pending_review' },
				{ stream: 'cycling', stage: 1, status: 'draft_review' }
			])
		).toEqual([
			{ stream: 'bushcraft', stage: 2 },
			{ stream: 'bushwalking', stage: 3 },
			// Camping 1 is submitted, so nothing in camping can be added to now
			{ stream: 'cycling', stage: 1 }
		]);
	});

	it('starts a youth with no records at Stage 1 of each core stream', () => {
		expect(workingStages([])).toEqual([
			{ stream: 'bushcraft', stage: 1 },
			{ stream: 'bushwalking', stage: 1 },
			{ stream: 'camping', stage: 1 }
		]);
	});
});

describe('themeOf', () => {
	it('groups statements as Insights does', () => {
		expect(themeOf({ group: 'Do', label: 'I can tie a reef knot and a clove hitch.' })).toBe(
			'Knots & Lashings'
		);
	});
});

describe('themeFromTitle', () => {
	it("finds the skill an activity's title names, or nothing", () => {
		expect(themeFromTitle('Knots and lashings night')).toBe('Knots & Lashings');
		expect(themeFromTitle('Map and compass')).toBe('Navigation & Maps');
		expect(themeFromTitle('Wombat patrol night')).toBe('');
	});
});
