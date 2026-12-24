import { describe, expect, test } from "bun:test";
import { Value } from "@sinclair/typebox/value";
import { Elysia } from "elysia";
import { env } from "@/config/env";
import { greetingModule } from "@/modules/greeting";
import {
	fontLicencePath,
	fontPath,
	groundPath,
} from "@/modules/greeting/greeting.layout";
import publishData from "@/modules/greeting/greeting.publish.json";
import {
	type GreetingManifest,
	GreetingManifestResponse,
} from "@/modules/greeting/greeting.schemas";
import {
	buildManifest,
	type GreetingPublish,
} from "@/modules/greeting/greeting.service";

const publish = publishData as GreetingPublish;
const OCCASIONS = ["ramadan", "eid-al-fitr", "eid-al-adha"] as const;
// Grounds the app draws itself; the API does not list them.
const APP_DRAWN_GROUNDS = ["plain", "moon"];

const getManifest = async () => {
	const response = await new Elysia()
		.group("/v3", (app) => app.use(greetingModule))
		.handle(new Request("http://localhost/v3/greeting/manifest"));
	const body = (await response.json()) as GreetingManifest;
	return { response, body };
};

describe("greeting CDN layout", () => {
	test("builds the three paths", () => {
		expect(groundPath("iftar-tray", "story", 2)).toBe(
			"grounds/iftar-tray/story-2.webp",
		);
		expect(fontPath("amiri", "Amiri-Regular", 1)).toBe(
			"fonts/amiri/Amiri-Regular-1.ttf",
		);
		expect(fontLicencePath("amiri")).toBe("fonts/amiri/OFL.txt");
	});
});

describe("GET /v3/greeting/manifest", () => {
	test("serves the versions and the CDN base", async () => {
		const { response, body } = await getManifest();
		expect(response.status).toBe(200);
		expect(body.schemaVersion).toBe(1);
		expect(body.contentVersion).toBe(publish.contentVersion);
		expect(body.baseUrl).toBe(`${env.CDN_URL}/greeting`);
	});

	test("the route drops nothing the service builds", async () => {
		const { body } = await getManifest();
		expect(body).toStrictEqual(buildManifest(publish));
	});

	test("serves every item in publish order, whatever its status", async () => {
		const { body } = await getManifest();
		expect(body.grounds.map((g) => [g.id, g.status])).toEqual(
			publish.grounds.map((g) => [g.id, g.status]),
		);
		expect(body.presets).toEqual(publish.presets);
		expect(body.colours).toEqual(publish.colours);
	});

	test("gives each file a path in place of its version", async () => {
		const { body } = await getManifest();
		const files = [
			...body.grounds.flatMap((g) => Object.values(g.picture)),
			...body.fonts,
		];
		for (const file of files) {
			expect(file.path).toMatch(
				/^(grounds\/[a-z0-9-]+\/(post|story|thumb)-\d+\.webp|fonts\/[a-z0-9-]+\/[\w-]+-\d+\.ttf)$/,
			);
			expect(file).not.toHaveProperty("version");
		}
		expect(new Set(files.map((f) => f.path)).size).toBe(files.length);
	});
});

describe("optional greeting fields", () => {
	const [ground] = publish.grounds;
	const [preset] = publish.presets;
	const limits = {
		showFrom: "2027-02-01",
		showUntil: "2027-03-20",
		minApp: "3.1.0",
	};
	const sample = buildManifest({
		...publish,
		grounds: [
			{
				...ground,
				...limits,
				status: "pending",
				picture: { post: ground.picture.post, thumb: ground.picture.thumb },
				focusX: 0,
				dateY: { post: 1200, story: 1700 },
			},
		],
		presets: [{ ...preset, ...limits, status: "retired", hand: "kufi" }],
	});

	test("pass through the response schema", async () => {
		const response = await new Elysia()
			.get("/", () => sample, { response: GreetingManifestResponse })
			.handle(new Request("http://localhost/"));
		expect(response.status).toBe(200);
		const body = (await response.json()) as GreetingManifest;
		expect(body).toStrictEqual(sample);
		expect(body.grounds[0]).toMatchObject({
			...limits,
			focusX: 0,
			dateY: { post: 1200, story: 1700 },
		});
		expect(body.grounds[0].picture).not.toHaveProperty("story");
		expect(body.presets[0]).toMatchObject({ ...limits, hand: "kufi" });
	});
});

describe("greeting publish data", () => {
	const manifest = buildManifest(publish);

	test("matches the schema, statuses included", () => {
		expect([...Value.Errors(GreetingManifestResponse, manifest)]).toEqual([]);
	});

	test("ids are unique", () => {
		for (const items of [manifest.colours, manifest.grounds, manifest.fonts]) {
			expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
		}
	});

	test("grounds are named by theme and number, with no name used twice", () => {
		const { grounds } = manifest;
		for (const { name } of grounds) {
			expect(name.en).toMatch(/^[A-Z][a-z]+ \d+$/);
			expect(name.ar).toMatch(/^[\u0621-\u064A]+ \d+$/);
			expect(name.ar.split(" ")[1]).toBe(name.en.split(" ")[1]);
		}
		expect(new Set(grounds.map((g) => g.name.en)).size).toBe(grounds.length);
		expect(new Set(grounds.map((g) => g.name.ar)).size).toBe(grounds.length);
	});

	test("each ready card names colours and a ground that suit it", () => {
		const colours = new Set(manifest.colours.map((c) => c.id));
		const grounds = new Map(manifest.grounds.map((g) => [g.id, g]));
		for (const card of manifest.presets) {
			expect(colours).toContain(card.colours);
			if (APP_DRAWN_GROUNDS.includes(card.ground)) continue;
			const ground = grounds.get(card.ground);
			expect(ground?.occasions).toContain(card.occasion);
			expect(ground?.layouts).toContain(card.layout);
		}
	});

	// The app refuses the whole catalogue when an occasion has no such card.
	test.each(OCCASIONS)(
		"%s keeps a ready card that always shows",
		(occasion) => {
			const always = (item: { status: string }) =>
				item.status === "offered" &&
				!("showFrom" in item || "showUntil" in item || "minApp" in item);
			const grounds = new Map(manifest.grounds.map((g) => [g.id, g]));
			const lasting = manifest.presets.filter((card) => {
				const ground = grounds.get(card.ground);
				return (
					card.occasion === occasion &&
					always(card) &&
					(!ground || always(ground))
				);
			});
			expect(lasting.length).toBeGreaterThan(0);
		},
	);
});
