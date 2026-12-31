/**
 * Тексты страницы «Наставник» по макету: одна главная
 * фраза, таблица «Как это посчитано», совет, итоги месяцев. Числа — из
 * advisor.ts (его же считает бот), здесь только слова.
 */
import type { Advice, GoalMonth, Reason } from './advisor.ts';
import { goalMoney, rateText, sameGoal, toGoal, type GoalSetting } from './goal.ts';
import { plural } from './accounts-view.ts';
import { monthGen, monthName, monthPrep, shiftMonth } from './date.ts';

type Money = (kop: number) => string;

/** Цель внутри фразы: «100 $», значок валюты не отрывается от числа. */
export const goalIn = (g: GoalSetting) => goalMoney(g).replace(/ (\S+)$/, '\u00a0$1');

/** «−21,35 €»; ноль — без минуса. */
const minus = (money: Money, kop: number) => (kop > 0 ? `−${money(kop)}` : money(kop));

/** Дней до конца месяца вместе с сегодняшним. */
export const daysLeft = (a: Advice) => Math.max(1, a.month.days - a.month.day + 1);

/**
 * Сколько ещё можно потратить в этом месяце, чтобы цель была отложена:
 * ожидаемый доход − потрачено − цель (или отложенное, если его больше).
 * Меньше нуля — столько не хватает.
 */
export function spendLeft(a: Advice): number {
	const m = a.month;
	return m.expectedIncome - m.expense - Math.max(m.saved, a.goal.amount);
}

/** …то же в день, вниз до целого. */
export function spendPerDay(a: Advice): number {
	const left = spendLeft(a);
	return left > 0 ? Math.floor(left / daysLeft(a) / 100) * 100 : 0;
}

/**
 * Сколько предложить отложить на кнопке: остаток до цели, но не больше
 * свободных денег. Цель выполнена — 0: кнопка «Отложить ещё».
 */
export function suggestion(a: Advice): number {
	const m = a.month;
	if (m.status === 'done') return 0;
	return m.free > 0 ? Math.min(m.remaining, m.free) : m.remaining;
}

/** «нз 94», «нз 178,65» — команда бота, без пробелов в числе. */
export function nzCommand(kop: number): string {
	const n = (kop / 100).toLocaleString('ru-RU', { useGrouping: false, maximumFractionDigits: 2 });
	return `нз ${n}`;
}

/** Главная фраза под прогрессом: что делать сейчас. */
export function headline(a: Advice, money: Money): string {
	const m = a.month;
	const left = spendLeft(a);
	const perDay = spendPerDay(a);
	const today = daysLeft(a) === 1;
	switch (m.status) {
		case 'done': {
			const more =
				left > 0
					? ` ${today ? 'Сегодня' : 'До конца месяца'} можно потратить ещё ${money(left)}.`
					: '';
			return `Цель на ${monthName(m.key).toLowerCase()} выполнена.${more}`;
		}
		case 'no-income':
			return `Доходов в ${monthPrep(m.key)} пока нет. Запиши их, и Наставник посчитает, сколько можно тратить.`;
		case 'short':
			return (
				`На всю цель пока не хватает ${money(-left)}.` +
				(m.free > 0
					? ` Можно отложить ${money(Math.min(m.free, m.remaining))}.`
					: ' Сейчас отложить не из чего.')
			);
		case 'pace':
			if (perDay <= 0)
				return 'Траты идут быстрее, чем нужно. До конца месяца лучше обойтись без лишних покупок.';
			return m.free >= m.remaining
				? `Траты идут быстрее, чем нужно. Отложи ${money(m.remaining)} сейчас, а дальше трать не больше ${money(perDay)} в день.`
				: `Траты идут быстрее, чем нужно. Чтобы хватило на цель, трать не больше ${money(perDay)} в день.`;
		case 'ok':
			return m.free >= m.remaining
				? `Денег на цель хватает. Отложи ${money(m.remaining)}, и ${today ? 'на сегодня' : 'до конца месяца'} останется ${money(left)}.`
				: `Если доход придёт как обычно, на цель хватит. ${today ? 'Сегодня' : 'До конца месяца'} можно потратить ещё ${money(left)}.`;
	}
}

