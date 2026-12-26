import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Value } from "@sinclair/typebox/value";
import { Elysia } from "elysia";
import { env } from "@/config/env";
import { quranModule } from "@/modules/quran";
import { pageFileList } from "@/modules/quran/quran.engine";
import publishData from "@/modules/quran/quran.publish.json";
import { QuranManifestResponse } from "@/modules/quran/quran.schemas";
import {
	buildManifest,
	type QuranPublish,
} from "@/modules/quran/quran.service";

const app = new Elysia().group("/v3", (app) => app.use(quranModule));

// Fixed preview page set, identical across all versions (see quran-preview.ts).
const PREVIEW_PAGES = [1, 2, 302];

const getManifest = async () => {
	const response = await app.handle(
		new Request("http://localhost/v3/quran/manifest"),
	);
	// body is dynamic JSON (any) — kept loose so edition/ornament access is free.
	const body = await response.json();
	return { response, body };
};

const byId = (body: { editions: { id: string }[] }, id: string) =>
	// biome-ignore lint/suspicious/noExplicitAny: dynamic manifest JSON under test
	(body.editions as any[]).find((e) => e.id === id);

describe("GET /v3/quran/manifest", () => {
	test("returns 200 with the new manifest shape", async () => {
		const { response, body } = await getManifest();
		expect(response.status).toBe(200);
		expect(body.manifestSchema).toBe(2);
		expect(body.baseUrl).toStartWith(env.CDN_URL);
		expect(body.baseUrl).toEndWith("/quran");
	});

	test("returns all editions", async () => {
		const { body } = await getManifest();
		expect(body.editions).toBeArray();
		const ids = body.editions.map((e: { id: string }) => e.id);
		expect(ids).toContain("v1");
		expect(ids).toContain("v2");
		expect(ids).toContain("v4");
	});

	test("each edition has identity + image/meta layers", async () => {
		const { body } = await getManifest();
		for (const e of body.editions) {
			expect(e.id).toBeString();
			expect(e.name).toBeString();
			expect(e.imageType).toBe("line");
			expect(e.resolution).toBeNumber();
			expect(e.yearHijri).toBeNumber();
			expect(e.yearGregorian).toBeNumber();
			expect(e.linesPerPage).toBeNumber();
			expect(e.published).toBeBoolean();

			// Images layer (per theme), version-tagged + integrity-hashed.
			expect(e.images.version).toBeString();
			expect(e.images.pages).toBeNumber();
			expect(e.images.light.url).toContain(`${e.id}/`);
			expect(e.images.light.bytes).toBeGreaterThan(0);
			expect(e.images.light.sha256).toBeString();

			// Meta layer mirrors bounds.db and declares its image floor.
			expect(e.meta.version).toBeString();
			expect(e.meta.schema).toBeNumber();
			expect(e.meta.requiresImages).toBeString();
			expect(e.meta.url).toContain(`${e.id}/`);
			expect(e.meta.sha256).toBeString();
		}
	});

	test("only v4 ships a dark image set", async () => {
		const { body } = await getManifest();
		expect(byId(body, "v1").images.dark).toBeUndefined();
		expect(byId(body, "v2").images.dark).toBeUndefined();

		const dark = byId(body, "v4").images.dark;
		expect(dark.url).toContain("images-dark");
		expect(dark.bytes).toBeGreaterThan(0);
		expect(dark.sha256).toBeString();
	});

	test("artifact urls resolve against baseUrl (relative paths)", async () => {
		const { body } = await getManifest();
		for (const e of body.editions) {
			expect(e.images.light.url).not.toStartWith("http");
			expect(e.images.light.url).not.toStartWith("/");
			expect(e.meta.url).not.toStartWith("/");
		}
	});

	test("engine block passes the app's checks", async () => {
		const { body } = await getManifest();
		const { dataVersion, pages } = body.engine;
		expect(dataVersion).toMatch(/^(?!.*\.\.)[A-Za-z0-9][\w.-]*$/);
		expect(pages.url).toStartWith(`engine/${dataVersion}/`);
		expect(pages.sha256).toMatch(/^[0-9a-f]{64}$/);
		expect(pages.files.length).toBeGreaterThan(0);
		const names = new Set<string>();
		for (const f of pages.files) {
			expect(f.name).toMatch(/^(?!.*\.\.)[\w.-]+(?:\/[\w.-]+)*$/);
			expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
			names.add(f.name);
		}
		expect(names.size).toBe(pages.files.length);
	});

	test("every edition has previews for the fixed page set", async () => {
		const { body } = await getManifest();
		for (const e of body.editions) {
			expect(e.previews.map((p: { page: number }) => p.page)).toEqual(
				PREVIEW_PAGES,
			);
			for (const p of e.previews) {
				expect(p.url).toContain(`${e.id}/`);
				expect(p.url).toContain("/previews/");
				expect(p.width).toBeGreaterThan(0);
				expect(p.height).toBeGreaterThan(0);
			}
		}
	});

	test("only v4 ships dark previews, same page set", async () => {
		const { body } = await getManifest();
		expect(byId(body, "v1").darkPreviews).toBeUndefined();
		expect(byId(body, "v2").darkPreviews).toBeUndefined();

		const v4Dark = byId(body, "v4").darkPreviews;
		expect(v4Dark.map((p: { page: number }) => p.page)).toEqual(PREVIEW_PAGES);
		for (const p of v4Dark) {
			// Previews use stable convention keys (no publish stamp) so the app
			// can construct them without the manifest.
			expect(p.url).toMatch(/\/previews\/\d{3}-dark\.\w+$/);
		}
	});

	test("ornaments expose the three categories", async () => {
		const { body } = await getManifest();
		for (const cat of ["ayahMarker", "surahFrame", "pageHolder"]) {
			expect(body.ornaments[cat].default).toBeString();
			expect(body.ornaments[cat].options).toBeArray();
		}
	});

	test("bundled baseline default is the nedaa style for every category", async () => {
		const { body } = await getManifest();
		for (const cat of ["ayahMarker", "surahFrame", "pageHolder"]) {
			expect(body.ornaments[cat].default).toBe("nedaa");
			// The bundled default is never a downloadable option.
			expect(
				body.ornaments[cat].options.some(
					(o: { id: string }) => o.id === "nedaa",
				),
			).toBe(false);
		}
	});

	test("marker ornaments are scoped to their own edition", async () => {
		const { body } = await getManifest();
		const group = body.ornaments.ayahMarker;
		// Each version contributes a native pack compatible with itself only.
		for (const id of ["v1", "v2", "v4"]) {
			const opt = group.options.find((o: { id: string }) => o.id === id);
			expect(opt.editions).toEqual([id]);
			expect(opt.resolution).toBeNumber();
			expect(opt.sha256).toBeString();
			expect(group.defaultByEdition[id]).toBe(id);
		}
	});

	test("surah frame is one shared classic pack for every edition", async () => {
		const { body } = await getManifest();
		const group = body.ornaments.surahFrame;
		expect(group.options.map((o: { id: string }) => o.id)).toEqual(["classic"]);
		const opt = group.options[0];
		// Cross-edition: no editions scoping on the option itself.
		expect(opt.editions).toBeUndefined();
		expect(opt.sha256).toBeString();
		for (const id of ["v1", "v2", "v4"]) {
			expect(group.defaultByEdition[id]).toBe("classic");
		}
	});

	test("manifest schema accepts an optional top-level content layer", async () => {
		// quran.db is shared across editions, so `content` lives at the manifest
		// top level. It is absent from the live manifest until an upload populates
		// quran.publish.json — so validate the SHAPE via the same response model
		// the real route uses, rather than asserting presence on the live manifest.
		const probe = new Elysia()
			.model({ "Quran.Manifest": QuranManifestResponse })
			.get(
				"/m",
				() => ({
					manifestSchema: 2,
					baseUrl: `${env.CDN_URL}/quran`,
					editions: [],
					ornaments: {
						ayahMarker: { default: "nedaa", options: [] },
						surahFrame: { default: "nedaa", options: [] },
						pageHolder: { default: "nedaa", options: [] },
					},
					content: {
						version: "2026-06-16",
						schema: 2,
						url: "db/quran-2026-06-16.zip",
						bytes: 4096,
						sha256: "abc123",
					},
				}),
				{ response: "Quran.Manifest" },
			);
		const res = await probe.handle(new Request("http://localhost/m"));
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.content.url).toBe("db/quran-2026-06-16.zip");
		expect(body.content.schema).toBe(2);
		expect(body.content.sha256).toBe("abc123");
	});
});

