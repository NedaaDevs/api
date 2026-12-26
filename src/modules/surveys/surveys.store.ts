import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { SQLITE_DB_PATH } from "@/config/db";
import type {
	SurveyDeclineBody,
	SurveyResponseBody,
} from "@/modules/surveys/surveys.schemas";

export interface SurveyTotals {
	people: number;
	texts: number;
	choices: { question: string; choice: string; people: number }[];
}

export interface SummaryState {
	totalsDay: string | null;
	peopleAtTotals: number;
	textsAtTotals: number;
	peopleAtMessage: number;
}

export const createSurveyStore = (dbPath = SQLITE_DB_PATH) => {
	if (!dbPath.startsWith(":")) mkdirSync("data", { recursive: true });
	const db = new Database(dbPath);
	db.run("PRAGMA journal_mode=WAL");

	// WITHOUT ROWID: a hidden row number would record the order people answered.
	db.run(`
		CREATE TABLE IF NOT EXISTS survey_responses (
			survey_id     TEXT NOT NULL,
			response_key  TEXT NOT NULL,
			revision      INTEGER NOT NULL,
			came_from     TEXT NOT NULL,
			platform      TEXT NOT NULL,
			store         TEXT NOT NULL,
			maker         TEXT,
			model         TEXT,
			os_major      TEXT NOT NULL,
			app_version   TEXT NOT NULL,
			app_build     TEXT,
			language      TEXT NOT NULL,
			upgrade_week  TEXT,
			install_month TEXT,
			received_week TEXT NOT NULL,
			PRIMARY KEY (survey_id, response_key)
		) WITHOUT ROWID
	`);
	db.run(`
		CREATE TABLE IF NOT EXISTS survey_answers (
			survey_id    TEXT NOT NULL,
			response_key TEXT NOT NULL,
			question_id  TEXT NOT NULL,
			choice_id    TEXT NOT NULL,
			PRIMARY KEY (survey_id, response_key, question_id, choice_id)
		) WITHOUT ROWID
	`);
	db.run(`
		CREATE TABLE IF NOT EXISTS survey_texts (
			survey_id    TEXT NOT NULL,
			response_key TEXT NOT NULL,
			question_id  TEXT NOT NULL,
			text         TEXT NOT NULL,
			PRIMARY KEY (survey_id, response_key, question_id)
		) WITHOUT ROWID
	`);
	db.run(`
		CREATE TABLE IF NOT EXISTS survey_declines (
			survey_id     TEXT NOT NULL,
			platform      TEXT NOT NULL,
			came_from     TEXT NOT NULL,
			tap           TEXT NOT NULL,
			received_week TEXT NOT NULL,
			count         INTEGER NOT NULL,
			PRIMARY KEY (survey_id, platform, came_from, tap, received_week)
		) WITHOUT ROWID
	`);
	db.run(`
		CREATE TABLE IF NOT EXISTS survey_summary_state (
			survey_id         TEXT PRIMARY KEY,
			totals_day        TEXT,
			people_at_totals  INTEGER NOT NULL,
			texts_at_totals   INTEGER NOT NULL,
			people_at_message INTEGER NOT NULL
		) WITHOUT ROWID
	`);

	// received_week is absent from the update on purpose: it never moves.
	const upsertResponseStmt = db.prepare(`
		INSERT INTO survey_responses (
			survey_id, response_key, revision, came_from, platform, store, maker,
			model, os_major, app_version, app_build, language, upgrade_week,
			install_month, received_week
		) VALUES (
			$survey, $key, $revision, $cameFrom, $platform, $store, $maker,
			$model, $osMajor, $appVersion, $appBuild, $language, $upgradeWeek,
			$installMonth, $receivedWeek
		)
		ON CONFLICT(survey_id, response_key) DO UPDATE SET
			revision = excluded.revision,
			came_from = excluded.came_from,
			platform = excluded.platform,
			store = excluded.store,
			maker = excluded.maker,
			model = excluded.model,
			os_major = excluded.os_major,
			app_version = excluded.app_version,
			app_build = excluded.app_build,
			language = excluded.language,
			upgrade_week = excluded.upgrade_week,
			install_month = excluded.install_month
		WHERE excluded.revision > survey_responses.revision
	`);
	const deleteAnswersStmt = db.prepare(
		"DELETE FROM survey_answers WHERE survey_id = ? AND response_key = ?",
	);
	const deleteTextsStmt = db.prepare(
		"DELETE FROM survey_texts WHERE survey_id = ? AND response_key = ?",
	);
	const insertAnswerStmt = db.prepare(
		"INSERT INTO survey_answers (survey_id, response_key, question_id, choice_id) VALUES (?, ?, ?, ?)",
	);
	const insertTextStmt = db.prepare(
		"INSERT INTO survey_texts (survey_id, response_key, question_id, text) VALUES (?, ?, ?, ?)",
	);
	const countDeclineStmt = db.prepare(`
		INSERT INTO survey_declines (survey_id, platform, came_from, tap, received_week, count)
		VALUES (?, ?, ?, ?, ?, 1)
		ON CONFLICT(survey_id, platform, came_from, tap, received_week)
		DO UPDATE SET count = count + 1
	`);
	const countPeopleStmt = db.query<{ n: number }, [string, string]>(`
		SELECT COUNT(*) AS n FROM (
			SELECT response_key FROM survey_answers WHERE survey_id = ?
			UNION
			SELECT response_key FROM survey_texts WHERE survey_id = ?
		)
	`);
	const countTextsStmt = db.query<{ n: number }, [string]>(
		"SELECT COUNT(*) AS n FROM survey_texts WHERE survey_id = ?",
	);
	const countChoicesStmt = db.query<SurveyTotals["choices"][number], [string]>(`
		SELECT question_id AS question, choice_id AS choice, COUNT(*) AS people
		FROM survey_answers WHERE survey_id = ?
		GROUP BY question_id, choice_id
	`);
	const getStateStmt = db.query<SummaryState, [string]>(`
		SELECT totals_day AS totalsDay, people_at_totals AS peopleAtTotals,
			texts_at_totals AS textsAtTotals, people_at_message AS peopleAtMessage
		FROM survey_summary_state WHERE survey_id = ?
	`);
	const saveStateStmt = db.prepare(`
		INSERT OR REPLACE INTO survey_summary_state
			(survey_id, totals_day, people_at_totals, texts_at_totals, people_at_message)
		VALUES (?, ?, ?, ?, ?)
	`);

	const saveResponseTxn = db.transaction(
		(body: SurveyResponseBody, receivedWeek: string): boolean => {
			const { survey, facts } = body;
			const key = body.key.toLowerCase();
			const { changes } = upsertResponseStmt.run({
				$survey: survey,
				$key: key,
				$revision: body.revision,
				$cameFrom: body.cameFrom,
				$platform: facts.platform,
				$store: facts.store,
				$maker: facts.maker ?? null,
				$model: facts.model ?? null,
				$osMajor: facts.osMajor,
				$appVersion: facts.appVersion,
				$appBuild: facts.appBuild ?? null,
				$language: facts.language,
				$upgradeWeek: facts.upgradeWeek ?? null,
				$installMonth: facts.installMonth ?? null,
				$receivedWeek: receivedWeek,
			});
			if (changes === 0) return false;

			deleteAnswersStmt.run(survey, key);
			deleteTextsStmt.run(survey, key);
			for (const { question, choices, text } of body.answers) {
				for (const choice of choices) {
					insertAnswerStmt.run(survey, key, question, choice);
				}
				const typed = text?.trim();
				if (typed) insertTextStmt.run(survey, key, question, typed);
			}
			return true;
		},
	);

	return {
		// False when the stored revision is the same or newer.
		saveResponse: (body: SurveyResponseBody, receivedWeek: string): boolean =>
			saveResponseTxn.immediate(body, receivedWeek),
		countDecline(body: SurveyDeclineBody, receivedWeek: string): void {
			countDeclineStmt.run(
				body.survey,
				body.platform,
				body.cameFrom,
				body.tap,
				receivedWeek,
			);
		},
		getTotals: (surveyId: string): SurveyTotals => ({
			people: countPeopleStmt.get(surveyId, surveyId)?.n ?? 0,
			texts: countTextsStmt.get(surveyId)?.n ?? 0,
			choices: countChoicesStmt.all(surveyId),
		}),
		getSummaryState: (surveyId: string): SummaryState =>
			getStateStmt.get(surveyId) ?? {
				totalsDay: null,
				peopleAtTotals: 0,
				textsAtTotals: 0,
				peopleAtMessage: 0,
			},
		saveSummaryState(surveyId: string, state: SummaryState): void {
			saveStateStmt.run(
				surveyId,
				state.totalsDay,
				state.peopleAtTotals,
				state.textsAtTotals,
				state.peopleAtMessage,
			);
		},
		close: (): void => db.close(),
	};
};

export type SurveyStore = ReturnType<typeof createSurveyStore>;
