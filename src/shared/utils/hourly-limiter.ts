import { AppError, CODES } from "@/shared/errors";

// Fixed-window limiter, in-memory only — the IP is never logged or persisted,
// it only ever lives as a key in this map for the current window.
const WINDOW_MS = 3_600_000;
// Sized for carrier CGNAT, where thousands of subscribers share one public
// address — a per-user ceiling here would 429 whole mobile networks.
export const HOURLY_LIMIT = 3_000;
const MAX_TRACKED_IPS = 100_000;

export const createHourlyLimiter = (message: string) => {
	let windowStart = Date.now();
	const hits = new Map<string, number>();

	return (ip: string) => {
		const now = Date.now();
		if (now - windowStart > WINDOW_MS) {
			hits.clear();
			windowStart = now;
		}
		// Bound the map so rotating spoofed identities can't grow it unbounded.
		// Fails open: once full, untracked IPs pass rather than 429, because
		// blocking every new IP for the rest of the window punishes real users.
		if (!hits.has(ip) && hits.size >= MAX_TRACKED_IPS) return;

		const count = (hits.get(ip) ?? 0) + 1;
		hits.set(ip, count);
		if (count > HOURLY_LIMIT) {
			throw new AppError(message, 429, CODES.RATE_LIMITED);
		}
	};
};
