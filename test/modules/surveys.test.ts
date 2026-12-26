import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Elysia } from "elysia";
import { surveysModule } from "@/modules/surveys";
import { SURVEYS } from "@/modules/surveys/surveys.definitions";
import type { SurveyResponseBody } from "@/modules/surveys/surveys.schemas";
import {
	createSurveyService,
	mondayOf,
	SurveyService,
} from "@/modules/surveys/surveys.service";
import { createSurveyStore } from "@/modules/surveys/surveys.store";
import {
	createSurveySummary,
	decideMessage,
	dueCheck,
	formatNotice,
	formatTotals,
} from "@/modules/surveys/surveys.summary";
import { errorHandler } from "@/shared/plugins/error-handler";

const KEY = "3f1c9a52-7b1e-4c55-9d0a-5a4f0c1b2d3e";
const SURVEY = "app-experience";

const response = (over: object = {}, facts: object = {}) => ({
	survey: SURVEY,
	type: "response" as const,
	key: KEY,
	revision: 1,
	cameFrom: "upgrade" as const,
	facts: {
		platform: "android" as const,
		store: "play" as const,
		maker: "Samsung",
		model: "SM-S921B",
		osMajor: "16",
		appVersion: "3.0.0",
		appBuild: "412",
		language: "ar",
		upgradeWeek: "2026-12-21",
		installMonth: "2024-01",
		...facts,
	},
	answers: [
		{ question: "opinion", choices: ["like"] },
		{ question: "reasons", choices: ["athkar", "quran"], text: " typed " },
	],
	...over,
});

const decline = (over: object = {}) => ({
	survey: SURVEY,
	type: "decline" as const,
	platform: "ios" as const,
	cameFrom: "upgrade" as const,
	tap: "not_now" as const,
	...over,
});

