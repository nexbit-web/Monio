/**
 * Карточки ответов Помощника: из чисел, посчитанных по базе, — подпись,
 * главное число, график или расчёт, запасная фраза и сводка для ИИ.
 * Без базы и сети — проверяется тестами.
 *
 * Фраза здесь — запасная: её показываем, когда ИИ не подключён или не
 * ответил. Пишем без рода («удалось сохранить», «ушло»), чтобы не гадать,
 * кто читает.
 */
import type { Answer, Bar, Share } from '../../assistant.ts';
import { plural } from '../../accounts-view.ts';
import {
	addDaysToKey,
	daysInMonth,
	monthGen,
	monthName,
	monthPrep,
	monthShort,
	monthTitle,
	shiftMonth
} from '../../date.ts';
import { weekday, type Period } from '../../report-period.ts';
import { spendPerDay } from '../../home.ts';
import { formatMoney } from '../../money.ts';

/** Ответ без следующих вопросов: их добавляет тот, кто собирает ответ. */
export type CardAnswer = Omit<Answer, 'followups'>;

/** Карточка: что показать и что рассказать ИИ (суммы уже словами, считать ему нечего). */
export type Card = { answer: CardAnswer; facts: Record<string, unknown> };

export type MonthFacts = {
	month: string;
	income: number;
	expense: number;
	/** операций доходов и расходов */
	count: number;
	/** внесения — в итог не входят */
	deposits: number;
	/** расходы по категориям, от большей */
	categories: { name: string; amount: number }[];
	prev: { income: number; expense: number };
};

export type DayFacts = {
	month: string;
	/** день месяца → расходы */
	byDay: Map<number, number>;
	/** последний день, который уже наступил: сегодня или конец прошлого месяца */
	lastDay: number;
	/** покупки самого дорогого дня окна, от большей */
	peakItems: { category: string; note: string | null; amount: number }[];
	/** расходов за месяц */
	purchases: number;
};

export type TopFacts = {
	month: string;
	kind: 'EXPENSE' | 'INCOME';
	items: { name: string; amount: number; count: number }[];
};

export type LeftFacts = {
	month: string;
	income: number;
	expense: number;
	/** отложено на «Накопления» в этом месяце */
	saved: number;
	/** цель месяца в валюте учёта; 0 — курса нет, считаем без цели */
	goal: number;
	/** цель как её поставили: «100 $», «5 000 ₴»; null — без цели */
	goalTarget: string | null;
	day: number;
};

export type SearchFacts = {
	text: string;
	/** null — за всё время */
	month: string | null;
	items: {
		day: string;
		category: string;
		note: string | null;
		amount: number;
		type: 'EXPENSE' | 'INCOME';
	}[];
	count: number;
	expense: number;
	income: number;
};

