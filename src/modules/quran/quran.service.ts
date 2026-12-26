import { env } from "@/config/env";
import { audio } from "@/modules/quran/quran.audio";
import { EDITION_IDENTITY } from "@/modules/quran/quran.editions";
import publishData from "@/modules/quran/quran.publish.json";
import type {
	QuranContent,
	QuranEdition,
	QuranEngine,
	QuranEngineData,
	QuranManifest,
	QuranOrnaments,
} from "./quran.schemas";

type EditionPublish = Pick<
	QuranEdition,
	"images" | "meta" | "previews" | "darkPreviews"
>;
export type QuranPublish = {
	editions: Record<string, EditionPublish>;
	ornaments: QuranOrnaments;
	content?: QuranContent;
	engine?: QuranEngine;
	engineData?: QuranEngineData;
};

export const buildManifest = (publish: QuranPublish): QuranManifest => ({
	manifestSchema: 2,
	baseUrl: `${env.CDN_URL}/quran`,
	// Editions without publish data yet (uploader not run) are dropped, so the
	// manifest only advertises live artifacts.
	editions: EDITION_IDENTITY.flatMap((identity): QuranEdition[] => {
		const data = publish.editions[identity.id];
		return data ? [{ ...identity, ...data }] : [];
	}),
	ornaments: publish.ornaments,
	// Each block below is omitted entirely until quran.publish.json carries it.
	...(publish.content && { content: publish.content }),
	...(publish.engine && { engine: publish.engine }),
	...(publish.engineData && { engineData: publish.engineData }),
	audio,
});

const MANIFEST = buildManifest(publishData as QuranPublish);

// biome-ignore lint/complexity/noStaticOnlyClass: follows existing service pattern
export abstract class QuranService {
	static getManifest(): QuranManifest {
		return MANIFEST;
	}
}
