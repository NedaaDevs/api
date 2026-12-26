import {
	SURVEYS,
	type SurveyDefinition,
} from "@/modules/surveys/surveys.definitions";
import type {
	SummaryState,
	SurveyStore,
	SurveyTotals,
} from "@/modules/surveys/surveys.store";

// Two messages with totals, compared, show what the people between them
// answered. Below this many people that would be close to one person's answer.
const MIN_PEOPLE = 5;
const RIYADH_OFFSET_MS = 3 * 3_600_000;
const TICK_MS = 5 * 60_000;

export interface DueCheck {
	day: string;
	time: "morning" | "evening";
}

// A check stays due for its whole hour, so a failed send or a restart at that
// moment is tried again.
export const dueCheck = (now: number): DueCheck | null => {
	const riyadh = new Date(now + RIYADH_OFFSET_MS);
	const day = riyadh.toISOString().slice(0, 10);
	const hour = riyadh.getUTCHours();
	if (hour === 9) return { day, time: "morning" };
	if (hour === 21) return { day, time: "evening" };
	return null;
};

export const decideMessage = (
	check: DueCheck,
	people: number,
	state: SummaryState,
): "totals" | "notice" | null => {
	const newPeople = people - state.peopleAtTotals;
	if (newPeople >= MIN_PEOPLE) return "totals";
	const someoneSinceLastMessage =
		newPeople > 0 && people > state.peopleAtMessage;
	return check.time === "evening" &&
		state.totalsDay !== check.day &&
		someoneSinceLastMessage
		? "notice"
		: null;
};

const label = (id: string): string => id.replaceAll("_", " ");
const atLeastFive = (n: number): string =>
	n < MIN_PEOPLE ? `fewer than ${MIN_PEOPLE}` : String(n);

const withLink = (lines: string[], dashboardUrl?: string): string =>
	[
		...lines,
		...(dashboardUrl ? ["", new URL("/surveys", dashboardUrl).href] : []),
	].join("\n");

export const formatTotals = (
	survey: SurveyDefinition,
	totals: SurveyTotals,
	state: SummaryState,
	dashboardUrl?: string,
): string => {
	const lines = [
		`Survey: ${survey.id}`,
		`New people: ${atLeastFive(totals.people - state.peopleAtTotals)}`,
		`New typed answers: ${atLeastFive(totals.texts - state.textsAtTotals)}`,
		"",
		`All answers so far, from ${totals.people} people`,
	];
	for (const question of survey.questions) {
		const counted = question.choices
			.map((choice) => ({
				choice,
				people:
					totals.choices.find(
						(c) => c.question === question.id && c.choice === choice,
					)?.people ?? 0,
			}))
			.sort((a, b) => b.people - a.people);
		const shown = counted.filter((c) => c.people >= MIN_PEOPLE);
		const few = question.choices.filter(
			(choice) => !shown.some((c) => c.choice === choice),
		);
		lines.push("", label(question.id));
		lines.push(...shown.map((c) => `  ${label(c.choice)}: ${c.people}`));
		if (few.length > 0) {
			lines.push(`  fewer than ${MIN_PEOPLE}: ${few.map(label).join(", ")}`);
		}
	}
	return withLink(lines, dashboardUrl);
};

export const formatNotice = (
	survey: SurveyDefinition,
	dashboardUrl?: string,
): string =>
	withLink(
		[`Survey: ${survey.id}`, `Fewer than ${MIN_PEOPLE} new answers`],
		dashboardUrl,
	);

interface SummaryDeps {
	store: Pick<
		SurveyStore,
		"getTotals" | "getSummaryState" | "saveSummaryState"
	>;
	send: (text: string) => Promise<void>;
	dashboardUrl?: string;
	now?: () => number;
}

export const createSurveySummary = ({
	store,
	send,
	dashboardUrl,
	now = Date.now,
}: SummaryDeps) => {
	const handled = new Map<string, string>();
	let running = false;

	const runSurvey = async (survey: SurveyDefinition, check: DueCheck) => {
		const totals = store.getTotals(survey.id);
		const state = store.getSummaryState(survey.id);
		const message = decideMessage(check, totals.people, state);

		// Saved only after Telegram accepts: a crash in between can repeat a
		// message but never lose one.
		if (message === "totals") {
			await send(formatTotals(survey, totals, state, dashboardUrl));
			store.saveSummaryState(survey.id, {
				totalsDay: check.day,
				peopleAtTotals: totals.people,
				textsAtTotals: totals.texts,
				peopleAtMessage: totals.people,
			});
		} else if (message === "notice") {
			await send(formatNotice(survey, dashboardUrl));
			store.saveSummaryState(survey.id, {
				...state,
				peopleAtMessage: totals.people,
			});
		}
	};

	return {
		async tick(): Promise<void> {
			const check = dueCheck(now());
			if (!check || running) return;
			running = true;
			const slot = `${check.day} ${check.time}`;
			try {
				for (const survey of SURVEYS) {
					if (handled.get(survey.id) === slot) continue;
					try {
						await runSurvey(survey, check);
						handled.set(survey.id, slot);
					} catch (err) {
						// Message only: a fetch error object can carry the bot URL.
						console.error(
							"[surveys] summary failed, will retry:",
							err instanceof Error ? err.message : "unknown error",
						);
					}
				}
			} finally {
				running = false;
			}
		},
	};
};

export const startSurveySummary = (deps: SummaryDeps): (() => void) => {
	const summary = createSurveySummary(deps);
	void summary.tick();
	const timer = setInterval(() => void summary.tick(), TICK_MS);
	return () => clearInterval(timer);
};
