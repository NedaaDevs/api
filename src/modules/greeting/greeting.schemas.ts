import { type Static, t } from "elysia";

const NameSchema = t.Object({ en: t.String(), ar: t.String() });

const OccasionSchema = t.Union([
	t.Literal("ramadan"),
	t.Literal("eid-al-fitr"),
	t.Literal("eid-al-adha"),
]);

const LayoutSchema = t.Union([t.Literal("poster"), t.Literal("stationery")]);

const InksSchema = t.Object({
	bg: t.String(),
	ink: t.String(),
	soft: t.String(),
	acc: t.String(),
});

// Who sees an item, and when. Every item is served whatever its status; the app
// does the hiding. A limit left out does not apply.
const OfferSchema = t.Object({
	status: t.Union([
		t.Literal("offered"),
		t.Literal("pending"),
		t.Literal("retired"),
	]),
	showFrom: t.Optional(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })),
	showUntil: t.Optional(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })),
	minApp: t.Optional(t.String({ pattern: "^\\d+(\\.\\d+){0,2}$" })),
});

const FileSchema = t.Object({
	path: t.String(), // relative to manifest.baseUrl
	sha256: t.String({ pattern: "^[0-9a-f]{64}$" }),
	bytes: t.Integer({ minimum: 1 }),
});

const PictureSchema = t.Composite([
	FileSchema,
	t.Object({
		width: t.Integer({ minimum: 1 }),
		height: t.Integer({ minimum: 1 }),
	}),
]);

const ZoneSchema = t.Object({
	x: t.Number(),
	w: t.Number(),
	top: t.Number(),
	bottom: t.Number(),
});

const ColoursSchema = t.Composite([
	t.Object({ id: t.String(), name: NameSchema }),
	InksSchema,
	t.Object({ paper: t.String(), panel: t.String() }),
]);

const GroundSchema = t.Composite([
	t.Object({ id: t.String() }),
	OfferSchema,
	t.Object({
		name: NameSchema,
		occasions: t.Array(OccasionSchema, { minItems: 1 }),
		layouts: t.Array(LayoutSchema, { minItems: 1 }),
		picture: t.Object({
			post: PictureSchema,
			// Without one, a story crops the post around focusX.
			story: t.Optional(PictureSchema),
			thumb: PictureSchema,
		}),
		inks: InksSchema,
		tone: t.Union([t.Literal("light"), t.Literal("dark")]),
		// The side of the post a story keeps: 0 left, 1 right, middle by default.
		focusX: t.Optional(t.Number({ minimum: 0, maximum: 1 })),
		zone: t.Object({ post: ZoneSchema, story: ZoneSchema }),
		// Centre of the Hijri date line, on a ground that shows one.
		dateY: t.Optional(t.Object({ post: t.Number(), story: t.Number() })),
	}),
]);

// A ready card. The app skips a card whose words below it does not know, so new
// ones can be published without an API change.
const PresetSchema = t.Composite([
	OfferSchema,
	t.Object({
		occasion: OccasionSchema,
		ground: t.String(),
		colours: t.String(),
		layout: LayoutSchema,
		lettering: t.String(),
		phrase: t.String(),
		panel: t.String(),
		icon: t.String(),
		dua: t.String(),
		hand: t.Optional(t.String()),
	}),
]);

const FontSchema = t.Composite([
	t.Object({ id: t.String() }),
	FileSchema,
	t.Object({ licence: t.String() }),
]);

// GET /greeting/manifest. Array order is the order of the app's pickers.
export const GreetingManifestResponse = t.Object({
	schemaVersion: t.Integer(),
	contentVersion: t.Integer({ minimum: 0 }),
	baseUrl: t.String(),
	colours: t.Array(ColoursSchema),
	grounds: t.Array(GroundSchema),
	presets: t.Array(PresetSchema),
	fonts: t.Array(FontSchema),
});

export type GreetingManifest = Static<typeof GreetingManifestResponse>;
export type GreetingGround = Static<typeof GroundSchema>;
export type GreetingPicture = Static<typeof PictureSchema>;
export type GreetingFont = Static<typeof FontSchema>;
