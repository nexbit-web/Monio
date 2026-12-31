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

/** 1 операция, 3 операции, 124 операции, 11 операций. */
export function plural(n: number, [one, few, many]: readonly [string, string, string]): string {
	const d = n % 10;
	const dd = n % 100;
	const word = d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
	return `${n.toLocaleString('ru-RU')} ${word}`;
}
