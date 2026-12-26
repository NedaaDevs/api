import { env } from "@/config/env";
import {
	SURVEYS,
	type SurveyDefinition,
} from "@/modules/surveys/surveys.definitions";
import {
	SURVEY_TYPE,
	type SurveyBody,
	type SurveyResponseBody,
} from "@/modules/surveys/surveys.schemas";
import {
	createSurveyStore,
	type SurveyStore,
} from "@/modules/surveys/surveys.store";
import { startSurveySummary } from "@/modules/surveys/surveys.summary";
import { AppError, CODES, ValidationError } from "@/shared/errors";
import { sendTelegramMessage } from "@/shared/services/telegram";

const DAY_MS = 86_400_000;
// One month past the 12 the app rounds at, so an answer that waited on the
// phone over a month change is not refused.
const EXACT_INSTALL_MONTHS = 13;

export const mondayOf = (ms: number): string => {
	const daysSinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
	return new Date(ms - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
};

const isMonday = (day: string): boolean => {
	const ms = Date.parse(`${day}T00:00:00Z`);
	return !Number.isNaN(ms) && mondayOf(ms) === day;
};

const isRoundedInstallMonth = (value: string, now: number): boolean => {
	const [year = 0, month = 0] = value.split("-").map(Number);
	const today = new Date(now);
	const monthsAgo =
		(today.getUTCFullYear() - year) * 12 + (today.getUTCMonth() + 1 - month);
	return month === 1 || monthsAgo <= EXACT_INSTALL_MONTHS;
};

// Messages never repeat what was sent: errors are logged.
const checkFacts = (facts: SurveyResponseBody["facts"], now: number): void => {
	if (facts.upgradeWeek && !isMonday(facts.upgradeWeek)) {
		throw new AppError(
			"upgradeWeek must be a Monday",
			422,
			CODES.SURVEY_INVALID_BODY,
		);
	}
	if (facts.installMonth && !isRoundedInstallMonth(facts.installMonth, now)) {
		throw new AppError(
			"installMonth over 12 months ago must be January",
			422,
			CODES.SURVEY_INVALID_BODY,
		);
	}
};

const checkAnswers = (
	survey: SurveyDefinition,
	answers: SurveyResponseBody["answers"],
): void => {
	const seen = new Set<string>();
	for (const answer of answers) {
		const question = survey.questions.find((q) => q.id === answer.question);
		if (!question) {
			throw new ValidationError(
				"Unknown question",
				CODES.SURVEY_INVALID_ANSWERS,
			);
		}
		if (seen.has(question.id)) {
			throw new ValidationError(
				`Question sent twice: ${question.id}`,
				CODES.SURVEY_INVALID_ANSWERS,
			);
		}
		seen.add(question.id);
		if (question.kind === "one" && answer.choices.length > 1) {
			throw new ValidationError(
				`Only one choice allowed: ${question.id}`,
				CODES.SURVEY_INVALID_ANSWERS,
			);
		}
		if (answer.choices.some((choice) => !question.choices.includes(choice))) {
			throw new ValidationError(
				`Unknown choice for: ${question.id}`,
				CODES.SURVEY_INVALID_ANSWERS,
			);
		}
	}
};

export const createSurveyService = ({
	store,
	now = Date.now,
}: {
	store: SurveyStore;
	now?: () => number;
}) => ({
	record(body: SurveyBody): void {
		const survey = SURVEYS.find((s) => s.id === body.survey);
		if (!survey) {
			throw new AppError("Unknown survey", 404, CODES.SURVEY_UNKNOWN);
		}
		const week = mondayOf(now());
		if (body.type === SURVEY_TYPE.DECLINE) {
			store.countDecline(body, week);
			return;
		}
		checkFacts(body.facts, now());
		checkAnswers(survey, body.answers);
		store.saveResponse(body, week);
	},
});

export type SurveyServiceInstance = ReturnType<typeof createSurveyService>;

let store: SurveyStore | null = null;
let service: SurveyServiceInstance | null = null;
let stopSummary: (() => void) | null = null;

export const SurveyService = {
	init(dbPath?: string) {
		if (service) return;
		store = createSurveyStore(dbPath);
		service = createSurveyService({ store });

		const {
			FEEDBACK_NOTIFICATION_BOT_TOKEN: botToken,
			TELEGRAM_CHAT_ID: chatId,
			SURVEYS_DASHBOARD_URL: dashboardUrl,
		} = env;
		if (!botToken || !chatId) {
			console.log("[surveys] summary disabled (Telegram not configured)");
			return;
		}
		stopSummary = startSurveySummary({
			store,
			dashboardUrl,
			send: (text) => sendTelegramMessage({ botToken, chatId }, text),
		});
	},
	shutdown() {
		stopSummary?.();
		store?.close();
		stopSummary = null;
		store = null;
		service = null;
	},
};

export const getSurveyService = (): SurveyServiceInstance => {
	if (!service) {
		throw new AppError(
			"survey service is not initialized",
			503,
			CODES.SURVEY_UNCONFIGURED,
		);
	}
	return service;
};
