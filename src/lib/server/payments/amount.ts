/**
 * Сумма оплаты так, как её присылает iPhone: строкой в формате языка телефона
 * («₴75.00», «75,00 ₴», «UAH 1 250,50», «-12,50 €», «$4.99») или числом.
 * Разбираем здесь, чтобы команде на телефоне не нужно было ничего считать.
 *
 * Деньги, как везде в FinTrack, — в сотых долях валюты (см. money.ts).
 */
import { MAX_AMOUNT } from '../../money.ts';
import { countriesWithCurrency, currencyOf, type Ledger } from '../../countries.ts';

export type PayAmount = { amount: number; currency: string };

/**
 * Значки валют → возможные коды. Где значок общий («$», «kr», «¥»), берём
 * валюту страны, в которой человек сейчас, если она подходит, иначе первую.
 * Длинные значки раньше коротких: «C$» — не «$».
 */
const SIGNS: [string, string[]][] = [
	['US$', ['USD']],
	['NZ$', ['NZD']],
	['HK$', ['HKD']],
	['MX$', ['MXN']],
	['C$', ['CAD']],
	['A$', ['AUD']],
	['R$', ['BRL']],
	['S$', ['SGD']],
	['$', ['USD', 'CAD', 'AUD', 'NZD', 'MXN', 'SGD', 'HKD']],
	['₴', ['UAH']],
	['грн', ['UAH']],
	['zł', ['PLN']],
	['€', ['EUR']],
	['£', ['GBP']],
	['kč', ['CZK']],
	['ft', ['HUF']],
	['lei', ['RON']],
	['₺', ['TRY']],
	['₾', ['GEL']],
	['₸', ['KZT']],
	['₪', ['ILS']],
	['₹', ['INR']],
	['₼', ['AZN']],
	['¥', ['JPY', 'CNY']],
	['kr', ['SEK', 'NOK', 'DKK', 'ISK']]
];

const isCurrency = (code: string) => countriesWithCurrency(code).length > 0;

/** Валюта из строки: код ISO («UAH», «eur») или значок; нет ни того ни другого — current. */
export function payCurrency(text: string, current: string): string {
	for (const m of text.toUpperCase().matchAll(/(?<![A-Z])[A-Z]{3}(?![A-Z])/g))
		if (isCurrency(m[0])) return m[0];
	const lower = text.toLowerCase();
	for (const [mark, codes] of SIGNS) {
		const sign = mark.toLowerCase();
		if (!lower.includes(sign)) continue;
		// «ft», «kr», «lei» — только отдельным словом, не внутри другого
		if (/^[a-zč]+$/.test(sign) && !new RegExp(`(^|[^a-zč])${sign}([^a-zč]|$)`).test(lower))
			continue;
		return codes.includes(current) ? current : codes[0];
	}
	return current;
}

/**
 * Число из строки: «1 250,50» и «1,250.50» → 1250.5, «1.250» → 1250.
 * Последняя точка или запятая с одной-двумя цифрами после — дробная часть,
 * остальные — разделители тысяч.
 */
export function payNumber(text: string): number | null {
	const m = /\d[\d\s'’.,]*/.exec(text);
	if (!m) return null;
	const raw = m[0].replace(/[\s'’]/g, '').replace(/[.,]+$/, '');
	const last = Math.max(raw.lastIndexOf('.'), raw.lastIndexOf(','));
	const value =
		last >= 0 && raw.length - last - 1 <= 2
			? Number(`${raw.slice(0, last).replace(/[.,]/g, '')}.${raw.slice(last + 1)}`)
			: Number(raw.replace(/[.,]/g, ''));
	return Number.isFinite(value) ? value : null;
}

/**
 * Сумма и валюта оплаты; current — валюта страны, где человек сейчас (её
 * берём, когда валюты в строке нет). null — суммы нет или она вне пределов.
 * Знак не важен: «-75,00 ₴» — та же оплата на 75 ₴.
 */
export function parsePayAmount(input: string | number, current: string): PayAmount | null {
	const value = typeof input === 'number' ? Math.abs(input) : payNumber(input);
	if (value === null || !Number.isFinite(value)) return null;
	const amount = Math.round(value * 100);
	if (amount <= 0 || amount >= MAX_AMOUNT) return null;
	const currency = typeof input === 'number' ? current : payCurrency(input, current);
	return { amount, currency };
}

/**
 * Где записать оплату. Валюта страны, где человек сейчас, — там же.
 * Другая валюта (заплатил в поездке, а страну в FinTrack не сменил) — в
 * страну с этой валютой, чтобы злотые не попали в гривны: туда, где он уже
 * записывал в ней (used), иначе первую подходящую (евро → Германия).
 */
export function paymentLedger(currency: string, current: Ledger, used: string | null): Ledger {
	if (currency === current.currency) return current;
	if (used && currencyOf(used) === currency) return { country: used, currency };
	const [country] = countriesWithCurrency(currency);
	return country ? { country, currency } : current;
}
