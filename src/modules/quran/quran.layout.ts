// CDN layout for recitation audio and timings, relative to the manifest baseUrl.

// A reciter with two recordings of one style and riwayah needs one more level.
const RECORDING_SOURCE: Readonly<Record<string, string>> = {
	"minshawi-murattal": "ayah",
	"muhammad-siddiq-al-minshawy-murattal": "surah",
	"abdul-rahman-al-sudais-murattal-hafs-951": "tarteel",
	"abdur-rahman-as-sudais-recitation": "quran-com",
};

type RecordingKey = { id: string; style: string; riwayah: string };

// `<reciter>/<style>/<riwayah>[/<source>]`, e.g. "minshawi/murattal/hafs/ayah".
export const recitationDir = (reciterId: string, rec: RecordingKey): string =>
	[reciterId, rec.style.toLowerCase(), rec.riwayah, RECORDING_SOURCE[rec.id]]
		.filter(Boolean)
		.join("/");

export const audioBasePath = (reciterId: string, rec: RecordingKey): string =>
	`audio/${recitationDir(reciterId, rec)}/`;

export const timingsUrl = (
	reciterId: string,
	rec: RecordingKey,
	version: string,
): string => `timings/${recitationDir(reciterId, rec)}/timings-${version}.json`;
