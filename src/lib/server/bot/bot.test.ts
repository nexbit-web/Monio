/**
 * Бот целиком: настоящие обработчики, хранилище в памяти, поддельный Telegram.
 * Каждый тест — то, что человек делает в чате. После каждого теста проверяем,
 * что все ответы бота прошли правила Telegram и контрастности (tg.problems).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '../../money.ts';
import { FAILED, HELP, NOT_LINKED, NO_AMOUNT, ONLY_TEXT, UNKNOWN_COMMAND } from './render.ts';
import { ACTIONS, COMMAND_ORDER, MAIN_ROWS, SETTINGS_ROWS } from './ui.ts';
import { DEPOSIT_PENDING, PENDING_TTL_MS } from './bot.ts';
import {
	TG_ID,
	buttons,
	callbacks,
	keyboardRows,
	setup,
	stickerUpdate
} from './testing/harness.ts';

/** 3 ноября 2026, 14:00 по Киеву (UTC+2). */
const NOW = new Date('2026-11-03T12:00:00Z');
const at = (iso: string) => new Date(iso);
const labels = (rows: (keyof typeof ACTIONS)[][]) =>
	rows.map((r) => r.map((id) => ACTIONS[id].label));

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

const link = () => t.mem.links.get(BigInt(TG_ID))!;

// ── Доступ и привязка ───────────────────────────────────────────────────

describe('доступ', () => {
	it('в группе бот молчит и ничего не записывает', async () => {
		await t.send('250 кофе', { group: true });
		expect(t.tg.calls).toEqual([]);
		expect(t.mem.txs).toHaveLength(0);
	});

	it('без привязки — объясняет, как привязать, и убирает клавиатуру', async () => {
		t = setup({ linked: false });
		await t.send('250 кофе');
		expect(t.tg.lastText()).toBe(NOT_LINKED);
		expect(t.tg.lastSent().reply_markup).toEqual({ remove_keyboard: true });
		expect(t.mem.txs).toHaveLength(0);
	});

	it('без привязки нажатие кнопки не висит: отвечаем на нажатие', async () => {
		t = setup({ linked: false });
		await t.tap('v:abc');
		expect(t.tg.answers()).toHaveLength(1);
		expect(t.tg.lastText()).toBe(NOT_LINKED);
	});

	it('/start с кодом из FinTrack привязывает, создаёт категории и даёт клавиатуру', async () => {
		t = setup({ linked: false });
		const fresh = t.mem.addUser({ initialized: false });
		t.mem.addCode('code123', fresh, new Date(Date.now() + 60_000));

		await t.send('/start code123');

		expect(link().userId).toBe(fresh);
		expect(t.mem.codes.size).toBe(0);
		expect(t.mem.categories.filter((c) => c.userId === fresh).length).toBeGreaterThan(10);
		expect(t.tg.lastText()).toContain("акаунт прив'язано");
		expect(keyboardRows(t.tg.lastSent())).toEqual(labels(MAIN_ROWS));
	});

	it('новый Telegram в аккаунте — уже привязанные получают предупреждение', async () => {
		const other = 5555;
		t.mem.addCode('code2', t.userId, new Date(Date.now() + 60_000));
		await t.send('/start code2', { from: other });

		expect(t.mem.links.get(BigInt(other))?.userId).toBe(t.userId);
		const alert = t.tg.sent().find((m) => m.chat_id === TG_ID);
		expect(alert?.text).toContain("під'єднали ще один Telegram");
		expect(alert?.text).toContain('Хто: Тест @tester');
		expect(alert?.text).toContain("відв'яжи його");
		const welcome = t.tg.sent().find((m) => m.chat_id === other);
		expect(welcome?.text).toContain("акаунт прив'язано");
	});

	it('первая привязка — предупреждать некого', async () => {
		t = setup({ linked: false });
		t.mem.addCode('code3', t.userId, new Date(Date.now() + 60_000));
		await t.send('/start code3');
		expect(t.tg.sent()).toHaveLength(1);
	});

	it('чужой Telegram без кода ничего не видит и не может записать', async () => {
		await t.send('250 кофе', { from: 9999 });
		await t.send('/balance', { from: 9999 });
		await t.send('/last', { from: 9999 });
		expect(t.mem.txs).toHaveLength(0);
		for (const m of t.tg.sent()) expect(m.text).toBe(NOT_LINKED);
	});

	it('код нельзя использовать дважды', async () => {
		t = setup({ linked: false });
		t.mem.addCode('once', t.userId, new Date(Date.now() + 60_000));
		await t.send('/start once');
		await t.send('/start once', { from: 7777 });
		expect(t.mem.links.has(7777n)).toBe(false);
		expect(t.tg.lastText()).toContain('Посилання застаріло');
	});

	it('/start с просроченным кодом — не привязывает', async () => {
		t = setup({ linked: false });
		t.mem.addCode('old', t.userId, new Date(Date.now() - 1));
		await t.send('/start old');
		expect(t.mem.links.size).toBe(0);
		expect(t.tg.lastText()).toContain('Посилання застаріло');
	});

	it('/start у привязанного — помощь и клавиатура', async () => {
		await t.send('/start');
		expect(t.tg.lastText()).toContain('З поверненням');
		expect(t.tg.lastText()).toContain(HELP);
		expect(keyboardRows(t.tg.lastSent())).toEqual(labels(MAIN_ROWS));
	});
});

// ── Запись текстом ──────────────────────────────────────────────────────

