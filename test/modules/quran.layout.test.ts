import { describe, expect, test } from "bun:test";
import { audio } from "@/modules/quran/quran.audio";
import { recitationDir, timingsUrl } from "@/modules/quran/quran.layout";
import publishData from "@/modules/quran/quran.publish.json";

const recordings = audio.reciters.flatMap((reciter) =>
	reciter.recitations.map((rec) => ({ reciter, rec })),
);

describe("CDN layout", () => {
	test("each recording has its own folder, none nested in another", () => {
		const dirs = recordings.map(
			({ reciter, rec }) => `${recitationDir(reciter.id, rec)}/`,
		);
		for (const [i, a] of dirs.entries()) {
			for (const [j, b] of dirs.entries()) {
				if (i !== j) expect(b.startsWith(a)).toBe(false);
			}
		}
	});

	test("published timings urls sit in the recording's timings folder", () => {
		const withTimings = recordings.filter(({ rec }) => rec.timings);
		expect(withTimings.length).toBeGreaterThan(0);
		for (const { reciter, rec } of withTimings) {
			const version = rec.timings?.version ?? "";
			expect(rec.timings?.url).toBe(timingsUrl(reciter.id, rec, version));
		}
	});

	test("every published timings file states its level", () => {
		for (const { rec } of recordings) {
			if (rec.timings) expect(["word", "ayah"]).toContain(rec.timings.level);
		}
	});

	test("the content database is published under db/", () => {
		expect(publishData.content.url).toStartWith("db/");
	});
});
