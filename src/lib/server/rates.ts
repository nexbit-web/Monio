/**
 * Курсы валют.
 *
 * Цель наставника («100 $», «100 CHF» в месяц) — в валюте страны, где сейчас
 * ведётся учёт: usdRates(now, currency) — сколько этой валюты за $1 сейчас и
 * на конец каждого из прошлых месяцев (для итогов: «цель в октябре — по курсу
 * на 31-е»); цель не в долларах — через доллар (advisor.ts, goalRates).
 *  - гривна — официальный курс НБУ (bank.gov.ua), одним запросом за полгода;
 *  - доллар — 1;
 *  - остальные — открытый бесплатный источник со всеми валютами мира
 *    (fawazahmed0/exchange-api: без ключа, курс на каждый день, два зеркала).
 *
 * Сравнение стран в Аналитике — usdTable('latest'): сколько единиц каждой
 * валюты за $1 сегодня.
 *
 * Ответы держим в памяти: прошлые дни не меняются — навсегда, сегодняшний —
 * 3 часа. Источник не ответил — отдаём прошлый ответ; для гривны, если и его
 * нет, — примерный курс (date: null), и страница честно пишет «примерно».
 */
import { dayKeyOf, monthKeyOf, monthRange, shiftMonth } from '../date.ts';
import { HISTORY_MONTHS, type UsdRates } from '../advisor.ts';
import { CURRENCY_CODES } from '../countries.ts';

const NBU = 'https://bank.gov.ua/NBU_Exchange/exchange_site';
const TZ = 'Europe/Kyiv';
const TTL = 3 * 3_600_000;
/** Источник не отвечает — не ждём его на каждой странице, пробуем снова через 10 минут */
const RETRY = 10 * 60_000;
const TIMEOUT = 4_000;
/** Если НБУ недоступен, а прошлого ответа нет. Ноябрь 2026 — ≈ 45 ₴. */
export const FALLBACK_RATE = 45;

/** Курса этой валюты сейчас не получить ни из одного источника. */
export class RatesUnavailable extends Error {
	constructor(currency: string) {
		super(`курс ${currency} недоступен`);
	}
}

let nbuCache: { until: number; rates: UsdRates } | null = null;
const tableCache = new Map<string, { until: number; table: UsdTable | null }>();

/** Для тестов: забыть прошлые ответы. */
export function resetRatesCache() {
	nbuCache = null;
	tableCache.clear();
}

/** Сколько валюты currency за $1: сейчас и на конец прошлых месяцев. */
export async function usdRates(
	now = new Date(),
	currency = 'UAH',
	fetchFn: typeof fetch = fetch
): Promise<UsdRates> {
	if (currency === 'UAH') return nbuUsdRates(now, fetchFn);
	if (currency === 'USD') return { current: 1, date: dayKeyOf(now, TZ), monthEnd: {} };

	const month = monthKeyOf(now, TZ);
	const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftMonth(month, -(i + 1)));
	const [latest, ...ends] = await Promise.all([
		usdTable('latest', now, fetchFn),
		...months.map((m) => usdTable(monthEndKey(m), now, fetchFn))
	]);
	const current = latest?.rates[currency];
	if (!latest || !current) throw new RatesUnavailable(currency);

	const monthEnd: Record<string, number> = { [month]: current };
	months.forEach((m, i) => {
		const rate = ends[i]?.rates[currency];
		if (rate) monthEnd[m] = rate;
	});
	return { current, date: latest.date, monthEnd };
}

/** Последний день месяца по Киеву: «2026-10» → «2026-10-31». */
const monthEndKey = (month: string) =>
	dayKeyOf(new Date(monthRange(month, TZ).end.getTime() - 1), TZ);

// ── НБУ: гривна ─────────────────────────────────────────────────────────

async function nbuUsdRates(now: Date, fetchFn: typeof fetch): Promise<UsdRates> {
	if (nbuCache && now.getTime() < nbuCache.until) return nbuCache.rates;
	try {
		const rates = await fetchNbu(now, fetchFn);
		nbuCache = { until: now.getTime() + TTL, rates };
		return rates;
	} catch (err) {
		console.error('[rates] НБУ не ответил:', err);
		const rates = nbuCache?.rates ?? { current: FALLBACK_RATE, date: null, monthEnd: {} };
		nbuCache = { until: now.getTime() + RETRY, rates };
		return rates;
	}
}

const compact = (dayKey: string) => dayKey.replaceAll('-', '');

async function fetchNbu(now: Date, fetchFn: typeof fetch): Promise<UsdRates> {
	const start = monthRange(shiftMonth(monthKeyOf(now, TZ), -HISTORY_MONTHS), TZ).start;
	const url =
		`${NBU}?valcode=usd&sort=exchangedate&order=asc&json` +
		`&start=${compact(dayKeyOf(start, TZ))}&end=${compact(dayKeyOf(now, TZ))}`;
	const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT) });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return parseRates(await res.json());
}

