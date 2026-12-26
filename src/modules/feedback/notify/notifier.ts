import {
	sendTelegramMessage,
	type TelegramConfig,
} from "@/shared/services/telegram";

export interface ReportSummary {
	id: string;
	type: string;
	area: string | null;
	tier: string;
	attested: boolean;
	appVersion: string;
	platform: string;
	message: string | null;
	attachments: { kind: string; sizeBytes: number; s3Key: string }[];
	contact: string | null;
}

export interface Notifier {
	send(summary: ReportSummary): Promise<void>;
}

const MESSAGE_MAX = 500;

const truncate = (value: string, max: number): string =>
	value.length > max ? `${value.slice(0, max)}…` : value;

const formatSummary = (s: ReportSummary): string => {
	const lines = [
		`New feedback: ${s.type}${s.area ? ` / ${s.area}` : ""}`,
		`id: ${s.id}`,
		`tier: ${s.tier}${s.attested ? " (attested)" : ""}`,
		`app: ${s.appVersion} · ${s.platform}`,
	];
	if (s.message) lines.push(`message: ${truncate(s.message, MESSAGE_MAX)}`);
	if (s.contact) lines.push(`contact: ${s.contact}`);
	if (s.attachments.length > 0) {
		const items = s.attachments
			.map(
				(a) => `  • ${a.kind} ${Math.round(a.sizeBytes / 1024)}KB — ${a.s3Key}`,
			)
			.join("\n");
		lines.push(`attachments:\n${items}`);
	}
	return lines.join("\n");
};

export const createNotifier = (cfg: TelegramConfig | null): Notifier => {
	if (!cfg) {
		return {
			send: (summary) => {
				console.log(
					"[feedback] notifier not configured, summary:\n",
					formatSummary(summary),
				);
				return Promise.resolve();
			},
		};
	}

	return {
		send: (summary) => sendTelegramMessage(cfg, formatSummary(summary)),
	};
};