describe("POST /surveys", () => {
	let dir: string;
	let db: Database;
	const app = new Elysia().use(errorHandler).use(surveysModule);

	const send = async (body: unknown) => {
		const res = await app.handle(
			new Request("http://localhost/surveys", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			}),
		);
		return { status: res.status, text: await res.text() };
	};
	const all = (sql: string) => db.query(sql).all() as Record<string, unknown>[];

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "surveys-"));
		const path = join(dir, "test.db");
		SurveyService.init(path);
		db = new Database(path);
	});
	afterEach(() => {
		db.close();
		SurveyService.shutdown();
		rmSync(dir, { recursive: true, force: true });
	});

	test("stores a response with its answers and trimmed text", async () => {
		expect(await send(response())).toEqual({
			status: 200,
			text: '{"ok":true}',
		});
		expect(all("SELECT * FROM survey_responses")).toEqual([
			{
				survey_id: SURVEY,
				response_key: KEY,
				revision: 1,
				came_from: "upgrade",
				platform: "android",
				store: "play",
				maker: "Samsung",
				model: "SM-S921B",
				os_major: "16",
				app_version: "3.0.0",
				app_build: "412",
				language: "ar",
				upgrade_week: "2026-12-21",
				install_month: "2024-01",
				received_week: mondayOf(Date.now()),
			},
		]);
		expect(all("SELECT question_id, choice_id FROM survey_answers")).toEqual([
			{ question_id: "opinion", choice_id: "like" },
			{ question_id: "reasons", choice_id: "athkar" },
			{ question_id: "reasons", choice_id: "quran" },
		]);
		expect(all("SELECT question_id, text FROM survey_texts")).toEqual([
			{ question_id: "reasons", text: "typed" },
		]);
	});

	test("stores left-out facts as NULL", async () => {
		const { maker, model, appBuild, upgradeWeek, installMonth, ...facts } =
			response().facts;
		expect((await send(response({ facts }))).status).toBe(200);
		expect(
			all(
				"SELECT maker, model, app_build, upgrade_week, install_month FROM survey_responses",
			),
		).toEqual([
			{
				maker: null,
				model: null,
				app_build: null,
				upgrade_week: null,
				install_month: null,
			},
		]);
	});

	test("ignores an old or equal revision and still answers 200", async () => {
		await send(response({ revision: 3 }));
		for (const revision of [2, 3]) {
			expect((await send(response({ revision, answers: [] }))).status).toBe(
				200,
			);
		}
		expect(all("SELECT revision FROM survey_responses")).toEqual([
			{ revision: 3 },
		]);
		expect(all("SELECT * FROM survey_answers")).toHaveLength(3);
	});

	test("a newer revision replaces everything; empty answers keep the row", async () => {
		await send(response());
		expect((await send(response({ revision: 2, answers: [] }))).status).toBe(
			200,
		);
		expect(all("SELECT revision FROM survey_responses")).toEqual([
			{ revision: 2 },
		]);
		expect(all("SELECT * FROM survey_answers")).toEqual([]);
		expect(all("SELECT * FROM survey_texts")).toEqual([]);
	});

	test("the same key in another case is the same person", async () => {
		await send(response());
		await send(response({ key: KEY.toUpperCase(), revision: 2 }));
		expect(all("SELECT * FROM survey_responses")).toHaveLength(1);
	});

	test("counts declines per week, platform, origin and tap", async () => {
		expect(await send(decline())).toEqual({ status: 202, text: '{"ok":true}' });
		await send(decline());
		await send(decline({ tap: "card_closed" }));
		expect(
			all("SELECT tap, count, received_week FROM survey_declines ORDER BY tap"),
		).toEqual([
			{ tap: "card_closed", count: 1, received_week: mondayOf(Date.now()) },
			{ tap: "not_now", count: 2, received_week: mondayOf(Date.now()) },
		]);
	});

	const one = (question: string, choices: string[], text?: string) => ({
		answers: [{ question, choices, ...(text === undefined ? {} : { text }) }],
	});
	const { survey: _, ...noSurvey } = response();

	test.each<[string, number, unknown]>([
		["unknown question", 400, response(one("nope", []))],
		["unknown choice", 400, response(one("opinion", ["nope"]))],
		["two choices on one", 400, response(one("opinion", ["like", "ok"]))],
		[
			"repeated question",
			400,
			response({
				answers: [
					{ question: "wishes", choices: ["watch"] },
					{ question: "wishes", choices: [] },
				],
			}),
		],
		["unknown survey", 404, response({ survey: "x", ...one("nope", []) })],
		["unknown survey, decline", 404, decline({ survey: "x" })],
		["missing survey", 422, noSurvey],
		["unknown type", 422, response({ type: "other" })],
		["no body", 422, null],
		["extra field", 422, response({ deviceId: "x" })],
		["extra fact", 422, response({}, { osVersion: "16.1.2" })],
		["field of the other type", 422, decline({ key: KEY })],
		["text over 500", 422, response(one("wishes", [], "a".repeat(501)))],
		["key not v4", 422, response({ key: KEY.replace("-4", "-1") })],
		["revision not whole", 422, response({ revision: 1.5 })],
		["exact OS version", 422, response({}, { osMajor: "16.1" })],
		["language with region", 422, response({}, { language: "ar-SA" })],
		["empty model", 422, response({}, { model: "" })],
		["build over 10 digits", 422, response({}, { appBuild: "12345678901" })],
		[
			"upgrade day not Monday",
			422,
			response({}, { upgradeWeek: "2026-12-22" }),
		],
		["impossible date", 422, response({}, { upgradeWeek: "2026-02-30" })],
		["exact old install", 422, response({}, { installMonth: "2024-05" })],
	])("%s: %d", async (_name, status, body) => {
		expect((await send(body)).status).toBe(status);
		expect(all("SELECT * FROM survey_responses")).toEqual([]);
		expect(all("SELECT * FROM survey_declines")).toEqual([]);
	});

	test("broken JSON is a 400, so the app drops it instead of retrying", async () => {
		const res = await app.handle(
			new Request("http://localhost/surveys", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: '{"survey": secret',
			}),
		);
		expect(res.status).toBe(400);
		expect(await res.text()).not.toContain("secret");
	});

	test("accepts 500 characters, and never repeats refused text", async () => {
		expect(
			(await send(response(one("wishes", [], "ن".repeat(500))))).status,
		).toBe(200);
		const refused = await send(
			response(one("wishes", [], "secret".repeat(99))),
		);
		expect(refused.status).toBe(422);
		expect(refused.text).not.toContain("secret");
	});
});

describe("survey service", () => {
	const at = (iso: string) => () => Date.parse(iso);

	test("mondayOf uses UTC weeks", () => {
		expect(mondayOf(Date.parse("2026-12-21T00:00:00Z"))).toBe("2026-12-21");
		expect(mondayOf(Date.parse("2026-12-27T23:59:59Z"))).toBe("2026-12-21");
		expect(mondayOf(Date.parse("2027-01-01T12:00:00Z"))).toBe("2026-12-28");
	});

	test("received_week never moves on a later revision", () => {
		const weeks: string[] = [];
		const dir = mkdtempSync(join(tmpdir(), "surveys-"));
		const store = createSurveyStore(join(dir, "test.db"));
		const record = (iso: string, revision: number) =>
			createSurveyService({
				store: {
					...store,
					saveResponse: (body, week) => {
						weeks.push(week);
						return store.saveResponse(body, week);
					},
				},
				now: at(iso),
			}).record(response({ revision }) as SurveyResponseBody);
		record("2026-12-23T10:00:00Z", 1);
		record("2026-12-30T10:00:00Z", 2);
		expect(weeks).toEqual(["2026-12-21", "2026-12-28"]);
		const db = new Database(join(dir, "test.db"));
		expect(
			db.query("SELECT revision, received_week FROM survey_responses").all(),
		).toEqual([{ revision: 2, received_week: "2026-12-21" }]);
		db.close();
		store.close();
		rmSync(dir, { recursive: true, force: true });
	});

	test("keeps an exact install month through the month it turns 13 old", () => {
		const store = createSurveyStore(":memory:");
		const record = (iso: string) => () =>
			createSurveyService({ store, now: at(iso) }).record(
				response({}, { installMonth: "2025-11" }) as SurveyResponseBody,
			);
		expect(record("2026-12-31T10:00:00Z")).not.toThrow();
		expect(record("2027-01-01T10:00:00Z")).toThrow();
		store.close();
	});
});

