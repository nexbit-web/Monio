/**
 * DeepSeek — ИИ Помощника. API совместимо с OpenAI (/chat/completions).
 * Модель — самая дешёвая, deepseek-flash; «размышления» выключены: для
 * выбора подсчёта и одной фразы они не нужны, а токены стоят денег.
 *
 * Ключ — только на сервере (DEEPSEEK_API_KEY), в браузер не попадает.
 * Нет ключа — Помощник отвечает на готовые вопросы сам, без ИИ.
 */
import { env } from '$env/dynamic/private';
import { aiConfigFrom, type AiConfig } from './ai-config.ts';

export { DEFAULT_MODEL, anonymousId } from './ai-config.ts';
/** Один запрос к ИИ дольше 25 с — считаем, что не ответил. */
const TIMEOUT_MS = 25_000;

export type ToolCall = {
	id: string;
	type: 'function';
	function: { name: string; arguments: string };
};

export type ChatMessage =
	| { role: 'system' | 'user'; content: string }
	| { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
	| { role: 'tool'; content: string; tool_call_id: string };

export type ToolSpec = {
	type: 'function';
	function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type ChatRequest = {
	messages: ChatMessage[];
	tools: ToolSpec[];
	tool_choice: 'auto' | 'required' | { type: 'function'; function: { name: string } };
	/** для изоляции кэша на стороне DeepSeek — хэш, не сам id */
	userId: string;
};

export type ChatReply = { content: string | null; toolCalls: ToolCall[] };

/** Ответ ИИ не получен: нет денег на счёте, неверный ключ, перегрузка, тайм-аут. */
export class AiError extends Error {
	constructor(
		readonly status: number,
		message: string
	) {
		super(message);
		this.name = 'AiError';
	}
}

export type Chat = (request: ChatRequest, signal: AbortSignal) => Promise<ChatReply>;

export function aiConfigured(): boolean {
	return Boolean(env.DEEPSEEK_API_KEY?.trim());
}

/** Ключ, адрес и модель DeepSeek — общие для Помощника и чеков; нет ключа — null. */
export const aiConfig = (): AiConfig | null => aiConfigFrom(env);

export const deepseekChat: Chat = async (request, signal) => {
	const config = aiConfig();
	if (!config) throw new AiError(0, 'DEEPSEEK_API_KEY не задан');

	let res: Response;
	try {
		res = await fetch(`${config.base}/chat/completions`, {
			method: 'POST',
			headers: { authorization: `Bearer ${config.key}`, 'content-type': 'application/json' },
			body: JSON.stringify({
				model: config.model,
				messages: request.messages,
				tools: request.tools,
				tool_choice: request.tool_choice,
				thinking: { type: 'disabled' },
				temperature: 0.3,
				max_tokens: 600,
				user_id: request.userId
			}),
			signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
		});
	} catch (err) {
		if (signal.aborted) throw err;
		throw new AiError(0, `DeepSeek не ответил: ${(err as Error).message}`);
	}

	if (!res.ok) {
		// 401 — неверный ключ, 402 — кончились деньги, 429 — слишком часто, 5xx — у них сбой
		const detail = (await res.text().catch(() => '')).slice(0, 300);
		throw new AiError(res.status, `DeepSeek ${res.status}: ${detail}`);
	}

	const body = (await res.json()) as {
		choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
	};
	const message = body.choices?.[0]?.message;
	if (!message) throw new AiError(res.status, 'DeepSeek: пустой ответ');
	return { content: message.content ?? null, toolCalls: message.tool_calls ?? [] };
};
