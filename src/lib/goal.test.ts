import { describe, expect, it } from 'vitest';
import {
	goalAmount,
	goalAt,
	goalMoney,
	parseGoalValue,
	quickGoals,
	rateText,
	roundGoal,
	savedInGoal,
	toGoal,
	toGoalUp,
	type GoalPlan
} from './goal.ts';
import { CURRENCY_CODES, isCurrency, searchCurrencies } from './countries.ts';

const uah = (n: number) => n * 100;
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('какая цель в каком месяце', () => {
	const plan: GoalPlan = {
		base: { value: 100, currency: 'USD' },
		changes: [
			{ month: '2026-10', value: 150, currency: 'USD' },
			{ month: '2026-12', value: 100, currency: 'CHF' }
		]
	};

	it('до первой своей — старая в долларах', () => {
		expect(goalAt(plan, '2026-09')).toEqual({ value: 100, currency: 'USD' });
	});

	it('действует с месяца, когда поставили, и дальше', () => {
		expect(goalAt(plan, '2026-10')).toEqual({ value: 150, currency: 'USD' });
		expect(goalAt(plan, '2026-11')).toEqual({ value: 150, currency: 'USD' });
		expect(goalAt(plan, '2026-12')).toEqual({ value: 100, currency: 'CHF' });
		expect(goalAt(plan, '2027-05')).toEqual({ value: 100, currency: 'CHF' });
	});

	it('порядок записей не важен', () => {
		const shuffled = { ...plan, changes: [...plan.changes].reverse() };
		expect(goalAt(shuffled, '2026-11')).toEqual({ value: 150, currency: 'USD' });
	});

	it('ноль в старой настройке — 100 $', () => {
		expect(goalAt({ base: { value: 0, currency: 'USD' }, changes: [] }, '2026-12')).toEqual({
			value: 100,
			currency: 'USD'
		});
	});
});

describe('сумма цели', () => {
	it('«5 000», «5000» — целые от 1 до миллиарда', () => {
		expect(parseGoalValue('5 000')).toBe(5_000);
		expect(parseGoalValue('5\u00a0000')).toBe(5_000);
		expect(parseGoalValue('100')).toBe(100);
		expect(parseGoalValue('0')).toBeNull();
		expect(parseGoalValue('12,5')).toBeNull();
		expect(parseGoalValue('-5')).toBeNull();
		expect(parseGoalValue('')).toBeNull();
		expect(parseGoalValue('2000000000')).toBeNull();
	});

	it('пишется в своей валюте', () => {
		expect(plain(goalMoney({ value: 100, currency: 'USD' }))).toBe('100 $');
		expect(plain(goalMoney({ value: 5_000, currency: 'UAH' }))).toBe('5 000 ₴');
		expect(plain(goalMoney({ value: 90, currency: 'CHF' }))).toBe('90 CHF');
	});
});

describe('перевод в валюту учёта', () => {
	it('цель — до целой единицы валюты учёта', () => {
		expect(goalAmount(100, 45.3918)).toBe(uah(4_539));
		expect(goalAmount(100, 40)).toBe(uah(4_000));
		expect(goalAmount(5_000, 1)).toBe(uah(5_000));
	});

	it('отложено — вниз, не хватило — вверх, но не меньше 1', () => {
		expect(toGoal(uah(4_520), 45.39)).toBe(99);
		expect(toGoal(uah(264), 45.39)).toBe(5);
		expect(toGoalUp(uah(19), 45.39)).toBe(1);
		expect(toGoalUp(uah(2_700), 45)).toBe(60);
	});

	it('отложено в валюте цели: выполнена — не меньше цели, нет — меньше', () => {
		const goal = { value: 100, rate: 45.3918, amount: goalAmount(100, 45.3918) };
		// ровно цель, округлённая до гривны, — ровно 100 $
		expect(savedInGoal(goal.amount, goal)).toBe(100);
		// на гривну меньше — уже не 100 $
		expect(savedInGoal(goal.amount - 100, goal)).toBe(99);
		expect(savedInGoal(uah(9_000), goal)).toBe(198);
		expect(savedInGoal(-uah(50), goal)).toBe(0);
	});

	it('курс в подписи — дорогая валюта за единицу дешёвой', () => {
		expect(rateText(41.5218, 'UAH', 'USD')).toBe('41,52 ₴ за 1 $');
		expect(rateText(0.94, 'EUR', 'USD')).toBe('0,94 € за 1 $');
		expect(rateText(1 / 44.5, 'EUR', 'UAH')).toBe('44,5 ₴ за 1 €');
	});
});

describe('быстрый выбор', () => {
	it('круглые суммы: 1, 2 или 5 × 10ⁿ', () => {
		expect(roundGoal(46)).toBe(50);
		expect(roundGoal(92)).toBe(100);
		expect(roundGoal(4_150)).toBe(5_000);
		expect(roundGoal(2_075)).toBe(2_000);
		expect(roundGoal(0.4)).toBe(1);
	});

	it('как 50 / 100 / 200 $ в этой валюте', () => {
		expect(quickGoals(1)).toEqual([50, 100, 200]);
		expect(quickGoals(0.92)).toEqual([50, 100, 200]);
		expect(quickGoals(41.5)).toEqual([2_000, 5_000, 10_000]);
	});

	it('без повторов, даже если круглые суммы совпали', () => {
		const q = quickGoals(157);
		expect(new Set(q).size).toBe(3);
		expect(q).toEqual([...q].sort((a, b) => a - b));
	});
});

describe('валюты', () => {
	it('все валюты стран, без повторов', () => {
		expect(CURRENCY_CODES).toContain('UAH');
		expect(CURRENCY_CODES).toContain('CHF');
		expect(new Set(CURRENCY_CODES).size).toBe(CURRENCY_CODES.length);
		expect(isCurrency('CHF')).toBe(true);
		expect(isCurrency('XXX')).toBe(false);
		expect(isCurrency(42)).toBe(false);
	});

	it('поиск: код, значок, название, страна', () => {
		expect(searchCurrencies('chf')[0]).toBe('CHF');
		expect(searchCurrencies('€')[0]).toBe('EUR');
		// ходовой — первым, хотя «Франк Джибути» по алфавиту раньше
		expect(searchCurrencies('франк')[0]).toBe('CHF');
		expect(searchCurrencies('доллар')[0]).toBe('USD');
		expect(searchCurrencies('злот')[0]).toBe('PLN');
		expect(searchCurrencies('гривн')[0]).toBe('UAH');
		expect(searchCurrencies('швейцария')).toContain('CHF');
		expect(searchCurrencies('германия')).toContain('EUR');
		expect(searchCurrencies('')).toEqual([]);
	});

	it('ищет только среди тех, что можно выбрать', () => {
		expect(searchCurrencies('франк', ['CHF', 'USD'])).toEqual(['CHF']);
	});
});