describe('запись одним сообщением', () => {
	it('«250 продукты» — расход в Продуктах с основного счёта', async () => {
		await t.send('250 продукты');

		const tx = t.lastTx();
		expect(tx).toMatchObject({
			type: 'EXPENSE',
			amount: 25000,
			categoryId: t.cat('Продукты').id,
			accountId: t.acc('Карта').id,
			// «продукты» — это название категории, в описании оно лишнее
			note: null,
			source: 'TELEGRAM'
		});
		expect(tx.occurredAt.getTime()).toBe(NOW.getTime());

		const card = t.tg.lastSent();
		expect(card.text).toContain(`✅ <b>−${formatMoney(25000)}</b> · 🍏 Продукты`);
		expect(card.text).toContain('💳 Карта · сьогодні, 14:00');
		expect(card.text).toContain(`У листопаді на «Продукты»: <b>${formatMoney(25000)}</b>`);
		expect(callbacks(card)).toEqual([
			`cats:${tx.id}`,
			`accs:${tx.id}`,
			`ed:${tx.id}`,
			`del:${tx.id}`
		]);
		expect(buttons(card).find((b) => b.callback_data === `del:${tx.id}`)?.style).toBe('danger');
	});

	it('отвечает быстро: пять обращений к базе, три из них параллельно, одно сообщение', async () => {
		t.mem.resetCalls();
		await t.send('250 продукты');
		expect(t.mem.calls).toEqual({
			link: 1,
			categories: 1,
			accounts: 1,
			spentByCategory: 1,
			createTx: 1
		});
		expect(t.tg.methods()).toEqual(['sendMessage']);
	});

	it('несколько записей подряд — привязку спрашиваем у базы раз в минуту', async () => {
		t.mem.resetCalls();
		await t.send('250 продукты');
		await t.send('65 кофе');
		await t.send('180 такси');
		expect(t.mem.calls.link).toBe(1);
		expect(t.mem.txs).toHaveLength(3);

		vi.setSystemTime(NOW.getTime() + 61_000);
		await t.send('40 вода');
		expect(t.mem.calls.link).toBe(2);
	});

	it('отвязку в FinTrack бот замечает не позже чем через минуту', async () => {
		await t.send('250 продукты');
		t.mem.links.clear();
		vi.setSystemTime(NOW.getTime() + 61_000);
		await t.send('65 кофе');
		expect(t.tg.lastText()).toBe(NOT_LINKED);
		expect(t.mem.txs).toHaveLength(1);
	});

	it('траты месяца в карточке — вместе с новой записью', async () => {
		t.mem.addTx(t.userId, {
			amount: 100000,
			occurredAt: at('2026-11-01T10:00:00Z'),
			categoryId: t.cat('Продукты').id
		});
		await t.send('250 атб');
		expect(t.tg.lastText()).toContain(`на «Продукты»: <b>${formatMoney(125000)}</b>`);
	});

	it('лимит категории: полоска и предупреждение о превышении', async () => {
		t.cat('Продукты').monthlyBudget = 100000;
		t.mem.addTx(t.userId, {
			amount: 90000,
			occurredAt: at('2026-11-02T10:00:00Z'),
			categoryId: t.cat('Продукты').id
		});
		await t.send('250 продукты');
		const text = t.tg.lastText();
		expect(text).toContain(`<b>${formatMoney(115000)}</b> з ${formatMoney(100000)}`);
		expect(text).toContain('▰▰▰▰▰▰▰▰▰▰ 115%');
		expect(text).toContain(`⚠️ Ліміт перевищено на ${formatMoney(15000)}`);
	});

	it('«+30000 зарплата» — доход', async () => {
		await t.send('+30000 зарплата');
		expect(t.lastTx()).toMatchObject({
			type: 'INCOME',
			amount: 3000000,
			categoryId: t.cat('Зарплата').id
		});
		expect(t.tg.lastText()).toContain(`<b>+${formatMoney(3000000)}</b> · 💼 Зарплата`);
		expect(t.tg.lastText()).not.toContain('У листопаді');
	});

	it('«зарплата 30000» без плюса — всё равно доход', async () => {
		await t.send('зарплата 30000');
		expect(t.lastTx()).toMatchObject({ type: 'INCOME', categoryId: t.cat('Зарплата').id });
	});

	it('«вчера такси 180» — на сутки раньше, Транспорт', async () => {
		await t.send('вчера такси 180');
		const tx = t.lastTx();
		expect(tx.occurredAt.toISOString()).toBe('2026-11-02T12:00:00.000Z');
		expect(tx).toMatchObject({ amount: 18000, categoryId: t.cat('Транспорт').id, note: 'такси' });
		expect(t.tg.lastText()).toContain('вчора, 14:00');
	});

	it('время берётся из сообщения: отправленное, пока бот был выключен, — не «сейчас»', async () => {
		const sentAt = Math.floor(at('2026-11-03T06:30:00Z').getTime() / 1000);
		await t.send('65 кофе', { date: sentAt });
		expect(t.lastTx().occurredAt.toISOString()).toBe('2026-11-03T06:30:00.000Z');
	});

	it('«250 кофе нал» — с наличных, слово счёта не попадает в комментарий', async () => {
		await t.send('250 кофе нал');
		expect(t.lastTx()).toMatchObject({
			accountId: t.acc('Наличные').id,
			categoryId: t.cat('Кафе и рестораны').id,
			note: 'кофе'
		});
		expect(t.tg.lastText()).toContain('💵 Наличные');
	});

	it('«250 грн кофе» — валюта не попадает в комментарий', async () => {
		await t.send('250 грн кофе');
		expect(t.lastTx()).toMatchObject({ amount: 25000, note: 'кофе' });
	});

	// примеры из подсказок бота — по-украински — и те же по-русски
	it.each([
		['250 продукти', 'Продукты', 'Карта', 0],
		['кава 65', 'Кафе и рестораны', 'Карта', 0],
		['вчора таксі 180', 'Транспорт', 'Карта', 1],
		['250 обід готівка', 'Кафе и рестораны', 'Наличные', 0],
		['250 кава картка', 'Кафе и рестораны', 'Карта', 0],
		['250 продукты', 'Продукты', 'Карта', 0],
		['позавчера обед 300 нал', 'Кафе и рестораны', 'Наличные', 2]
	])('«%s» → %s, счёт %s', async (text, category, account, daysAgo) => {
		await t.send(text);
		const tx = t.lastTx();
		expect(tx).toMatchObject({ categoryId: t.cat(category).id, accountId: t.acc(account).id });
		expect(tx.occurredAt.getTime()).toBe(NOW.getTime() - daysAgo * 86_400_000);
	});

	it('только сумма — без категории, категории кнопками сразу под записью', async () => {
		await t.send('250');
		const tx = t.lastTx();
		expect(tx.categoryId).toBeNull();

		const card = t.tg.lastSent();
		expect(card.text).toContain('❓ <b>−');
		expect(card.text).toContain('без категорії');
		expect(card.text).toContain('👇 Обери категорію');
		const expense = t.mem.categories.filter((c) => c.userId === t.userId && c.kind === 'EXPENSE');
		expect(callbacks(card)).toEqual([
			...expense.map((c) => `sc:${tx.id}:${c.id}`),
			`tt:${tx.id}`,
			`ed:${tx.id}`,
			`del:${tx.id}`
		]);
	});

	it('незнакомое слово — обещает запомнить его', async () => {
		await t.send('250 чебуреки');
		expect(t.lastTx().categoryId).toBeNull();
		expect(t.tg.lastText()).toContain("і я запам'ятаю слово «чебуреки»");
	});

	it('«сегодня 250 кофе» — запись, а не отчёт за сегодня', async () => {
		await t.send('сегодня 250 кофе');
		expect(t.mem.txs).toHaveLength(1);
	});

	it('без суммы — подсказка, ничего не записано', async () => {
		await t.send('привет');
		expect(t.tg.lastText()).toBe(NO_AMOUNT);
		expect(t.mem.txs).toHaveLength(0);
	});

	it('HTML в комментарии экранируется', async () => {
		await t.send('250 <b>торт</b> M&M');
		expect(t.tg.lastText()).toContain('📝 &lt;b&gt;торт&lt;/b&gt; M&amp;M');
	});

	it('нет ни одного счёта — просит создать', async () => {
		for (const a of t.mem.accounts) a.archived = true;
		await t.send('250 кофе');
		expect(t.tg.lastText()).toContain('Немає жодного активного рахунку');
		expect(t.mem.txs).toHaveLength(0);
	});
});

// ── Ввод кнопками ───────────────────────────────────────────────────────

