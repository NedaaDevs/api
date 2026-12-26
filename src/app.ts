import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { Elysia } from "elysia";

// Modules
import { athkarModule } from "@/modules/athkar";
import { feedbackModule } from "@/modules/feedback";
import { greetingModule } from "@/modules/greeting";
import { healthModule } from "@/modules/health";
import { locationsModule } from "@/modules/locations";
import { prayerModule } from "@/modules/prayers";
import { quranModule } from "@/modules/quran";
import { statsModule } from "@/modules/stats";
import { surveysModule } from "@/modules/surveys";
import { telemetry } from "@/observability/telemetry";
// Plugins
import { errorHandler } from "@/shared/plugins/error-handler";
import { securityHeaders } from "@/shared/plugins/helmet";
import { logger } from "@/shared/plugins/logger";
import {
	bindRateLimitServer,
	globalRateLimit,
} from "@/shared/plugins/rate-limiter";
import { statsCollector } from "@/shared/plugins/stats-collector";

export const app = new Elysia()
	.onStart(({ server }) => bindRateLimitServer(server))
	.use(telemetry)
	.use(cors())
	.use(securityHeaders)
	.use(logger)
	.use(
		openapi({
			enabled: true,
			path: "/docs",
			documentation: {
				info: {
					title: "Nedaa API",
					version: "1.0.0",
				},
				tags: [
					{
						name: "Health",
						description: "Health check endpoint",
					},
					{
						name: "Greeting",
						description: "Greeting card catalogue",
					},
					{
						name: "Quran",
						description: "Quran mushaf manifest and assets",
					},
					{
						name: "Surveys",
						description: "In-app survey answers and declines",
					},
				],
			},
		}),
	)
	.use(errorHandler)
	.use(statsCollector)
	.use(globalRateLimit)
	.group("/v3", (app) =>
		app
			.use(athkarModule)
			.use(feedbackModule)
			.use(greetingModule)
			.use(healthModule)
			.use(prayerModule)
			.use(locationsModule)
			.use(quranModule)
			.use(statsModule)
			.use(surveysModule),
	);

export type App = typeof app;
