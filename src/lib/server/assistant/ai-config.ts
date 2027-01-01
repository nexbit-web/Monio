/**
 * Настройки DeepSeek из переменных окружения — без $env, чтобы ими
 * пользовались и сайт (deepseek.ts), и бот на своём компьютере (scripts/bot.ts).
 */
import { createHash } from 'node:crypto';

export const DEFAULT_MODEL = 'deepseek-flash';
export const DEFAULT_BASE_URL = 'https://api.deepseek.com';

export type AiConfig = { key: string; base: string; model: string };

/** Ключ, адрес и модель; нет ключа — null. */
export function aiConfigFrom(env: Record<string, string | undefined>): AiConfig | null {
	const key = env.DEEPSEEK_API_KEY?.trim();
	if (!key) return null;
	return {
		key,
		base: (env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ''),
		model: env.DEEPSEEK_MODEL?.trim() || DEFAULT_MODEL
	};
}

/** Хэш id пользователя для DeepSeek: различать людей можно, узнать — нет. */
export function anonymousId(userId: string): string {
	return createHash('sha256').update(`fintrack:${userId}`).digest('hex').slice(0, 32);
}