/**
 * Строка под главной фразой: цель, курс, что считается, команда бота. Цель в
 * валюте учёта — без курса; в другой — сколько это по курсу и на какой день.
 */
export function goalLine(a: Advice, money: Money): string {
	const g = a.goal;
	const target = goalIn(g);
	let s: string;
	if (g.currency === a.currency) s = `Цель: ${target} в месяц.`;
	else {
		const rate = rateText(g.rate, a.currency, g.currency);
		const by = a.currency === 'UAH' && g.currency === 'USD' ? 'по курсу НБУ' : 'по курсу';
		s = g.rateDate
			? `Цель: ${target} в месяц, это ${money(g.amount)} ${by} ${rate} на ${Number(
					g.rateDate.slice(8)
				)} ${monthGen(g.rateDate.slice(0, 7))}.`
			: `Цель: ${target} в месяц, это примерно ${money(g.amount)}: курс сейчас недоступен, взят ${rate}.`;
	}
	const nz = nzCommand(a.month.status === 'done' ? g.amount : suggestion(a));
	return `${s} Считаются только переводы на счёт «Накопления». В Telegram то же самое делает команда «${nz}».`;
}

export type Row = {
	label: string;
	value: string;
	strong?: boolean;
	muted?: boolean;
	/** «Не хватает» — тёплым цветом */
	warn?: boolean;
};

/** «Как это посчитано»: заработано − потрачено − цель = можно потратить. */
export function breakdown(a: Advice, money: Money): Row[] {
	const m = a.month;
	const left = spendLeft(a);
	const days = daysLeft(a);
	const rows: Row[] = [{ label: `Заработано в ${monthPrep(m.key)}`, value: money(m.income) }];
	if (m.expectedIncome > m.income)
		rows.push({
			label: 'Ещё придёт, если как обычно',
			value: money(m.expectedIncome - m.income)
		});
	rows.push({ label: 'Потрачено', value: minus(money, m.expense) });
	rows.push({
		label: m.saved >= a.goal.amount ? 'Отложено' : 'На цель',
		value: minus(money, Math.max(m.saved, a.goal.amount))
	});
	if (left >= 0) rows.push({ label: 'Можно потратить', value: money(left), strong: true });
	else rows.push({ label: 'Не хватает', value: money(-left), strong: true, warn: true });
	if (left > 0) {
		const word = days % 10 === 1 && days % 100 !== 11 ? 'Остался' : 'Осталось';
		rows.push({
			label: `${word} ${plural(days, ['день', 'дня', 'дней'])}`,
			value: `≈ ${money(spendPerDay(a))} в день`,
			muted: true
		});
	}
	return rows;
}

export type Tip = {
	title: string;
	text: string;
	/** «Оценка по 9 дням учёта», «Оценка за 3 месяца»; пусто — оценивать рано */
	basis: string;
	/** предложить цель поменьше — столько единиц валюты цели: «Поставить 136 $» */
	setGoal: number | null;
};

/** Цель поменьше — круглее: 3 712 ₴ → 3 700 ₴; до тысячи — как есть (136 $). */
const roundDown = (n: number) => {
	const step = n >= 100_000 ? 1_000 : n >= 1_000 ? 100 : 1;
	return Math.floor(n / step) * step;
};

