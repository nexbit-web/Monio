/**
 * Ключевые слова категорий — общие для сайта, сервера и бота. Бот сравнивает
 * слова в нормальной форме, поэтому так же их и храним: «Таксі» → «такси».
 * Окно категории чистит слово тем же кодом, что и сервер, — метка в окне
 * выглядит ровно так, как ляжет в базу.
 */

/** Нижний регистр, ё→е и украинские буквы → русские, чтобы «таксі» совпало с «такси». */
export function normalize(s: string): string {
	return s
		.toLowerCase()
		.replace(/ё/g, 'е')
		.replace(/[ії]/g, 'и')
		.replace(/є/g, 'е')
		.replace(/ґ/g, 'г')
		.replace(/[’'`ʼ]/g, '');
}

export const KEYWORD_MIN = 2;
export const KEYWORD_MAX = 30;
/** Больше слов у одной категории не храним. */
export const KEYWORDS_LIMIT = 100;

/** Одно слово в том виде, в каком его хранит база; null — короче 2 или длиннее 30 знаков. */
export function cleanKeyword(raw: string): string | null {
	const word = normalize(raw).trim().replace(/\s+/g, ' ');
	return word.length >= KEYWORD_MIN && word.length <= KEYWORD_MAX ? word : null;
}

/** «АТБ, сильпо\nновус» → ['атб', 'сильпо', 'новус'] — без повторов и пустых. */
export function parseKeywords(raw: string | undefined): string[] {
	if (!raw) return [];
	const words = raw
		.split(/[,;\n]+/)
		.map(cleanKeyword)
		.filter((word): word is string => word !== null);
	return [...new Set(words)].slice(0, KEYWORDS_LIMIT);
}
