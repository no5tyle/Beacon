import { describe, expect, it } from 'vitest';
import { missingCoreStages, missingStatementKeys } from '#lib/services/reports.js';

describe('missingCoreStages', () => {
	const stages = (...list: [string, number][]) =>
		list.map(([stream, stage]) => ({ stream, stage }));

	it('lists each core stage up to the one required that has no record', () => {
		expect(
			missingCoreStages(
				stages(
					['bushcraft', 1],
					['bushcraft', 2],
					['bushwalking', 1],
					['camping', 1],
					['camping', 2]
				),
				3
			)
		).toEqual([
			{ stream: 'bushcraft', stage: 3 },
			{ stream: 'bushwalking', stage: 2 },
			{ stream: 'bushwalking', stage: 3 },
			{ stream: 'camping', stage: 3 }
		]);
	});

	it('includes a stage below one completed, and ignores non-core streams and higher stages', () => {
		expect(
			missingCoreStages(
				stages(
					['bushcraft', 1],
					['bushcraft', 3],
					['bushwalking', 1],
					['bushwalking', 2],
					['camping', 1],
					['camping', 2],
					['camping', 6],
					['cycling', 1]
				),
				2
			)
		).toEqual([{ stream: 'bushcraft', stage: 2 }]);
	});

	it('needs nothing where the award needs no stage', () => {
		expect(missingCoreStages([], 0)).toEqual([]);
	});
});

describe('missingStatementKeys', () => {
	const stage = (
		template: string,
		status: 'awarded' | 'approved' | 'started' | 'needed',
		achieved: boolean[]
	) => ({
		stream: 'x',
		streamDisplay: 'X',
		stage: 1,
		template,
		status,
		awarded: '',
		statements: achieved.map((done, i) => ({
			inputId: `i${i}`,
			group: 'Do',
			label: '',
			achieved: done
		}))
	});

	it('keys the statements still to do on started and needed stages, as the Reference does', () => {
		expect(
			missingStatementKeys([
				stage('oas/bushwalking/4', 'started', [true, false, false]),
				stage('oas/camping/5/latest.json', 'needed', [false]),
				stage('oas/bushcraft/2', 'awarded', [true, true]),
				stage('oas/alpine/skiing/4', 'approved', [true])
			])
		).toEqual(['bushwalking/4:i1', 'bushwalking/4:i2', 'camping/5:i0']);
	});
});
