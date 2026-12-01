// A roundup: a leader sits with one youth or a few, picks a themed set of "I" statements from the stages
// they're working on, then works through them, youth by youth or statement by statement, ticking what
// each has shown.

import { classify, OTHER_THEME, OUTING_THEME } from '../insights/skillThemes.js';
import { isCoreStream, MAX_STAGE, STREAMS } from '../insights/insightsCalculator.js';
import { isEditable } from './recording.js';

/** A youth's OAS record for a stage, as far as a roundup needs it */
export interface StageRecord {
	/** Terrain's stream key, e.g. "bushcraft" */
	stream: string;
	stage: number;
	status: string;
}

export interface StageRef {
	stream: string;
	stage: number;
}

const COMPLETE = ['awarded', 'approved'];

/**
 * The stages a youth is working on: each stage they've started that's still open (not submitted or
 * complete), and in each core stream the next stage above the highest they've completed, if they
 * haven't a record for it. Lowest first within each stream
 */
export function workingStages(records: readonly StageRecord[]): StageRef[] {
	const result: StageRef[] = [];
	const add = (stream: string, stage: number) => {
		if (!result.some((r) => r.stream === stream && r.stage === stage))
			result.push({ stream, stage });
	};
	for (const r of records) if (isEditable(r.status)) add(r.stream, r.stage);
	for (const stream of STREAMS.filter((s) => s.isCore)) {
		const own = records.filter((r) => r.stream === stream.key);
		const completed = Math.max(
			0,
			...own.filter((r) => COMPLETE.includes(r.status)).map((r) => r.stage)
		);
		const next = completed + 1;
		if (next <= MAX_STAGE && !own.some((r) => r.stage === next)) add(stream.key, next);
	}
	const order = (stream: string) => {
		const i = STREAMS.findIndex((s) => s.key === stream);
		return i < 0 ? STREAMS.length : i;
	};
	return result.sort(
		(a, b) =>
			Number(!isCoreStream(a.stream)) - Number(!isCoreStream(b.stream)) ||
			order(a.stream) - order(b.stream) ||
			a.stage - b.stage
	);
}

/** A statement's skill theme, as Insights groups them, e.g. "Knots & Lashings" */
export const themeOf = (statement: { group: string; label: string }) =>
	classify(statement.group, statement.label);

/**
 * The skill theme an activity's title points to, e.g. "Knots & Lashings" for "Knots and lashings night",
 * found as Insights finds a statement's; nothing when the title names no skill (e.g. "Wombat patrol night")
 */
export function themeFromTitle(title: string): string {
	const theme = classify('', title);
	return theme === OTHER_THEME || theme === OUTING_THEME ? '' : theme;
}
