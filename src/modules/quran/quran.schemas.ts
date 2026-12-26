import { type Static, t } from "elysia";

// A downloadable artifact. The app fetches `${manifest.baseUrl}/${url}`, verifies
// it against `sha256` (which doubles as change-detection), and extracts it.
const ArtifactSchema = t.Object({
	url: t.String(), // path relative to manifest.baseUrl
	bytes: t.Integer({ minimum: 0 }),
	sha256: t.String(),
});

// Image layer — page/line PNGs, per theme. Big, stable; bumps only when pixels
// change. `version` is an ISO-8601 date publish tag; bounds are shared across
// themes so the version is theme-independent.
const ImagesSchema = t.Object({
	version: t.String(),
	pages: t.Integer({ minimum: 1 }),
	light: ArtifactSchema,
	// Dark-theme images, present only on colored mushaf editions (v4) whose pages
	// can't be tinted client-side. Absence means the edition has no dark set.
	dark: t.Optional(ArtifactSchema),
});

// Meta layer — bounds.db (theme-shared). Small, volatile; bumps on
// bounds/marker/frame/tajweed changes.
const MetaSchema = t.Object({
	version: t.String(), // ISO-8601 date publish tag
	// == bounds.db PRAGMA user_version (0 = unstamped/pre-v2 bounds, e.g. v1/v2).
	schema: t.Integer({ minimum: 0 }),
	// Compatibility floor: the app refuses this meta if `requiresImages` exceeds
	// the installed images.version (string compare, valid for ISO-8601 dates).
	requiresImages: t.String(),
	url: t.String(),
	bytes: t.Integer({ minimum: 0 }),
	sha256: t.String(),
});

// One fully-rendered sample page. Display-only, so no sha256 — integrity
// verification doesn't apply.
const PreviewSchema = t.Object({
	page: t.Integer({ minimum: 1 }),
	url: t.String(), // relative to manifest.baseUrl
	width: t.Integer({ minimum: 1 }),
	height: t.Integer({ minimum: 1 }),
});

const EditionSchema = t.Object({
	id: t.String(),
	name: t.String(),
	imageType: t.Union([t.Literal("line"), t.Literal("page")]),
	resolution: t.Integer({ minimum: 1 }), // production res the bundle ships at
	// Resolution-independent edition identity (version picker display).
	yearHijri: t.Number(),
	yearGregorian: t.Number(),
	linesPerPage: t.Number(),
	images: ImagesSchema,
	meta: MetaSchema,
	// Light sample pages (every edition) — compare styles before download.
	previews: t.Array(PreviewSchema),
	// Dark sample pages, present only on colored mushaf editions (v4).
	darkPreviews: t.Optional(t.Array(PreviewSchema)),
	// False = unreleased; app hides this edition in production builds, dev only.
	published: t.Boolean(),
});

// A selectable ornament style pack, positioned at runtime from bounds.db.
const OrnamentOptionSchema = t.Object({
	id: t.String(),
	version: t.String(), // ISO-8601 publish tag — bumps only when THIS option changes
	resolution: t.Integer({ minimum: 1 }), // image-space the assets are authored in
	// Compatible editions; omit = offered for all. The app hides options whose
	// `editions` exclude the selected edition.
	editions: t.Optional(t.Array(t.String())),
	url: t.String(),
	bytes: t.Integer({ minimum: 0 }),
	sha256: t.String(),
	preview: t.String(), // version-stamped path, lazy-fetched on selection
});

const OrnamentCategorySchema = t.Object({
	// App-bundled offline baseline id — NOT listed in `options`.
	default: t.String(),
	// Optional per-edition best pick that overrides `default`.
	defaultByEdition: t.Optional(t.Record(t.String(), t.String())),
	// Downloadable packs only; the bundled `default` is omitted.
	options: t.Array(OrnamentOptionSchema),
});

const OrnamentsSchema = t.Object({
	ayahMarker: OrnamentCategorySchema,
	surahFrame: OrnamentCategorySchema,
	pageHolder: OrnamentCategorySchema,
});

// Content layer — quran.db (ayah text + FTS5 search, surah/division metadata,
// mushaf layout/words, mutashabihat). Shared across ALL editions (unlike
// bounds.db, which is per-edition), so it lives at the manifest top level.
const ContentSchema = t.Object({
	version: t.String(), // ISO-8601 date publish tag
	// == quran.db db_meta.schema_version (key/value table, not PRAGMA).
	schema: t.Integer({ minimum: 0 }),
	url: t.String(), // path relative to manifest.baseUrl
	bytes: t.Integer({ minimum: 0 }),
	sha256: t.String(),
});

// Engine page data: one zip of per-page files, checked file by file after unzip.
const EngineFileSchema = t.Object({
	name: t.String(), // path inside the install folder
	bytes: t.Integer({ minimum: 0 }),
	sha256: t.String(),
});
const EngineSchema = t.Object({
	dataVersion: t.String(), // install folder name; a new value is a new download
	pages: t.Object({
		url: t.String(), // relative to manifest.baseUrl
		bytes: t.Integer({ minimum: 1 }),
		sha256: t.String(),
		files: t.Array(EngineFileSchema, { minItems: 1 }),
	}),
});

