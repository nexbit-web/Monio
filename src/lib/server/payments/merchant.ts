/**
 * Магазин из оплаты Apple Pay — каким его присылает банк: «ATB-MARKET»,
 * «TOV "SILPO-FOOD"», «UBER *TRIP», «MCDONALDS 1234 KYIV UA».
 *
 *   merchantNote  — аккуратное описание записи: «ATB-Market», «Silpo-Food», «Uber Trip»;
 *   matchMerchant — категория. По силе:
 *     3     — своя подсказка категории, латиницей или кириллицей: «ATB» совпадает
 *             с подсказкой «атб», а выученное ботом «atb» — с «ATB» напрямую;
 *     2.97  — сеть из словаря merchants.json: SILPO → Продукты, OKKO → Авто;
 *     2.9   — товар из словаря товаров, тоже по транслиту: «APTEKA» → «аптека»;
 *     2 и 1 — начало подсказки или её сокращение.
 *   Слова «кому» из словаря товаров здесь не в счёт: «Mama Manana» — ресторан,
 *   а не расход на маму.
 */
import {
	goodsOf,
	groupsOf,
	keywordMatch,
	normalize,
	tokens,
	type Matchable
} from '../finance/categorize.ts';
import data from './merchants.json' with { type: 'json' };

/** Сеть из словаря сильнее товара, но слабее своей подсказки категории. */
const BRAND = 2.97;

/** Сколько букв может идти после начала названия: «mcdonald» + «s». */
const MAX_TAIL = 3;

const EXACT = new Map<string, string>();
const STEMS = new Map<string, string>();
for (const [group, words] of Object.entries(data)) {
	if (group.startsWith('_')) continue;
	for (const raw of words) {
		const exact = raw.startsWith('=');
		(exact ? EXACT : STEMS).set(normalize(exact ? raw.slice(1) : raw), group);
	}
}

/** Группа сети для слова: «atb» → groceries, «mcdonalds» → cafe. */
export function brandOf(token: string): string | null {
	const hit = EXACT.get(token);
	if (hit) return hit;
	for (let len = token.length; len >= Math.max(3, token.length - MAX_TAIL); len--) {
		const stem = STEMS.get(token.slice(0, len));
		if (stem) return stem;
	}
	return null;
}

// ── Описание ────────────────────────────────────────────────────────────

/** Форма компании впереди: «TOV», «ФОП», «LLC» — в описании не нужна. */
const LEGAL = new Set(
	'tov тов fop фоп llc ltd pp пп ooo ооо тзов tzov pat пат prat прат pjsc jsc ao ао'.split(' ')
);

/** Хвосты, которые банк дописывает к названию: страна, город, номер точки. */
const TAIL = new Set(
	'ua ukr ukraine ukraina kyiv kiev lviv odesa odessa kharkiv dnipro zaporizhzhia vinnytsia poltava ivano-frankivsk ternopil lutsk rivne uzhhorod chernivtsi khmelnytskyi zhytomyr cherkasy sumy chernihiv mykolaiv kherson kropyvnytskyi bila irpin bucha brovary'.split(
		' '
	)
);

/** «MARKET» → «Market»; короткие («ATB», «KFC») и уже со строчными оставляем. */
function soften(word: string): string {
	return word
		.split('-')
		.map((part) =>
			part.length >= 4 && /^[\p{Lu}\d'’&.]+$/u.test(part) && /\p{Lu}{2}/u.test(part)
				? part[0] + part.slice(1).toLowerCase()
				: part
		)
		.join('-');
}

/**
 * Название магазина для описания: без кавычек, звёздочек, формы компании и
 * хвостов вроде «1234 KYIV UA»; слова капсом — с заглавной: «ATB-Market».
 */
export function merchantNote(raw: string): string {
	const words = raw
		.normalize('NFC')
		.replace(/["«»“”„]/g, '')
		.replace(/[*_|\\/]+/g, ' ')
		.split(/\s+/)
		.filter(Boolean);
	while (words.length > 1 && LEGAL.has(words[0].toLowerCase().replace(/\.$/, ''))) words.shift();
	while (
		words.length > 1 &&
		(TAIL.has(words[words.length - 1].toLowerCase()) || /^[#№]?\d+$/.test(words[words.length - 1]))
	)
		words.pop();
	return words.map(soften).join(' ').slice(0, 100).trim();
}

// ── Транслит ────────────────────────────────────────────────────────────

/**
 * Латиница → кирилица, чтобы «KHLIB», «APTEKA», «ATB» совпали с подсказками
 * «хліб», «аптек», «атб». Пишем сразу так, как сравнивает normalize():
 * «і» и «и» — одно и то же. Сначала сочетания, потом буквы.
 */
const LATIN: [string, string][] = [
	['shch', 'щ'],
	['sch', 'щ'],
	['zgh', 'зг'],
	['kh', 'х'],
	['zh', 'ж'],
	['ts', 'ц'],
	['ch', 'ч'],
	['sh', 'ш'],
	['ya', 'я'],
	['ia', 'я'],
	['yu', 'ю'],
	['iu', 'ю'],
	['ye', 'е'],
	['ie', 'е'],
	['yi', 'и'],
	['yo', 'е'],
	['ck', 'к'],
	['ph', 'ф'],
	['x', 'кс'],
	['a', 'а'],
	['b', 'б'],
	['c', 'к'],
	['d', 'д'],
	['e', 'е'],
	['f', 'ф'],
	['g', 'г'],
	['h', 'г'],
	['i', 'и'],
	['j', 'й'],
	['k', 'к'],
	['l', 'л'],
	['m', 'м'],
	['n', 'н'],
	['o', 'о'],
	['p', 'п'],
	['q', 'к'],
	['r', 'р'],
	['s', 'с'],
	['t', 'т'],
	['u', 'у'],
	['v', 'в'],
	['w', 'в'],
	['y', 'и'],
	['z', 'з']
];

const LATIN_RE = new RegExp(LATIN.map(([l]) => l).join('|'), 'g');
const LATIN_MAP = new Map(LATIN);

/** «atb-market» → «атб-маркет»; слова не латиницей не трогаем. */
export function translit(text: string): string {
	return text
		.toLowerCase()
		.replace(/[a-z]+/g, (word) => word.replace(LATIN_RE, (part) => LATIN_MAP.get(part) ?? part));
}

// ── Категория ───────────────────────────────────────────────────────────

/** Товар из словаря (без слов «кому») — сила для категории c. */
function goodsMatch(toks: string[], groups: Set<string>): number {
	let best = 0;
	for (const tok of toks) {
		const hit = goodsOf(tok);
		if (hit && !hit.priority && groups.has(hit.group)) best = Math.max(best, hit.weight);
	}
	return best;
}

/**
 * Категория для магазина. При равенстве побеждает та, что раньше в списке
 * (порядок из CRM). Не узнали — null: бот спросит категорию в карточке.
 */
export function matchMerchant<T extends Matchable>(merchant: string, categories: T[]): T | null {
	const latin = tokens(merchant);
	const toks = [...new Set([...latin, ...tokens(translit(merchant))])];
	if (!toks.length) return null;
	const brands = new Set(latin.map(brandOf).filter((g): g is string => g !== null));

	let category: T | null = null;
	let top = 0;
	for (const c of categories) {
		const groups = groupsOf(c);
		const brand = [...brands].some((g) => groups.has(g)) ? BRAND : 0;
		const s = Math.max(keywordMatch(toks, c), brand, goodsMatch(toks, groups));
		if (s > top) {
			category = c;
			top = s;
		}
	}
	return category;
}
