// CDN layout for greeting pictures and fonts, relative to the manifest baseUrl.
// A published file is never overwritten: new content takes the next version.

export type GroundPart = "post" | "story" | "thumb";

export const groundPath = (
	groundId: string,
	part: GroundPart,
	version: number,
): string => `grounds/${groundId}/${part}-${version}.webp`;

export const fontPath = (
	folder: string,
	file: string,
	version: number,
): string => `fonts/${folder}/${file}-${version}.ttf`;

export const fontLicencePath = (folder: string): string =>
	`fonts/${folder}/OFL.txt`;
