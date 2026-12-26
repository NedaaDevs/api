import { expect, test } from "bun:test";
import { opentelemetry } from "@elysiajs/opentelemetry";
import {
	InMemorySpanExporter,
	SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { Elysia, t } from "elysia";
import { redactSpans } from "@/observability/redact-spans";

test("no span on any route holds a body, an address or a request header", async () => {
	const exporter = new InMemorySpanExporter();
	const app = new Elysia()
		.use(
			opentelemetry({
				serviceName: "redact-test",
				spanProcessors: [redactSpans(new SimpleSpanProcessor(exporter))],
			}),
		)
		.post("/any", ({ body }) => ({ echo: body.text }), {
			body: t.Object({ text: t.String({ maxLength: 20 }) }),
		})
		.listen({ port: 0, hostname: "127.0.0.1" });

	const send = async (text: string) => {
		const res = await fetch(`http://127.0.0.1:${app.server?.port}/any`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"cf-connecting-ip": "203.0.113.77",
				"x-forwarded-for": "203.0.113.77",
				"x-admin-key": "ADMINKEY",
				"user-agent": "AGENTNAME",
			},
			body: JSON.stringify({ text }),
		});
		await res.text();
		return res.status;
	};
	expect(await send("TYPEDTEXT")).toBe(200);
	expect(await send("TYPEDTEXT".repeat(5))).toBe(422);
	await Bun.sleep(100);

	const spans = exporter.getFinishedSpans();
	expect(spans.some((s) => s.attributes["http.route"] === "/any")).toBe(true);
	const dump = JSON.stringify(
		spans.map(({ name, attributes, events, status }) => ({
			name,
			attributes,
			events,
			status,
		})),
	);
	for (const hidden of [
		"TYPEDTEXT",
		"203.0.113.77",
		'127.0.0.1"',
		"ADMINKEY",
		"AGENTNAME",
	]) {
		expect(dump).not.toContain(hidden);
	}
	await app.stop(true);
});
