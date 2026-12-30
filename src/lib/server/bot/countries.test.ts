/**
 * Учёт по странам в боте: сменил страну — бот пишет и показывает только её
 * записи, в её валюте. Настоящий бот, хранилище в памяти, поддельный Telegram.
 * Курс «за $1» в тестах: гривна 40, злотый 4, евро 0,9 (memory-store.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS } from './ui.ts';
import { T } from './render.ts';
import { callbacks, setup } from './testing/harness.ts';
import { formatMoney } from '../../money.ts';

/** Вторник 17 ноября 2026, 14:00 по Киеву. */
const NOW = new Date('2026-11-17T12:00:00Z');
const uah = (n: number) => n * 100;
const m = (n: number, code = 'UAH') => formatMoney(uah(n), { code });

let t: ReturnType<typeof setup>;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	t = setup();
});

afterEach(() => {
	expect(t.tg.problems).toEqual([]);
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const user = () => t.mem.users.get(t.userId)!;

/** В Украине уже есть траты — в Польше их не должно быть видно. */
function seedUkraine() {
	t.mem.addTx(t.userId, {
		amount: uah(1_000),
		occurredAt: new Date('2026-11-16T09:00:00Z'),
		categoryId: t.cat('Продукты').id
	});
}

describe('«🌍 Країна»', () => {
	it('показывает, где ведётся учёт, и меняет страну кнопкой', async () => {
		await t.send(ACTIONS.country.label);
		const msg = t.tg.lastSent();
		expect(msg.text).toContain('🌍 Зараз: <b>🇺🇦 Україна · ₴ українська гривня</b>');
		expect(callbacks(msg)).toContain('cty:PL');
		expect(callbacks(msg)).not.toContain('cty:UA');

		await t.tap('cty:PL');
		expect(user().country).toBe('PL');
		expect(t.tg.lastEdit().text).toContain('✅ Тепер: <b>🇵🇱 Польща · zł польський злотий</b>');
	});

	it('с новой страной — и её часовой пояс: дни и отчёты по местному времени', async () => {
		expect(user().tz).toBe('Europe/Kyiv');
		await t.send('країна США');
		expect(user().tz).toBe('America/New_York');
		// 12:00 UTC — в Нью-Йорке 07:00
		expect(t.tg.lastText()).toContain('🕐 Місцевий час: <b>07:00</b> (UTC−5)');
		await t.tap('cty:PL');
		expect(user().tz).toBe('Europe/Warsaw');
	});

	it('словами: «країна Німеччина», «страна польша»', async () => {
		await t.send('країна Німеччина');
		expect(user().country).toBe('DE');
		await t.send('страна польша');
		expect(user().country).toBe('PL');
		expect(t.tg.lastText()).toContain('🇵🇱 Польща');
		// это не запись
		expect(t.mem.txs).toHaveLength(0);
	});

	it('неизвестная страна — подсказка, страна не меняется', async () => {
		await t.send('країна Атлантида');
		expect(t.tg.lastText()).toBe(T.unknownCountry);
		expect(user().country).toBe('UA');
	});

	it('чужая кнопка — не меняет', async () => {
		await t.tap('cty:XX');
		expect(t.tg.lastAnswer().text).toBe(T.staleButton);
		expect(user().country).toBe('UA');
	});
});

describe('в другой стране — только её записи, в её валюте', () => {
	beforeEach(async () => {
		seedUkraine();
		await t.send('страна польша');
	});

	it('новая запись — в злотых и в Польше', async () => {
		await t.send('250 продукти');
		const tx = t.mem.txs.at(-1)!;
		expect(tx).toMatchObject({ amount: uah(250), country: 'PL', currency: 'PLN' });
		const text = t.tg.lastText();
		expect(text).toContain(`<b>−${m(250, 'PLN')}</b> · 🍏 Продукты`);
		// за месяц на продукты — только польские 250, без украинских 1 000 ₴
		expect(text).toContain(`<b>${m(250, 'PLN')}</b>`);
	});

	it('день, месяц и счета — без украинских записей', async () => {
		await t.send('250 продукти');
		// месяц считается до «сейчас» — пусть пройдёт минута после записи
		vi.setSystemTime(new Date(NOW.getTime() + 60_000));
		await t.send(ACTIONS.today.label);
		expect(t.tg.lastText()).toContain(`🔴 Витрати: <b>${m(250, 'PLN')}</b>`);

		await t.send(ACTIONS.month.label);
		const month = t.tg.lastText();
		expect(month).toContain(`🔴 Витрати: <b>${m(250, 'PLN')}</b>`);
		expect(month).not.toContain('₴');

		await t.send(ACTIONS.balance.label);
		const balance = t.tg.lastText();
		expect(balance).toContain('💳 <b>Рахунки</b> · 🇵🇱 Польща');
		expect(balance).toContain(`💰 Усього: <b>−${m(250, 'PLN')}</b>`);
	});

	it('история — только польские записи', async () => {
		await t.send('250 продукти');
		await t.send(ACTIONS.last.label);
		const text = t.tg.lastText();
		expect(text).toContain(m(250, 'PLN'));
		expect(text).not.toContain(m(1_000));
	});

	it('цель $100 — в злотых, отложенное — тоже', async () => {
		await t.send('нз 100');
		expect(t.mem.txs.at(-1)).toMatchObject({ type: 'TRANSFER', currency: 'PLN' });
		// $100 по 4 zł = 400 zł
		expect(t.tg.lastText()).toContain(`відкладено <b>$25 з $100</b> — ще ${m(300, 'PLN')}`);

		await t.send(ACTIONS.advice.label);
		expect(t.tg.lastText()).toContain(
			`🎯 Ціль — <b>$100 на місяць</b>: ${m(400, 'PLN')} за курсом ${m(4, 'PLN')} за $1`
		);
	});

	it('вернулся домой — снова гривна и украинские записи', async () => {
		await t.send('250 продукти');
		await t.send('країна Україна');
		vi.setSystemTime(new Date(NOW.getTime() + 60_000));
		await t.send(ACTIONS.today.label);
		expect(t.tg.lastText()).toContain('Операцій поки немає');
		await t.send(ACTIONS.month.label);
		expect(t.tg.lastText()).toContain(`🔴 Витрати: <b>${m(1_000)}</b>`);
	});
});
