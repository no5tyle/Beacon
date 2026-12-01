<!--
	A roundup: sit with one youth or a few, pick a themed set of "I" statements from the stages they're
	working on, then work through them youth by youth or statement by statement, ticking what each has
	shown. What's ticked is saved as each youth or statement is finished with (saving switches Terrain to
	the youth's profile and back), and stages left complete can be submitted for review at the end.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import BackLink from '#lib/components/BackLink.svelte';
	import ChooseUnit from '#lib/components/ChooseUnit.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import StepBar from '#lib/components/StepBar.svelte';
	import VerifierLevels from '#lib/components/VerifierLevels.svelte';
	import { isCoreStream } from '#lib/model/insights/insightsCalculator.js';
	import { requirementsAboveBase } from '#lib/model/oas/naaf.js';
	import {
		statements as templateStatements,
		verifierFor,
		type OASStatement
	} from '#lib/model/oas/recording.js';
	import { themeOf, workingStages } from '#lib/model/oas/roundup.js';
	import {
		forYouth,
		isDone,
		readyToSubmit,
		type SignOffOutcome,
		type UnitOASRecord
	} from '#lib/model/oas/signOff.js';
	import type { OASStage } from '#lib/model/oas/templates.js';
	import { asc, distinct, groupBy, sortBy } from '#lib/model/util.js';
	import { pagePath } from '#lib/paths.js';
	import { app, members, oas, recording } from '#lib/services/index.js';
	import type { MemberSummary } from '#lib/services/members.js';
	import { OASService } from '#lib/services/oas.js';
	import { readSetting, writeSetting } from '#lib/stores/storage.js';

	type Step = 'youth' | 'statements' | 'verifier' | 'work' | 'done';
	type Mode = 'youth' | 'statement';

	/** A stage in the roundup: its statements, the chosen youth working on it, and the unit's records */
	interface RoundupStage {
		stage: OASStage;
		statements: OASStatement[];
		youthIds: string[];
		records: Map<string, UnitOASRecord>;
	}

	/** Where a youth stands on a statement: not on that stage, can't be changed, has it, or can be given it */
	type Standing = 'none' | 'locked' | 'done' | 'open';

	const MODE_KEY = 'beacon-roundup-mode';
	const YOUTH_BY_KEY = 'beacon-roundup-youth-by';

	let step = $state<Step>('youth');
	let youth = $state<MemberSummary[]>([]);
	let chosen = $state<string[]>([]);
	let allStages = $state<OASStage[]>([]);
	let stages = $state.raw<RoundupStage[]>([]);
	// Statements picked for the roundup, by stage (template link)
	let picked = $state<Record<string, string[]>>({});
	// Ticked and not yet saved, and saved this roundup: by youth, then stage
	let ticks = $state<Record<string, Record<string, string[]>>>({});
	let saved = $state<Record<string, Record<string, string[]>>>({});
	// By youth or by statement: as last chosen, unless the address asks (from an activity, by statement)
	const askedMode = page.url.searchParams.get('mode');
	let mode = $state<Mode>(
		askedMode === 'statement' || askedMode === 'youth'
			? askedMode
			: readSetting(MODE_KEY) === 'statement'
				? 'statement'
				: 'youth'
	);
	let youthIndex = $state(0);
	let statementIndex = $state(0);
	let verifier = $state(recording.defaultVerifier());
	let reviewedFor = $state('');
	let loading = $state(false);
	let saving = $state(false);
	let message = $state('');
	let problems = $state<string[]>([]);
	let submitOutcomes = $state<Record<string, SignOffOutcome>>({});

	// Youth listed by patrol, as a roundup is often done with one, or by name
	let youthBy = $state<'patrol' | 'name'>(readSetting(YOUTH_BY_KEY) === 'name' ? 'name' : 'patrol');
	$effect(() => writeSetting(YOUTH_BY_KEY, youthBy));

	const unitId = $derived(app.unitId);

	// The unit's youth, with those named in the address (e.g. from a youth's page) already chosen
	$effect(() => {
		const unit = unitId;
		if (!unit) return;
		untrack(() => {
			youth = [];
			const asked = (page.url.searchParams.get('ids') ?? '').split(',').filter(Boolean);
			members
				.youth(unit)
				.then((found) => {
					if (unit !== app.unitId) return;
					youth = sortBy(
						found,
						asc((m) => m.firstName),
						asc((m) => m.lastName)
					);
					chosen = asked.filter((id) => youth.some((y) => y.id === id));
					// From a youth's Sign off, straight on to their statements
					if (page.url.searchParams.get('start') === 'statements' && chosen.length > 0)
						void goToStatements();
				})
				.catch(() => (message = "Couldn't load the unit's youth from Terrain."));
		});
	});

	onMount(() => {
		oas
			.stageList()
			.then((list) => (allStages = list))
			.catch(() => {});
	});

	const nameOf = (memberId: string) => {
		const m = youth.find((y) => y.id === memberId);
		return m ? `${m.firstName} ${members.lastName(m)}` : '';
	};
	const firstName = (memberId: string) => youth.find((y) => y.id === memberId)?.firstName ?? '';
	const chosenInOrder = $derived(youth.filter((m) => chosen.includes(m.id)));
	const stageName = (stage: OASStage) => `${stage.stream} Stage ${stage.stage}`;
	const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
	const names = (ids: string[]) =>
		ids.length <= 1
			? ids.map(firstName).join('')
			: `${ids.slice(0, -1).map(firstName).join(', ')} and ${firstName(ids.at(-1)!)}`;

	const NO_PATROL = 'No patrol';
	const patrols = $derived(
		sortBy(
			groupBy(youth, (m) => m.patrolName || NO_PATROL),
			asc((g) => g.key === NO_PATROL),
			asc((g) => g.key)
		)
	);
	const allChosen = (list: MemberSummary[]) => list.every((m) => chosen.includes(m.id));
	/** Picks everyone in the patrol, or, when they all are already, none of them */
	function togglePatrol(list: MemberSummary[]) {
		const ids = list.map((m) => m.id);
		chosen = allChosen(list)
			? chosen.filter((id) => !ids.includes(id))
			: youth.filter((y) => ids.includes(y.id) || chosen.includes(y.id)).map((y) => y.id);
	}

	function toggleYouth(memberId: string, on: boolean) {
		chosen = on
			? youth.filter((y) => y.id === memberId || chosen.includes(y.id)).map((y) => y.id)
			: chosen.filter((id) => id !== memberId);
	}

	// ---- Statements: the stages the chosen youth are working on ----

	async function loadStage(stage: OASStage, youthIds: string[]): Promise<RoundupStage> {
		const [template, records] = await Promise.all([
			recording.loadTemplate(stage),
			recording.loadUnitStage(unitId, stage)
		]);
		return { stage, statements: templateStatements(template, null), youthIds, records };
	}

	async function goToStatements() {
		if (chosen.length === 0 || !unitId) return;
		step = 'statements';
		message = '';
		loading = true;
		try {
			const list = allStages.length > 0 ? allStages : await oas.stageList();
			allStages = list;
			const working = await Promise.all(
				chosenInOrder.map(
					async (m) => [m.id, workingStages(await recording.memberStageRecords(m.id))] as const
				)
			);
			// Each stage once, with whichever chosen youth are working on it, in the first youth's order
			const wanted: { stage: OASStage; youthIds: string[] }[] = [];
			for (const [memberId, refs] of working)
				for (const ref of refs) {
					const stage = OASService.findStage(list, ref.stream, ref.stage);
					if (!stage) continue;
					let entry = wanted.find((w) => w.stage.templateLink === stage.templateLink);
					if (!entry) wanted.push((entry = { stage, youthIds: [] }));
					entry.youthIds.push(memberId);
				}
			// Stages already picked from stay, for all of them: e.g. the same statements with other youth
			for (const link of Object.keys(picked)) {
				const stage = list.find((s) => s.templateLink === link);
				if (stage && !wanted.some((w) => w.stage.templateLink === link))
					wanted.push({ stage, youthIds: [...chosen] });
			}
			const loaded = await Promise.all(
				wanted.map((w) => loadStage(w.stage, w.youthIds).catch(() => null))
			);
			stages = sortStages(loaded.filter((s): s is RoundupStage => s !== null));
			// From an activity, its theme filtered to, if any of the statements anyone needs are in it
			const askedTheme = page.url.searchParams.get('theme') ?? '';
			if (askedTheme && themes.includes(askedTheme)) themeFilter = [askedTheme];
			// Anything picked before that's no longer offered goes
			picked = Object.fromEntries(
				Object.entries(picked).filter(([link]) => stages.some((s) => s.stage.templateLink === link))
			);
		} catch {
			message = "Couldn't load the youth's OAS from Terrain.";
		}
		loading = false;
	}

	const sortStages = (list: RoundupStage[]) =>
		sortBy(
			list,
			asc((s) => !isCoreStream(s.stage.stream.toLowerCase())),
			asc((s) => s.stage.stream),
			asc((s) => s.stage.stage)
		);

	// Another stage, for every chosen youth: one none of them is working on yet
	const otherStages = $derived(
		sortBy(
			allStages.filter(
				(s) => s.templateLink && !stages.some((r) => r.stage.templateLink === s.templateLink)
			),
			asc((s) => !isCoreStream(s.stream.toLowerCase())),
			asc((s) => s.stream),
			asc((s) => s.stage),
			asc((s) => s.selectListItemText)
		)
	);
	let addLink = $state('');
	async function addStage() {
		const stage = allStages.find((s) => s.templateLink === addLink);
		addLink = '';
		if (!stage) return;
		loading = true;
		try {
			stages = sortStages([...stages, await loadStage(stage, [...chosen])]);
		} catch {
			message = `Couldn't load ${stageName(stage)} from Terrain.`;
		}
		loading = false;
	}

	const standing = (memberId: string, s: RoundupStage, inputId: string): Standing => {
		if (!s.youthIds.includes(memberId)) return 'none';
		const record = s.records.get(memberId);
		if (forYouth(record, []).state === 'Locked') return 'locked';
		return isDone(record, inputId) ? 'done' : 'open';
	};
	const needing = (s: RoundupStage, inputId: string) =>
		s.youthIds.filter((id) => standing(id, s, inputId) === 'open');

	const isPicked = (s: RoundupStage, inputId: string) =>
		picked[s.stage.templateLink]?.includes(inputId) ?? false;
	function setPicked(s: RoundupStage, inputIds: string[]) {
		const ordered = s.statements.map((st) => st.inputId).filter((id) => inputIds.includes(id));
		if (ordered.length === 0) delete picked[s.stage.templateLink];
		else picked[s.stage.templateLink] = ordered;
	}
	const togglePicked = (s: RoundupStage, inputId: string) =>
		setPicked(
			s,
			isPicked(s, inputId)
				? (picked[s.stage.templateLink] ?? []).filter((id) => id !== inputId)
				: [...(picked[s.stage.templateLink] ?? []), inputId]
		);

	// The skill themes among the statements someone still needs, as Insights groups them
	const themes = $derived(
		sortBy(
			distinct(
				stages.flatMap((s) =>
					s.statements.filter((st) => needing(s, st.inputId).length > 0).map(themeOf)
				)
			),
			asc((t) => t)
		)
	);
	const themeCount = (theme: string) =>
		stages.reduce(
			(n, s) =>
				n +
				s.statements.filter((st) => themeOf(st) === theme && needing(s, st.inputId).length > 0)
					.length,
			0
		);
	// Themes filter the statements shown, to pick from; none chosen shows them all
	let themeFilter = $state<string[]>([]);
	const toggleTheme = (theme: string) =>
		(themeFilter = themeFilter.includes(theme)
			? themeFilter.filter((t) => t !== theme)
			: [...themeFilter, theme]);
	// Filtered, a theme's statements someone still needs; otherwise every statement
	const shownStatements = (s: RoundupStage) =>
		themeFilter.length === 0
			? s.statements
			: s.statements.filter(
					(st) => themeFilter.includes(themeOf(st)) && needing(s, st.inputId).length > 0
				);
	// A stage's statements shown that someone still needs: all picked at once, or, when they are, none
	const stagePickable = (s: RoundupStage) =>
		shownStatements(s).filter((st) => needing(s, st.inputId).length > 0);
	const stageAllPicked = (s: RoundupStage) => {
		const list = stagePickable(s);
		return list.length > 0 && list.every((st) => isPicked(s, st.inputId));
	};
	function toggleStage(s: RoundupStage) {
		const ids = stagePickable(s).map((st) => st.inputId);
		const now = picked[s.stage.templateLink] ?? [];
		setPicked(
			s,
			stageAllPicked(s) ? now.filter((id) => !ids.includes(id)) : distinct([...now, ...ids])
		);
	}

	function selectShown() {
		for (const s of stages)
			for (const st of shownStatements(s))
				if (needing(s, st.inputId).length > 0 && !isPicked(s, st.inputId))
					togglePicked(s, st.inputId);
	}

	const pickedStages = $derived(
		stages.filter((s) => (picked[s.stage.templateLink] ?? []).length > 0)
	);
	const pickedCount = $derived(
		pickedStages.reduce((n, s) => n + (picked[s.stage.templateLink] ?? []).length, 0)
	);

	// ---- The verifier: entered and checked beyond Scouting Adventure, as Record OAS does ----

	const verifierLevels = $derived(
		requirementsAboveBase(
			pickedStages
				.filter((s) => s.statements.some((st) => isPicked(s, st.inputId) && !st.isLogbook))
				.map((s) => s.stage)
		)
	);
	const aboveBase = $derived(verifierLevels.length > 0);
	$effect(() => {
		const above = aboveBase;
		untrack(() => {
			const next = verifierFor(verifier, above, recording.defaultVerifier());
			if (next !== verifier) verifier = next;
		});
	});
	const reviewKey = $derived(
		[verifier.name.trim(), verifier.contact.trim(), ...verifierLevels.map((r) => r.title)].join('|')
	);
	const verifierReviewed = $derived(!aboveBase || reviewedFor === reviewKey);
	const verifierValid = $derived(
		verifier.name.trim() !== '' && verifier.contact.trim() !== '' && verifierReviewed
	);

	function next() {
		if (pickedCount === 0) return;
		message = '';
		if (aboveBase) step = 'verifier';
		else startWork();
	}

	function startWork() {
		step = 'work';
		youthIndex = 0;
		statementIndex = 0;
		problems = [];
	}

	// ---- Working through: by youth or by statement ----

	interface StatementItem {
		s: RoundupStage;
		st: OASStatement;
	}
	const statementItems = $derived<StatementItem[]>(
		pickedStages.flatMap((s) =>
			s.statements
				.filter((st) => isPicked(s, st.inputId))
				.filter(() => s.youthIds.some((id) => chosen.includes(id)))
				.map((st) => ({ s, st }))
		)
	);
	const youthItems = $derived(
		chosenInOrder.filter((m) => statementItems.some(({ s }) => s.youthIds.includes(m.id)))
	);
	const currentYouth = $derived(youthItems[Math.min(youthIndex, youthItems.length - 1)]);
	const currentStatement = $derived(
		statementItems[Math.min(statementIndex, statementItems.length - 1)]
	);
	const index = $derived(mode === 'youth' ? youthIndex : statementIndex);
	const total = $derived(mode === 'youth' ? youthItems.length : statementItems.length);

	const ticked = (memberId: string, s: RoundupStage) =>
		ticks[memberId]?.[s.stage.templateLink] ?? [];
	const savedHere = (memberId: string, s: RoundupStage, inputId: string) =>
		saved[memberId]?.[s.stage.templateLink]?.includes(inputId) ?? false;
	const isTicked = (memberId: string, s: RoundupStage, inputId: string) =>
		ticked(memberId, s).includes(inputId);
	function setTick(memberId: string, s: RoundupStage, inputId: string, on: boolean) {
		if (standing(memberId, s, inputId) !== 'open') return;
		const own = (ticks[memberId] ??= {});
		const now = own[s.stage.templateLink] ?? [];
		own[s.stage.templateLink] = on
			? s.statements.map((st) => st.inputId).filter((id) => id === inputId || now.includes(id))
			: now.filter((id) => id !== inputId);
	}
	const pendingCount = $derived(
		Object.values(ticks).reduce(
			(n, byStage) => n + Object.values(byStage).reduce((m, ids) => m + ids.length, 0),
			0
		)
	);
	const pendingFor = (memberId: string) =>
		Object.values(ticks[memberId] ?? {}).reduce((n, ids) => n + ids.length, 0);

	function tickAllForYouth(memberId: string) {
		for (const { s, st } of statementItems) setTick(memberId, s, st.inputId, true);
	}
	function tickEveryone(item: StatementItem) {
		for (const id of item.s.youthIds)
			if (chosen.includes(id)) setTick(id, item.s, item.st.inputId, true);
	}

	/**
	 * Saves what's ticked, for one youth or one statement, or everything: one save for each youth and
	 * stage, reading their record fresh first, then the stages' records again so they show as done
	 */
	async function save(only?: { memberId?: string; s?: RoundupStage; inputId?: string }) {
		if (saving || !verifierValid) return;
		const work: { memberId: string; s: RoundupStage; inputIds: string[] }[] = [];
		for (const m of chosenInOrder) {
			if (only?.memberId && m.id !== only.memberId) continue;
			for (const s of stages) {
				if (only?.s && s !== only.s) continue;
				const ids = ticked(m.id, s).filter((id) => !only?.inputId || id === only.inputId);
				if (ids.length > 0) work.push({ memberId: m.id, s, inputIds: ids });
			}
		}
		if (work.length === 0) return;
		saving = true;
		const who = $state.snapshot(verifier);
		for (const { memberId, s, inputIds } of work) {
			const outcome = await recording.signOff(memberId, s.stage, inputIds, who);
			const left = ticked(memberId, s).filter((id) => !inputIds.includes(id));
			if (outcome.state === 'Saved') {
				const own = (saved[memberId] ??= {});
				own[s.stage.templateLink] = distinct([...(own[s.stage.templateLink] ?? []), ...inputIds]);
				ticks[memberId][s.stage.templateLink] = left;
			} else if (outcome.state === 'Skipped') {
				ticks[memberId][s.stage.templateLink] = left;
				problems = [...problems, `${nameOf(memberId)}, ${stageName(s.stage)}: ${outcome.message}`];
			} else {
				problems = [...problems, `${nameOf(memberId)}, ${stageName(s.stage)}: ${outcome.message}`];
			}
		}
		// The records again, so what was saved shows as done
		const touched = distinct(work.map((w) => w.s));
		const refreshed: { s: RoundupStage; records: Map<string, UnitOASRecord> }[] = [];
		for (const s of touched) {
			try {
				refreshed.push({ s, records: await recording.loadUnitStage(unitId, s.stage) });
			} catch {
				// Shown as before; Terrain has what was saved
			}
		}
		stages = stages.map((s) => {
			const fresh = refreshed.find((r) => r.s === s);
			return fresh ? { ...s, records: fresh.records } : s;
		});
		saving = false;
	}

	// Moving on saves what was ticked for the youth or statement being left
	/*
		By youth, moving on saves the youth being left: one save for each of their stages. By statement,
		the ticks are kept until Finish (or Save now, switching to By youth, or going back), then saved
		together, one save for each youth and stage rather than one for each statement
	*/
	async function saveCurrent() {
		if (mode === 'youth' && currentYouth) await save({ memberId: currentYouth.id });
	}

	async function move(by: number) {
		await saveCurrent();
		if (mode === 'youth')
			youthIndex = Math.max(0, Math.min(youthItems.length - 1, youthIndex + by));
		else statementIndex = Math.max(0, Math.min(statementItems.length - 1, statementIndex + by));
		window.scrollTo({ top: 0 });
	}

	async function jumpTo(i: number) {
		await saveCurrent();
		if (mode === 'youth') youthIndex = i;
		else statementIndex = i;
	}

	// Leaving with ticks not yet saved (By statement keeps them until the end) asks first; closing the
	// tab or app has the browser ask
	beforeNavigate((navigation) => {
		if (pendingCount === 0) return;
		if (navigation.willUnload) navigation.cancel();
		else if (
			!confirm(`${plural(pendingCount, 'tick')} not saved to Terrain yet. Leave without them?`)
		)
			navigation.cancel();
	});

	async function switchMode(to: Mode) {
		if (to === mode) return;
		await save();
		mode = to;
		writeSetting(MODE_KEY, to);
	}

	async function finish() {
		await save();
		if (pendingCount === 0) step = 'done';
	}

	// ---- Done: what each youth was signed off, and stages now ready for the Unit Council ----

	const savedList = (memberId: string) =>
		stages
			.map((s) => ({
				s,
				statements: s.statements.filter((st) => savedHere(memberId, s, st.inputId))
			}))
			.filter((x) => x.statements.length > 0);
	const savedTotal = $derived(
		Object.values(saved).reduce(
			(n, byStage) => n + Object.values(byStage).reduce((m, ids) => m + ids.length, 0),
			0
		)
	);
	const readyForReview = $derived(
		chosenInOrder.flatMap((m) =>
			stages
				.filter(
					(s) =>
						s.youthIds.includes(m.id) &&
						!submitOutcomes[`${m.id}|${s.stage.templateLink}`] &&
						readyToSubmit(
							s.records.get(m.id),
							s.statements.map((st) => st.inputId)
						)
				)
				.map((s) => ({ member: m, s }))
		)
	);
	async function submitReady() {
		if (saving) return;
		saving = true;
		const ready = readyForReview.map((r) => ({
			key: `${r.member.id}|${r.s.stage.templateLink}`,
			...r
		}));
		for (const r of ready) submitOutcomes[r.key] = { state: 'Waiting', savedCount: 0, message: '' };
		for (const r of ready) {
			submitOutcomes[r.key] = { ...submitOutcomes[r.key], state: 'Saving' };
			submitOutcomes[r.key] = await recording.submitStage(r.member.id, r.s.stage);
		}
		saving = false;
	}
	const submittedName = (key: string) => {
		const [memberId, link] = key.split('|');
		const s = stages.find((r) => r.stage.templateLink === link);
		return `${nameOf(memberId)} · ${s ? stageName(s.stage) : ''}`;
	};

	/** After finishing: the same youth, choosing new statements from their stages as they now stand */
	async function sameYouth() {
		picked = {};
		clearRound();
		await goToStatements();
	}

	/** After finishing: the same statements, with other youth chosen next */
	function sameStatements() {
		chosen = [];
		stages = [];
		clearRound();
		step = 'youth';
	}

	// With the same statements and new youth, straight on to working through once they're chosen
	async function workThroughKept() {
		await goToStatements();
		if (pickedCount > 0) next();
	}

	function clearRound() {
		ticks = {};
		saved = {};
		submitOutcomes = {};
		problems = [];
		message = '';
	}

	// Statements picked and kept from the last roundup, before their stages are loaded again
	const keptCount = $derived(Object.values(picked).reduce((n, ids) => n + ids.length, 0));

	function startAgain() {
		step = 'youth';
		stages = [];
		picked = {};
		ticks = {};
		saved = {};
		submitOutcomes = {};
		problems = [];
		message = '';
	}

	const stepNames: Record<Step, string> = {
		youth: 'Choose youth',
		statements: 'Statements',
		verifier: 'Verifier',
		work: 'Work through',
		done: 'Done'
	};
	const steps = $derived<Step[]>([
		'youth',
		'statements',
		...(aboveBase ? (['verifier'] as const) : []),
		'work',
		'done'
	]);
	const back = $derived(
		step === 'statements' || step === 'verifier' || step === 'work'
			? steps[steps.indexOf(step) - 1]
			: null
	);
	const printedOn = new Date().toLocaleDateString('en-AU');