const publish = publishData as QuranPublish;
const sha256 = (text: string) =>
	createHash("sha256").update(text).digest("hex");

// Files in pages.zip that change without the pages changing.
const NOT_PAGE_FILES = ["VERSION.json", "NOTICE.txt", "ornaments.qvo"];

// The block as agreed with the app for engine 0.13+.
const PAGES_QVP1 = {
	version: "v0.8.0",
	url: "engine/v0.8.0/pages.zip",
	bytes: 50536581,
	sha256: "6511e1b9158280d8c9ff0beae09b6d178505555868f964fc7c79024aaa74e524",
	fileList: {
		url: "engine/v0.8.0/pages.files.json",
		bytes: 273226,
		sha256: "60d241e16e0d0af6efa93a6269e7873fe9f798bb218608988cd2e5045ca86e60",
	},
};
const ORNAMENTS_QVO2 = {
	version: "v0.9.0",
	url: "engine/v0.9.0/ornaments.qvo",
	bytes: 2612177,
	sha256: "b6083854e5236896980c71c8213ef026835734b837072f08e42b1451ec87ac3e",
};
const ENGINE_DATA = {
	pages: { qvp1: PAGES_QVP1 },
	ornaments: { qvo2: ORNAMENTS_QVO2 },
};

const acceptsEngineData = (engineData: unknown) =>
	Value.Check(QuranManifestResponse, {
		...buildManifest(publish),
		engineData,
	});

