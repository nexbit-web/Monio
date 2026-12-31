/**
 * Оплаты Apple Pay: разбор суммы и магазина, категория, запись без дублей и
 * карточка в Telegram. Запись — на хранилище бота в памяти и поддельном
 * Telegram (как в тестах бота), без сети и без базы.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXPENSE_CATEGORIES } from '../finance/defaults.ts';
import { TG_ID, buttons, callbacks, setup } from '../bot/testing/harness.ts';
import { parsePayAmount, paymentLedger } from './amount.ts';
import { matchMerchant, merchantNote, translit } from './merchant.ts';
import { paymentDate, paymentKey, recordPayment, type Payer, type Payment } from './record.ts';
import { bearerToken, hashToken, newToken } from './token.ts';

const UA = { country: 'UA', currency: 'UAH' };

describe('сумма оплаты', () => {
	it.each([
		['₴75.00', 7500, 'UAH'],
		['75,00 ₴', 7500, 'UAH'],
		['UAH 1 250,50', 125050, 'UAH'],
		['1\u00a0250,50\u00a0₴', 125050, 'UAH'],
		['1\u202f250,50 грн', 125050, 'UAH'],
		['1,250.50 UAH', 125050, 'UAH'],
		['1.250', 125000, 'UAH'],
		['75', 7500, 'UAH'],
		['-75,00 ₴', 7500, 'UAH'],
		['12,50 €', 1250, 'EUR'],
		['€12.5', 1250, 'EUR'],
		['75.00 eur', 7500, 'EUR'],
		['120,00 zł', 12000, 'PLN'],
		['£3.20', 320, 'GBP'],
		['$4.99', 499, 'USD'],
		['C$4.99', 499, 'CAD'],
		['1 500 Ft', 150000, 'HUF'],
		['99 kr', 9900, 'SEK']
	])('«%s» → %i %s', (input, amount, currency) => {
		expect(parsePayAmount(input, 'UAH')).toEqual({ amount, currency });
	});

	it('общий значок — валюта страны, где человек сейчас', () => {
		expect(parsePayAmount('$4.99', 'CAD')).toEqual({ amount: 499, currency: 'CAD' });
		expect(parsePayAmount('99 kr', 'NOK')).toEqual({ amount: 9900, currency: 'NOK' });
	});

	it('число — в валюте страны', () => {
		expect(parsePayAmount(75.5, 'PLN')).toEqual({ amount: 7550, currency: 'PLN' });
	});

	it.each(['', 'абв', '0,00 ₴', '₴', '999999999 ₴'])('«%s» — не сумма', (input) => {
		expect(parsePayAmount(input, 'UAH')).toBeNull();
	});
});

describe('страна записи', () => {
	it('валюта страны, где человек сейчас, — там же', () => {
		expect(paymentLedger('UAH', UA, null)).toBe(UA);
	});
	it('другая валюта — в страну этой валюты', () => {
		expect(paymentLedger('PLN', UA, null)).toEqual({ country: 'PL', currency: 'PLN' });
	});
	it('евро — туда, где уже записывал в евро, иначе в Германию', () => {
		expect(paymentLedger('EUR', UA, 'IT')).toEqual({ country: 'IT', currency: 'EUR' });
		expect(paymentLedger('EUR', UA, null)).toEqual({ country: 'DE', currency: 'EUR' });
		expect(paymentLedger('EUR', UA, 'PL')).toEqual({ country: 'DE', currency: 'EUR' });
	});
});

describe('описание из магазина', () => {
	it.each([
		['ATB-MARKET', 'ATB-Market'],
		['TOV "SILPO-FOOD"', 'Silpo-Food'],
		['UBER *TRIP', 'Uber Trip'],
		['MCDONALDS 1234 KYIV UA', 'Mcdonalds'],
		["McDonald's", "McDonald's"],
		['АТБ', 'АТБ'],
		['ФОП Іваненко І.І.', 'Іваненко І.І.'],
		['  OKKO   #17 ', 'Okko'],
		['', '']
	])('«%s» → «%s»', (raw, note) => {
		expect(merchantNote(raw)).toBe(note);
	});

	it('транслит — как сравнивает бот', () => {
		expect(translit('KHLIB')).toBe('хлиб');
		expect(translit('atb-market')).toBe('атб-маркет');
		expect(translit('Apteka Podorozhnyk')).toBe('аптека подорожник');
		expect(translit('Сільпо')).toBe('сільпо');
	});
});

describe('категория по магазину', () => {
	const cats = DEFAULT_EXPENSE_CATEGORIES.map((c, i) => ({ id: `c${i}`, ...c }));
	const name = (merchant: string, list = cats) => matchMerchant(merchant, list)?.name ?? null;

	it.each([
		['ATB-MARKET', 'Продукты'],
		['SILPO', 'Продукты'],
		['Сільпо', 'Продукты'],
		['NOVUS UKRAINE', 'Продукты'],
		['UBER *TRIP', 'Транспорт'],
		['BOLT.EU/O/2612301425', 'Транспорт'],
		['OKKO', 'Авто'],
		['WOG 123', 'Авто'],
		['APTEKA ANC', 'Здоровье'],
		['Apteka Podorozhnyk', 'Здоровье'],
		['MCDONALDS 1234 KYIV UA', 'Кафе и рестораны'],
		['Aroma Kava', 'Кафе и рестораны'],
		['ROZETKA', 'Техника'],
		['EPICENTR K', 'Дом и быт'],
		['EVA 512', 'Красота и уход'],
		['ZARA UKRAINE', 'Одежда и обувь'],
		['MASTERZOO', 'Питомцы'],
		// Германия
		['REWE', 'Продукты'],
		['Lidl', 'Продукты'],
		['LIDL DIENSTLEISTUNG', 'Продукты'],
		['ALDI SUED', 'Продукты'],
		['EDEKA Center', 'Продукты'],
		['Kaufland', 'Продукты'],
		['Baeckerei Mueller', 'Кафе и рестораны'],
		['Bäckerei Schmidt', 'Кафе и рестораны'],
		['DB Fernverkehr AG', 'Транспорт'],
		['BVG', 'Транспорт'],
		['ARAL Tankstelle', 'Авто'],
		['Apotheke am Markt', 'Здоровье'],
		['ROSSMANN', 'Красота и уход'],
		['dm-drogerie markt', 'Красота и уход'],
		['Müller', 'Красота и уход'],
		['PRIMARK', 'Одежда и обувь'],
		['Saturn', 'Техника'],
		['TEDi', 'Дом и быт'],
		['Fressnapf', 'Питомцы']
	])('«%s» → %s', (merchant, category) => {
		expect(name(merchant)).toBe(category);
	});

	it('незнакомый магазин — без категории', () => {
		expect(name('XYZ LLC')).toBeNull();
	});

	it('«кому» в названии не считается: Mama Manana — не Семья', () => {
		expect(name('MAMA MANANA')).not.toBe('Семья');
	});

	it('своя подсказка важнее словаря сетей', () => {
		const own = cats.map((c) =>
			c.name === 'Подарки' ? { ...c, keywords: [...c.keywords, 'silpo'] } : c
		);
		expect(name('SILPO', own)).toBe('Подарки');
	});

	it('выученное латиницей слово ловит магазин напрямую', () => {
		const own = cats.map((c) =>
			c.name === 'Развлечения' ? { ...c, keywords: [...c.keywords, 'xyz'] } : c
		);
		expect(name('XYZ LLC', own)).toBe('Развлечения');
	});
});

describe('время оплаты из команды', () => {
	const now = new Date('2026-12-31T10:50:00Z');

	it.each([
		['2026-12-31T10:47:12+01:00', '2026-12-31T09:47:12.000Z'],
		['2026-12-31T09:47:12Z', '2026-12-31T09:47:12.000Z'],
		[' 2026-12-31T10:47:12.345+01:00 ', '2026-12-31T09:47:12.345Z'],
		['2026-12-31', '2026-12-31T00:00:00.000Z']
	])('ISO 8601 «%s» — как есть', (raw, iso) => {
		expect(paymentDate(raw, now)?.toISOString()).toBe(iso);
	});

	it.each([
		// формат телефона: «01.12.26» JavaScript прочёл бы как 12 января
		'01.12.26, 10:47',
		'31.12.26, 10:47',
		'31 груд. 2026 р. о 10:47',
		'Dec 31, 2026 at 10:47 AM',
		'2026-13-45T99:99',
		'',
		'   ',
		undefined,
		// сбитые часы и слишком старая очередь
		'2027-01-02T10:00:00Z',
		'2025-01-01T10:00:00Z'
	])('«%s» — не отказ, а время прихода', (raw) => {
		expect(paymentDate(raw, now)).toBeUndefined();
	});
});

describe('номер оплаты', () => {
	it.each(['20261231104712345', 'test-1', 'op_1.2:3'])('«%s» по образцу — как есть', (id) => {
		expect(paymentKey(id, '3,76 €', 'REWE')).toBe(id);
	});

	it('пробелы по краям не мешают', () => {
		expect(paymentKey('  20261231104712345\n', '1')).toBe('20261231104712345');
	});

	it('не по образцу — склеиваем с суммой и магазином: две оплаты за минуту не сольются', () => {
		const a = paymentKey('31.12.26, 10:47', '3,76 €', 'REWE');
		const b = paymentKey('31.12.26, 10:47', '1,20 €', 'Bäckerei');
		expect(a).toBe('31.12.26, 10:47|3,76 €|REWE');
		expect(b).not.toBe(a);
		// тот же файл второй раз — тот же ключ: повтор не запишется
		expect(paymentKey('31.12.26, 10:47', '3,76 €', 'REWE')).toBe(a);
	});

	it('переносы и управляющие символы — в пробел или прочь', () => {
		expect(paymentKey('31 груд.\n2026\u0000', 5)).toBe('31 груд. 2026|5|');
	});

	it.each(['', '   ', '\u0000\n'])('пустой «%s» — null', (id) => {
		expect(paymentKey(id, '1')).toBeNull();
	});
});

describe('токен', () => {
	it('случайный, 256 бит, с приставкой ft_', () => {
		const a = newToken();
		expect(a).toMatch(/^ft_[A-Za-z0-9_-]{43}$/);
		expect(newToken()).not.toBe(a);
	});
	it('в базе — SHA-256, сам токен не хранится', () => {
		const token = newToken();
		expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashToken(token)).not.toContain(token.slice(3));
	});
	it('из заголовка — только Bearer ft_…', () => {
		const token = newToken();
		expect(bearerToken(`Bearer ${token}`)).toBe(token);
		expect(bearerToken(`bearer  ${token} `)).toBe(token);
		expect(bearerToken(token)).toBeNull();
		expect(bearerToken('Bearer abc')).toBeNull();
		expect(bearerToken(null)).toBeNull();
	});
});

describe('запись оплаты', () => {
	let t: ReturnType<typeof setup>;
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		t = setup();
	});
	afterEach(() => {
		expect(t.tg.problems).toEqual([]);
		vi.restoreAllMocks();
	});

	const payer = (over: Partial<Payer> = {}): Payer => ({
		id: t.userId,
		tz: 'Europe/Kyiv',
		country: 'UA',
		telegramIds: [BigInt(TG_ID)],
		...over
	});
	const pay = (p: Partial<Payment> = {}, who = payer()) =>
		recordPayment(t.mem.store, t.bot.api, who, {
			id: 'op-1',
			amount: '₴75.00',
			merchant: 'ATB-MARKET',
			date: new Date('2026-12-30T12:25:00Z'),
			...p
		});

	it('расход с категорией, описанием и карточкой в Telegram', async () => {
		const result = await pay();
		expect(result.ok).toBe(true);
		const tx = t.lastTx();
		expect(tx).toMatchObject({
			type: 'EXPENSE',
			amount: 7500,
			note: 'ATB-Market',
			country: 'UA',
			currency: 'UAH',
			source: 'APPLE_PAY',
			externalId: 'op-1',
			categoryId: t.cat('Продукты').id,
			accountId: t.acc('Карта').id
		});

		const card = t.tg.lastSent();
		expect(card.chat_id).toBe(TG_ID);
		expect(card.text).toContain('📲 <i>Оплата Apple Pay</i>');
		expect(card.text).toContain('−75 ₴');
		expect(card.text).toContain('Продукты');
		expect(card.text).toContain('📝 ATB-Market');
		expect(callbacks(card)).toContain(`del:${tx.id}`);
	});

	it('та же операция второй раз — не пишется и не присылается', async () => {
		await pay();
		const again = await pay({ amount: '₴80.00' });
		expect(again).toMatchObject({ ok: true, duplicate: true });
		expect(t.mem.txs.filter((x) => x.externalId === 'op-1')).toHaveLength(1);
		expect(t.lastTx().amount).toBe(7500);
		expect(t.tg.sent()).toHaveLength(1);
	});

	it('пришла дважды одновременно — одна запись, обе «ок»', async () => {
		const [a, b] = await Promise.all([pay(), pay()]);
		expect(a.ok && b.ok).toBe(true);
		expect(t.mem.txs.filter((x) => x.externalId === 'op-1')).toHaveLength(1);
	});

	it('незнакомый магазин — без категории, бот просит выбрать и запоминает слово', async () => {
		await pay({ merchant: 'XYZ STORE' });
		const tx = t.lastTx();
		expect(tx.categoryId).toBeNull();
		const card = t.tg.lastSent();
		expect(card.text).toContain('без категорії');
		expect(card.text).toContain("запам'ятаю слово «xyz»");

		const fun = t.cat('Развлечения');
		expect(buttons(card).some((b) => b.callback_data === `sc:${tx.id}:${fun.id}`)).toBe(true);
		await t.tap(`sc:${tx.id}:${fun.id}`);
		expect(t.lastTx().categoryId).toBe(fun.id);

		// следующая оплата там же — уже с категорией
		await pay({ id: 'op-2', merchant: 'XYZ STORE' });
		expect(t.lastTx().categoryId).toBe(fun.id);
	});

	it('оплата в другой валюте — в страну этой валюты, и бот об этом пишет', async () => {
		await pay({ amount: '12,50 €', merchant: 'BILLA' });
		expect(t.lastTx()).toMatchObject({ amount: 1250, country: 'DE', currency: 'EUR' });
		expect(t.tg.lastText()).toContain('Записав у країну, де платив');
	});

	it('счёт — по названию карты в Wallet', async () => {
		const privat = t.mem.addAccount(t.userId, 'Приват', { type: 'CARD' });
		await pay({ card: 'Privat Visa' });
		expect(t.lastTx().accountId).toBe(privat.id);
		await pay({ id: 'op-2', card: 'Apple Card' });
		expect(t.lastTx().accountId).toBe(t.acc('Карта').id);
	});

	it('без даты — сейчас', async () => {
		const before = Date.now();
		await pay({ date: undefined });
		expect(t.lastTx().occurredAt.getTime()).toBeGreaterThanOrEqual(before);
	});

	it('без Telegram — записывает молча', async () => {
		const result = await pay({}, payer({ telegramIds: [] }));
		expect(result.ok).toBe(true);
		expect(t.tg.sent()).toHaveLength(0);
	});

	it('Telegram не ответил — запись всё равно есть', async () => {
		t.tg.fail('sendMessage', 'Forbidden: bot was blocked by the user', { code: 403, times: 5 });
		const result = await pay();
		expect(result.ok).toBe(true);
		expect(t.lastTx().externalId).toBe('op-1');
	});

	it('непонятная сумма — ошибка, ничего не пишем', async () => {
		const result = await pay({ amount: 'бесплатно' });
		expect(result).toMatchObject({ ok: false, status: 422 });
		expect(t.mem.txs.some((x) => x.externalId === 'op-1')).toBe(false);
	});
});
