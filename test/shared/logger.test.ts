import { describe, expect, test } from "bun:test";
import { logger as pinoLogger } from "@bogeychan/elysia-logger";
import { Elysia, t } from "elysia";
import { AppError, CODES } from "@/shared/errors";
import { errorHandler } from "@/shared/plugins/error-handler";
import { logHooks } from "@/shared/plugins/logger";

const WARN = 40;
const ERROR = 50;

describe("log levels", () => {
	const levels: number[] = [];
	const app = new Elysia()
		.use(
			pinoLogger({
				hooks: logHooks,
				stream: { write: (line) => levels.push(JSON.parse(line).level) },
			}),
		)
		.use(errorHandler)
		.post("/body", () => "ok", { body: t.Object({ a: t.String() }) })
		.get("/refused", () => {
			throw new AppError("no", 404, CODES.VALIDATION_ERROR);
		})
		.get("/broken", () => {
			throw new AppError("down", 503, CODES.INTERNAL_ERROR);
		})
		.get("/crash", () => {
			throw new Error("boom");
		})
		.get("/bad-response", () => "text" as unknown as number, {
			response: t.Number(),
		});

	const levelsFor = async (path: string, init?: RequestInit) => {
		levels.length = 0;
		await app.handle(new Request(`http://localhost${path}`, init));
		await Bun.sleep(5);
		return levels.filter((level) => level >= WARN);
	};
	const post = (body: string) => ({
		method: "POST",
		headers: { "content-type": "application/json" },
		body,
	});

	test("a refused request is a warning", async () => {
		expect(await levelsFor("/body", post("{}"))).toEqual([WARN]);
		expect(await levelsFor("/body", post("{oops"))).toEqual([WARN]);
		expect(await levelsFor("/refused")).toEqual([WARN]);
	});

	test("our own failures stay errors", async () => {
		expect(await levelsFor("/broken")).toEqual([ERROR]);
		expect(await levelsFor("/crash")).toEqual([ERROR]);
		expect(await levelsFor("/bad-response")).toEqual([ERROR]);
	});
});