/** Суммы словами для карточки и ИИ: знак валюты не отрывается от числа. */
export function moneyText(code: string) {
	return (kop: number) => formatMoney(kop, { code }).replace(/ (\S+)$/, '\u00a0$1');
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const percent = (n: number) => `${n}\u00a0%`;

// ── Итог месяца ─────────────────────────────────────────────────────────

export function summaryCard(f: MonthFacts, code: string): Card {
	const money = moneyText(code);
	const prep = monthPrep(f.month);
	if (!f.income && !f.expense)
		return {
			answer: { text: `В ${prep} доходов и трат пока нет.` },
			facts: { month: monthTitle(f.month), empty: true }
		};

	const saved = f.income - f.expense;
	const spent = f.categories.filter((c) => c.amount > 0);
	const top = spent[0];

	const lead =
		f.income === 0
			? `Доходов в ${prep} пока нет.`
			: saved < 0
				? `Расходы больше доходов на ${money(-saved)}.`
				: pct(saved, f.income) >= 50
					? `Спокойный месяц: удалось сохранить ${percent(pct(saved, f.income))} дохода.`
					: pct(saved, f.income) >= 20
						? `Удалось сохранить ${percent(pct(saved, f.income))} дохода.`
						: `Сохранить удалось только ${percent(pct(saved, f.income))} дохода.`;
	const where = !top
		? 'Трат не было.'
		: spent.length === 1
			? `Все траты ушли на «${top.name}».`
			: `Больше всего ушло на «${top.name}»: ${money(top.amount)}.`;

	return {
		answer: {
			label: saved >= 0 ? `Сэкономлено в ${prep}` : `Перерасход в ${prep}`,
			value: Math.abs(saved),
			visual: { kind: 'split', expense: f.expense, saved: Math.max(0, saved) },
			rows: [
				{ label: 'Доходы', value: money(f.income) },
				{ label: 'Расходы', value: money(f.expense) }
			],
			text: `${lead} ${where}`,
			basis: `По ${plural(f.count, ['операции', 'операциям', 'операциям'])}${f.deposits ? ', без внесений' : ''}`
		},
		facts: {
			month: monthTitle(f.month),
			income: money(f.income),
			expense: money(f.expense),
			[saved >= 0 ? 'saved' : 'overspent']: money(Math.abs(saved)),
			savedPercentOfIncome: f.income ? pct(saved, f.income) : null,
			operations: f.count,
			depositsNotCounted: f.deposits ? money(f.deposits) : null,
			topCategories: spent.slice(0, 5).map((c) => ({
				name: c.name,
				amount: money(c.amount),
				percentOfExpense: pct(c.amount, f.expense)
			})),
			previousMonth: {
				month: monthTitle(prevKey(f.month)),
				income: money(f.prev.income),
				expense: money(f.prev.expense)
			}
		}
	};
}

const prevKey = (key: string) => {
	const [y, m] = key.split('-').map(Number);
	return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

// ── Траты по дням ───────────────────────────────────────────────────────

/** До десяти дней до lastDay; пустые дни в начале — отрезаем. Трат в окне нет — окно до последнего дня с тратами. */
export function dayWindow(byDay: Map<number, number>, lastDay: number): number[] {
	let last = lastDay;
	const spentDays = [...byDay.entries()].filter(([d, v]) => v > 0 && d <= lastDay).map(([d]) => d);
	if (!spentDays.length) return [];
	if (!spentDays.some((d) => d > lastDay - 10)) last = Math.max(...spentDays);
	let first = Math.max(1, last - 9);
	while (first < last && !(byDay.get(first) ?? 0)) first++;
	return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Число над столбцом: «6,89», «124», «1,2к» — чтобы влезло в узкий столбец. */
export function barText(kop: number): string {
	const units = kop / 100;
	if (!kop) return '';
	if (units < 100) return formatMoney(kop, { symbol: false });
	if (units < 1000) return String(Math.round(units));
	return `${(units / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}к`;
}

export function daysCard(f: DayFacts, code: string): Card {
	const money = moneyText(code);
	const gen = monthGen(f.month);
	const days = dayWindow(f.byDay, f.lastDay);
	const total = [...f.byDay.values()].reduce((s, v) => s + v, 0);
	if (!days.length || !total)
		return {
			answer: { text: `В ${monthPrep(f.month)} трат пока нет.` },
			facts: { month: monthTitle(f.month), empty: true }
		};

	const amount = (d: number) => f.byDay.get(d) ?? 0;
	// при равных — более поздний: он свежее в памяти
	const peak = days.reduce((best, d) => (amount(d) >= amount(best) ? d : best), days[0]);

	const bars: Bar[] = days.map((d) => ({
		label: String(d),
		title: `${d} ${gen}: ${amount(d) ? money(amount(d)) : 'трат не было'}`,
		caption: `${d} ${gen}`,
		amount: amount(d) ? money(amount(d)) : 'трат не было',
		value: amount(d),
		text: barText(amount(d)),
		top: d === peak
	}));

	// самая длинная пауза без трат внутри окна — от двух дней
	let gap: [number, number] | null = null;
	for (let i = 0; i < days.length; i++) {
		if (amount(days[i])) continue;
		let j = i;
		while (j + 1 < days.length && !amount(days[j + 1])) j++;
		if (j - i >= 1 && (!gap || j - i > gap[1] - gap[0])) gap = [days[i], days[j]];
		i = j;
	}

	const items = f.peakItems;
	const what =
		items.length === 1
			? `Это «${items[0].category}»${items[0].note ? `, ${items[0].note}` : ''}.`
			: items.length > 1
				? `В этот день ${plural(items.length, ['покупка', 'покупки', 'покупок'])}, больше всего — «${items[0].category}».`
				: '';
	const pause = gap ? `С ${gap[0]} по ${gap[1]}\u00a0${gen} трат не было.` : '';

	return {
		answer: {
			label: `Больше всего, ${peak} ${gen}`,
			value: amount(peak),
			visual: { kind: 'bars', bars },
			text: [what, pause].filter(Boolean).join(' ') || `Самый дорогой день — ${peak} ${gen}.`,
			basis: `${plural(f.purchases, ['покупка', 'покупки', 'покупок'])} за ${monthName(f.month).toLowerCase()} на ${money(total)}`
		},
		facts: {
			month: monthTitle(f.month),
			days: days.map((d) => ({ day: `${d} ${gen}`, spent: amount(d) ? money(amount(d)) : null })),
			mostExpensiveDay: `${peak} ${gen}`,
			mostExpensiveDayPurchases: items.map((i) => ({
				category: i.category,
				note: i.note,
				amount: money(i.amount)
			})),
			noSpendingFromTo: gap ? [`${gap[0]} ${gen}`, `${gap[1]} ${gen}`] : null,
			purchasesThisMonth: f.purchases,
			spentThisMonth: money(total)
		}
	};
}

// ── На что ушло больше всего ────────────────────────────────────────────

export function topCard(f: TopFacts, code: string): Card {
	const money = moneyText(code);
	const expense = f.kind === 'EXPENSE';
	const items = f.items.filter((i) => i.amount > 0);
	const month = monthName(f.month).toLowerCase();
	if (!items.length)
		return {
			answer: { text: `В ${monthPrep(f.month)} ${expense ? 'трат' : 'доходов'} пока нет.` },
			facts: { month: monthTitle(f.month), kind: f.kind, empty: true }
		};

	const total = items.reduce((s, i) => s + i.amount, 0);
	const count = items.reduce((s, i) => s + i.count, 0);
	const [top, second] = items;
	const share = pct(top.amount, total);

	return {
		answer: {
			label: expense ? `Больше всего ушло на «${top.name}»` : `Больше всего пришло: «${top.name}»`,
			value: top.amount,
			shares: shareList(items, total, money, expense),
			text: second
				? `Это ${percent(share)} всех ${expense ? 'трат' : 'доходов'}. Дальше — «${second.name}»: ${money(second.amount)}.`
				: `Это все ${expense ? 'траты' : 'доходы'} за ${month}.`,
			basis: expense
				? `По ${plural(count, ['трате', 'тратам', 'тратам'])} за ${month}`
				: `По ${plural(count, ['доходу', 'доходам', 'доходам'])} за ${month}`
		},
		facts: {
			month: monthTitle(f.month),
			kind: expense ? 'расходы' : 'доходы',
			total: money(total),
			categories: items.slice(0, 8).map((i) => ({
				name: i.name,
				amount: money(i.amount),
				operations: i.count,
				percent: pct(i.amount, total)
			}))
		}
	};
}

/**
 * Категории полосками: пять самых больших, остальное — одной строкой.
 * Доля — от всех трат (или доходов) периода.
 */
export function shareList(
	items: { name: string; amount: number; count: number }[],
	total: number,
	money: (kop: number) => string,
	expense = true
): Share[] {
	const word = expense
		? (['трата', 'траты', 'трат'] as const)
		: (['поступление', 'поступления', 'поступлений'] as const);
	const head = items.slice(0, 5);
	const rest = items.slice(5);
	const list = rest.length
		? [
				...head,
				{
					name: 'Остальное',
					amount: rest.reduce((s, i) => s + i.amount, 0),
					count: rest.reduce((s, i) => s + i.count, 0)
				}
			]
		: head;
	return list.map((i) => ({
		label: i.name,
		value: i.amount,
		text: money(i.amount),
		share: pct(i.amount, total),
		hint: i.count
			? `${plural(i.count, word)}, в среднем ${money(Math.round(i.amount / i.count))}`
			: undefined
	}));
}

// ── Отчёт за период ─────────────────────────────────────────────────────

export type ReportFacts = {
	period: Period;
	income: number;
	expense: number;
	/** операций доходов и расходов */
	count: number;
	prev: { income: number; expense: number };
	/** «2026-12-21» → расходы за день */
	byDay: Map<string, number>;
	/** расходы по категориям, от большей */
	categories: { name: string; amount: number; count: number }[];
	/** самая крупная трата периода */
	biggest: { day: string; category: string; note: string | null; amount: number } | null;
};

const WEEKDAYS_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** Столбцы отчёта: до 31 дня — по дням (неделя — с днями недели), длиннее — по месяцам. */
export function reportBars(f: ReportFacts, money: (kop: number) => string): Bar[] {
	const { from, to, days } = f.period;
	const year = Number(to.slice(0, 4));
	const cells: { label: string; caption: string; value: number }[] = [];
	if (days <= 31) {
		for (let key = from; key <= to; key = addDaysToKey(key, 1)) {
			const day = `${Number(key.slice(8))} ${monthGen(key.slice(0, 7))}`;
			const wd = WEEKDAYS_SHORT[weekday(key)];
			cells.push({
				label: days <= 7 ? wd : String(Number(key.slice(8))),
				caption: days <= 7 ? `${wd}, ${day}` : day,
				value: f.byDay.get(key) ?? 0
			});
		}
	} else {
		for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = shiftMonth(m, 1)) {
			let value = 0;
			for (const [key, v] of f.byDay) if (key.startsWith(m)) value += v;
			cells.push({ label: monthShort(m, year), caption: monthTitle(m), value });
		}
	}
	// при равных — более поздний: он свежее в памяти
	const peak = cells.reduce(
		(best, c, i) => (c.value > 0 && c.value >= cells[best].value ? i : best),
		0
	);
	return cells.map((c, i) => ({
		label: c.label,
		caption: c.caption,
		amount: c.value ? money(c.value) : 'трат не было',
		title: `${c.caption}: ${c.value ? money(c.value) : 'трат не было'}`,
		value: c.value,
		text: barText(c.value),
		top: i === peak && c.value > 0
	}));
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** «2026-12-24» → «24 дек» */
const shortDay = (key: string) => dayLabel(key);

export function reportCard(f: ReportFacts, code: string): Card {
	const money = moneyText(code);
	const p = f.period;
	if (!f.income && !f.expense)
		return {
			answer: {
				text: `${capital(p.title)} доходов и трат нет.`,
				basis: p.range
			},
			facts: { period: p.title, dates: p.range, empty: true }
		};

	const saved = f.income - f.expense;
	const spent = f.categories.filter((c) => c.amount > 0);
	const top = spent[0];
	const bars = f.expense && p.days > 1 ? reportBars(f, money) : [];
	const change = f.prev.expense > 0 ? Math.round((f.expense / f.prev.expense - 1) * 100) : null;
	const before = lower(p.before);

	const compare =
		change === null
			? f.expense
				? `${p.before} трат не было.`
				: ''
			: Math.abs(change) < 3
				? `Расходы почти такие же, как ${before}.`
				: `Расходы на ${percent(Math.abs(change))} ${change > 0 ? 'больше' : 'меньше'}, чем ${before}.`;
	const where = !top
		? 'Трат не было.'
		: spent.length === 1
			? `Все траты ушли на «${top.name}».`
			: `Больше всего ушло на «${top.name}»: ${money(top.amount)}.`;

	const rows: { label: string; value: string; note?: string }[] = [
		{ label: 'Доходы', value: money(f.income), note: `${p.before}: ${money(f.prev.income)}` },
		{ label: 'Расходы', value: money(f.expense), note: `${p.before}: ${money(f.prev.expense)}` }
	];
	// без доходов «перерасход» вводит в заблуждение: зарплата просто пришла в другой период
	if (f.income > 0)
		rows.push({ label: saved >= 0 ? 'Сэкономлено' : 'Перерасход', value: money(Math.abs(saved)) });
	if (f.biggest)
		rows.push({
			label: 'Самая крупная трата',
			value: money(f.biggest.amount),
			note: `${shortDay(f.biggest.day)} · ${f.biggest.note ? `${f.biggest.category}, ${f.biggest.note}` : f.biggest.category}`
		});

	return {
		answer: {
			label: `Расходы ${p.title}`,
			value: f.expense,
			...(bars.length > 1 ? { visual: { kind: 'bars' as const, bars } } : {}),
			...(spent.length ? { shares: shareList(spent, f.expense, money) } : {}),
			rows,
			text: [compare, where].filter(Boolean).join(' '),
			basis: `По ${plural(f.count, ['операции', 'операциям', 'операциям'])}, ${p.range}`
		},
		facts: {
			period: p.title,
			dates: p.range,
			income: money(f.income),
			expense: money(f.expense),
			[saved >= 0 ? 'saved' : 'overspent']: money(Math.abs(saved)),
			operations: f.count,
			previousPeriod: {
				label: p.before,
				income: money(f.prev.income),
				expense: money(f.prev.expense)
			},
			expenseChangePercent: change,
			[p.days <= 31 ? 'byDay' : 'byMonth']: bars.length
				? bars.map((b) => ({ when: b.caption, spent: b.value ? money(b.value) : null }))
				: null,
			topCategories: spent.slice(0, 6).map((c) => ({
				name: c.name,
				amount: money(c.amount),
				percentOfExpense: pct(c.amount, f.expense),
				operations: c.count
			})),
			biggestExpense: f.biggest
				? {
						day: shortDay(f.biggest.day),
						category: f.biggest.category,
						note: f.biggest.note,
						amount: money(f.biggest.amount)
					}
				: null
		}
	};
}

// ── Сколько ещё можно потратить ─────────────────────────────────────────

export function leftCard(f: LeftFacts, code: string): Card {
	const money = moneyText(code);
	const days = daysInMonth(f.month);
	const spend = spendPerDay({
		income: f.income,
		expense: f.expense,
		saved: f.saved,
		goal: f.goal,
		day: f.day,
		days
	});
	const toGoal = Math.max(0, f.goal - Math.max(0, f.saved));
	const left = Math.max(0, spend.left);

	const text =
		f.income === 0
			? `Доходов в ${monthPrep(f.month)} пока нет. Запиши их, и посчитаю.`
			: spend.left <= 0
				? 'Траты и цель уже больше доходов месяца: всё, что потратишь дальше, уменьшит отложенное.'
				: f.goal > 0 && toGoal === 0
					? `Цель уже выполнена, до конца месяца можно потратить ${money(left)}.`
					: f.goal > 0
						? `До конца месяца можно потратить ${money(left)} и ещё отложить ${money(toGoal)} на цель.`
						: `До конца месяца можно потратить ${money(left)}.`;

	const rows = [
		{ label: 'До конца месяца', value: money(left) },
		{ label: 'Осталось дней', value: String(spend.daysLeft) }
	];
	if (f.goal > 0)
		rows.push({
			label: 'Отложено на цель',
			value: `${money(Math.max(0, f.saved))} из ${money(f.goal)}`
		});

	return {
		answer: {
			label: 'Можно тратить в день',
			value: spend.perDay,
			approx: true,
			rows,
			text,
			basis: `По доходам и тратам за ${monthName(f.month).toLowerCase()}`
		},
		facts: {
			month: monthTitle(f.month),
			income: money(f.income),
			expense: money(f.expense),
			perDay: money(spend.perDay),
			leftUntilMonthEnd: money(left),
			daysLeftIncludingToday: spend.daysLeft,
			goal: f.goal ? money(f.goal) : null,
			goalTarget: f.goalTarget,
			savedForGoal: money(Math.max(0, f.saved)),
			stillToSave: f.goal ? money(toGoal) : null,
			overBudget: spend.left <= 0 && f.income > 0
		}
	};
}

// ── Поиск операций ──────────────────────────────────────────────────────

export function searchCard(f: SearchFacts, code: string): Card {
	const money = moneyText(code);
	const when = f.month ? `в ${monthPrep(f.month)}` : 'за всё время';
	if (!f.count)
		return {
			answer: { text: `Операций со словом «${f.text}» ${when} нет.` },
			facts: { query: f.text, period: when, found: 0 }
		};

	const main = f.expense || f.income;
	return {
		answer: {
			label: `«${f.text}» ${when}`,
			value: main,
			rows: f.items.slice(0, 5).map((i) => ({
				label: `${dayLabel(i.day)} · ${i.note || i.category}`,
				value: `${i.type === 'EXPENSE' ? '−' : '+'}${money(i.amount)}`
			})),
			text: `${plural(f.count, ['операция', 'операции', 'операций'])}${f.expense ? `, траты — ${money(f.expense)}` : ''}${f.income ? `, доходы — ${money(f.income)}` : ''}.`,
			basis: f.count > 5 ? 'Показаны последние пять' : undefined
		},
		facts: {
			query: f.text,
			period: when,
			found: f.count,
			spent: money(f.expense),
			received: money(f.income),
			latest: f.items.slice(0, 8).map((i) => ({
				day: dayLabel(i.day),
				category: i.category,
				note: i.note,
				amount: money(i.amount),
				type: i.type === 'EXPENSE' ? 'расход' : 'доход'
			}))
		}
	};
}

/** «2026-12-24» → «24 дек» */
function dayLabel(key: string): string {
	const short = [
		'янв',
		'фев',
		'мар',
		'апр',
		'мая',
		'июн',
		'июл',
		'авг',
		'сен',
		'окт',
		'ноя',
		'дек'
	];
	return `${Number(key.slice(8))} ${short[Number(key.slice(5, 7)) - 1]}`;
}
