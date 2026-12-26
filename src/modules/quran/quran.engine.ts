import type { QuranEngine } from "@/modules/quran/quran.schemas";

type EngineFile = QuranEngine["pages"]["files"][number];

// In pages.zip, but they change without the pages changing.
const NOT_PAGE_FILES: ReadonlySet<string> = new Set([
	"VERSION.json",
	"NOTICE.txt",
	"ornaments.qvo",
]);

// Body of the file an engineData pages entry names in `fileList`. Apps check
// it by sha256, so a published list must keep these exact bytes.
export const pageFileList = (files: EngineFile[]): string =>
	JSON.stringify(
		files
			.filter((file) => !NOT_PAGE_FILES.has(file.name))
			.map(({ name, bytes, sha256 }) => ({ name, bytes, sha256 })),
	);