describe('💰 Внести — деньги, которые просто есть', () => {
	it('«внести 5000» — на основной счёт, без категории, остаток растёт', async () => {
		const card = t.acc('Карта');
		card.openingBalance = 100000;
		await t.send('внести 5000');
		expect(t.lastTx()).toMatchObject({
			type: 'DEPOSIT',
			amount: 500000,
			accountId: card.id,
			categoryId: null,
			note: null
		});
		const msg = t.tg.lastSent();
		expect(msg.text).toContain(`✅ <b>+${formatMoney(500000)}</b> · 💰 Внесено`);
		expect(msg.text).toContain(`Тепер на «Карта»: <b>${formatMoney(600000)}</b>`);
		expect(msg.text).toContain('Не дохід');
		// ни категорий, ни «это доход»: только счёт, правка и удаление
		expect(callbacks(msg).map((c) => c.split(':')[0])).toEqual(['accs', 'ed', 'del']);
	});

	it('это не доход: в итогах месяца его нет, а в остатках — есть', async () => {
		await t.send('внести 5000');
		await t.send('📅 Місяць');
		expect(t.tg.lastText()).toContain(`🟢 Доходи: <b>${formatMoney(0)}</b>`);
		await t.send('💳 Рахунки');
		expect(t.tg.lastText()).toContain(`💳 Карта — <b>${formatMoney(500000)}</b>`);
	});

	it.each([
		['вніс 2000 готівка', 'Наличные'],
		['внесла 2000 на картку', 'Карта'],
		['2000 внести наличными', 'Наличные']
	])('«%s» — на счёт, названный словом', async (text, account) => {
		await t.send(text);
		expect(t.lastTx()).toMatchObject({
			type: 'DEPOSIT',
			amount: 200000,
			accountId: t.acc(account).id,
			note: null
		});
	});

	it('кнопка «💰 Внести» → сумма следующим сообщением', async () => {
		await t.send('💰 Внести');
		expect(link().pendingCategoryId).toBe(DEPOSIT_PENDING);
		expect(t.tg.lastText()).toContain('<b>Внести гроші</b>');
		expect(callbacks(t.tg.lastSent())).toEqual(['unpick']);

		await t.send('3000 з конверта');
		expect(t.lastTx()).toMatchObject({ type: 'DEPOSIT', amount: 300000, note: 'з конверта' });
		expect(link().pendingCategoryId).toBeNull();

		// дальше — обычные записи
		await t.send('250 кава');
		expect(t.lastTx().type).toBe('EXPENSE');
	});

	it('передумал — «✕ Скасувати», и сумма снова обычная трата', async () => {
		await t.send('💰 Внести');
		await t.tap('unpick');
		expect(link().pendingCategoryId).toBeNull();
		await t.send('250 кава');
		expect(t.lastTx().type).toBe('EXPENSE');
	});

	it('«внесок за квартиру» и «поповнив телефон» — это траты, а не внесение', async () => {
		await t.send('внесок за квартиру 500');
		expect(t.lastTx().type).toBe('EXPENSE');
		await t.send('поповнив телефон 100');
		expect(t.lastTx().type).toBe('EXPENSE');
	});

	it('у внесения нет категории: «это доход» и выбор категории не срабатывают', async () => {
		await t.send('внести 5000');
		const tx = t.lastTx();
		const salary = t.cat('Зарплата', 'INCOME');
		await t.tap(`tt:${tx.id}`);
		await t.tap(`sc:${tx.id}:${salary.id}`);
		expect(t.lastTx()).toMatchObject({ type: 'DEPOSIT', categoryId: null });
	});

	it('счёт внесения можно поменять кнопкой', async () => {
		await t.send('внести 5000');
		const cash = t.acc('Наличные');
		await t.tap(`sa:${t.lastTx().id}:${cash.id}`);
		expect(t.lastTx().accountId).toBe(cash.id);
		expect(t.tg.lastEdit().text).toContain('💰 Внесено');
	});
});

describe('ввод кнопками «− Витрата» / «+ Дохід»', () => {
	it('«− Витрата» — категории расходов кнопками', async () => {
		await t.send('− Витрата');
		const msg = t.tg.lastSent();
		expect(msg.text).toContain('<b>Витрата</b>');
		const expense = t.mem.categories.filter((c) => c.userId === t.userId && c.kind === 'EXPENSE');
		expect(callbacks(msg)).toEqual([...expense.map((c) => `pick:${c.id}`), 'unpick']);
	});

	it('«+ Дохід» — категории доходов', async () => {
		await t.send('+ Дохід');
		const income = t.mem.categories.filter((c) => c.userId === t.userId && c.kind === 'INCOME');
		expect(callbacks(t.tg.lastSent())).toEqual([...income.map((c) => `pick:${c.id}`), 'unpick']);
	});

	it('категория → сумма → запись в эту категорию, даже если слова о другом', async () => {
		const cafe = t.cat('Кафе и рестораны');
		await t.tap(`pick:${cafe.id}`);
		expect(link().pendingCategoryId).toBe(cafe.id);
		expect(t.tg.lastEdit().text).toContain('скільки?');
		expect(callbacks(t.tg.lastEdit())).toEqual(['ask:E', 'unpick']);

		await t.send('320 такси');
		expect(t.lastTx()).toMatchObject({ categoryId: cafe.id, note: 'такси', amount: 32000 });
		expect(link().pendingCategoryId).toBeNull();
	});

	it('выбор категории забывается через 15 минут', async () => {
		await t.tap(`pick:${t.cat('Продукты').id}`);
		vi.setSystemTime(NOW.getTime() + PENDING_TTL_MS + 60_000);
		await t.send('100 такси');
		expect(t.lastTx().categoryId).toBe(t.cat('Транспорт').id);
	});

	it('«✕ Отмена» — сумму больше не ждём, сообщение убираем', async () => {
		await t.tap(`pick:${t.cat('Продукты').id}`);
		await t.tap('unpick');
		expect(link().pendingCategoryId).toBeNull();
		expect(t.tg.methods()).toContain('deleteMessage');
	});

	it('«‹ Другая категория» — снова список, прежний выбор сброшен', async () => {
		await t.tap(`pick:${t.cat('Продукты').id}`);
		await t.tap('ask:E');
		expect(link().pendingCategoryId).toBeNull();
		expect(callbacks(t.tg.lastEdit())[0]).toMatch(/^pick:/);
	});

	it('ушёл в другой раздел — выбор категории сброшен', async () => {
		await t.tap(`pick:${t.cat('Продукты').id}`);
		await t.send('📊 Сьогодні');
		expect(link().pendingCategoryId).toBeNull();
	});

	it('удалённая категория — просим выбрать заново', async () => {
		await t.tap('pick:c000000000000000000000000');
		expect(t.tg.lastAnswer().text).toContain('Категорію не знайдено');
	});
});

// ── Кнопки под записью ──────────────────────────────────────────────────

