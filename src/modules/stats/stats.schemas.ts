import { type Static, t } from "elysia";

const EndpointStatSchema = t.Object({
	endpoint: t.String(),
	count: t.Number(),
	avgMs: t.Number(),
	errorRate: t.Number(),
	p95Ms: t.Number(),
	p99Ms: t.Number(),
});

const ModuleStatSchema = t.Object({
	module: t.String(),
	count: t.Number(),
	avgMs: t.Number(),
	errorRate: t.Number(),
});

export const StatsSummaryResponse = t.Object({
	period: t.String(),
	totalRequests: t.Number(),
	errorRate: t.Number(),
	serverErrorRate: t.Number(),
	avgResponseTimeMs: t.Number(),
	p50Ms: t.Number(),
	p95Ms: t.Number(),
	p99Ms: t.Number(),
	endpoints: t.Array(EndpointStatSchema),
	statusCodes: t.Record(t.String(), t.Number()),
	modules: t.Array(ModuleStatSchema),
	intrusionAttempts: t.Number(),
});

export const StatsPeriodQuery = t.Object({
	period: t.Optional(
		t.Union([t.Literal("24h"), t.Literal("7d"), t.Literal("30d")]),
	),
});

// "day" = raw rows (sub-day precision); "week"/"month"/"year" = durable
// daily-bucket sums, immune to the 90-day raw-row sweep; "all" = lifetime,
// served from durable per-id counters. Distinct from StatsPeriodQuery, which
// keeps its own 24h/7d/30d windows for the request-latency summary.
const counterPeriod = (options?: { default: string }) =>
	t.Union(
		[
			t.Literal("day"),
			t.Literal("week"),
			t.Literal("month"),
			t.Literal("year"),
			t.Literal("all"),
		],
		options,
	);

// Not t.Optional: the schema default fills an absent `period` before the
// handler runs, so it's always present and handlers never re-state the default.
const CounterPeriodQuery = t.Object({
	period: counterPeriod({ default: "month" }),
});

export const StatsRecitationsQuery = CounterPeriodQuery;

export const StatsRecitationsResponse = t.Object({
	period: counterPeriod(),
	recitations: t.Array(
		t.Object({
			recitationId: t.String(),
			plays: t.Number(),
		}),
	),
});

export const StatsQuranDownloadsQuery = CounterPeriodQuery;

export const StatsQuranDownloadsResponse = t.Object({
	period: counterPeriod(),
	downloads: t.Array(
		t.Object({
			version: t.String(),
			downloads: t.Number(),
		}),
	),
});

export const StatsRequestsQuery = CounterPeriodQuery;

export const StatsRequestsResponse = t.Object({
	period: counterPeriod(),
	requests: t.Array(
		t.Object({
			module: t.String(),
			requests: t.Number(),
		}),
	),
});

const CounterWindows = t.Object(
	{
		day: t.Number(),
		week: t.Number(),
		month: t.Number(),
		year: t.Number(),
		all: t.Number(),
	},
	{ additionalProperties: false },
);

// The public file, not a route response: the snapshot job writes it to object
// storage. Closed objects on purpose — a field has to be added here before it
// can be published, so request or latency data can't ride along by accident.
export const StatsSnapshotSchema = t.Object(
	{
		schemaVersion: t.Literal(2),
		generatedAt: t.String({ format: "date-time" }),
		countingSince: t.Nullable(t.String({ format: "date" })),
		catalog: t.Object(
			{
				reciters: t.Number(),
				recitations: t.Number(),
				audioGB: t.Number(),
			},
			{ additionalProperties: false },
		),
		recitations: t.Array(
			t.Object(
				{
					recitationId: t.String(),
					nameEn: t.String(),
					nameAr: t.String(),
					style: t.String(),
					granularity: t.Union([t.Literal("ayah"), t.Literal("surah")]),
					plays: CounterWindows,
				},
				{ additionalProperties: false },
			),
		),
		editionDownloads: t.Array(
			t.Object(
				{ version: t.String(), downloads: CounterWindows },
				{ additionalProperties: false },
			),
		),
	},
	{ additionalProperties: false },
);

export type StatsSummary = Static<typeof StatsSummaryResponse>;
export type StatsRecitations = Static<typeof StatsRecitationsResponse>;
export type StatsQuranDownloads = Static<typeof StatsQuranDownloadsResponse>;
export type StatsRequests = Static<typeof StatsRequestsResponse>;
export type StatsSnapshot = Static<typeof StatsSnapshotSchema>;
