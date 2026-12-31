import { describe, expect, it } from 'vitest';
import {
	MAX_AMOUNT,
	amountError,
	formatMoney,
	parseAmount,
	percentChange,
	toInputAmount
} from './money';

describe('formatMoney', () => {
	it('ноль и копейки', () => {
		expect(formatMoney(0)).toBe('0 ₴');
		expect(formatMoney(5)).toBe('0,05 ₴');
		expect(formatMoney(100)).toBe('1 ₴');
	});

	it('без знака валюты и со знаком плюс', () => {
		expect(formatMoney(25000, { symbol: false })).toBe('250');
		expect(formatMoney(0, { sign: true })).toBe('0 ₴');
		expect(formatMoney(-100, { sign: true })).toBe('−1 ₴');
	});
});

describe('toInputAmount — сумма в поле ввода', () => {
	it.each([
		[25000, '250'],
		[25050, '250,50'],
		[25005, '250,05'],
		[1, '0,01']
	])('%i → %s', (kop, text) => {
		expect(toInputAmount(kop)).toBe(text);
		expect(parseAmount(text)).toBe(kop);
	});
});

describe('parseAmount — границы', () => {
	it('слишком большая сумма — не сумма', () => {
		expect(parseAmount(String(MAX_AMOUNT / 100))).toBeNull();
		expect(parseAmount(String(MAX_AMOUNT / 100 - 1))).toBe(MAX_AMOUNT - 100);
	});

	it('регистр и валюта', () => {
		expect(parseAmount('2К')).toBe(200000);
		expect(parseAmount('250 UAH')).toBe(25000);
		expect(parseAmount('250₴')).toBe(25000);
		expect(parseAmount('3тис')).toBe(300000);
	});
});

describe('amountError — подсказка под полем суммы', () => {
	it('пусто или сумма — без подсказки', () => {
		expect(amountError('')).toBe('');
		expect(amountError('  ')).toBe('');
		expect(amountError('1 250,50')).toBe('');
	});
	it('слишком большая — про предел, а не про «больше нуля»', () => {
		expect(amountError('8990999998889')).toBe('Слишком большая сумма — можно до 20 млн за раз');
		expect(amountError(String(MAX_AMOUNT / 100))).toMatch(/до 20 млн/);
	});
	it('не число или ноль — пример, как писать', () => {
		expect(amountError('абв')).toMatch(/больше нуля/);
		expect(amountError('0')).toMatch(/больше нуля/);
	});
});

describe('percentChange', () => {
	it('рост, падение, не с чем сравнить', () => {
		expect(percentChange(150, 100)).toBe(50);
		expect(percentChange(50, 100)).toBe(-50);
		expect(percentChange(100, 0)).toBeNull();
	});
});
