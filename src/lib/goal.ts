/**
 * Цель Наставника: сколько откладывать в месяц и в какой валюте.
 *
 * Цель действует с месяца, когда её поставили, и дальше — каждый месяц, пока
 * её не поменяли (сумму или валюту). Прошлые месяцы судим по той цели, что
 * была тогда: новая цель старые итоги не переписывает. В базе — история
 * (SavingsGoal): «с такого-то месяца — столько-то такой валюты»; своей цели
 * ещё не ставили — старая настройка User.goalUsd, в долларах.
 *
 * Откладывают в валюте страны, где ведётся учёт. Цель в другой валюте
 * переводим в неё по курсу: «100 CHF — это 4 980 ₴».
 *
 * Чистые функции — общие для CRM и бота. Суммы учёта — сотые доли, цель —
 * целые единицы своей валюты.
 */
import { currencySymbol } from './countries.ts';
import { formatMoney } from './money.ts';

/** Цель: value целых единиц валюты currency в месяц. */
export type GoalSetting = { value: number; currency: string };
/** Цель, которая действует с месяца month («2026-12») и дальше. */
export type GoalChange = GoalSetting & { month: string };
/** Все цели человека: base — пока своей не ставили, changes — свои, по месяцам. */
export type GoalPlan = { base: GoalSetting; changes: GoalChange[] };

export const DEFAULT_GOAL: GoalSetting = { value: 100, currency: 'USD' };
/** Больше миллиарда — опечатка, а не цель. */
export const GOAL_MAX = 1_000_000_000;

/** Цель, которая действовала в месяце month: последняя поставленная до него или в нём. */
export function goalAt(plan: GoalPlan, month: string): GoalSetting {
	let goal: GoalSetting = plan.base;
	let from = '';
	for (const c of plan.changes)
		if (c.month <= month && c.month >= from) {
			goal = c;
			from = c.month;
		}
	return goal.value > 0 ? { value: goal.value, currency: goal.currency } : DEFAULT_GOAL;
}

export const sameGoal = (a: GoalSetting, b: GoalSetting) =>
	a.value === b.value && a.currency === b.currency;

/** Сумма цели: «100 $», «5 000 ₴», «90 CHF». */
export const goalMoney = (g: GoalSetting) => formatMoney(g.value * 100, { code: g.currency });

/** «5 000», «5000» → 5000; не целое от 1 до миллиарда — null. */
export function parseGoalValue(text: string): number | null {
	const s = text.replace(/[\s\u00a0\u202f]/g, '');
	if (!/^\d{1,10}$/.test(s)) return null;
	const n = Number(s);
	return n >= 1 && n <= GOAL_MAX ? n : null;
}

// ── Перевод в валюту учёта ──────────────────────────────────────────────
// rate — сколько валюты учёта за 1 единицу валюты цели; та же валюта — 1.

/** Цель в сотых валюты учёта, до целой единицы: 100 $ по 45,39 ₴ → 4 539 ₴. */
export const goalAmount = (value: number, rate: number) => Math.round(value * rate) * 100;

/** Сотые валюты учёта → целые единицы валюты цели, вниз: 4 520 ₴ по 45,39 → 99 $. */
export const toGoal = (kop: number, rate: number) => Math.floor(kop / 100 / rate + 1e-9);

/** …вверх — для «не хватило»: 19 ₴ → 1 $. */
export const toGoalUp = (kop: number, rate: number) =>
	Math.max(1, Math.ceil(kop / 100 / rate - 1e-9));

/**
 * Сколько отложено — в валюте цели, для «отложено 25 $ из 100 $». Цель
 * выполнена — не меньше цели; нет — меньше её хотя бы на единицу: сумма цели
 * округлена до целой гривны, и без этого вышло бы «100 $ из 100 $, ещё 3 ₴».
 */
export function savedInGoal(
	saved: number,
	goal: { value: number; rate: number; amount: number }
): number {
	const v = toGoal(Math.max(0, saved), goal.rate);
	return saved >= goal.amount ? Math.max(v, goal.value) : Math.min(v, goal.value - 1);
}

/**
 * Курс для подписи: «41,52 ₴ за 1 $», «0,94 € за 1 $». Валюта цели намного
 * дешевле валюты учёта (гривна, когда учёт в евро) — наоборот: «42,7 ₴ за 1 €».
 */
export function rateText(rate: number, ledger: string, goal: string): string {
	const num = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: n >= 1 ? 2 : 3 });
	return rate >= 0.1
		? `${num(rate)} ${currencySymbol(ledger)} за 1 ${currencySymbol(goal)}`
		: `${num(1 / rate)} ${currencySymbol(goal)} за 1 ${currencySymbol(ledger)}`;
}

// ── Быстрый выбор ───────────────────────────────────────────────────────

/** Следующая круглая сумма: 1 → 2 → 5 → 10 → 20… */
function nextRound(n: number): number {
	const p = 10 ** Math.floor(Math.log10(n));
	const m = n / p;
	return (m < 2 ? 2 : m < 5 ? 5 : 10) * p;
}

/** Ближайшая круглая сумма — 1, 2 или 5 × 10ⁿ: 4 150 → 5 000, 46 → 50. */
export function roundGoal(n: number): number {
	if (!(n > 1)) return 1;
	const p = 10 ** Math.floor(Math.log10(n));
	const off = (s: number) => Math.abs(Math.log(s / n));
	return [1, 2, 5, 10].map((k) => k * p).reduce((best, s) => (off(s) < off(best) ? s : best));
}

/**
 * Кнопки быстрого выбора — как 50, 100 и 200 долларов в валюте цели, круглыми
 * суммами: доллар и евро — 50 / 100 / 200, гривна — 2 000 / 5 000 / 10 000.
 * perUsd — сколько валюты цели за $1.
 */
export function quickGoals(perUsd: number): number[] {
	const out: number[] = [];
	for (const usd of [50, 100, 200]) {
		let v = roundGoal(usd * (perUsd > 0 ? perUsd : 1));
		while (out.length && v <= out[out.length - 1]) v = nextRound(v);
		out.push(v);
	}
	return out;
}
