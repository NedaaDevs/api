export interface SurveyQuestion {
	id: string;
	kind: "one" | "many";
	choices: readonly string[];
}

export interface SurveyDefinition {
	id: string;
	questions: readonly SurveyQuestion[];
}

// Ids are stored and shared with the app and the dashboard: only add, never
// rename or reuse. Asking the same people again needs a new survey id.
export const SURVEYS: readonly SurveyDefinition[] = [
	{
		id: "app-experience",
		questions: [
			{
				id: "opinion",
				kind: "one",
				choices: ["like", "ok", "dislike", "previous"],
			},
			{
				id: "reasons",
				kind: "many",
				choices: [
					"new_look",
					"easier_to_use",
					"prayer_times",
					"today_screen",
					"alarms",
					"athkar",
					"quran",
					"widgets",
					"cant_find",
					"missing_or_changed",
					"dislike_new_look",
					"stopped_working",
					"slower",
					"hard_to_read",
					"something_else",
					"nothing_in_particular",
				],
			},
			{
				id: "wishes",
				kind: "many",
				choices: [
					"khatmah_plan",
					"prayer_log",
					"greeting_cards",
					"watch",
					"something_else",
					"nothing_for_now",
				],
			},
			{
				id: "source",
				kind: "one",
				choices: [
					"family_or_friend",
					"app_store",
					"social_media",
					"mosque_or_community",
					"web_search",
					"ai_assistant",
					"dont_remember",
					"somewhere_else",
				],
			},
		],
	},
];