</script>

<svelte:head>
	<title>Beacon / Roundup</title>
</svelte:head>

{#snippet verifierFields()}
	<div class="field">
		<label class="form-label small" for="verifierName">Verifier name</label>
		<input id="verifierName" class="form-control" bind:value={verifier.name} />
	</div>
	<div class="field">
		<label class="form-label small" for="verifierContact">Verifier email or phone</label>
		<input id="verifierContact" class="form-control" bind:value={verifier.contact} />
		<div class="small muted">
			Recorded in Terrain as verified by a Scout member, dated today. Change it if someone else
			verified them.
		</div>
	</div>
{/snippet}

{#snippet resultIcon(outcome: SignOffOutcome)}
	<span class="result-icon {outcome.state.toLowerCase()}">
		{#if outcome.state === 'Saved'}<Icon name="check" />
		{:else if outcome.state === 'Failed'}<Icon name="x" />
		{:else if outcome.state === 'Skipped'}<Icon name="minus" />
		{:else if outcome.state === 'Saving'}<span class="spinner" role="status" aria-label="Saving"
			></span>
		{/if}
	</span>
{/snippet}

<div class="roundup has-action-bar">
	<div class="no-print">
		{#if step === 'youth'}
			<BackLink href={pagePath('progress/')} label="Youth" />
		{:else if back && !saving}
			<BackLink
				label={stepNames[back]}
				onclick={async () => {
					if (step === 'work') await save();
					step = back;
					message = '';
				}}
			/>
		{/if}
		<h2>Roundup</h2>
		<StepBar steps={steps.map((s) => stepNames[s])} current={steps.indexOf(step)} />
	</div>

	{#if message}
		<div class="alert alert-danger no-print">{message}</div>
	{/if}

	{#if !unitId}
		<ChooseUnit />
	{:else if step === 'youth'}
		{#if keptCount > 0}
			<div class="alert alert-info small kept">
				Keeping the {plural(keptCount, 'statement')} from the last roundup. Choose the youth, then work
				through them, or
				<button type="button" class="btn btn-link btn-sm inline" onclick={() => (picked = {})}
					>pick new statements</button
				>.
			</div>
		{:else}
			<p class="muted small">
				Sit with one youth or a few: pick them, then a themed set of "I" statements from the stages
				they're working on, and go through them youth by youth or statement by statement.
			</p>
		{/if}
		{#snippet youthRow(member: MemberSummary, showPatrol: boolean)}
			<label class="pick-row">
				<input
					type="checkbox"
					class="form-check-input"
					checked={chosen.includes(member.id)}
					onchange={(e) => toggleYouth(member.id, e.currentTarget.checked)}
				/>
				<span class="grow">
					{`${member.firstName} ${members.lastName(member)}`}
					{#if showPatrol && member.patrolName}<small class="detail muted"
							>{member.patrolName}</small
						>{:else if member.patrolDuty}<small class="detail muted">{member.patrolDuty}</small
						>{/if}
				</span>
			</label>
		{/snippet}
		{#if youth.length === 0}
			<p class="muted">Loading the unit's youth...</p>
		{:else}
			<div class="tabs youth-by" role="tablist" aria-label="List youth">
				<button
					type="button"
					role="tab"
					aria-selected={youthBy === 'patrol'}
					onclick={() => (youthBy = 'patrol')}>By patrol</button
				>
				<button
					type="button"
					role="tab"
					aria-selected={youthBy === 'name'}
					onclick={() => (youthBy = 'name')}>By name</button
				>
			</div>
			{#if youthBy === 'patrol'}
				{#each patrols as patrol (patrol.key)}
					<section class="patrol" aria-label={patrol.key}>
						<div class="patrol-head">
							<span class="group-title">{patrol.key}</span>
							<button
								type="button"
								class="btn btn-link btn-sm"
								onclick={() => togglePatrol(patrol.items)}
								>{allChosen(patrol.items)
									? 'None'
									: `All ${patrol.key === NO_PATROL ? 'without a patrol' : patrol.key}`}</button
							>
						</div>
						{#each patrol.items as member (member.id)}{@render youthRow(member, false)}{/each}
					</section>
				{/each}
			{:else}
				{#each youth as member (member.id)}{@render youthRow(member, true)}{/each}
			{/if}
		{/if}
		<div class="action-bar">
			<span class="small muted">{chosen.length} youth</span>
			{#if keptCount > 0}
				<span class="done-buttons">
					<button
						type="button"
						class="btn btn-outline-primary"
						disabled={chosen.length === 0 || loading}
						onclick={goToStatements}>Statements</button
					>
					<button
						type="button"
						class="btn btn-primary"
						disabled={chosen.length === 0 || loading}
						onclick={workThroughKept}>Work through</button
					>
				</span>
			{:else}
				<button
					type="button"
					class="btn btn-primary"
					disabled={chosen.length === 0}
					onclick={goToStatements}>Choose statements</button
				>
			{/if}
		</div>
	{:else if step === 'statements'}
		<div class="small muted subtitle">For {names(chosen)}</div>
		{#if loading && stages.length === 0}
			<p class="muted">Loading the stages they're working on...</p>
		{:else}
			{#if themes.length > 0}
				<!-- Folded away until wanted, saying which themes are shown -->
				<details class="theme-filter">
					<summary>
						<span class="group-title">Show by theme</span>
						<span class="small muted filter-now"
							>{themeFilter.length === 0 ? 'All' : themeFilter.join(', ')}</span
						>
					</summary>
					<div class="chip-group themes" aria-label="Show by theme">
						<button
							type="button"
							class="btn chip {themeFilter.length === 0 ? 'btn-primary' : 'btn-outline-primary'}"
							aria-pressed={themeFilter.length === 0}
							onclick={() => (themeFilter = [])}>All</button
						>
						{#each themes as theme (theme)}
							<button
								type="button"
								class="btn chip {themeFilter.includes(theme)
									? 'btn-primary'
									: 'btn-outline-primary'}"
								aria-pressed={themeFilter.includes(theme)}
								onclick={() => toggleTheme(theme)}
								>{theme}<span class="theme-count">{themeCount(theme)}</span></button
							>
						{/each}
					</div>
				</details>
				{#if themeFilter.length > 0}
					<div class="end-row">
						<button type="button" class="btn btn-link btn-sm" onclick={selectShown}
							>Select all shown</button
						>
					</div>
				{/if}
			{/if}
			{#each stages.filter((s) => shownStatements(s).length > 0) as s (s.stage.templateLink)}
				<section class="stage-card">
					<div class="stage-head">
						<span class="stage-name">
							<strong>{stageName(s.stage)}</strong>
							<span class="small muted"
								>{names(s.youthIds.filter((id) => chosen.includes(id)))}</span
							>
						</span>
						{#if stagePickable(s).length > 0}
							<button
								type="button"
								class="btn btn-link btn-sm"
								aria-label="{stageAllPicked(s) ? 'Select none of' : 'Select all of'} {stageName(
									s.stage
								)}"
								onclick={() => toggleStage(s)}>{stageAllPicked(s) ? 'None' : 'Select all'}</button
							>
						{/if}
					</div>
					{#each shownStatements(s) as st (st.inputId)}
						{@const need = needing(s, st.inputId)}
						<label class="pick-row" class:disabled={need.length === 0}>
							<input
								type="checkbox"
								class="form-check-input"
								checked={isPicked(s, st.inputId)}
								disabled={need.length === 0}
								onchange={() => togglePicked(s, st.inputId)}
							/>
							<span class="grow">
								{st.label}
								<small class="detail muted">
									{need.length === 0
										? s.youthIds.some((id) => standing(id, s, st.inputId) === 'locked')
											? 'Submitted or complete, can’t be changed'
											: s.youthIds.length === 1
												? 'Already done'
												: 'Everyone has it'
										: s.youthIds.length === 1
											? themeOf(st)
											: `${names(need)} ${need.length === 1 ? 'needs' : 'need'} it · ${themeOf(st)}`}
								</small>
							</span>
						</label>
					{/each}
				</section>
			{:else}
				<p class="muted">
					{stages.length === 0
						? "They aren't working on any stages yet. Add one below."
						: 'No one needs a statement in these themes.'}
				</p>
			{/each}
			<div class="field add-stage">
				<label class="form-label small" for="add-stage">Add another stage</label>
				<select
					id="add-stage"
					class="form-select"
					bind:value={addLink}
					onchange={addStage}
					disabled={loading}
				>
					<option value="">Choose a stage</option>
					{#each otherStages as option (option.templateLink)}
						<option value={option.templateLink}>{option.selectListItemText}</option>
					{/each}
				</select>
			</div>
		{/if}
		<div class="action-bar">
			<span class="small muted">{plural(pickedCount, 'statement')}</span>
			<button type="button" class="btn btn-primary" disabled={pickedCount === 0} onclick={next}
				>{aboveBase ? 'Check verifier' : 'Work through'}</button
			>
		</div>
	{:else if step === 'verifier'}
		<VerifierLevels requirements={verifierLevels} />
		{@render verifierFields()}
		<label class="pick-row reviewed">
			<input
				type="checkbox"
				class="form-check-input"
				checked={verifierReviewed}
				disabled={!verifier.name.trim() || !verifier.contact.trim()}
				onchange={(e) => (reviewedFor = e.currentTarget.checked ? reviewKey : '')}
			/>
			<span
				>{verifier.name.trim() || 'The verifier'} holds {verifierLevels.length === 1
					? 'this'
					: 'these'}, or a youth two stages ahead verified them</span
			>
		</label>
		<div class="action-bar">
			<span class="small muted">{verifier.name || 'No verifier'}</span>
			<button type="button" class="btn btn-primary" disabled={!verifierValid} onclick={startWork}
				>Work through</button
			>
		</div>
	{:else if step === 'work'}
		<div class="tabs work-mode" role="tablist" aria-label="Work through">
			<button
				type="button"
				role="tab"
				aria-selected={mode === 'youth'}
				disabled={saving}
				onclick={() => switchMode('youth')}>By youth</button
			>
			<button
				type="button"
				role="tab"
				aria-selected={mode === 'statement'}
				disabled={saving}
				onclick={() => switchMode('statement')}>By statement</button
			>
		</div>

		{#if !aboveBase}
			<details class="verifier">
				<summary class="small muted">Verified by {verifier.name || 'no one yet'}</summary>
				{@render verifierFields()}
			</details>
		{/if}

		{#if mode === 'youth' && currentYouth}
			{@const memberId = currentYouth.id}
			<div class="chip-group chip-scroll who">
				{#each youthItems as m, i (m.id)}
					<button
						type="button"
						class="btn chip {i === youthIndex ? 'btn-primary' : 'btn-outline-primary'}"
						disabled={saving}
						onclick={() => jumpTo(i)}
						>{m.firstName}{#if pendingFor(m.id) > 0}<span class="theme-count"
								>{pendingFor(m.id)}<span class="visually-hidden"> to save</span></span
							>{/if}</button
					>
				{/each}
			</div>
			<div class="work-head">
				<h3>{nameOf(memberId)}</h3>
				<span class="small muted">{index + 1} of {total}</span>
			</div>
			{#each pickedStages.filter((s) => s.youthIds.includes(memberId)) as s (s.stage.templateLink)}
				{@const locked = standing(memberId, s, '') === 'locked'}
				<div class="group-title">
					{stageName(s.stage)}{locked ? ' · submitted or complete, can’t be changed' : ''}
				</div>
				{#each s.statements.filter((st) => isPicked(s, st.inputId)) as st (st.inputId)}
					{@const where = standing(memberId, s, st.inputId)}
					<label class="pick-row" class:disabled={where !== 'open'}>
						<input
							type="checkbox"
							class="form-check-input"
							checked={where === 'done' || isTicked(memberId, s, st.inputId)}
							disabled={where !== 'open' || saving}
							onchange={(e) => setTick(memberId, s, st.inputId, e.currentTarget.checked)}
						/>
						<span class="grow">
							{st.label}
							{#if savedHere(memberId, s, st.inputId)}
								<small class="detail saved-note">Saved</small>
							{:else if where === 'done'}
								<small class="detail muted">Already done</small>
							{/if}
						</span>
					</label>
				{/each}
			{/each}
			<div class="end-row">
				<button
					type="button"
					class="btn btn-link btn-sm"
					disabled={saving}
					onclick={() => tickAllForYouth(memberId)}>Tick all</button
				>
			</div>
		{:else if mode === 'statement' && currentStatement}
			{@const s = currentStatement.s}
			{@const st = currentStatement.st}
			<div class="work-head">
				<span class="small muted">{stageName(s.stage)} · {st.group}</span>
				<span class="small muted">{index + 1} of {total}</span>
			</div>
			<h3 class="statement">{st.label}</h3>
			{#each s.youthIds.filter((id) => chosen.includes(id)) as memberId (memberId)}
				{@const where = standing(memberId, s, st.inputId)}
				<label class="pick-row" class:disabled={where !== 'open'}>
					<input
						type="checkbox"
						class="form-check-input"
						checked={where === 'done' || isTicked(memberId, s, st.inputId)}
						disabled={where !== 'open' || saving}
						onchange={(e) => setTick(memberId, s, st.inputId, e.currentTarget.checked)}
					/>
					<span class="grow">
						{nameOf(memberId)}
						{#if savedHere(memberId, s, st.inputId)}
							<small class="detail saved-note">Saved</small>
						{:else if where === 'done'}
							<small class="detail muted">Already done</small>
						{:else if where === 'locked'}
							<small class="detail muted">Stage submitted or complete, can’t be changed</small>
						{/if}
					</span>
				</label>
			{/each}
			<div class="end-row">
				<button
					type="button"
					class="btn btn-link btn-sm"
					disabled={saving}
					onclick={() => tickEveryone(currentStatement)}>Tick everyone</button
				>
			</div>
		{:else}
			<p class="muted">None of them needs these statements.</p>
		{/if}

		{#if problems.length > 0}
			<div class="alert alert-warning small">
				{#each problems as problem, i (i)}<div>{problem}</div>{/each}
			</div>
		{/if}

		<div class="action-bar">
			<button
				type="button"
				class="btn btn-outline-secondary"
				disabled={saving || index === 0}
				onclick={() => move(-1)}>Previous</button
			>
			{#if saving}
				<span class="small muted">Saving...</span>
			{:else if mode === 'statement' && pendingCount > 0}
				<button
					type="button"
					class="btn btn-link btn-sm save-now"
					disabled={!verifierValid}
					onclick={() => save()}>Save {plural(pendingCount, 'tick')} now</button
				>
			{:else}
				<span class="small muted"
					>{#if pendingCount > 0}{plural(pendingCount, 'tick')} to save{/if}</span
				>
			{/if}
			{#if index < total - 1}
				<button
					type="button"
					class="btn btn-primary"
					disabled={saving || !verifierValid}
					onclick={() => move(1)}>Next</button
				>
			{:else}
				<button
					type="button"
					class="btn btn-success"
					disabled={saving || !verifierValid}
					onclick={finish}>Finish</button
				>
			{/if}
		</div>
	{:else if step === 'done'}
		<section class="summary">
			<div class="summary-head">
				<h3>Roundup · {app.unitName}</h3>
				<span class="small muted">{printedOn}</span>
			</div>
			{#each chosenInOrder as m (m.id)}
				{@const list = savedList(m.id)}
				<div class="summary-youth">
					<strong>{nameOf(m.id)}</strong>
					{#if list.length === 0}
						<div class="small muted">Nothing new signed off</div>
					{:else}
						{#each list as x (x.s.stage.templateLink)}
							<div class="small summary-stage">{stageName(x.s.stage)}</div>
							<ul class="small">
								{#each x.statements as st (st.inputId)}<li>{st.label}</li>{/each}
							</ul>
						{/each}
					{/if}
				</div>
			{/each}
		</section>

		<div class="no-print">
			{#if readyForReview.length > 0}
				<div class="card ready">
					<strong>Ready for the Unit Council</strong>
					<div class="small">
						Every statement, including the logbook, is now done for {readyForReview
							.map((r) => `${r.member.firstName}'s ${stageName(r.s.stage)}`)
							.join(', ')}.
					</div>
					<button type="button" class="btn btn-success" disabled={saving} onclick={submitReady}
						>Submit {readyForReview.length} for review</button
					>
				</div>
			{/if}
			<div class="again">
				<button type="button" class="btn btn-outline-primary" disabled={saving} onclick={sameYouth}
					>Same youth, new statements</button
				>
				<button
					type="button"
					class="btn btn-outline-primary"
					disabled={saving}
					onclick={sameStatements}>Same statements, other youth</button
				>
			</div>
			{#each Object.entries(submitOutcomes) as [key, outcome] (key)}
				<div class="result-row">
					{@render resultIcon(outcome)}
					<span class="grow">
						{submittedName(key)}
						<small class="detail muted">
							{#if outcome.state === 'Saved'}Submitted for review
							{:else if outcome.state === 'Saving'}Submitting...
							{:else if outcome.state === 'Waiting'}Waiting
							{:else}{outcome.message}{/if}
						</small>
					</span>
				</div>
			{/each}
			<div class="action-bar">
				<span class="small muted">{plural(savedTotal, 'statement')} signed off</span>
				<span class="done-buttons">
					<button type="button" class="btn btn-outline-primary" onclick={() => window.print()}
						><Icon name="print" /> Print</button
					>
					<button type="button" class="btn btn-primary" disabled={saving} onclick={startAgain}
						>New roundup</button
					>
				</span>
			</div>
		</div>
	{/if}
</div>

<style>
	.subtitle {
		margin-bottom: 0.25rem;
	}

	.detail {
		display: block;
	}

	.theme-count {
		display: inline-block;
		min-width: 1.4em;
		margin-left: 0.4em;
		padding: 0 0.35em;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--text);
		font-size: 0.75em;
		font-weight: 600;
		line-height: 1.4;
	}

	.themes,
	.who {
		margin: 0.4rem 0 0.75rem;
	}

	.stage-card {
		margin-top: 0.75rem;
	}

	.stage-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
		padding-bottom: 0.25rem;
		border-bottom: 2px solid var(--border);
	}

	.stage-name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.6rem;
	}

	.add-stage {
		margin-top: 1rem;
	}

	.work-mode {
		margin-bottom: 0.75rem;
	}

	.verifier {
		margin-bottom: 0.5rem;
	}

	.work-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.work-head h3 {
		margin: 0;
	}

	.statement {
		margin: 0.25rem 0 0.5rem;
		font-size: 1.15rem;
	}

	.save-now {
		padding-inline: 0.25rem;
	}

	.saved-note {
		color: var(--success);
		font-weight: 600;
	}

	.end-row {
		display: flex;
		justify-content: flex-end;
		margin-top: 0.25rem;
	}

	.summary-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.summary-head h3 {
		margin: 0 0 0.5rem;
	}

	.summary-youth {
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--border-soft);
		break-inside: avoid;
	}

	.summary-stage {
		margin-top: 0.25rem;
		font-weight: 600;
	}

	.summary ul {
		margin: 0.1rem 0 0;
		padding-left: 1.2rem;
	}

	.ready {
		margin-top: 1rem;
	}

	.ready .btn {
		margin-top: 0.5rem;
	}

	.theme-filter summary {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.5rem;
		min-height: 40px;
		cursor: pointer;
	}

	.theme-filter summary .group-title {
		margin-top: 0;
	}

	.theme-filter summary::before {
		content: '▸';
		color: var(--muted);
	}

	.theme-filter[open] summary::before {
		content: '▾';
	}

	.theme-filter summary::-webkit-details-marker {
		display: none;
	}

	.theme-filter summary {
		list-style: none;
	}

	.youth-by {
		margin-bottom: 0.5rem;
	}

	.patrol-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.again {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1rem;
	}

	.kept .inline {
		padding: 0;
		vertical-align: baseline;
		font-size: inherit;
	}

	.done-buttons {
		display: flex;
		gap: 0.5rem;
	}
</style>
