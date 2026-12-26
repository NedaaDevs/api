import { Elysia } from "elysia";
import { RECITATION_IDS } from "@/modules/quran/quran.audio";
import { EDITION_IDS } from "@/modules/quran/quran.editions";
import {
	QuranDownloadBody,
	QuranDownloadResponse,
	QuranManifestResponse,
	QuranPlayBody,
	QuranPlayResponse,
} from "@/modules/quran/quran.schemas";
import { QuranService } from "@/modules/quran/quran.service";
import { StatsService } from "@/modules/stats/stats.service";
import { ValidationError } from "@/shared/errors";
import { createHourlyLimiter } from "@/shared/utils/hourly-limiter";

// cf-connecting-ip first: the proxy sets it and clients can't forge it through
// the edge, whereas x-forwarded-for's first hop is always client-supplied.
const clientIp = (headers: Record<string, string | undefined>): string =>
	headers["cf-connecting-ip"] ??
	headers["x-forwarded-for"]?.split(",").at(-1)?.trim() ??
	"unknown";

// Plays and downloads are limited independently.
const LIMITERS = {
	play: createHourlyLimiter("Too many play requests"),
	download: createHourlyLimiter("Too many download requests"),
} as const;

export const quranModule = new Elysia({
	name: "quranModule",
	prefix: "/quran",
	detail: {
		tags: ["Quran"],
	},
})
	.macro({
		rateLimit: (action: keyof typeof LIMITERS) => ({
			beforeHandle({ headers }) {
				LIMITERS[action](clientIp(headers));
			},
		}),
	})
	.model({
		"Quran.Manifest": QuranManifestResponse,
		"Quran.PlayBody": QuranPlayBody,
		"Quran.PlayResponse": QuranPlayResponse,
		"Quran.DownloadBody": QuranDownloadBody,
		"Quran.DownloadResponse": QuranDownloadResponse,
	})
	.get("/manifest", () => QuranService.getManifest(), {
		response: "Quran.Manifest",
	})
	.post(
		"/plays",
		({ body, status }) => {
			if (!RECITATION_IDS.has(body.recitationId)) {
				throw new ValidationError(`Unknown recitationId: ${body.recitationId}`);
			}

			StatsService.recordPlay(body.recitationId);
			return status(202, { ok: true } as const);
		},
		{
			rateLimit: "play",
			body: "Quran.PlayBody",
			response: { 202: "Quran.PlayResponse" },
		},
	)
	.post(
		"/downloads",
		({ body, status }) => {
			if (!EDITION_IDS.has(body.version)) {
				throw new ValidationError(`Unknown version: ${body.version}`);
			}

			StatsService.recordDownload(body.version);
			return status(202, { ok: true } as const);
		},
		{
			rateLimit: "download",
			body: "Quran.DownloadBody",
			response: { 202: "Quran.DownloadResponse" },
		},
	);