describe('кнопки под записью', () => {
	async function recorded(text: string) {
		await t.send(text);
		return t.lastTx();
	}

	it('выбор категории для новой записи — и бот запоминает слово', async () => {
		const tx = await recorded('250 чебуреки');
		const cafe = t.cat('Кафе и рестораны');
		await t.tap(`sc:${tx.id}:${cafe.id}`);

		expect(tx.categoryId).toBe(cafe.id);
		expect(cafe.keywords).toContain('чебуреки');
		expect(t.tg.lastAnswer().text).toBe("Запам'ятав: «чебуреки» → Кафе и рестораны");
		expect(t.tg.lastEdit().text).toContain('🍔 Кафе и рестораны');
		expect(callbacks(t.tg.lastEdit())[0]).toBe(`cats:${tx.id}`);

		// в следующий раз узнаёт сам
		await t.send('180 чебуреки');
		expect(t.lastTx().categoryId).toBe(cafe.id);
	});

	it('«Другое» тоже запоминаем — второй раз не спрашивает', async () => {
		const tx = await recorded('15 туалет');
		const other = t.cat('Другое', 'EXPENSE');
		await t.tap(`sc:${tx.id}:${other.id}`);
		expect(tx.categoryId).toBe(other.id);
		expect(other.keywords).toEqual(['туалет']);
		expect(t.tg.lastAnswer().text).toBe("Запам'ятав: «туалет» → Другое");

		await t.send('15 туалет');
		expect(t.lastTx().categoryId).toBe(other.id);
	});

	it('исправление узнанной категории слово не запоминает', async () => {
		const tx = await recorded('250 атб');
		const cafe = t.cat('Кафе и рестораны');
		const before = [...cafe.keywords];
		await t.tap(`sc:${tx.id}:${cafe.id}`);
		expect(cafe.keywords).toEqual(before);
		expect(t.tg.lastAnswer().text).toBe('🍔 Кафе и рестораны');
	});

	it('«🏷 Категория» — список, текущая подсвечена; «‹ Назад» — карточка', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`cats:${tx.id}`);
		const edit = t.tg.lastEdit();
		expect(edit.text).toContain('Обери нову категорію');
		const current = buttons(edit).find((b) => b.callback_data === `sc:${tx.id}:${tx.categoryId}`);
		expect(current?.style).toBe('primary');
		expect(callbacks(edit)).toContain(`v:${tx.id}`);

		await t.tap(`v:${tx.id}`);
		expect(callbacks(t.tg.lastEdit())).toEqual([
			`cats:${tx.id}`,
			`accs:${tx.id}`,
			`ed:${tx.id}`,
			`del:${tx.id}`
		]);
	});

	it('«↔️ Это доход» — расход становится доходом, предлагаем категории доходов', async () => {
		const tx = await recorded('250');
		await t.tap(`tt:${tx.id}`);
		expect(tx).toMatchObject({ type: 'INCOME', categoryId: null });
		expect(t.tg.lastAnswer().text).toBe('Тепер це дохід');
		const income = t.mem.categories.filter((c) => c.userId === t.userId && c.kind === 'INCOME');
		expect(callbacks(t.tg.lastEdit())).toEqual([
			...income.map((c) => `sc:${tx.id}:${c.id}`),
			`tt:${tx.id}`,
			`ed:${tx.id}`,
			`del:${tx.id}`
		]);
	});

	it('«💳 Счёт» — счета кнопками, выбор меняет счёт', async () => {
		const tx = await recorded('250 продукты');
		const cash = t.acc('Наличные');
		await t.tap(`accs:${tx.id}`);
		const markup = t.tg.calls.find((c) => c.method === 'editMessageReplyMarkup')!.payload;
		expect(callbacks(markup)).toEqual([
			`sa:${tx.id}:${t.acc('Карта').id}`,
			`sa:${tx.id}:${cash.id}`,
			`v:${tx.id}`
		]);

		await t.tap(`sa:${tx.id}:${cash.id}`);
		expect(tx.accountId).toBe(cash.id);
		expect(t.tg.lastAnswer().text).toBe('💵 Наличные');
		expect(t.tg.lastEdit().text).toContain('💵 Наличные');
	});

	it('«⏪ −1 день» — сдвигает на сутки', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`back:${tx.id}`);
		expect(tx.occurredAt.toISOString()).toBe('2026-11-02T12:00:00.000Z');
		expect(t.tg.lastEdit().text).toContain('вчора, 14:00');
	});

	it('«✕ Удалить» — удаляет; повторное нажатие — «уже удалено»', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`del:${tx.id}`);
		expect(t.mem.txs).toHaveLength(0);
		expect(t.tg.lastEdit().text).toContain(`❌ Видалено: <s>−${formatMoney(25000)}</s>`);
		expect(t.tg.lastEdit().reply_markup).toBeUndefined();

		await t.tap(`del:${tx.id}`);
		expect(t.tg.lastAnswer().text).toBe('Уже видалено');
	});

	it('перевод: правка и удаление', async () => {
		const tr = t.mem.addTx(t.userId, {
			type: 'TRANSFER',
			amount: 50000,
			occurredAt: NOW,
			toAccountId: t.acc('Наличные').id
		});
		await t.tap(`v:${tr.id}`);
		expect(t.tg.lastEdit().text).toContain('🔄 Переказ → Наличные');
		expect(callbacks(t.tg.lastEdit())).toEqual([`ed:${tr.id}`, `del:${tr.id}`]);
	});

	it('сообщение уже нельзя изменить — карточка приходит новым сообщением', async () => {
		const tx = await recorded('250 продукты');
		t.tg.reset();
		t.tg.fail('editMessageText', "Bad Request: message can't be edited");
		await t.tap(`v:${tx.id}`);
		expect(t.tg.lastText()).toContain('🍏 Продукты');
	});

	it('«message is not modified» — не ошибка', async () => {
		const tx = await recorded('250 продукты');
		t.tg.reset();
		t.tg.fail('editMessageText', 'Bad Request: message is not modified');
		await t.tap(`v:${tx.id}`);
		expect(t.tg.sent()).toEqual([]);
	});

	it('устаревшая кнопка — честный ответ, а не вечная загрузка', async () => {
		await t.tap('something-old');
		expect(t.tg.lastAnswer().text).toContain('Кнопка застаріла');
	});
});

describe('товары из словаря — без слов-подсказок', () => {
	it.each([
		['яблоки 45', 'Продукты', 'яблоки'],
		['45 яблука', 'Продукты', 'яблука'],
		['хліб 25', 'Продукты', 'хліб'],
		['булочка 18', 'Продукты', 'булочка'],
		['чай 30', 'Кафе и рестораны', 'чай'],
		['шкарпетки 150', 'Одежда и обувь', 'шкарпетки'],
		['куртка 2400', 'Одежда и обувь', 'куртка'],
		['порошок 200', 'Дом и быт', 'порошок'],
		['атб порошок 200', 'Дом и быт', 'атб порошок']
	])('«%s» → %s', async (text, category, note) => {
		await t.send(text);
		expect(t.lastTx()).toMatchObject({ type: 'EXPENSE', categoryId: t.cat(category).id, note });
		expect(t.tg.lastText()).not.toContain('Обери категорію');
	});

	it('«продал куртку 2000» — доход: «продал» сильнее товара', async () => {
		await t.send('продал куртку 2000');
		expect(t.lastTx()).toMatchObject({ type: 'INCOME', categoryId: t.cat('Продажа').id });
	});

	it('«-450 куртка» — явный минус, расход', async () => {
		await t.send('-450 куртка');
		expect(t.lastTx()).toMatchObject({ type: 'EXPENSE', categoryId: t.cat('Одежда и обувь').id });
	});

	it('поправил категорию — бот запомнил слово, и оно важнее словаря', async () => {
		await t.send('чай 30');
		const tx = t.lastTx();
		expect(tx.categoryId).toBe(t.cat('Кафе и рестораны').id);

		await t.tap(`sc:${tx.id}:${t.cat('Продукты').id}`);
		expect(t.cat('Продукты').keywords).toContain('чай');
		expect(t.tg.lastAnswer().text).toBe("Запам'ятав: «чай» → Продукты");

		await t.send('чай 25');
		expect(t.lastTx().categoryId).toBe(t.cat('Продукты').id);
	});
});

