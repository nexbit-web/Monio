/**
 * Страница «Счета»: доли счетов в полосе, крупная сумма с приглушёнными
 * копейками, быстрые суммы перевода. Чистые функции — проверяются тестами.
 */

/**
 * Доля каждого счёта среди счетов с деньгами (0…1). Счета с нулём и в минусе
 * в полосе не участвуют — у них доли нет.
 */
export function shares<T extends { id: string; balance: number }>(
	accounts: T[]
): Map<string, number> {
	const positive = accounts.filter((a) => a.balance > 0);
	const sum = positive.reduce((s, a) => s + a.balance, 0);
	return new Map(positive.map((a) => [a.id, a.balance / sum]));
}

/** 0.79 → «79 %»; совсем малая доля — «<1 %», а не обманчивый «0 %». */
export function percentLabel(share: number): string {
	const pct = Math.round(share * 100);
	return pct < 1 ? '<1 %' : `${pct} %`;
}

/**
 * Сумма для крупной цифры: целая часть отдельно от копеек и значка, чтобы
 * приглушить хвост. «470,18 €» → «470» + «,18 €»; «−20 €» → «−20» + « €».
 * Значок впереди («$4.99») — не делим, вся строка яркая.
 */
export function splitAmount(text: string): [string, string] {
	const m = /^([−-]?\d[\d\s\u00a0\u202f]*\d|[−-]?\d)(.*)$/.exec(text);
	return m ? [m[1], m[2]] : [text, ''];
}

/**
 * Быстрые суммы перевода от остатка счёта «откуда», круглые: при 370 € —
 * 10 € и 50 €, при 15 000 ₴ — 1 000 ₴ и 5 000 ₴. Обе всегда не больше
 * остатка. Меньше 10 единиц валюты — пусто: хватит кнопки «Всё».
 * Суммы — в сотых долях, как везде.
 */
export function quickAmounts(balance: number): number[] {
	const units = balance / 100;
	if (!(units >= 10)) return [];
	const step = 10 ** (Math.floor(Math.log10(units)) - 1);
	return [step, step * 5].map((u) => Math.round(u * 100));
}

/**
 * Кнопки под суммой в окне перевода: две круглые от остатка «откуда» и «Всё».
 * При остатке меньше 10 единиц — 10 и 50: они будут неактивны, но окно не
 * прыгает от того, что кнопки пропали.
 */
export function transferQuick(balance: number): [number, number] {
	const [a, b] = quickAmounts(balance);
	return a && b ? [a, b] : [1000, 5000];
}

/**
 * Что можно набрать в поле суммы перевода: цифры и одна запятая (точку
 * превращаем в запятую), до запятой не больше девяти цифр, после — двух.
 * Пробелы и буквы выкидываем: «1 250.5» → «1250,5». null — такой ввод не
 * принимаем (третья цифра после запятой, вторая запятая), поле остаётся как было.
 */
export function cleanAmountInput(text: string): string | null {
	const v = text.replace(/[^\d.,]/g, '').replace('.', ',');
	return /^(\d{1,9}(,\d{0,2})?)?$/.test(v) ? v : null;
}

/** Сумма из поля перевода в сотых: «67» → 6700, «67,5» → 6750; пусто или не сумма — 0. */
export function amountCents(text: string): number {
	const m = /^(\d{1,9})(?:,(\d{0,2}))?$/.exec(text);
	return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : 0;
}

type SideAccount = { id: string; balance: number; isDefault: boolean };

/**
 * Счета при открытии перевода. «Откуда» — основной, если на нём есть деньги,
 * иначе счёт с самым большим остатком. «Куда» — первый другой, а если нажали
 * «Отложить сумму» у счёта — он. Счёт один — «куда» пусто.
 */
export function transferSides(
	accounts: SideAccount[],
	preset: { from?: string; to?: string } = {}
): { from: string; to: string } {
	const has = (id?: string): id is string => !!id && accounts.some((a) => a.id === id);
	const to = has(preset.to) ? preset.to : undefined;
	const rest = accounts.filter((a) => a.id !== to);
	const main = rest.find((a) => a.isDefault);
	const richest = rest.reduce<SideAccount | undefined>(
		(best, a) => (!best || a.balance > best.balance ? a : best),
		undefined
	);
	const from =
		has(preset.from) && preset.from !== to
			? preset.from
			: main && (main.balance > 0 || !richest || richest.balance <= 0)
				? main.id
				: (richest?.id ?? '');
	return { from, to: to ?? accounts.find((a) => a.id !== from)?.id ?? '' };
}

