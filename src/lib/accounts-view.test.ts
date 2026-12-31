import { describe, expect, it } from 'vitest';
import { formatMoney } from './money.ts';
import { percentLabel, plural, quickAmounts, shares, splitAmount } from './accounts-view.ts';

describe('доли счетов', () => {
	it('считаются среди счетов с деньгами', () => {
		const s = shares([
			{ id: 'cash', balance: 37000 },
			{ id: 'card', balance: 10018 },
			{ id: 'save', balance: 0 }
		]);
		expect(percentLabel(s.get('cash')!)).toBe('79 %');
		expect(percentLabel(s.get('card')!)).toBe('21 %');
		expect(s.has('save')).toBe(false);
	});

	it('счёт в минусе доли не получает и чужие доли не искажает', () => {
		const s = shares([
			{ id: 'a', balance: 5000 },
			{ id: 'credit', balance: -20000 }
		]);
		expect(s.get('a')).toBe(1);
		expect(s.has('credit')).toBe(false);
	});

	it('денег нет нигде — пусто', () => {
		expect(shares([{ id: 'a', balance: 0 }]).size).toBe(0);
	});

	it('малая доля — «<1 %»', () => {
		expect(percentLabel(0.003)).toBe('<1 %');
		expect(percentLabel(1)).toBe('100 %');
	});
});

describe('крупная сумма: целая часть и хвост', () => {
	it.each([
		[47018, 'EUR', '470', ',18 €'],
		[37000, 'EUR', '370', ' €'],
		[0, 'EUR', '0', ' €'],
		[125050, 'UAH', '1\u00a0250', ',50 ₴'],
		[-2000, 'EUR', '−20', ' €'],
		[150000000, 'JPY', '1\u00a0500\u00a0000', ' ¥']
	])('%i %s', (kop, code, main, rest) => {
		const text = formatMoney(kop, { code });
		const [a, b] = splitAmount(text);
		expect(a.replace(/[\u202f\u00a0]/g, '\u00a0')).toBe(main);
		expect(b).toBe(rest);
		expect(a + b).toBe(text);
	});

	it('значок впереди — не делим', () => {
		expect(splitAmount('$4.99')).toEqual(['$4.99', '']);
	});
});

describe('быстрые суммы перевода', () => {
	it.each([
		[37000, [1000, 5000]],
		[10018, [1000, 5000]],
		[1500000, [100000, 500000]],
		[1200, [100, 500]],
		[1000, [100, 500]]
	])('остаток %i → %j', (balance, expected) => {
		expect(quickAmounts(balance)).toEqual(expected);
	});

	it('обе не больше остатка', () => {
		for (const balance of [1000, 1999, 9999, 10000, 123456, 99999999]) {
			for (const q of quickAmounts(balance)) expect(q).toBeLessThanOrEqual(balance);
		}
	});

	it.each([999, 0, -5000])('остаток %i — только «Всё»', (balance) => {
		expect(quickAmounts(balance)).toEqual([]);
	});
});

describe('склонение', () => {
	const ops = ['операция', 'операции', 'операций'] as const;
	it.each([
		[1, '1 операция'],
		[3, '3 операции'],
		[124, '124 операции'],
		[36, '36 операций'],
		[11, '11 операций'],
		[12, '12 операций'],
		[21, '21 операция'],
		[0, '0 операций'],
		[1112, '1\u00a0112 операций']
	])('%i', (n, text) => {
		expect(plural(n, ops).replace(/[\u202f\u00a0]/g, '\u00a0')).toBe(text);
	});
});
