import { pino, logger as pinoLogger } from "@bogeychan/elysia-logger";
import { Elysia, ParseError, ValidationError } from "elysia";

import { env } from "@/config/env";
import { AppError } from "@/shared/errors";

const isDev = env.NODE_ENV === "development";

// The caller's mistake, not ours. A response that fails its own schema is ours.
const isRefusedRequest = (error: unknown): boolean => {
	if (error instanceof AppError) return error.statusCode < 500;
	if (error instanceof ValidationError) return error.type !== "response";
	return error instanceof ParseError;
};

export const logHooks: pino.LoggerOptions["hooks"] = {
	logMethod(args, method, level) {
		const [context] = args as unknown[];
		const refused =
			level === pino.levels.values.error &&
			typeof context === "object" &&
			context !== null &&
			"error" in context &&
			isRefusedRequest(context.error);
		if (refused) this.warn(...args);
		else method.apply(this, args);
	},
};

const devTrace = new Elysia({
	name: "devTrace",
}).trace(
	{ as: "global" },
	({ context: { request }, onRequest, onHandle, onAfterResponse }) => {
		let path: string;
		let method: string;

		onRequest(() => {
			path = new URL(request.url).pathname;
			method = request.method;
			console.log(`→ ${method} ${path}`);
		});

		onHandle(({ onStop }) => {
			onStop(({ elapsed }) => {
				console.log(`  ⚡ handle: ${elapsed.toFixed(2)}ms`);
			});
		});

		onAfterResponse(({ onStop }) => {
			onStop(({ elapsed }) => {
				console.log(`← ${method} ${path} (${elapsed.toFixed(2)}ms)`);
			});
		});
	},
);

export const logger = new Elysia({
	name: "logger",
})
	.use(
		pinoLogger({
			level: isDev ? "debug" : "info",
			...(isDev
				? {
						transport: {
							target: "pino-pretty",
							options: { colorize: true },
						},
					}
				: {
						stream: pino.multistream([{ stream: process.stdout }]),
					}),
			autoLogging: true,
			hooks: logHooks,
		}),
	)
	.use(isDev ? devTrace : (app) => app);