/** Текст главной кнопки окна перевода: что будет или почему перевести нельзя. */
export function transferLabel(
	s: { alone: boolean; busy: boolean; failed: boolean; cents: number; balance: number },
	money: (kop: number) => string
): string {
	if (s.alone) return 'Добавить счёт';
	if (s.busy) return 'Переводим…';
	if (s.failed) return 'Повторить';
	if (s.cents > s.balance) return `Не хватает ${money(s.cents - Math.max(0, s.balance))}`;
	if (s.cents) return `Перевести ${money(s.cents)}`;
	return s.balance <= 0 ? 'На счёте нет денег' : 'Введи сумму';
}

/** 1 операция, 3 операции, 124 операции, 11 операций. */
export function plural(n: number, [one, few, many]: readonly [string, string, string]): string {
	const d = n % 10;
	const dd = n % 100;
	const word = d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
	return `${n.toLocaleString('ru-RU')} ${word}`;
}

// ── Счета: типы, название, удаление ─────────────────────────────────────

export type AccountKind = 'CARD' | 'CASH' | 'SAVINGS';

/** Типы в окне «Новый счёт». От типа зависит только иконка. */
export const ACCOUNT_TYPES: readonly { value: AccountKind; label: string; icon: string }[] = [
	{ value: 'CARD', label: 'Карта', icon: 'card' },
	{ value: 'CASH', label: 'Наличные', icon: 'cash' },
	{ value: 'SAVINGS', label: 'Накопления', icon: 'savings' }
];

/** Иконка счёта по типу; у старого типа «Другое» — своя, какая была. */
export const iconOfType = (type: string, own: string): string =>
	ACCOUNT_TYPES.find((t) => t.value === type)?.icon ?? own;

const OPS = ['операция', 'операции', 'операций'] as const;

/** «7 операций», а если ни одной — «Нет операций». */
export const opsLabel = (n: number): string => (n ? plural(n, OPS) : 'Нет операций');

/**
 * Название уже занято — другим счётом, в том числе в архиве, в любом
 * регистре: «карта» = «Карта». Свой счёт при изменении не считается.
 */
export function nameTaken(
	name: string,
	accounts: readonly { id: string; name: string }[],
	selfId = ''
): boolean {
	const key = name.trim().toLocaleLowerCase('ru');
	return !!key && accounts.some((a) => a.id !== selfId && a.name.toLocaleLowerCase('ru') === key);
}

/**
 * Начальный остаток из поля: цифры и запятая, не больше двух знаков после
 * неё; пусто — 0. null — такое не принимаем. Пробелы и точку прощаем.
 */
export function openingCents(raw: string): number | null {
	const v = raw.replace(/\s/g, '').replace('.', ',');
	return /^(\d{1,9}(,\d{0,2})?)?$/.test(v) ? amountCents(v) : null;
}

/** «1 операция уйдёт» — глагол в числе по последней цифре. */
const one = (n: number) => n % 10 === 1 && n % 100 !== 11;

/**
 * Тексты окна «Удалить счёт»: что уйдёт вместе со счётом (own — его
 * операции), что останется (kept — переводы с другими счетами), как
 * изменится общая сумма. У архивного счёта денег в общей сумме и так нет.
 */
export function deleteDialog(
	a: { name: string; archived: boolean; balance: number },
	{ own, kept }: { own: number; kept: number },
	money: (kop: number) => string
) {
	const lead = own ? `Вместе с ним ${one(own) ? 'удалится' : 'удалятся'} ${plural(own, OPS)}` : '';
	const units = Math.abs(a.balance);
	const sum =
		a.archived || !a.balance
			? ''
			: a.balance > 0
				? `${money(a.balance)} ${units % 100 === 0 && one(units / 100) ? 'уйдёт' : 'уйдут'} из общей суммы`
				: `общая сумма вырастет на ${money(units)}`;
	let text =
		lead && sum
			? `${lead}, а ${sum}.`
			: lead
				? `${lead}.`
				: sum
					? `${sum[0].toUpperCase()}${sum.slice(1)}.`
					: '';
	if (kept)
		text += `${text ? ' ' : ''}${kept === 1 ? 'Перевод с другим счётом останется у него' : 'Переводы с другими счетами останутся у них'}.`;
	return {
		title: `Удалить счёт «${a.name}»?`,
		text,
		hint: a.archived
			? 'В архиве счёт никому не мешает, а операции сохраняются.'
			: 'Если счёт просто больше не нужен, убери его в архив: операции останутся.',
		safe: a.archived ? 'Оставить в архиве' : 'Убрать в архив',
		danger: own ? 'Удалить вместе с операциями' : 'Удалить счёт'
	};
}
