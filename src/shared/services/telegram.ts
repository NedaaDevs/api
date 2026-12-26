export interface TelegramConfig {
	botToken: string;
	chatId: string;
}

const TELEGRAM_API = "https://api.telegram.org";

export const sendTelegramMessage = async (
	{ botToken, chatId }: TelegramConfig,
	text: string,
): Promise<void> => {
	const res = await fetch(`${TELEGRAM_API}/bot${botToken}/sendMessage`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chat_id: chatId, text }),
	});
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(`telegram sendMessage failed: ${res.status} ${body}`);
	}
	const data = (await res.json()) as { ok?: boolean; description?: string };
	if (!data.ok) {
		throw new Error(
			`telegram sendMessage not ok: ${data.description ?? "unknown"}`,
		);
	}
};