/** Карточка «Совет»: хватает ли на цель в средний месяц. */
export function tip(a: Advice, money: Money): Tip {
	const g = a.goal;
	const target = goalIn(g);
	const basis =
		a.mode === 'history'
			? a.months === 1
				? 'Оценка за последний месяц'
				: `Оценка за ${plural(a.months, ['месяц', 'месяца', 'месяцев'])}`
			: a.mode === 'estimate'
				? `Оценка по ${a.days} ${a.days % 10 === 1 && a.days % 100 !== 11 ? 'дню' : 'дням'} учёта`
				: '';
	const avg = `В среднем за месяц приходит ${money(a.income)} и уходит ${money(a.expense)}.`;
	const limit =
		a.plan.maxSpend > 0
			? `Чтобы откладывать ${target}, трать не больше ${money(a.plan.maxSpend)} в месяц.`
			: 'Доход пока меньше самой цели.';
	switch (a.plan.kind) {
		case 'enough':
			return {
				title: `Откладывай ${money(g.amount)} сразу в день зарплаты, а живи на остальное`,
				text: `${avg} Остаётся ${money(a.free)}, на цель хватает.`,
				basis,
				setGoal: null
			};
		case 'gap': {
			const fits = roundDown(toGoal(a.free, g.rate));
			if (fits >= 1)
				return {
					title: `Цель сейчас больше, чем остаётся. Попробуй ${goalIn({ value: fits, currency: g.currency })} в месяц`,
					text: `${avg} Остаётся ${money(a.free)}, а цель ${money(g.amount)}.`,
					basis,
					setGoal: fits
				};
			return {
				title: 'Сейчас почти ничего не остаётся',
				text: `${avg} ${limit}`,
				basis,
				setGoal: null
			};
		}
		case 'deficit':
			return {
				title: 'Сначала выйди в ноль, потом откладывай',
				text: `${avg} Уходит на ${money(-a.free)} больше, чем приходит. ${limit}`,
				basis,
				setGoal: null
			};
		case 'no-income':
			return {
				title: 'Запиши доходы',
				text: 'Доходов в записях нет. Запиши их, и Наставник посчитает, хватает ли на цель.',
				basis,
				setGoal: null
			};
		default:
			return {
				title: 'Нужно ещё немного записей',
				text: `Учёт идёт ${plural(a.days, ['день', 'дня', 'дней'])}. Записывай всё ещё неделю, и Наставник скажет, хватает ли доходов на ${target} в месяц.`,
				basis: '',
				setGoal: null
			};
	}
}

/** Почему цель месяца не выполнена — коротко, для строки итога. */
export function shortReason(r: Reason, money: Money): string {
	switch (r.id) {
		case 'not-saved':
			return `Свободных было ${money(r.free)}, но их не отложили`;
		case 'no-income':
			return 'Доходов в записях нет';
		case 'income-down':
			return `Доход меньше обычного на ${money(r.amount)}`;
		case 'expense-up': {
			const top = r.top[0];
			return top
				? `На «${top.name}» ушло на ${money(top.delta)} больше обычного`
				: `Расходы больше обычного на ${money(r.amount)}`;
		}
		case 'deficit':
			return `Потрачено больше, чем заработано, на ${money(r.amount)}`;
		case 'expense-high':
			return `Расходы забрали ${r.share} % дохода`;
	}
}

/**
 * Строка «Итоги месяцев»: «Ноябрь 2026» и почему так вышло. Цель тогда была
 * другой, чем сейчас (now), — так и пишем: итог судит по той цели.
 */
export function historyRow(
	h: GoalMonth,
	money: Money,
	now?: GoalSetting
): { title: string; lines: string[] } {
	const lines = h.met
		? [h.saved > h.goal ? `На ${money(h.saved - h.goal)} больше цели` : 'Цель выполнена']
		: h.reasons.length
			? h.reasons.map((r) => shortReason(r, money))
			: [h.saved > 0 ? `Не хватило ${money(h.goal - h.saved)}` : 'Ничего не отложено'];
	if (now && !sameGoal(now, h.target)) lines.push(`Цель была ${goalIn(h.target)}`);
	if (h.partial) lines.push('Учёт был не весь месяц');
	return { title: `${monthName(h.key)} ${h.key.slice(0, 4)}`, lines };
}

/** «Первый итог будет 1 января: получилось ли отложить 94 € в декабре…» */
export function firstSummary(a: Advice, money: Money): string {
	const next = shiftMonth(a.month.key, 1);
	return `Первый итог будет 1 ${monthGen(next)}: получилось ли отложить ${money(a.goal.amount)} в ${monthPrep(a.month.key)}, а если нет, то почему.`;
}
