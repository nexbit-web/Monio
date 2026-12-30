/**
 * Токен команд iPhone для /api/transactions. 256 бит случайности, поэтому
 * в базе хватает SHA-256 (медленный хеш, как у паролей, нужен только против
 * подбора угадываемых строк). Сам токен показываем один раз — при выпуске.
 * «ft_» впереди — чтобы токен было видно в настройках команды и в утечках.
 */
import { createHash, randomBytes } from 'node:crypto';

const PREFIX = 'ft_';
const TOKEN = /^ft_[A-Za-z0-9_-]{43}$/;

export const newToken = () => PREFIX + randomBytes(32).toString('base64url');

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Токен из заголовка «Authorization: Bearer ft_…»; null — заголовка нет или он не такой. */
export function bearerToken(header: string | null): string | null {
	const m = /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? '');
	return m && TOKEN.test(m[1]) ? m[1] : null;
}