describe('кому купил: Семья и Благотворительность', () => {
	it.each([
		['сестрі куртка 2000', 'Семья', 'сестрі куртка'],
		['папе дал денег 500', 'Семья', 'папе дал денег'],
		['бабусі хліб 30', 'Семья', 'бабусі хліб'],
		['донат ЗСУ 300', 'Благотворительность', 'донат ЗСУ'],
		['хлеб для приюта 80', 'Благотворительность', 'хлеб для приюта']
	])('«%s» → %s', async (text, category, note) => {
		await t.send(text);
		expect(t.lastTx()).toMatchObject({ type: 'EXPENSE', categoryId: t.cat(category).id, note });
	});

	it('«від мами 500» — не расход на маму: бот спрашивает категорию', async () => {
		await t.send('від мами 500');
		expect(t.lastTx().categoryId).toBeNull();
	});

	it('перенёс «маме чебурек» в Кафе — запомнил «чебурек», а не «маме»', async () => {
		await t.send('маме чебурек 90');
		const tx = t.lastTx();
		expect(tx.categoryId).toBe(t.cat('Семья').id);

		await t.tap(`sc:${tx.id}:${t.cat('Кафе и рестораны').id}`);
		expect(t.cat('Кафе и рестораны').keywords).toContain('чебурек');
		expect(t.cat('Кафе и рестораны').keywords).not.toContain('маме');

		await t.send('маме чебурек 90');
		expect(t.lastTx().categoryId).toBe(t.cat('Семья').id);
		await t.send('чебурек 60');
		expect(t.lastTx().categoryId).toBe(t.cat('Кафе и рестораны').id);
	});
});

describe('описание без названия категории', () => {
	it.each([
		['продукты 250 атб', 'Продукты', 'атб'],
		['250 Продукты АТБ', 'Продукты', 'АТБ'],
		['250 продукти', 'Продукты', null],
		['продуктов на 300', 'Продукты', null],
		// без названия категории предлог повис — его тоже нет
		['250 за інтернет', 'Интернет и ТВ', null],
		['+30000 зарплата', 'Зарплата', null],
		['кафе 120 латте', 'Кафе и рестораны', 'латте'],
		// ключевое слово — не название: оно говорит, что именно купили
		['кава 65', 'Кафе и рестораны', 'кава'],
		['180 такси', 'Транспорт', 'такси']
	])('«%s» → %s, описание %s', async (text, category, note) => {
		await t.send(text);
		expect(t.lastTx()).toMatchObject({ categoryId: t.cat(category).id, note });
	});

	it('категорию выбрали кнопкой — её название тоже не попадает в описание', async () => {
		await t.tap(`pick:${t.cat('Продукты').id}`);
		await t.send('250 продукти хліб');
		expect(t.lastTx()).toMatchObject({ categoryId: t.cat('Продукты').id, note: 'хліб' });
	});

	it('без категории описание не трогаем', async () => {
		await t.send('250 чебуреки');
		expect(t.lastTx()).toMatchObject({ categoryId: null, note: 'чебуреки' });
	});
});