// Engine data for engine 0.13+, which refuses the ornament file in the `engine`
// zip: pages and ornaments download apart. Released apps read `engine` only.
const EngineAssetSchema = t.Object({
	url: t.String(), // relative to manifest.baseUrl
	bytes: t.Integer({ minimum: 1 }),
	sha256: t.String({ pattern: "^[0-9a-f]{64}$" }),
});
const EngineDownloadSchema = t.Composite([
	// Apps use it as a folder name, so it must be safe as one.
	t.Object({
		version: t.String({ pattern: "^(?!.*\\.\\.)[A-Za-z0-9][\\w.-]*$" }),
	}),
	EngineAssetSchema,
]);
const EnginePagesSchema = t.Composite([
	EngineDownloadSchema,
	t.Object({
		// A JSON array of { name, bytes, sha256 }, one entry per page file in
		// the zip. `bytes` and `sha256` describe the decoded body.
		fileList: EngineAssetSchema,
	}),
]);
// Keyed by what an app can use ("qvp1", "qvo2"). A file that apps reading a
// key could not read, or would draw differently, goes under a new key.
const EngineFormat = t.String({ pattern: "^[a-z][a-z0-9]*$" });
const ONE_PER_FORMAT = { minProperties: 1, additionalProperties: false };
const EngineDataSchema = t.Object({
	pages: t.Record(EngineFormat, EnginePagesSchema, ONE_PER_FORMAT),
	ornaments: t.Record(EngineFormat, EngineDownloadSchema, ONE_PER_FORMAT),
});

// Per-word timing artifact (QUL segments) for read-along word highlighting.
// Ayah-granular recitations only — a gapless surah file has no per-ayah offsets
// to anchor per-word segments against.
const AudioTimingsSchema = t.Object({
	url: t.String(), // relative to manifest.baseUrl
	version: t.String(),
	bytes: t.Integer({ minimum: 0 }),
	// "word" carries per-word times; "ayah" carries only each ayah's start and end.
	level: t.Union([t.Literal("word"), t.Literal("ayah")]),
});

// A reciter's complete audio set in one style. `granularity` "ayah" = per-ayah
// files (reader + listen); "surah" = one gapless file per surah (listen-only).
const RecitationSchema = t.Object({
	id: t.String(), // recitation slug; keys downloads and play stats
	style: t.String(), // "Murattal" | "Mujawwad" | "Tajweed" | ...
	riwayah: t.String(), // "hafs" | ...
	granularity: t.Union([t.Literal("ayah"), t.Literal("surah")]),
	// Audio folder relative to baseUrl. ayah -> `<basePath><surah>_<ayah>.mp3` +
	// `<basePath>bundles/<surah>.zip`; surah -> `<basePath><surah>.mp3`.
	basePath: t.String(),
	fileFormat: t.Literal("mp3"),
	ayahCount: t.Integer({ minimum: 1 }),
	bytesApprox: t.Integer({ minimum: 0 }), // total mirrored size; 0 until mirrored
	// Per-surah byte size, index i = surah i+1; zeros until mirrored.
	surahBytes: t.Array(t.Integer({ minimum: 0 }), {
		minItems: 114,
		maxItems: 114,
	}),
	published: t.Boolean(), // hidden in production until true; shown in __DEV__
	timings: t.Optional(AudioTimingsSchema),
});

// A reciter (person) grouping one or more recitations (styles).
const AudioReciterSchema = t.Object({
	id: t.String(), // person slug, e.g. "minshawi"
	nameArabic: t.String(),
	nameEnglish: t.String(),
	recitations: t.Array(RecitationSchema), // ordered = display order
});

// Audio catalog; own `version` so adding recitations bumps only this block.
const AudioSchema = t.Object({
	version: t.String(),
	defaultRecitationId: t.String(), // the app's initial selection
	reciters: t.Array(AudioReciterSchema), // ordered = display order
});

export const QuranManifestResponse = t.Object({
	manifestSchema: t.Number(), // manifest format version (distinct from edition.meta.schema)
	baseUrl: t.String(), // artifact urls are resolved against this
	editions: t.Array(EditionSchema), // ordered — display order is listing order
	ornaments: OrnamentsSchema,
	// Shared Quran content DB; absent until the content layer has been uploaded.
	content: t.Optional(ContentSchema),
	// Engine page data; absent until a data set is uploaded.
	engine: t.Optional(EngineSchema),
	// Split engine data for engine 0.13+; absent until it is published.
	engineData: t.Optional(EngineDataSchema),
	// Recitation audio; absent until at least one reciter is defined.
	audio: t.Optional(AudioSchema),
});

export type QuranManifest = Static<typeof QuranManifestResponse>;
export type QuranEdition = Static<typeof EditionSchema>;
export type QuranImages = Static<typeof ImagesSchema>;
export type QuranMeta = Static<typeof MetaSchema>;
export type QuranArtifact = Static<typeof ArtifactSchema>;
export type QuranPreview = Static<typeof PreviewSchema>;
export type QuranOrnaments = Static<typeof OrnamentsSchema>;
export type QuranOrnamentOption = Static<typeof OrnamentOptionSchema>;
export type QuranContent = Static<typeof ContentSchema>;
export type QuranEngine = Static<typeof EngineSchema>;
export type QuranEngineData = Static<typeof EngineDataSchema>;
export type QuranAudio = Static<typeof AudioSchema>;
export type QuranAudioReciter = Static<typeof AudioReciterSchema>;
export type QuranRecitation = Static<typeof RecitationSchema>;

// POST /quran/plays
export const QuranPlayBody = t.Object({
	recitationId: t.String({ minLength: 1, maxLength: 100 }),
});
export const QuranPlayResponse = t.Object({ ok: t.Literal(true) });

export type QuranPlayBody = Static<typeof QuranPlayBody>;
export type QuranPlayResponse = Static<typeof QuranPlayResponse>;

// POST /quran/downloads
export const QuranDownloadBody = t.Object({
	version: t.String({ minLength: 1, maxLength: 100 }),
});
export const QuranDownloadResponse = t.Object({ ok: t.Literal(true) });

export type QuranDownloadBody = Static<typeof QuranDownloadBody>;
export type QuranDownloadResponse = Static<typeof QuranDownloadResponse>;
