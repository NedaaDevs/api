import { type Static, t } from "elysia";

export const SURVEY_TYPE = {
	RESPONSE: "response",
	DECLINE: "decline",
} as const;

const strict = { additionalProperties: false } as const;

const SurveyId = t.String({ minLength: 1, maxLength: 64 });
const ItemId = t.String({ minLength: 1, maxLength: 64 });
const CameFrom = t.Union([t.Literal("upgrade"), t.Literal("new")]);
const Platform = t.Union([t.Literal("ios"), t.Literal("android")]);

export const SurveyFacts = t.Object(
	{
		platform: Platform,
		store: t.Union([
			t.Literal("app_store"),
			t.Literal("play"),
			t.Literal("appgallery"),
			t.Literal("other"),
		]),
		maker: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
		model: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
		osMajor: t.String({ pattern: "^\\d{1,3}$" }),
		appVersion: t.String({ pattern: "^[0-9A-Za-z.+-]{1,32}$" }),
		appBuild: t.Optional(t.String({ pattern: "^\\d{1,10}$" })),
		language: t.String({
			pattern: "^[a-z]{2,3}$",
			description: "Language only, no region",
		}),
		upgradeWeek: t.Optional(
			t.String({
				pattern: "^\\d{4}-\\d{2}-\\d{2}$",
				description: "Monday of the upgrade week",
			}),
		),
		installMonth: t.Optional(
			t.String({
				pattern: "^\\d{4}-(0[1-9]|1[0-2])$",
				description: "January of the year when over 12 months ago",
			}),
		),
	},
	strict,
);

export const SurveyAnswer = t.Object(
	{
		question: ItemId,
		choices: t.Array(ItemId, { maxItems: 32, uniqueItems: true }),
		text: t.Optional(t.String({ maxLength: 500 })),
	},
	strict,
);

export const SurveyResponseBody = t.Object(
	{
		survey: SurveyId,
		type: t.Literal(SURVEY_TYPE.RESPONSE),
		key: t.String({
			pattern:
				"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$",
			description: "UUID v4 made for this survey only",
		}),
		revision: t.Integer({ minimum: 0, maximum: 1_000_000_000 }),
		cameFrom: CameFrom,
		facts: SurveyFacts,
		answers: t.Array(SurveyAnswer, { maxItems: 32 }),
	},
	strict,
);

export const SurveyDeclineBody = t.Object(
	{
		survey: SurveyId,
		type: t.Literal(SURVEY_TYPE.DECLINE),
		platform: Platform,
		cameFrom: CameFrom,
		tap: t.Union([t.Literal("not_now"), t.Literal("card_closed")]),
	},
	strict,
);

export const SurveyBody = t.Union([SurveyResponseBody, SurveyDeclineBody]);
export const SurveyOk = t.Object({ ok: t.Literal(true) });

export type SurveyResponseBody = Static<typeof SurveyResponseBody>;
export type SurveyDeclineBody = Static<typeof SurveyDeclineBody>;
export type SurveyBody = Static<typeof SurveyBody>;