describe('✏️ Змінити — правка записи', () => {
	/** карточка записи — в сообщении 777 (так приходят нажатия в тестах) */
	const CARD = 777;

	async function recorded(text: string) {
		await t.send(text);
		return t.lastTx();
	}

	it('меню правки: сумма, описание, дата; «+1 день» — только если не в будущее', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ed:${tx.id}`);
		const menu = t.tg.lastEdit();
		expect(menu.text).toContain('✏️ <b>Що змінити?</b>');
		expect(callbacks(menu)).toEqual([`ea:${tx.id}`, `en:${tx.id}`, `back:${tx.id}`, `v:${tx.id}`]);

		const old = t.mem.addTx(t.userId, {
			type: 'EXPENSE',
			amount: 1000,
			occurredAt: at('2026-11-01T10:00:00Z')
		});
		await t.tap(`ed:${old.id}`);
		expect(callbacks(t.tg.lastEdit())).toContain(`fwd:${old.id}`);
	});

	it('новая сумма: карточка обновляется на месте, внизу — подтверждение', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		expect(t.tg.lastEdit().text).toContain('Надішли нову суму');
		expect(callbacks(t.tg.lastEdit())).toEqual([`ed:${tx.id}`]);
		expect(link().pendingEdit).toBe(`a:${tx.id}:${CARD}`);

		t.tg.reset();
		await t.send('320');
		expect(tx.amount).toBe(32000);
		expect(t.mem.txs).toHaveLength(1);
		expect(link().pendingEdit).toBeNull();

		const card = t.tg.lastEdit();
		expect(card).toMatchObject({ chat_id: TG_ID, message_id: CARD });
		expect(card.text).toContain(`<b>−${formatMoney(32000)}</b> · 🍏 Продукты`);
		expect(card.text).toContain(`на «Продукты»: <b>${formatMoney(32000)}</b>`);
		expect(callbacks(card)).toContain(`ed:${tx.id}`);

		const done = t.tg.lastSent();
		expect(done.text).toBe(`✅ Сума тепер <b>−${formatMoney(32000)}</b>`);
		expect(done.reply_parameters).toMatchObject({ message_id: CARD });
	});

	it.each(['1 250', '320 грн', '2к', '−320'])('сумма «%s» понимается', async (text) => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		await t.send(text);
		expect(t.mem.txs).toHaveLength(1);
		expect(tx.amount).not.toBe(25000);
	});

	it('вместо суммы — слова: подсказка, ждём дальше', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		await t.send('кава 65');
		expect(t.tg.lastText()).toContain('Не бачу суми');
		expect(tx.amount).toBe(25000);
		expect(t.mem.txs).toHaveLength(1);

		await t.send('300');
		expect(tx.amount).toBe(30000);
	});

	it('новое описание — как написано, даже если это слово кнопки', async () => {
		const tx = await recorded('250 атб');
		await t.tap(`en:${tx.id}`);
		const prompt = t.tg.lastEdit();
		expect(prompt.text).toContain('Надішли новий опис');
		expect(callbacks(prompt)).toEqual([`ec:${tx.id}`, `ed:${tx.id}`]);

		await t.send('історія');
		expect(tx.note).toBe('історія');
		expect(t.tg.lastText()).toBe('✅ Опис тепер: «історія»');
		expect(t.tg.lastEdit().text).toContain('📝 історія');
	});

	it('описание чистится от лишних пробелов, HTML не ломает', async () => {
		const tx = await recorded('250 атб');
		await t.tap(`en:${tx.id}`);
		await t.send('  хліб   <b>і</b> молоко ');
		expect(tx.note).toBe('хліб <b>і</b> молоко');
		expect(t.tg.lastText()).toContain('«хліб &lt;b&gt;і&lt;/b&gt; молоко»');
	});

	it('«🧹 Прибрати опис» — описание удаляется', async () => {
		const tx = await recorded('250 атб');
		await t.tap(`en:${tx.id}`);
		await t.tap(`ec:${tx.id}`);
		expect(tx.note).toBeNull();
		expect(t.tg.lastAnswer().text).toBe('Опис прибрано');
		expect(link().pendingEdit).toBeNull();
		// следующее сообщение — снова новая запись
		await t.send('100 кава');
		expect(t.mem.txs).toHaveLength(2);
	});

	it('нет описания — нечего прибирать', async () => {
		const tx = await recorded('250');
		await t.tap(`en:${tx.id}`);
		expect(callbacks(t.tg.lastEdit())).toEqual([`ed:${tx.id}`]);
	});

	it('передумал: «‹ Назад» отменяет — следующее сообщение снова новая запись', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		await t.tap(`ed:${tx.id}`);
		expect(link().pendingEdit).toBeNull();
		await t.send('100 кава');
		expect(t.mem.txs).toHaveLength(2);
		expect(tx.amount).toBe(25000);
	});

	it('любая другая кнопка тоже отменяет', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`en:${tx.id}`);
		await t.tap(`cats:${tx.id}`);
		expect(link().pendingEdit).toBeNull();
	});

	it('кнопка клавиатуры отменяет правку и делает своё', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`en:${tx.id}`);
		await t.send(ACTIONS.last.label);
		expect(t.tg.lastText()).toContain('Останні операції');
		expect(tx.note).toBeNull();
		expect(link().pendingEdit).toBeNull();
	});

	it('через 15 минут правку уже не ждём', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		vi.setSystemTime(NOW.getTime() + PENDING_TTL_MS + 1000);
		await t.send('320');
		expect(tx.amount).toBe(25000);
		expect(t.mem.txs).toHaveLength(2);
	});

	it('запись удалили, пока ждали, — говорим об этом', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		t.mem.txs.length = 0;
		await t.send('320');
		expect(t.tg.lastText()).toBe('Операцію не знайдено — можливо, її видалили');
	});

	it('карточку уже нельзя изменить — присылаем новую', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`ea:${tx.id}`);
		t.tg.reset();
		t.tg.fail('editMessageText', 'Bad Request: message to edit not found');
		await t.send('320');
		const [card, done] = t.tg.sent();
		expect(card.text).toContain(`<b>−${formatMoney(32000)}</b>`);
		expect(callbacks(card)).toContain(`ed:${tx.id}`);
		expect(done.text).toContain('Сума тепер');
	});

	it('чужую запись не поправить', async () => {
		const other = t.mem.addUser();
		const theirs = t.mem.addTx(other, { type: 'EXPENSE', amount: 1000, occurredAt: NOW });
		await t.tap(`ea:${theirs.id}`);
		expect(t.tg.lastAnswer().text).toBe('Операцію не знайдено — можливо, її видалили');
		expect(link().pendingEdit).toBeNull();
	});

	it('«⏪ −1 день» и «+1 день ⏩» двигают дату и оставляют меню правки', async () => {
		const tx = await recorded('250 продукты');
		await t.tap(`back:${tx.id}`);
		expect(tx.occurredAt.toISOString()).toBe('2026-11-02T12:00:00.000Z');
		expect(t.tg.lastEdit().text).toContain('Що змінити?');
		expect(callbacks(t.tg.lastEdit())).toContain(`fwd:${tx.id}`);

		await t.tap(`fwd:${tx.id}`);
		expect(tx.occurredAt.toISOString()).toBe('2026-11-03T12:00:00.000Z');
		expect(t.tg.lastAnswer().text).toBe('Переніс на день пізніше');
		expect(callbacks(t.tg.lastEdit())).not.toContain(`fwd:${tx.id}`);

		await t.tap(`fwd:${tx.id}`);
		expect(t.tg.lastAnswer().text).toBe('Цей день ще не настав');
		expect(tx.occurredAt.toISOString()).toBe('2026-11-03T12:00:00.000Z');
	});
});

describe('чужие данные недоступны', () => {
	function stranger() {
		const other = t.mem.addUser();
		const tx = t.mem.addTx(other, { amount: 10000, occurredAt: NOW });
		return { other, tx };
	}

	it('чужую операцию нельзя удалить, открыть или изменить', async () => {
		const { tx } = stranger();
		await t.tap(`del:${tx.id}`);
		expect(t.mem.txs).toContainEqual(tx);
		expect(t.tg.lastAnswer().text).toBe('Уже видалено');

		await t.tap(`v:${tx.id}`);
		await t.tap(`sc:${tx.id}:${t.cat('Продукты').id}`);
		await t.tap(`back:${tx.id}`);
		expect(tx.categoryId).toBeNull();
		expect(tx.occurredAt.getTime()).toBe(NOW.getTime());
		expect(t.tg.edits()).toEqual([]);
	});

	it('к своей операции нельзя прицепить чужую категорию или счёт', async () => {
		const { other } = stranger();
		await t.send('250 продукты');
		const mine = t.lastTx();
		const theirCategory = t.mem.category(other, 'Кафе и рестораны');
		const theirAccount = t.mem.account(other, 'Наличные');

		await t.tap(`sc:${mine.id}:${theirCategory.id}`);
		await t.tap(`sa:${mine.id}:${theirAccount.id}`);
		expect(mine.categoryId).toBe(t.cat('Продукты').id);
		expect(mine.accountId).toBe(t.acc('Карта').id);
		expect(t.mem.calls.updateTx ?? 0).toBe(0);
	});

	it('чужой счёт нельзя сделать основным', async () => {
		const { other } = stranger();
		await t.tap(`da:${t.mem.account(other, 'Наличные').id}`);
		expect(t.tg.lastAnswer().text).toBe('Рахунок не знайдено');
		expect(t.acc('Карта').isDefault).toBe(true);
	});
});

// ── Отчёты ──────────────────────────────────────────────────────────────

describe('📊 Сьогодні', () => {
	it('операции за день и итоги, вчерашних нет', async () => {
		t.mem.addTx(t.userId, {
			amount: 25000,
			occurredAt: at('2026-11-03T07:12:00Z'),
			categoryId: t.cat('Продукты').id,
			note: 'хлеб'
		});
		t.mem.addTx(t.userId, {
			type: 'INCOME',
			amount: 3000000,
			occurredAt: at('2026-11-03T10:00:00Z'),
			categoryId: t.cat('Зарплата').id
		});
		t.mem.addTx(t.userId, { amount: 999900, occurredAt: at('2026-11-02T10:00:00Z') });

		await t.send('📊 Сьогодні');
		const msg = t.tg.lastSent();
		expect(msg.text).toContain('📊 <b>Сьогодні, 3 листопада</b>');
		expect(msg.text).toContain(`09:12 · 🍏 Продукты — <b>−${formatMoney(25000)}</b> · хлеб`);
		expect(msg.text).toContain(`12:00 · 💼 Зарплата — <b>+${formatMoney(3000000)}</b>`);
		expect(msg.text).not.toContain(formatMoney(999900));
		expect(msg.text).toContain(`🔴 Витрати: <b>${formatMoney(25000)}</b>`);
		expect(msg.text).toContain(`🟢 Доходи: <b>${formatMoney(3000000)}</b>`);
		expect(buttons(msg)).toEqual([{ text: '‹ 2 лист', callback_data: 'd:2026-11-02' }]);
	});

	it('пустой день — подсказка, как записать', async () => {
		await t.send('/today');
		expect(t.tg.lastText()).toContain('Операцій поки немає');
	});

	it('листаем на вчера и обратно на сегодня', async () => {
		await t.tap('d:2026-11-02');
		const edit = t.tg.lastEdit();
		expect(edit.text).toContain('Вчора, 2 листопада');
		expect(buttons(edit)).toEqual([
			{ text: '‹ 1 лист', callback_data: 'd:2026-11-01' },
			{ text: 'Сьогодні ›', callback_data: 'd:2026-11-03' }
		]);
		await t.tap('d:2026-11-01');
		expect(t.tg.lastEdit().text).toContain('Неділя, 1 листопада');
	});

	it('завтрашний день не открывается', async () => {
		await t.tap('d:2026-11-04');
		expect(t.tg.lastAnswer().text).toBe('Цей день ще не настав');
		expect(t.tg.edits()).toEqual([]);
	});
});

describe('📅 Місяць', () => {
	beforeEach(() => {
		const groceries = t.cat('Продукты');
		groceries.monthlyBudget = 200000;
		t.mem.addTx(t.userId, {
			amount: 300000,
			occurredAt: at('2026-11-02T10:00:00Z'),
			categoryId: groceries.id
		});
		t.mem.addTx(t.userId, {
			amount: 100000,
			occurredAt: at('2026-11-03T10:00:00Z'),
			categoryId: t.cat('Кафе и рестораны').id
		});
		t.mem.addTx(t.userId, {
			type: 'INCOME',
			amount: 3000000,
			occurredAt: at('2026-11-01T08:00:00Z'),
			categoryId: t.cat('Зарплата').id
		});
		// прошлый месяц: в те же 1–3 число — 2000 ₴, позже — ещё 5000 ₴
		t.mem.addTx(t.userId, {
			amount: 200000,
			occurredAt: at('2026-10-02T10:00:00Z'),
			categoryId: groceries.id
		});
		t.mem.addTx(t.userId, {
			amount: 500000,
			occurredAt: at('2026-10-20T10:00:00Z'),
			categoryId: groceries.id
		});
	});

	it('итоги, категории, лимиты и сравнение с тем же периодом', async () => {
		await t.send('📅 Місяць');
		const msg = t.tg.lastSent();
		const text = msg.text as string;
		expect(text).toContain('📅 <b>Листопад 2026</b> · 1–3 листопада');
		expect(text).toContain(`🟢 Доходи: <b>${formatMoney(3000000)}</b>`);
		expect(text).toContain(`🔴 Витрати: <b>${formatMoney(400000)}</b>`);
		expect(text).toContain(`💰 Підсумок: <b>+${formatMoney(2600000)}</b>`);
		expect(text.indexOf('🍏 Продукты')).toBeLessThan(text.indexOf('🍔 Кафе'));
		expect(text).toContain(`🍏 Продукты — ${formatMoney(300000)} · 75%`);
		expect(text).toContain(`🍏 Продукты: ${formatMoney(300000)} з ${formatMoney(200000)}`);
		expect(text).toContain(`пішло ${formatMoney(200000)} — зараз на 100% більше`);
		expect(buttons(msg)).toEqual([{ text: '‹ Жовтень', callback_data: 'm:2026-10' }]);
	});

	it('прошлый месяц кнопкой — целиком и со стрелкой вперёд', async () => {
		await t.tap('m:2026-10');
		const edit = t.tg.lastEdit();
		expect(edit.text).toContain('📅 <b>Жовтень 2026</b>');
		expect(edit.text).not.toContain(' · 1–');
		expect(edit.text).toContain(`🔴 Витрати: <b>${formatMoney(700000)}</b>`);
		expect(buttons(edit)).toEqual([
			{ text: '‹ Вересень', callback_data: 'm:2026-09' },
			{ text: 'Листопад ›', callback_data: 'm:2026-11' }
		]);
	});

	it('траты в архивной категории подписаны её именем', async () => {
		t.cat('Кафе и рестораны').archived = true;
		await t.send('/month');
		expect(t.tg.lastText()).toContain('🍔 Кафе и рестораны');
	});

	it('будущий месяц не открывается', async () => {
		await t.tap('m:2026-12');
		expect(t.tg.lastAnswer().text).toBe('Цей місяць ще не настав');
	});
});

describe('💳 Рахунки', () => {
	it('остатки с учётом переводов, всего, основной счёт отмечен', async () => {
		const card = t.acc('Карта');
		const cash = t.acc('Наличные');
		card.openingBalance = 100000;
		t.mem.addTx(t.userId, { amount: 25000, occurredAt: NOW, accountId: card.id });
		t.mem.addTx(t.userId, { type: 'INCOME', amount: 50000, occurredAt: NOW, accountId: cash.id });
		t.mem.addTx(t.userId, {
			type: 'TRANSFER',
			amount: 30000,
			occurredAt: NOW,
			accountId: card.id,
			toAccountId: cash.id
		});

		await t.send('💳 Рахунки');
		const msg = t.tg.lastSent();
		expect(msg.text).toContain(`💳 Карта — <b>${formatMoney(45000)}</b>`);
		expect(msg.text).toContain(`💵 Наличные — <b>${formatMoney(80000)}</b>`);
		expect(msg.text).toContain(`💰 Усього: <b>${formatMoney(125000)}</b>`);
		expect(buttons(msg)).toEqual([
			{ text: '✓ 💳 Карта', callback_data: `da:${card.id}`, style: 'primary' },
			{ text: '💵 Наличные', callback_data: `da:${cash.id}` }
		]);
	});

	it('сменить счёт для записей — и следующая запись идёт туда', async () => {
		const cash = t.acc('Наличные');
		await t.tap(`da:${cash.id}`);
		expect(cash.isDefault).toBe(true);
		expect(t.acc('Карта').isDefault).toBe(false);
		expect(t.tg.lastAnswer().text).toBe('Тепер записую на «Наличные»');
		expect(t.tg.lastEdit().text).toContain('Записи з чату йдуть на «Наличные»');

		await t.send('250 кофе');
		expect(t.lastTx().accountId).toBe(cash.id);
	});

	it('один счёт — без кнопок выбора', async () => {
		t.acc('Наличные').archived = true;
		await t.send('/balance');
		expect(buttons(t.tg.lastSent())).toEqual([]);
	});
});

describe('🧾 Історія і ↩️ Скасувати', () => {
	it('10 последних, листание страниц', async () => {
		for (let i = 0; i < 12; i++)
			t.mem.addTx(t.userId, {
				amount: (i + 1) * 100,
				occurredAt: new Date(NOW.getTime() - i * 3600_000)
			});

		await t.send('/last');
		const msg = t.tg.lastSent();
		expect(msg.text).toContain('🧾 <b>Останні операції</b>');
		expect((msg.text as string).split('\n').filter((l) => l.includes(' — '))).toHaveLength(10);
		expect(buttons(msg)).toEqual([{ text: 'Старіші ›', callback_data: 'h:10' }]);

		await t.tap('h:10');
		const edit = t.tg.lastEdit();
		expect(edit.text).toContain('Операції 11–12');
		expect(buttons(edit)).toEqual([{ text: '‹ Новіші', callback_data: 'h:0' }]);
	});

	it('пустая история', async () => {
		await t.send('🧾 Історія');
		expect(t.tg.lastText()).toContain('Операцій поки немає');
	});

	it('«↩️ Отменить» — спрашивает про последнюю запись, удаляет по кнопке', async () => {
		t.mem.addTx(t.userId, { amount: 5000, occurredAt: NOW });
		await t.send('250 продукты');
		const tx = t.lastTx();

		await t.send('↩️ Скасувати');
		const msg = t.tg.lastSent();
		expect(msg.text).toContain('Видалити останній запис?');
		expect(msg.text).toContain('🍏 Продукты');
		expect(buttons(msg)).toEqual([
			{ text: '✕ Так, видалити', callback_data: `del:${tx.id}`, style: 'danger' },
			{ text: 'Залишити', callback_data: `v:${tx.id}` }
		]);

		await t.tap(`del:${tx.id}`);
		expect(t.mem.txs.map((x) => x.id)).not.toContain(tx.id);
		expect(t.mem.txs).toHaveLength(1);
	});

	it('отменять нечего', async () => {
		await t.send('/undo');
		expect(t.tg.lastText()).toContain('Видаляти нічого');
	});
});

// ── Клавиатура и команды ────────────────────────────────────────────────

describe('клавиатура внизу и команды', () => {
	it('внизу — только «Витрата», «Дохід» и широкая «≡ Налаштування»', async () => {
		await t.send('меню');
		expect(keyboardRows(t.tg.lastSent())).toEqual([['− Витрата', '+ Дохід'], ['≡ Налаштування']]);
	});

	it('«≡ Налаштування» — все остальные кнопки; «‹ Назад» — главный экран', async () => {
		await t.send('≡ Налаштування');
		const msg = t.tg.lastSent();
		expect(msg.text).toContain('<b>Налаштування</b>');
		expect(keyboardRows(msg)).toEqual(labels(SETTINGS_ROWS));

		await t.send('‹ Назад');
		expect(keyboardRows(t.tg.lastSent())).toEqual(labels(MAIN_ROWS));
	});

	it('«📋 Команди» — список всех команд, кнопки «Налаштування» остаются', async () => {
		await t.send('📋 Команди');
		const msg = t.tg.lastSent();
		expect(keyboardRows(msg)).toEqual(labels(SETTINGS_ROWS));
		for (const id of COMMAND_ORDER) expect(msg.text).toContain(`/${ACTIONS[id].command} — `);
	});

	it('каждая кнопка клавиатуры что-то делает', async () => {
		const all = new Set([...MAIN_ROWS.flat(), ...SETTINGS_ROWS.flat()]);
		for (const id of all) {
			t.tg.reset();
			await t.send(ACTIONS[id].label);
			expect(t.tg.sent().length, ACTIONS[id].label).toBeGreaterThan(0);
			expect(t.tg.lastText(), ACTIONS[id].label).not.toBe(UNKNOWN_COMMAND);
			expect(t.tg.lastText(), ACTIONS[id].label).not.toBe(NO_AMOUNT);
		}
		expect(t.mem.txs).toHaveLength(0);
	});

	it('каждая команда работает, в том числе с именем бота', async () => {
		for (const { command } of COMMAND_ORDER.map((id) => ACTIONS[id])) {
			for (const text of [`/${command}`, `/${command}@Monio1_bot`]) {
				t.tg.reset();
				await t.send(text);
				expect(t.tg.lastText(), text).not.toBe(UNKNOWN_COMMAND);
			}
		}
	});

	it.each([
		['місяць', '📅 <b>Листопад 2026</b>'],
		['месяц', '📅 <b>Листопад 2026</b>'],
		['рахунки', '💳 <b>Рахунки</b>'],
		['счета', '💳 <b>Рахунки</b>'],
		['сьогодні', '📊 <b>Сьогодні, 3 листопада</b>'],
		['сегодня', '📊 <b>Сьогодні, 3 листопада</b>'],
		['історія', 'Операцій поки немає'],
		['история', 'Операцій поки немає'],
		['команди', '📋 <b>Усі команди</b>'],
		['команды', '📋 <b>Усі команди</b>'],
		['налаштування', '<b>Налаштування</b>'],
		['настройки', '<b>Налаштування</b>'],
		['внести', '<b>Внести гроші</b>']
	])('слово без значка — по-украински и по-русски: «%s»', async (word, reply) => {
		await t.send(word);
		expect(t.tg.lastText()).toContain(reply);
		expect(t.mem.txs).toHaveLength(0);
	});

	it.each(['💰 Баланс', '💳 Счета'])(
		'кнопка старой клавиатуры «%s» работает и меняет клавиатуру на новую',
		async (label) => {
			await t.send(label);
			const [refresh, report] = t.tg.sent();
			expect(refresh.text).toContain('Оновив кнопки');
			expect(keyboardRows(refresh)).toEqual(labels(MAIN_ROWS));
			expect(report.text).toContain('💳 <b>Рахунки</b>');
		}
	);

	it('кнопка новой клавиатуры клавиатуру не пересылает', async () => {
		await t.send('💳 Рахунки');
		expect(t.tg.sent()).toHaveLength(1);
	});

	it('/help — помощь и главная клавиатура', async () => {
		await t.send('/help');
		expect(t.tg.lastText()).toBe(HELP);
		expect(keyboardRows(t.tg.lastSent())).toEqual(labels(MAIN_ROWS));
	});

	it('/categories — категории и слова-подсказки', async () => {
		await t.send('🏷 Категорії');
		expect(t.tg.lastText()).toContain('🍏 <b>Продукты</b> — продукт, еда');
	});

	it('незнакомая команда', async () => {
		await t.send('/foo');
		expect(t.tg.lastText()).toBe(UNKNOWN_COMMAND);
	});

	it('стикер или фото — просим текст', async () => {
		await t.bot.handleUpdate(stickerUpdate());
		expect(t.tg.lastText()).toBe(ONLY_TEXT);
	});

	// Telegram стирает клавиатуру вместе с сообщением, которое её принесло
	// (удалили сообщение, очистили историю) — её должно быть легко вернуть.
	describe('кнопки пропали — возвращаются', () => {
		it.each(['меню', 'Меню', '/menu', 'головне меню', 'главное меню'])('«%s»', async (text) => {
			await t.send(text);
			expect(keyboardRows(t.tg.lastSent())).toEqual(labels(MAIN_ROWS));
		});

		it.each([
			['непонятный текст', () => t.send('привіт')],
			['незнакомая команда', () => t.send('/foo')],
			['стикер', () => t.bot.handleUpdate(stickerUpdate())]
		])('%s — ответ приносит главные кнопки', async (_name, act) => {
			await act();
			expect(keyboardRows(t.tg.lastSent())).toEqual(labels(MAIN_ROWS));
			expect(t.mem.txs).toHaveLength(0);
		});

		it('в помощи сказано, как вернуть кнопки', () => {
			expect(HELP).toContain('напиши <code>меню</code>');
		});
	});
});

// ── Надёжность ──────────────────────────────────────────────────────────

describe('надёжность', () => {
	it('база упала — человек видит «попробуй ещё раз», следующая запись проходит', async () => {
		t.mem.failNext('createTx');
		await t.send('250 кофе');
		expect(t.tg.lastText()).toBe(FAILED);
		expect(t.mem.txs).toHaveLength(0);

		await t.send('250 кофе');
		expect(t.mem.txs).toHaveLength(1);
	});

	it('ошибка на нажатии — всплывающее окно, а не вечная загрузка', async () => {
		t.mem.failNext('tx');
		await t.tap('v:c000000000000000000000001');
		expect(t.tg.lastAnswer()).toMatchObject({ text: FAILED, show_alert: true });
	});

	it('даже если и Telegram не принял ответ — обработка не падает', async () => {
		t.mem.failNext('createTx');
		t.tg.fail('sendMessage', 'Internal Server Error', { code: 500, times: 5 });
		await expect(t.send('250 кофе')).resolves.toBeUndefined();
	});

	it('ошибка привязки (база) — тоже сообщение, а не тишина', async () => {
		t.mem.failNext('link');
		await t.send('250 кофе');
		expect(t.tg.lastText()).toBe(FAILED);
	});
});
