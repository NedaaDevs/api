import { createHash, createHmac } from "node:crypto";
import { S3Client } from "bun";

export interface StorageConfig {
	endpoint: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
}

export interface PresignPutArgs {
	key: string;
	contentType: string;
	contentLength: number;
	ttlSec?: number;
}

export interface PresignedUpload {
	url: string;
	headers?: Record<string, string>;
}

const MIME_TO_EXT: Record<string, string> = {
	"text/plain": "txt",
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/heic": "heic",
	"image/webp": "webp",
	"video/mp4": "mp4",
	"video/quicktime": "mov",
};

export const mimeToExt = (mime: string): string => MIME_TO_EXT[mime] ?? "bin";

const DEFAULT_TTL_SECONDS = 900;

const hmac = (key: string | Buffer, data: string): Buffer =>
	createHmac("sha256", key).update(data).digest();

// Bun's presign signs only the host. Signing extra headers as well makes the
// store refuse a PUT whose headers differ. AWS Signature Version 4.
export const signHeaders = (
	presigned: string,
	secretAccessKey: string,
	headers: Record<string, string>,
): string => {
	const url = new URL(presigned);
	const entries = Object.entries({ ...headers, host: url.host }).sort(
		([a], [b]) => (a < b ? -1 : 1),
	);
	const signedHeaders = entries.map(([name]) => name).join(";");
	const query = url.search
		.slice(1)
		.split("&")
		.filter((p) => !/^X-Amz-(Signature|SignedHeaders)=/.test(p))
		.concat(`X-Amz-SignedHeaders=${encodeURIComponent(signedHeaders)}`)
		.sort()
		.join("&");

	const scope = (url.searchParams.get("X-Amz-Credential") ?? "")
		.split("/")
		.slice(1);
	const canonicalRequest = [
		"PUT",
		url.pathname,
		query,
		...entries.map(([name, value]) => `${name}:${value}`),
		"",
		signedHeaders,
		"UNSIGNED-PAYLOAD",
	].join("\n");
	const stringToSign = [
		"AWS4-HMAC-SHA256",
		url.searchParams.get("X-Amz-Date"),
		scope.join("/"),
		createHash("sha256").update(canonicalRequest).digest("hex"),
	].join("\n");

	const key = scope.reduce<string | Buffer>(hmac, `AWS4${secretAccessKey}`);
	const signature = hmac(key, stringToSign).toString("hex");
	return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`;
};

export const createStorageSigner = (cfg: StorageConfig | null) => {
	const client = cfg
		? new S3Client({
				endpoint: cfg.endpoint,
				accessKeyId: cfg.accessKeyId,
				secretAccessKey: cfg.secretAccessKey,
				bucket: cfg.bucket,
			})
		: null;

	const isConfigured = (): boolean => client !== null;

	const buildKey = (
		reportId: string,
		attachmentId: string,
		mime: string,
	): string => `reports/${reportId}/${attachmentId}.${mimeToExt(mime)}`;

	const presignPut = ({
		key,
		contentType,
		contentLength,
		ttlSec = DEFAULT_TTL_SECONDS,
	}: PresignPutArgs): PresignedUpload => {
		if (!cfg || !client) throw new Error("storage not configured");
		const presigned = client.presign(key, {
			method: "PUT",
			expiresIn: ttlSec,
			type: contentType,
		});
		const url = signHeaders(presigned, cfg.secretAccessKey, {
			"content-length": String(contentLength),
		});
		return { url, headers: { "Content-Type": contentType } };
	};

	return { isConfigured, buildKey, presignPut };
};

export type StorageSigner = ReturnType<typeof createStorageSigner>;
