// What a printed progress report includes. The leader ticks the parts they want; the choice is kept on
// the device for next time. Nothing about any youth is kept, so notes written on a report are not.

export interface ReportOptions {
	/** The award, milestone, nights camped and km hiked at the top */
	summary: boolean;
	/** What they're working towards next */
	nextSteps: boolean;
	milestones: boolean;
	/** The section's award, item by item */
	award: boolean;
	/** Their OAS stages */
	oas: boolean;
	/** Under each OAS stage, the "I" statements they've achieved */
	achievedStatements: boolean;
	/** Under each OAS stage, the statements still to do */
	notYetStatements: boolean;
	/** The non-core streams as well as Bushcraft, Bushwalking and Camping */
	nonCoreOAS: boolean;
	sia: boolean;
	logbook: boolean;
	/** A space for a note from the leader */
	note: boolean;
	/** Lines for the leader's and a parent's signature */
	signatures: boolean;
	/** Printing on both sides: a blank page after a report with an odd number of pages, so each starts a new sheet */
	doubleSided: boolean;
	/** In the section's and Scouts Australia's colours; off, in black and white for a mono printer */
	colour: boolean;
	/** The section's logo at the top, for the members trying it out (SECTION_LOGO_MEMBERS) */
	logos: boolean;
}

export const DEFAULT_REPORT_OPTIONS: ReportOptions = {
	summary: true,
	nextSteps: true,
	milestones: true,
	award: true,
	oas: true,
	achievedStatements: false,
	notYetStatements: false,
	nonCoreOAS: false,
	sia: true,
	logbook: false,
	note: true,
	signatures: false,
	doubleSided: false,
	colour: true,
	logos: true
};

/**
 * Member numbers that see the section logo option while it's tried out, before it's offered to everyone.
 * The logos are Scouts Australia's, from the Brand Centre (static/section-logos)
 */
export const SECTION_LOGO_MEMBERS = ['256412'];

export const offersSectionLogos = (memberNumber: string) =>
	SECTION_LOGO_MEMBERS.includes(memberNumber);

/** The parts a report includes, without how it's printed */
export type ReportContent = Omit<ReportOptions, 'doubleSided' | 'colour' | 'logos'>;

/**
 * Ready-made choices of what to include: a page to hand to parents, or everything about their OAS. Each
 * part can still be ticked or unticked after
 */
export const REPORT_PRESETS: { name: string; content: ReportContent }[] = [
	{
		name: 'Parent handout',
		content: {
			summary: true,
			nextSteps: true,
			milestones: true,
			award: true,
			oas: true,
			achievedStatements: false,
			notYetStatements: false,
			nonCoreOAS: false,
			sia: true,
			logbook: false,
			note: true,
			signatures: false
		}
	},
	{
		name: 'Full OAS detail',
		content: {
			summary: true,
			nextSteps: true,
			milestones: true,
			award: true,
			oas: true,
			achievedStatements: true,
			notYetStatements: true,
			nonCoreOAS: true,
			sia: true,
			logbook: false,
			note: false,
			signatures: false
		}
	}
];

/** The preset the options match, if any */
export const matchingPreset = (options: ReportOptions) =>
	REPORT_PRESETS.find((p) =>
		(Object.keys(p.content) as (keyof ReportContent)[]).every((k) => options[k] === p.content[k])
	)?.name ?? '';

/** Saved options, with anything missing or not a yes/no taken from the defaults */
export function restoreReportOptions(saved: unknown): ReportOptions {
	const options = { ...DEFAULT_REPORT_OPTIONS };
	if (saved && typeof saved === 'object')
		for (const key of Object.keys(options) as (keyof ReportOptions)[]) {
			const value = (saved as Record<string, unknown>)[key];
			if (typeof value === 'boolean') options[key] = value;
		}
	return options;
}
