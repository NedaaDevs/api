import { afterAll, describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import {
	bindRateLimitServer,
	feedbackRateLimit,
	globalRateLimit,
	locationRateLimit,
} from "@/shared/plugins/rate-limiter";
import {
	clientAddress,
	createClientAddress,
} from "@/shared/utils/client-address";
import {
	createHourlyLimiter,
	HOURLY_LIMIT,
} from "@/shared/utils/hourly-limiter";

const from = (connection: string | null, forwarded?: string) =>
	clientAddress(
		new Request("http://localhost/", {
			headers: forwarded ? { "cf-connecting-ip": forwarded } : {},
		}),
		{ requestIP: () => (connection ? { address: connection } : null) },
	);

describe("clientAddress", () => {
	test.each([
		"172.18.0.5",
		"10.0.1.7",
		"::ffff:172.18.0.5",
		"127.0.0.1",
		"::1",
		"fd00::5",
	])("believes the header from our network: %s", (connection) => {
		expect(from(connection, "203.0.113.9")).toBe("203.0.113.9");
	});

	test("ignores a forged header from a public address", () => {
		expect(from("198.51.100.4", "203.0.113.9")).toBe("198.51.100.4");
		expect(from("172.32.0.1", "203.0.113.9")).toBe("172.32.0.1");
		expect(from("2001:db8::1", "203.0.113.9")).toBe("2001:db8:0:0::/64");
	});

	test("counts a whole IPv6 /64 as one visitor", () => {
		const key = "2001:db8:1:2::/64";
		expect(from("172.18.0.5", "2001:db8:1:2::1")).toBe(key);
		expect(from("172.18.0.5", "2001:0DB8:1:2:ffff:1:2:3")).toBe(key);
		expect(from("2001:db8:1:2:aaaa::9")).toBe(key);
		expect(from("172.18.0.5", "2001:db8:1:3::1")).not.toBe(key);
		expect(from("172.18.0.5", "::ffff:203.0.113.9")).toBe("203.0.113.9");
		expect(from("172.18.0.5", "not-an-address")).toBe("not-an-address");
	});

	test("ignores the header when not behind Cloudflare", () => {
		const request = new Request("http://localhost/", {
			headers: { "cf-connecting-ip": "203.0.113.9" },
		});
		const server = { requestIP: () => ({ address: "172.18.0.5" }) };
		expect(createClientAddress(false)(request, server)).toBe("172.18.0.5");
		expect(createClientAddress(true)(request, server)).toBe("203.0.113.9");
	});

	test("falls back to the connection, then to one shared key", () => {
		expect(from("172.18.0.5")).toBe("172.18.0.5");
		expect(from(null, "203.0.113.9")).toBe("unknown");
	});
});

describe("limits", () => {
	const app = new Elysia()
		.onStart(({ server }) => bindRateLimitServer(server))
		.use(globalRateLimit)
		.get("/v3/other", () => "ok")
		.post("/v3/surveys", () => "ok")
		.use(
			new Elysia({ prefix: "/location" })
				.use(locationRateLimit)
				.get("/", () => "ok"),
		)
		.use(
			new Elysia({ prefix: "/feedback" })
				.use(feedbackRateLimit)
				.get("/", () => "ok"),
		)
		.listen({ port: 0, hostname: "127.0.0.1" });
	afterAll(() => app.stop(true));

	const hit = async (path: string, ip: string, method = "GET") =>
		(
			await fetch(`http://127.0.0.1:${app.server?.port}${path}`, {
				method,
				headers: { "cf-connecting-ip": ip },
			})
		).status;

	test("one visitor's requests do not use up another's", async () => {
		for (let i = 0; i < 25; i++) {
			expect(await hit("/v3/other", "203.0.113.1")).toBe(200);
		}
		expect(await hit("/v3/other", "203.0.113.1")).toBe(429);
		expect(await hit("/v3/other", "203.0.113.2")).toBe(200);
	});

	test.each([
		["/location", 3, "203.0.113.10", "203.0.113.11"],
		["/feedback", 10, "203.0.113.20", "203.0.113.21"],
	])("%s counts each visitor apart", async (path, max, first, second) => {
		for (let i = 0; i < max; i++) expect(await hit(path, first)).toBe(200);
		expect(await hit(path, first)).toBe(429);
		expect(await hit(path, second)).toBe(200);
	});

	test("surveys skip the global limit", async () => {
		for (let i = 0; i < 30; i++) {
			expect(await hit("/v3/surveys", "203.0.113.3", "POST")).toBe(200);
		}
	});

	test("the hourly limit counts each address and limiter apart", () => {
		const response = createHourlyLimiter("responses");
		const decline = createHourlyLimiter("declines");
		for (let i = 0; i < HOURLY_LIMIT; i++) response("a");
		expect(() => response("a")).toThrow("responses");
		expect(() => response("b")).not.toThrow();
		expect(() => decline("a")).not.toThrow();
	});
});
