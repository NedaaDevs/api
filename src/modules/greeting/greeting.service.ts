import { env } from "@/config/env";
import {
	fontLicencePath,
	fontPath,
	type GroundPart,
	groundPath,
} from "@/modules/greeting/greeting.layout";
import publishData from "@/modules/greeting/greeting.publish.json";
import type {
	GreetingFont,
	GreetingGround,
	GreetingManifest,
	GreetingPicture,
} from "@/modules/greeting/greeting.schemas";

type PublishedPicture = Omit<GreetingPicture, "path"> & { version: number };

export type GreetingPublish = Pick<
	GreetingManifest,
	"contentVersion" | "colours" | "presets"
> & {
	grounds: (Omit<GreetingGround, "picture"> & {
		picture: {
			post: PublishedPicture;
			story?: PublishedPicture;
			thumb: PublishedPicture;
		};
	})[];
	fonts: (Omit<GreetingFont, "path" | "licence"> & {
		folder: string;
		file: string;
		version: number;
	})[];
};

const servedPicture = (
	groundId: string,
	part: GroundPart,
	{ version, ...picture }: PublishedPicture,
): GreetingPicture => ({
	path: groundPath(groundId, part, version),
	...picture,
});

export const buildManifest = (publish: GreetingPublish): GreetingManifest => ({
	schemaVersion: 1,
	contentVersion: publish.contentVersion,
	baseUrl: `${env.CDN_URL}/greeting`,
	colours: publish.colours,
	grounds: publish.grounds.map((ground) => {
		const { post, story, thumb } = ground.picture;
		return {
			...ground,
			picture: {
				post: servedPicture(ground.id, "post", post),
				...(story && { story: servedPicture(ground.id, "story", story) }),
				thumb: servedPicture(ground.id, "thumb", thumb),
			},
		};
	}),
	presets: publish.presets,
	fonts: publish.fonts.map(({ id, folder, file, version, ...integrity }) => ({
		id,
		path: fontPath(folder, file, version),
		...integrity,
		licence: fontLicencePath(folder),
	})),
});

const MANIFEST = buildManifest(publishData as GreetingPublish);

// biome-ignore lint/complexity/noStaticOnlyClass: follows existing service pattern
export abstract class GreetingService {
	static getManifest(): GreetingManifest {
		return MANIFEST;
	}
}
