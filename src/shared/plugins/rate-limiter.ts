import { rateLimit } from "elysia-rate-limit";
import { clientAddress } from "@/shared/utils/client-address";

// elysia-rate-limit reads the server from the module it is used in, and only
// the root app has one. Without this every visitor shares one counter.
let server: Bun.Server<unknown> | null = null;
export const bindRateLimitServer = (running: typeof server): void => {
	server = running;
};
const injectServer = () => server;

// Has its own limits, sized for whole mobile networks behind one address.
const OWN_LIMIT_PATH = /^\/v3\/surveys\/?$/;

export const globalRateLimit = rateLimit({
	duration: 60 * 1000,
	max: 25,
	generator: clientAddress,
	skip: (request) => OWN_LIMIT_PATH.test(new URL(request.url).pathname),
});

export const locationRateLimit = rateLimit({
	duration: 15 * 60 * 1000, // 15 minutes
	max: 3,
	injectServer,
	generator: clientAddress,
	scoping: "scoped",
});

export const feedbackRateLimit = rateLimit({
	duration: 60 * 1000, // 1 minute
	max: 10,
	injectServer,
	generator: clientAddress,
	scoping: "scoped",
});
