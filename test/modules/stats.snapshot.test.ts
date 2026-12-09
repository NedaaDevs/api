import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Value } from "@sinclair/typebox/value";
import { audio } from "@/modules/quran/quran.audio";
import { StatsSnapshotSchema } from "@/modules/stats/stats.schemas";
import { StatsService } from "@/modules/stats/stats.service";
import { buildPayload } from "@/modules/stats/stats.snapshot";

const AYAH_ID = "minshawi-murattal";
const SURAH_ID = "muhammad-siddiq-al-minshawy-murattal";

const published = audio.reciters.flatMap((r) =>
	r.recitations.filter((rec) => rec.published).map((rec) => rec.id),
);
const unpublished = audio.reciters.flatMap((r) =>
	r.recitations.filter((rec) => !rec.published).map((rec) => rec.id),
);

beforeAll(() => {
	StatsService.init(":memory:");
});

afterAll(() => {
	StatsService.shutdown();
});

describe("stats snapshot payload", () => {
	test("has no start date before the first counted event", () => {
		const payload = buildPayload();

		expect(payload.schemaVersion).toBe(2);
		expect(payload.countingSince).toBeNull();
	});

	test("matches the published schema, which admits no request data", () => {
		const payload = buildPayload();

		expect([...Value.Errors(StatsSnapshotSchema, payload)]).toEqual([]);
		expect(
			Value.Check(StatsSnapshotSchema, { ...payload, lifetimeRequests: 1 }),
		).toBe(false);
	});

	test("lists every published recitation, zero-filled", () => {
		const { recitations } = buildPayload();

		expect(recitations.map((r) => r.recitationId).sort()).toEqual(
			[...published].sort(),
		);
		expect(recitations.every((r) => r.plays.all === 0)).toBe(true);
	});

	test("ranks by lifetime plays and leaves unpublished recitations out", () => {
		StatsService.recordPlay(SURAH_ID);
		StatsService.recordPlay(SURAH_ID);
		StatsService.recordPlay(AYAH_ID);
		for (const id of unpublished) StatsService.recordPlay(id);

		const { recitations } = buildPayload();

		expect(recitations.slice(0, 2).map((r) => r.recitationId)).toEqual([
			SURAH_ID,
			AYAH_ID,
		]);
		expect(recitations[0]?.plays).toEqual({
			day: 2,
			week: 2,
			month: 2,
			year: 2,
			all: 2,
		});
		expect(recitations).toHaveLength(published.length);
	});

	// One reciter, one style, two recitations: without granularity the two
	// rows are indistinguishable to a reader.
	test("tells apart two recitations of one reciter by granularity", () => {
		const { recitations } = buildPayload();
		const ayah = recitations.find((r) => r.recitationId === AYAH_ID);
		const surah = recitations.find((r) => r.recitationId === SURAH_ID);

		expect(ayah?.nameEn).toBe(surah?.nameEn);
		expect(ayah?.style).toBe(surah?.style);
		expect(ayah?.granularity).toBe("ayah");
		expect(surah?.granularity).toBe("surah");
	});

	test("reports the first day a counter recorded anything", () => {
		const today = new Date().toISOString().slice(0, 10);
		const payload = buildPayload();

		expect(payload.countingSince).toBe(today);
		expect(Value.Check(StatsSnapshotSchema, payload)).toBe(true);
	});
});