describe("survey summary", () => {
	const [survey] = SURVEYS;
	if (!survey) throw new Error("no survey defined");
	const MORNING = Date.parse("2026-12-26T06:00:00Z");
	const EVENING = Date.parse("2026-12-26T18:00:00Z");
	const DAY = 86_400_000;

	test("checks run at 09 and 21 Riyadh time", () => {
		expect(dueCheck(MORNING)).toEqual({ day: "2026-12-26", time: "morning" });
		expect(dueCheck(EVENING)).toEqual({ day: "2026-12-26", time: "evening" });
		expect(dueCheck(MORNING - 1)).toBeNull();
		expect(dueCheck(EVENING + 3_600_000)).toBeNull();
	});

	test("decides between totals, notice and nothing", () => {
		const state = {
			totalsDay: "2026-12-25",
			peopleAtTotals: 10,
			textsAtTotals: 0,
			peopleAtMessage: 12,
		};
		const morning = { day: "2026-12-26", time: "morning" } as const;
		const evening = { day: "2026-12-26", time: "evening" } as const;
		expect(decideMessage(morning, 15, state)).toBe("totals");
		expect(decideMessage(morning, 14, state)).toBeNull();
		expect(decideMessage(evening, 15, state)).toBe("totals");
		expect(decideMessage(evening, 13, state)).toBe("notice");
		expect(decideMessage(evening, 12, state)).toBeNull();
		expect(
			decideMessage(evening, 13, { ...state, totalsDay: "2026-12-26" }),
		).toBeNull();
	});

	const setup = () => {
		const store = createSurveyStore(":memory:");
		const sent: string[] = [];
		const clock = { now: MORNING, fail: false };
		const summary = createSurveySummary({
			store,
			now: () => clock.now,
			dashboardUrl: "https://dash.example",
			send: async (text) => {
				if (clock.fail) throw new Error("telegram down");
				sent.push(text);
			},
		});
		const addPeople = (n: number) => {
			for (let i = 0; i < n; i++) {
				store.saveResponse(
					response({ key: crypto.randomUUID() }) as SurveyResponseBody,
					"2026-12-21",
				);
			}
		};
		return { store, sent, clock, summary, addPeople };
	};

	test("sends totals once, then a single notice for one more person", async () => {
		const { sent, clock, summary, addPeople, store } = setup();
		addPeople(5);
		await summary.tick();
		await summary.tick();
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain("New people: 5");

		addPeople(1);
		clock.now = EVENING;
		await summary.tick();
		expect(sent).toHaveLength(1);

		clock.now = EVENING + DAY;
		await summary.tick();
		expect(sent[1]).toBe(formatNotice(survey, "https://dash.example"));

		clock.now = EVENING + 2 * DAY;
		await summary.tick();
		expect(sent).toHaveLength(2);
		store.close();
	});

	test("an empty response is not a person", async () => {
		const { sent, clock, summary, store } = setup();
		store.saveResponse(
			response({ answers: [] }) as SurveyResponseBody,
			"2026-12-21",
		);
		clock.now = EVENING;
		await summary.tick();
		expect(sent).toEqual([]);
		store.close();
	});

	test("a failed send saves nothing and is tried again", async () => {
		const { sent, clock, summary, addPeople, store } = setup();
		addPeople(5);
		clock.fail = true;
		await summary.tick();
		expect(store.getSummaryState(SURVEY).totalsDay).toBeNull();
		clock.fail = false;
		clock.now = MORNING + 5 * 60_000;
		await summary.tick();
		expect(sent).toHaveLength(1);
		expect(store.getSummaryState(SURVEY)).toEqual({
			totalsDay: "2026-12-26",
			peopleAtTotals: 5,
			textsAtTotals: 5,
			peopleAtMessage: 5,
		});
		store.close();
	});

	test("totals hide small counts, typed text, phone and version", () => {
		const { store, addPeople } = setup();
		addPeople(6);
		store.saveResponse(
			response({
				key: crypto.randomUUID(),
				answers: [{ question: "opinion", choices: ["dislike"] }],
			}) as SurveyResponseBody,
			"2026-12-21",
		);
		const text = formatTotals(survey, store.getTotals(SURVEY), {
			totalsDay: null,
			peopleAtTotals: 0,
			textsAtTotals: 3,
			peopleAtMessage: 0,
		});
		expect(text).toContain("New people: 7");
		expect(text).toContain("New typed answers: fewer than 5");
		expect(text).toContain("  like: 6");
		expect(text).toContain("fewer than 5: ok, dislike, previous");
		for (const hidden of ["typed ", "Samsung", "SM-S921B", "3.0.0"]) {
			expect(text.replace("typed answers", "")).not.toContain(hidden);
		}
		store.close();
	});
});
