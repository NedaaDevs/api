import type {
	ReadableSpan,
	SpanProcessor,
} from "@opentelemetry/sdk-trace-node";

// Bodies and headers carry typed text, addresses, tokens and keys. Every
// request header goes, so a proxy adding a new address header changes nothing.
const PRIVATE_ATTRIBUTE =
	/^(client\.address|user_agent\.original|http\.request\.(body|cookie|header\..+)|http\.response\.body)$/;

// Elysia's validation error message repeats the value that failed.
const REPEATS_BODY = /"type":\s*"validation"/;

const redact = (span: ReadableSpan): void => {
	for (const key of Object.keys(span.attributes)) {
		if (PRIVATE_ATTRIBUTE.test(key)) delete span.attributes[key];
	}
	if (REPEATS_BODY.test(span.status.message ?? "")) {
		span.status.message = "validation";
	}
	for (const { attributes } of span.events) {
		if (!REPEATS_BODY.test(String(attributes?.["exception.message"] ?? ""))) {
			continue;
		}
		delete attributes?.["exception.message"];
		delete attributes?.["exception.stacktrace"];
	}
};

export const redactSpans = (next: SpanProcessor): SpanProcessor => ({
	onStart: (span, context) => next.onStart(span, context),
	onEnd: (span) => {
		redact(span);
		next.onEnd(span);
	},
	forceFlush: () => next.forceFlush(),
	shutdown: () => next.shutdown(),
});
