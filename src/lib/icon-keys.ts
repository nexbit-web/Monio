/**
 * Иконки категорий и счетов. В базе хранится ключ («groceries»), а рисует его
 * line-icon.svelte — линией, в одном стиле с иконками сайдбара. Записи со старыми
 * эмодзи тоже понимаем: iconKey() переводит их в ключ. В Telegram SVG не
 * показать — там ключ превращается обратно в эмодзи (iconEmoji).
 *
 * Модуль без Svelte-импортов: его читает и бот, который запускается в Node.
 */

type IconMeta = { label: string; emoji: string };

export const ICON_META = {
	groceries: { label: 'Продукты', emoji: '🍏' },
	cafe: { label: 'Кафе', emoji: '🍔' },
	coffee: { label: 'Кофе', emoji: '☕' },
	drinks: { label: 'Напитки', emoji: '🍺' },
	transport: { label: 'Транспорт', emoji: '🚌' },
	taxi: { label: 'Такси', emoji: '🚕' },
	car: { label: 'Авто', emoji: '🚗' },
	fuel: { label: 'Топливо', emoji: '⛽' },
	travel: { label: 'Путешествия', emoji: '🏝️' },
	home: { label: 'Жильё', emoji: '🏠' },
	utilities: { label: 'Коммуналка', emoji: '💡' },
	mobile: { label: 'Связь', emoji: '📱' },
	internet: { label: 'Интернет', emoji: '🌐' },
	subscriptions: { label: 'Подписки', emoji: '🔁' },
	health: { label: 'Здоровье', emoji: '💊' },
	sport: { label: 'Спорт', emoji: '💪' },
	beauty: { label: 'Красота', emoji: '💅' },
	clothes: { label: 'Одежда', emoji: '👕' },
	fun: { label: 'Развлечения', emoji: '🍿' },
	games: { label: 'Игры', emoji: '👾' },
	gifts: { label: 'Подарки', emoji: '🎁' },
	family: { label: 'Семья', emoji: '👨‍👩‍👧' },
	charity: { label: 'Благотворительность', emoji: '💛' },
	education: { label: 'Учёба', emoji: '📚' },
	kids: { label: 'Дети', emoji: '👶' },
	pets: { label: 'Питомцы', emoji: '🐶' },
	tech: { label: 'Техника', emoji: '💻' },
	household: { label: 'Дом и быт', emoji: '🧺' },
	smoking: { label: 'Сигареты', emoji: '🚬' },
	bank: { label: 'Банк', emoji: '🏦' },
	salary: { label: 'Зарплата', emoji: '💼' },
	freelance: { label: 'Фриланс', emoji: '🧑‍💻' },
	sidejob: { label: 'Подработка', emoji: '🧰' },
	party: { label: 'Праздник', emoji: '🎉' },
	cashback: { label: 'Кешбэк', emoji: '💸' },
	growth: { label: 'Рост', emoji: '📈' },
	refund: { label: 'Возврат', emoji: '↩️' },
	sale: { label: 'Продажа', emoji: '🏷' },
	other: { label: 'Другое', emoji: '📦' },
	card: { label: 'Карта', emoji: '💳' },
	cash: { label: 'Наличные', emoji: '💵' },
	savings: { label: 'Копилка', emoji: '🐷' },
	moneybag: { label: 'Сбережения', emoji: '💰' },
	coins: { label: 'Монеты', emoji: '🪙' },
	wallet: { label: 'Кошелёк', emoji: '👛' },
	euro: { label: 'Евро', emoji: '💶' },
	dollar: { label: 'Доллар', emoji: '💲' }
} as const satisfies Record<string, IconMeta>;

export type IconKey = keyof typeof ICON_META;

/**
 * Выбор иконки категории — в этом порядке. Без вредных привычек: «Напитки»
 * и «Сигареты» остались в ICON_META только ради старых категорий с ними.
 */