/** Ответ НБУ: [{ exchangedate: "17.11.2026", rate: 45.3918 }, …] → курсы. */
export function parseRates(body: unknown): UsdRates {
	if (!Array.isArray(body)) throw new Error('ответ не список');
	const days: [string, number][] = [];
	for (const row of body) {
		const date = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(row?.exchangedate ?? ''));
		const rate = Number(row?.rate);
		// разумные границы — на случай мусора в ответе
		if (!date || !Number.isFinite(rate) || rate < 1 || rate > 1_000) continue;
		days.push([`${date[3]}-${date[2]}-${date[1]}`, rate]);
	}
	if (!days.length) throw new Error('в ответе нет курсов');
	days.sort((a, b) => (a[0] < b[0] ? -1 : 1));

	const monthEnd: Record<string, number> = {};
	for (const [day, rate] of days) monthEnd[day.slice(0, 7)] = rate; // последний день месяца побеждает
	const [date, current] = days[days.length - 1];
	return { current, date, monthEnd };
}

// ── Все валюты мира ─────────────────────────────────────────────────────

/** Сколько единиц каждой валюты за $1 на день date: { EUR: 0.92, UAH: 45.1, … }. */
export type UsdTable = { date: string; rates: Record<string, number> };

/** tag — «latest» или день «2026-10-31». Два зеркала одного источника. */
const tableUrls = (tag: string) => [
	`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/usd.json`,
	`https://${tag}.currency-api.pages.dev/v1/currencies/usd.json`
];

export async function usdTable(
	tag: string,
	now = new Date(),
	fetchFn: typeof fetch = fetch
): Promise<UsdTable | null> {
	const hit = tableCache.get(tag);
	if (hit && now.getTime() < hit.until) return hit.table;
	for (const url of tableUrls(tag)) {
		try {
			const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT) });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const table = parseUsdTable(await res.json());
			// прошлый день уже не изменится
			tableCache.set(tag, { until: tag === 'latest' ? now.getTime() + TTL : Infinity, table });
			return table;
		} catch (err) {
			console.error(`[rates] курсы ${tag} (${new URL(url).host}):`, err);
		}
	}
	const stale = hit?.table ?? null;
	tableCache.set(tag, { until: now.getTime() + RETRY, table: stale });
	return stale;
}

/** { date: "2026-12-29", usd: { eur: 0.92, uah: 45.1, … } } → таблица с кодами ISO. */
export function parseUsdTable(body: unknown): UsdTable {
	const b = body as { date?: unknown; usd?: Record<string, unknown> } | null;
	if (!b || typeof b.date !== 'string' || !b.usd || typeof b.usd !== 'object')
		throw new Error('ответ без курсов');
	const rates: Record<string, number> = {};
	for (const [code, value] of Object.entries(b.usd)) {
		const rate = Number(value);
		if (/^[a-z]{3}$/.test(code) && Number.isFinite(rate) && rate > 0)
			rates[code.toUpperCase()] = rate;
	}
	if (!rates.EUR) throw new Error('в ответе нет курсов');
	rates.USD = 1;
	return { date: b.date, rates };
}

/**
 * Перевести сумму из одной валюты в другую по сегодняшнему курсу — для
 * сравнения стран. null — курса нет.
 */
export function convertWith(
	table: UsdTable | null,
	amount: number,
	from: string,
	to: string
): number | null {
	if (from === to) return amount;
	const a = table?.rates[from];
	const b = table?.rates[to];
	return a && b ? Math.round((amount * b) / a) : null;
}

/**
 * Для выбора валюты цели: сколько валюты учёта ledger за единицу каждой
 * валюты — так же, как посчитает наставник: доллар к гривне — по НБУ,
 * остальные — по таблице, через доллар. Валют без курса в ответе нет.
 */
export async function goalRateTable(
	ledger: string,
	now = new Date(),
	fetchFn: typeof fetch = fetch
): Promise<Record<string, number>> {
	const [base, table, uah] = await Promise.all([
		ledger === 'USD' ? null : usdRates(now, ledger, fetchFn),
		usdTable('latest', now, fetchFn),
		ledger === 'UAH' ? null : usdRates(now, 'UAH', fetchFn)
	]);
	const ledgerPerUsd = base?.current ?? 1;
	const perUsd = (code: string) =>
		code === 'USD'
			? 1
			: code === ledger
				? ledgerPerUsd
				: code === 'UAH'
					? uah?.current
					: table?.rates[code];
	const out: Record<string, number> = {};
	for (const code of CURRENCY_CODES) {
		const rate = perUsd(code);
		if (rate) out[code] = ledgerPerUsd / rate;
	}
	out[ledger] = 1;
	return out;
}