describe("quran engine data, split for engine 0.13+", () => {
	test("the engine block released apps read stays as published", async () => {
		const { body } = await getManifest();
		expect(sha256(JSON.stringify(body.engine))).toBe(
			"7b819a0cf2d375cf734d5b31394d72086a4a077d2af0dedf9b4a9530a650a316",
		);
	});

	test("the page file list leaves out what changes without the pages", () => {
		const files = publish.engine?.pages.files ?? [];
		const list = JSON.parse(pageFileList(files));
		expect(list).toEqual(files.filter((f) => !NOT_PAGE_FILES.includes(f.name)));
		expect(list).toHaveLength(files.length - NOT_PAGE_FILES.length);
		expect(Object.keys(list[0])).toEqual(["name", "bytes", "sha256"]);
	});

	test("the v0.8.0 page file list is the one agreed with the app", () => {
		const list = pageFileList(publish.engine?.pages.files ?? []);
		expect(Buffer.byteLength(list)).toBe(PAGES_QVP1.fileList.bytes);
		expect(sha256(list)).toBe(PAGES_QVP1.fileList.sha256);
	});

	test("engine data is left out until it is published", () => {
		const { engineData: _, ...unpublished } = publish;
		expect("engineData" in buildManifest(unpublished)).toBe(false);
	});

	test("the route drops nothing from published engine data", async () => {
		const manifest = buildManifest({ ...publish, engineData: ENGINE_DATA });
		const probe = new Elysia()
			.model({ "Quran.Manifest": QuranManifestResponse })
			.get("/m", () => manifest, { response: "Quran.Manifest" });
		const res = await probe.handle(new Request("http://localhost/m"));
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.engineData).toStrictEqual(ENGINE_DATA);
		expect(body.engine).toStrictEqual(publish.engine);
	});

	test("the schema keys pages and ornaments by format", () => {
		expect(acceptsEngineData(ENGINE_DATA)).toBe(true);
		expect(
			acceptsEngineData({
				pages: {
					qvp1: PAGES_QVP1,
					qvp2: {
						...PAGES_QVP1,
						version: "v1.0.0",
						url: "engine/v1.0.0/pages.zip",
					},
				},
				ornaments: {
					qvo2: ORNAMENTS_QVO2,
					qvo3: {
						...ORNAMENTS_QVO2,
						version: "v1.0.0",
						url: "engine/v1.0.0/ornaments.qvo",
					},
				},
			}),
		).toBe(true);

		for (const key of ["QVO2", "qvo-2", "2qvo", ""]) {
			expect(
				acceptsEngineData({ ...ENGINE_DATA, pages: { [key]: PAGES_QVP1 } }),
			).toBe(false);
			expect(
				acceptsEngineData({
					...ENGINE_DATA,
					ornaments: { [key]: ORNAMENTS_QVO2 },
				}),
			).toBe(false);
		}
		expect(acceptsEngineData({ ...ENGINE_DATA, pages: PAGES_QVP1 })).toBe(
			false,
		);
		expect(acceptsEngineData({ ...ENGINE_DATA, pages: {} })).toBe(false);
		expect(acceptsEngineData({ ...ENGINE_DATA, ornaments: {} })).toBe(false);
		expect(acceptsEngineData({ pages: ENGINE_DATA.pages })).toBe(false);
	});

	test("the schema refuses a file an app could not check", () => {
		const acceptsPages = (qvp1: unknown) =>
			acceptsEngineData({ ...ENGINE_DATA, pages: { qvp1 } });
		const { fileList: _, ...withoutList } = PAGES_QVP1;

		expect(acceptsPages(withoutList)).toBe(false);
		expect(acceptsPages({ ...PAGES_QVP1, sha256: "abc123" })).toBe(false);
		expect(
			acceptsPages({
				...PAGES_QVP1,
				fileList: { ...PAGES_QVP1.fileList, bytes: 0 },
			}),
		).toBe(false);
		expect(
			acceptsEngineData({
				...ENGINE_DATA,
				ornaments: { qvo2: { ...ORNAMENTS_QVO2, sha256: "" } },
			}),
		).toBe(false);
	});

	test("the schema refuses a version that cannot name a folder", () => {
		for (const version of ["", "../v1", "v1/..", "v0..9", "-v1", "v 1"]) {
			expect(
				acceptsEngineData({
					...ENGINE_DATA,
					pages: { qvp1: { ...PAGES_QVP1, version } },
				}),
			).toBe(false);
			expect(
				acceptsEngineData({
					...ENGINE_DATA,
					ornaments: { qvo2: { ...ORNAMENTS_QVO2, version } },
				}),
			).toBe(false);
		}
	});

	test("the new block keeps the old block's names out", () => {
		const { version, fileList, ...rest } = PAGES_QVP1;
		expect(
			acceptsEngineData({
				...ENGINE_DATA,
				pages: { qvp1: { ...rest, dataVersion: version, files: fileList } },
			}),
		).toBe(false);
	});

	test.skipIf(!publish.engineData)(
		"published engine data matches the files it names",
		() => {
			const { engine, engineData } = publish;
			if (!engine || !engineData) throw new Error("not published");

			for (const pages of Object.values(engineData.pages)) {
				expect(pages.url).toStartWith(`engine/${pages.version}/`);
				expect(pages.fileList.url).toStartWith(`engine/${pages.version}/`);

				// One zip, one set of numbers: a phone that holds it fetches nothing.
				if (pages.url === engine.pages.url) {
					const list = pageFileList(engine.pages.files);
					expect(pages.bytes).toBe(engine.pages.bytes);
					expect(pages.sha256).toBe(engine.pages.sha256);
					expect(pages.fileList.bytes).toBe(Buffer.byteLength(list));
					expect(pages.fileList.sha256).toBe(sha256(list));
				}
			}
			for (const ornament of Object.values(engineData.ornaments)) {
				expect(ornament.url).toStartWith(`engine/${ornament.version}/`);
			}
		},
	);
});
