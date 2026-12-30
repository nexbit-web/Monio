import { describe, expect, it } from 'vitest';
import {
	COUNTRY_CODES,
	POPULAR_COUNTRIES,
	countryLabel,
	countryName,
	currencyDigits,
	currencyOf,
	findCountry,
	flag,
	isCountry,
	ledgerOf,
	searchCountries,
	timezoneOf,
	timezonesOf
} from './countries.ts';
import { formatMoney } from './money.ts';
import { isTimezone, timezoneLabel, utcOffset } from './date.ts';
import { sectionFromHash } from './settings.ts';

describe('страны и валюты', () => {
	it('у каждой страны — действующая валюта и название', () => {
		expect(COUNTRY_CODES.length).toBeGreaterThan(190);
		for (const code of COUNTRY_CODES) {
			expect(currencyOf(code)).toMatch(/^[A-Z]{3}$/);
			expect(countryName(code)).not.toBe(code);
		}
		for (const code of POPULAR_COUNTRIES) expect(isCountry(code)).toBe(true);
	});

	it.each([
		['UA', 'UAH'],
		['PL', 'PLN'],
		['DE', 'EUR'],
		['BG', 'EUR'],
		['BY', 'BYN'],
		['US', 'USD'],
		['GB', 'GBP'],
		['JP', 'JPY']
	])('%s → %s', (country, currency) => expect(currencyOf(country)).toBe(currency));

	it('неизвестная страна — Украина и гривна, как до стран', () => {
		expect(ledgerOf('XX')).toEqual({ country: 'UA', currency: 'UAH' });
		expect(ledgerOf(null)).toEqual({ country: 'UA', currency: 'UAH' });
		expect(ledgerOf('PL')).toEqual({ country: 'PL', currency: 'PLN' });
	});

	it('флаг и подпись для списка', () => {
		expect(flag('UA')).toBe('🇺🇦');
		expect(countryLabel('PL')).toBe('🇵🇱 Польша · zł польский злотый');
		expect(countryName('DE', 'uk')).toBe('Німеччина');
	});

	it.each([
		['Польща', 'PL'],
		['германия', 'DE'],
		['Germany', 'DE'],
		['герм', 'DE'],
		['pl', 'PL'],
		['Білорусь', 'BY'],
		['белоруссия', 'BY'],
		['США', 'US'],
		['америка', 'US'],
		['Англія', 'GB'],
		['оаэ', 'AE']
	])('«%s» → %s', (query, code) => expect(findCountry(query)).toBe(code));

	it('непонятное — не угадывает', () => {
		expect(findCountry('кк')).toBeNull();
		expect(findCountry('блабла')).toBeNull();
		expect(findCountry('')).toBeNull();
	});
});

describe('суммы в разных валютах', () => {
	const nb = (s: string) => s.replace(/[\s ]/g, ' ');

	it('значок валюты после суммы', () => {
		expect(nb(formatMoney(25000))).toBe('250 ₴');
		expect(nb(formatMoney(5050, { code: 'EUR' }))).toBe('50,50 €');
		expect(nb(formatMoney(10000, { code: 'PLN' }))).toBe('100 zł');
		expect(nb(formatMoney(2000, { code: 'USD', sign: true }))).toBe('+20 $');
		expect(nb(formatMoney(2000, { code: 'CAD' }))).toBe('20 C$');
		expect(nb(formatMoney(2000, { code: 'AED' }))).toBe('20 AED');
	});

	it('у иены и донга копеек нет', () => {
		expect(currencyDigits('JPY')).toBe(0);
		expect(currencyDigits('UAH')).toBe(2);
		expect(nb(formatMoney(150050, { code: 'JPY' }))).toBe('1 501 ¥');
	});

	it('без значка — для таблиц', () => {
		expect(formatMoney(25000, { symbol: false, code: 'EUR' })).toBe('250');
	});
});

describe('поиск страны в настройках', () => {
	it.each([
		['укр', 'UA'],
		['Україна', 'UA'],
		['герм', 'DE'],
		['Germ', 'DE'],
		['польша', 'PL'],
		['сша', 'US'],
		['us', 'US'],
		['оаэ', 'AE']
	])('«%s» — первой %s', (query, code) => expect(searchCountries(query)[0]).toBe(code));

	it('слово внутри названия: «корея» — обе Кореи', () => {
		expect(searchCountries('корея')).toEqual(expect.arrayContaining(['KR', 'KP']));
	});

	it('по валюте — все страны с ней', () => {
		const euro = searchCountries('eur');
		expect(euro).toEqual(expect.arrayContaining(['DE', 'FR', 'BG']));
		expect(euro.every((c) => currencyOf(c) === 'EUR')).toBe(true);
		expect(searchCountries('евро')).toEqual(expect.arrayContaining(['DE', 'FR']));
	});

	it('пустой и бессмысленный запрос', () => {
		expect(searchCountries('')).toEqual([]);
		expect(searchCountries('  ')).toEqual([]);
		expect(searchCountries('123')).toEqual([]);
		expect(searchCountries('блаблабла')).toEqual([]);
	});
});

describe('часовой пояс страны', () => {
	it.each([
		['UA', 'Europe/Kyiv'],
		['PL', 'Europe/Warsaw'],
		['DE', 'Europe/Berlin'],
		['BY', 'Europe/Minsk'],
		['US', 'America/New_York'],
		['RU', 'Europe/Moscow'],
		['KZ', 'Asia/Almaty'],
		['IN', 'Asia/Kolkata'],
		['AU', 'Australia/Sydney']
	])('%s → %s', (country, tz) => expect(timezoneOf(country)).toBe(tz));

	it('у каждой страны — настоящий пояс', () => {
		for (const code of COUNTRY_CODES) expect(isTimezone(timezoneOf(code)), code).toBe(true);
	});

	it('все пояса страны: столичный первым, без старых имён', () => {
		const us = timezonesOf('US');
		expect(us[0]).toBe('America/New_York');
		expect(us).toContain('America/Los_Angeles');
		const ua = timezonesOf('UA');
		expect(ua[0]).toBe('Europe/Kyiv');
		expect(ua).not.toContain('Europe/Kiev');
		expect(timezonesOf('PL')).toEqual(['Europe/Warsaw']);
	});

	it('подпись: город и смещение сейчас', () => {
		const winter = new Date('2026-12-30T12:00:00Z');
		expect(timezoneLabel('Europe/Warsaw', winter)).toBe('Варшава (UTC+1)');
		expect(timezoneLabel('America/Los_Angeles', winter)).toBe('Лос-Анджелес (UTC−8)');
		expect(timezoneLabel('Asia/Kolkata', winter)).toBe('Kolkata (UTC+5:30)');
		expect(utcOffset('Europe/London', winter)).toBe('UTC+0');
		expect(utcOffset('Europe/Kyiv', new Date('2026-07-01T12:00:00Z'))).toBe('UTC+3');
	});
});

describe('ссылки на настройки', () => {
	it.each([
		['#country', 'region'],
		['#reports', 'advisor'],
		['#telegram', 'telegram'],
		['#security', 'security'],
		['', 'profile'],
		['#непонятно', 'profile']
	])('«%s» → раздел %s', (hash, section) => expect(sectionFromHash(hash)).toBe(section));
});