export const CATEGORY_ICONS: IconKey[] = [
	'groceries',
	'cafe',
	'coffee',
	'transport',
	'taxi',
	'car',
	'fuel',
	'travel',
	'home',
	'utilities',
	'mobile',
	'internet',
	'subscriptions',
	'health',
	'sport',
	'beauty',
	'clothes',
	'fun',
	'games',
	'gifts',
	'family',
	'charity',
	'education',
	'kids',
	'pets',
	'tech',
	'household',
	'bank',
	'salary',
	'freelance',
	'sidejob',
	'party',
	'cashback',
	'growth',
	'refund',
	'sale',
	'other'
];

/** Выбор иконки счёта. */
export const ACCOUNT_ICONS: IconKey[] = [
	'card',
	'cash',
	'bank',
	'savings',
	'moneybag',
	'coins',
	'growth',
	'wallet',
	'euro',
	'dollar'
];

export function isIconKey(value: unknown): value is IconKey {
	return typeof value === 'string' && Object.hasOwn(ICON_META, value);
}

/** Эмодзи без «вариант-селектора» U+FE0F: «🏋️» и «🏋» — одна иконка. */
const bare = (s: string) => s.replace(/️/g, '');

/**
 * Эмодзи, которые лежат в базе с тех времён, когда иконка была эмодзи. Таблица
 * заморожена: эмодзи для Telegram в ICON_META можно менять (например, на более
 * яркие), а старые записи всё равно узнаются. 💻 когда-то значил «Фриланс» —
 * поэтому он здесь, хотя теперь это эмодзи «Техники».
 */
const LEGACY_EMOJI: Record<string, IconKey> = {
	'🛒': 'groceries',
	'🍽': 'cafe',
	'☕': 'coffee',
	'🍺': 'drinks',
	'🚌': 'transport',
	'🚕': 'taxi',
	'🚗': 'car',
	'⛽': 'fuel',
	'✈': 'travel',
	'🏠': 'home',
	'💡': 'utilities',
	'📱': 'mobile',
	'🌐': 'internet',
	'🔁': 'subscriptions',
	'💊': 'health',
	'🏋': 'sport',
	'💇': 'beauty',
	'👕': 'clothes',
	'🎬': 'fun',
	'🎮': 'games',
	'🎁': 'gifts',
	'📚': 'education',
	'👶': 'kids',
	'🐾': 'pets',
	'🖥': 'tech',
	'🧺': 'household',
	'🚬': 'smoking',
	'🏦': 'bank',
	'💼': 'salary',
	'💻': 'freelance',
	'🛠': 'sidejob',
	'🎉': 'party',
	'💸': 'cashback',
	'📈': 'growth',
	'↩': 'refund',
	'🏷': 'sale',
	'📦': 'other',
	'💳': 'card',
	'💵': 'cash',
	'🐷': 'savings',
	'💰': 'moneybag',
	'🪙': 'coins',
	'👛': 'wallet',
	'💶': 'euro',
	'💲': 'dollar'
};

const BY_EMOJI = new Map<string, IconKey>([
	...(Object.entries(ICON_META) as [IconKey, IconMeta][]).map(
		([key, meta]) => [bare(meta.emoji), key] as const
	),
	// старые записи важнее: при совпадении (💻) побеждает прежнее значение
	...Object.entries(LEGACY_EMOJI).map(([emoji, key]) => [bare(emoji), key] as const)
]);

/** Ключ иконки для значения из базы: ключ как есть, старое эмодзи — по таблице. */
export function iconKey(value: string | null | undefined, fallback: IconKey = 'other'): IconKey {
	if (!value) return fallback;
	if (isIconKey(value)) return value;
	return BY_EMOJI.get(bare(value.trim())) ?? fallback;
}

/**
 * Эмодзи для Telegram: SVG там не показать. Старое эмодзи из базы тоже
 * переводим в нынешнее — бот везде показывает один набор ярких значков.
 * Незнакомое эмодзи (поставили руками) показываем как есть.
 */
export function iconEmoji(value: string | null | undefined): string {
	if (!value) return '❓';
	const key = isIconKey(value) ? value : BY_EMOJI.get(bare(value.trim()));
	return key ? ICON_META[key].emoji : value;
}
