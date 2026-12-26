import { TypeCompiler } from "@sinclair/typebox/compiler";
import { Elysia } from "elysia";
import {
	SURVEY_TYPE,
	SurveyBody,
	SurveyOk,
} from "@/modules/surveys/surveys.schemas";
import { getSurveyService } from "@/modules/surveys/surveys.service";
import { AppError, CODES } from "@/shared/errors";
import { clientAddress } from "@/shared/utils/client-address";
import { createHourlyLimiter } from "@/shared/utils/hourly-limiter";

// Elysia removes unknown fields instead of refusing them, and its validation
// error repeats the body, typed text included, into the logs.
const strictBody = TypeCompiler.Compile(SurveyBody);

const LIMITERS = {
	[SURVEY_TYPE.RESPONSE]: createHourlyLimiter("Too many survey responses"),
	[SURVEY_TYPE.DECLINE]: createHourlyLimiter("Too many survey declines"),
} as const;

export const surveysModule = new Elysia({
	name: "surveysModule",
	prefix: "/surveys",
	detail: {
		tags: ["Surveys"],
	},
})
	.model({
		"Surveys.Body": SurveyBody,
		"Surveys.Ok": SurveyOk,
	})
	.post(
		"/",
		({ body, status }) => {
			getSurveyService().record(body);
			return status(body.type === SURVEY_TYPE.DECLINE ? 202 : 200, {
				ok: true,
			} as const);
		},
		{
			transform({ body }) {
				if (!strictBody.Check(body)) {
					throw new AppError(
						"Invalid survey body",
						422,
						CODES.SURVEY_INVALID_BODY,
					);
				}
			},
			beforeHandle({ body, request, server }) {
				LIMITERS[body.type](clientAddress(request, server));
			},
			body: "Surveys.Body",
			response: { 200: "Surveys.Ok", 202: "Surveys.Ok" },
		},
	);
