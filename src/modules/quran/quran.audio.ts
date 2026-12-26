import { audioBasePath } from "@/modules/quran/quran.layout";
import type {
	QuranAudio,
	QuranAudioReciter,
	QuranRecitation,
} from "@/modules/quran/quran.schemas";
import publishData from "./quran.publish.json";

// Measured per-recitation totals the mirror writes into quran.publish.json.
type RecitationPublish = {
	bytesApprox?: number;
	ayahCount?: number;
	surahBytes?: number[];
	timings?: QuranRecitation["timings"];
	// Uploaded but not served until tested; moves to `timings` to go live.
	stagedTimings?: QuranRecitation["timings"];
};
const publish = publishData as {
	audio?: { recitations?: Record<string, RecitationPublish> };
};

const ZERO_SURAH_BYTES: number[] = Array(114).fill(0);

// Static reciter/recitation identity; measured bytesApprox/ayahCount merge below.
type RecitationIdentity = Omit<
	QuranRecitation,
	"basePath" | "bytesApprox" | "surahBytes"
>;
type ReciterIdentity = Omit<QuranAudioReciter, "recitations"> & {
	recitations: RecitationIdentity[];
};

const AUDIO_VERSION = "1.0.0";
const DEFAULT_RECITATION_ID = "minshawi-murattal";

const AUDIO_IDENTITY: ReciterIdentity[] = [
	{
		id: "minshawi",
		nameArabic: "محمد صديق المنشاوي",
		nameEnglish: "Muhammad Siddiq al-Minshawi",
		recitations: [
			{
				id: "minshawi-murattal",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
			{
				id: "muhammad-siddiq-al-minshawy-murattal",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "mahmoud-husary",
		nameArabic: "محمود خليل الحصري",
		nameEnglish: "Mahmoud Khalil Al-Husary",
		recitations: [
			{
				id: "mahmoud-husary-mujawwad",
				style: "Mujawwad",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
			{
				id: "mahmoud-husary-murattal",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
			{
				id: "mahmoud-husary-muallim",
				style: "Muallim",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "abdullah-ali-jabir",
		nameArabic: "عبدالله علي جابر",
		nameEnglish: "Abdullah Ali Jabir",
		recitations: [
			{
				id: "abdullah-ali-jabir",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "abdullah-khayat",
		nameArabic: "عبدالله خياط",
		nameEnglish: "Abdullah Khayat",
		recitations: [
			{
				id: "abdullah-khayat",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "abdul-basit-abdul-samad",
		nameArabic: "عبد الباسط عبد الصمد",
		nameEnglish: "Abdul Basit Abd as-Samad",
		recitations: [
			{
				id: "abdul-basit-abdul-samad-murattal",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
			{
				id: "abdul-basit-abdul-samad-mujawwad-hafs-949",
				style: "Mujawwad",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "abdur-rahman-as-sudais",
		nameArabic: "عبدالرحمن السديس",
		nameEnglish: "Abdur-Rahman As-Sudais",
		recitations: [
			{
				id: "abdul-rahman-al-sudais-murattal-hafs-951",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
			// Stays hidden: nearly the same audio as the recording above, and
			// its timings skip words in hundreds of ayahs.
			{
				id: "abdur-rahman-as-sudais-recitation",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: false,
			},
		],
	},
	{
		id: "abu-bakr-al-shatri",
		nameArabic: "أبو بكر الشاطري",
		nameEnglish: "Abu Bakr Al-Shatri",
		recitations: [
			{
				id: "abu-bakr-al-shatri-murattal-hafs-952",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "ahmad-alnufais",
		nameArabic: "أحمد النفيس",
		nameEnglish: "Ahmad Alnufais",
		recitations: [
			{
				id: "alnufais",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "khalifa-al-tunaiji",
		nameArabic: "خليفة الطنيجي",
		nameEnglish: "Khalifa Al Tunaiji",
		recitations: [
			{
				id: "khalifa-al-tunaiji-murattal",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "saad-al-ghamdi",
		nameArabic: "سعد الغامدي",
		nameEnglish: "Saad Al-Ghamdi",
		recitations: [
			{
				id: "saad-al-ghamdi-murattal",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "khalid-al-jalil",
		nameArabic: "خالد الجليل",
		nameEnglish: "Khalid Al-Jalil",
		recitations: [
			{
				id: "khalid-al-jalil",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "ali-abdur-rahman-al-huthaify",
		nameArabic: "علي عبدالرحمن الحذيفي",
		nameEnglish: "Ali Abdur-Rahman al-Huthaify",
		recitations: [
			{
				id: "ali-abdur-rahman-al-huthaify",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "muhammad-jibreel",
		nameArabic: "محمد جبريل",
		nameEnglish: "Muhammad Jibreel",
		recitations: [
			{
				id: "muhammad-jibreel",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "hani-ar-rifai",
		nameArabic: "هاني الرفاعي",
		nameEnglish: "Hani ar-Rifai",
		recitations: [
			{
				id: "hani-ar-rifai-recitation-murattal-hafs-68",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "mishari-al-afasy",
		nameArabic: "مشاري راشد العفاسي",
		nameEnglish: "Mishari Rashid Alafasy",
		recitations: [
			{
				id: "mishari-al-afasy",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "yasser-al-dosari",
		nameArabic: "ياسر الدوسري",
		nameEnglish: "Yasser Al-Dosari",
		recitations: [
			{
				id: "yasser-al-dosari-murattal-hafs-961",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "maher-al-muaiqly",
		nameArabic: "ماهر المعيقلي",
		nameEnglish: "Maher Al-Muaiqly",
		recitations: [
			{
				id: "maher-al-mu-aiqly-murattal-hafs-948",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "ayah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
	{
		id: "muhammad-ayyoob",
		nameArabic: "محمد أيوب",
		nameEnglish: "Muhammad Ayyoob",
		recitations: [
			{
				id: "muhammad-ayyoob",
				style: "Murattal",
				riwayah: "hafs",
				granularity: "surah",
				fileFormat: "mp3",
				ayahCount: 6236,
				published: true,
			},
		],
	},
];

export const audio: QuranAudio = {
	version: AUDIO_VERSION,
	defaultRecitationId: DEFAULT_RECITATION_ID,
	reciters: AUDIO_IDENTITY.map(
		(reciter): QuranAudioReciter => ({
			...reciter,
			recitations: reciter.recitations.map((rec): QuranRecitation => {
				const measured = publish.audio?.recitations?.[rec.id];
				return {
					...rec,
					basePath: audioBasePath(reciter.id, rec),
					ayahCount: measured?.ayahCount ?? rec.ayahCount,
					bytesApprox: measured?.bytesApprox ?? 0,
					surahBytes: measured?.surahBytes ?? ZERO_SURAH_BYTES,
					...(measured?.timings ? { timings: measured.timings } : {}),
				};
			}),
		}),
	),
};

// Every registered recitation id — used to validate play events before they hit the DB.
export const RECITATION_IDS: ReadonlySet<string> = new Set(
	AUDIO_IDENTITY.flatMap((r) => r.recitations.map((rec) => rec.id)),
);
