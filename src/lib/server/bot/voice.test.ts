/**
 * Голосовые в боте: настоящие обработчики, хранилище в памяти, поддельный
 * Telegram и поддельное распознавание (что «сказано» — задаёт тест).
 * Сама модель распознавания здесь не грузится — её проверяет voice/.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '../../money.ts';
import { MAX_VOICE_SECONDS } from './bot.ts';
import { ONLY_TEXT, T, heardLine } from './render.ts';
import { TG_ID, setup, voiceUpdate } from './testing/harness.ts';

/** 3 ноября 2026, 14:00 по Киеву (UTC+2). */
const NOW = new Date('2026-11-03T12:00:00Z');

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

describe('🎙 голосовые', () => {
	it('записываются как текст, над карточкой — что бот услышал', async () => {
		await t.say('Купил продукты на 250 гривен.');

		expect(t.lastTx()).toMatchObject({
			type: 'EXPENSE',
			amount: 25000,
			categoryId: t.cat('Продукты').id,
			accountId: t.acc('Карта').id,
			// «купил», «на», «гривен» и название категории в описание не попадают
			note: null
		});
		const card = t.tg.lastText();
		expect(card.startsWith(`${heardLine('Купил продукты на 250 гривен.')}\n\n`)).toBe(true);
		expect(card).toContain(`✅ <b>−${formatMoney(25000)}</b> · 🍏 Продукты`);
	});

	it('живая речь: категория по товарам, описание — что купили и где', async () => {
		await t.say('Я сьогодні був в АТБ, купив капусту, моркву, яблука, витратив 320 гривень.');
		expect(t.lastTx()).toMatchObject({
			type: 'EXPENSE',
			amount: 32000,
			categoryId: t.cat('Продукты').id,
			note: 'капусту, моркву, яблука в АТБ'
		});

		await t.say('В АТБ купіл хліб за 58 гривень.');
		expect(t.lastTx()).toMatchObject({ amount: 5800, note: 'хліб в АТБ' });

		await t.say('Сьогодні купив каву за 75 гривень.');
		expect(t.lastTx()).toMatchObject({ categoryId: t.cat('Кафе и рестораны').id, note: 'каву' });
	});

	it('«отримав 500» — доход, категорию спросим', async () => {
		await t.say('Отримав 500 гривень.');
		expect(t.lastTx()).toMatchObject({ type: 'INCOME', amount: 50000, categoryId: null });
	});

	it('модель получает файл голосового и подсказки — категории и счета человека', async () => {
		await t.say('Кава 65.');
		expect(t.asr.heard).toHaveLength(1);
		const [{ file, hints }] = t.asr.heard;
		expect(file).toBe('voice/voice1.oga');
		expect(hints).toEqual(expect.arrayContaining(['Продукты', 'Карта', 'Наличные']));
		expect(new Set(hints).size).toBe(hints.length);
		expect(hints.length).toBeLessThanOrEqual(150);
	});

	it('пока слушаем — «печатает…» в шапке чата, потом один ответ', async () => {
		await t.say('Кава 65.');
		expect(t.tg.methods()).toEqual(['sendChatAction', 'getFile', 'sendMessage']);
		expect(t.tg.calls[0].payload).toMatchObject({ chat_id: TG_ID, action: 'typing' });
	});

	it('«вчора таксі 180» — вчерашним днём', async () => {
		await t.say('Вчора таксі 180.');
		const tx = t.lastTx();
		expect(tx.amount).toBe(18000);
		expect(tx.occurredAt.getTime()).toBe(NOW.getTime() - 24 * 3600_000);
	});

	it('гривни и копейки словами — одной суммой', async () => {
		await t.say('Кава 65 гривень, 50 копійок.');
		expect(t.lastTx().amount).toBe(6550);
	});

	it('«відклав 1200 на машину» — перевод на «Накопления», тоже с услышанным', async () => {
		await t.say('Відклав 1200 на машину.');
		const tx = t.lastTx();
		expect(tx).toMatchObject({ type: 'TRANSFER', amount: 120000 });
		expect(t.tg.lastText()).toContain(heardLine('Відклав 1200 на машину.'));
	});

	it('новую сумму при правке можно сказать голосом', async () => {
		await t.send('250 продукты');
		const tx = t.lastTx();
		await t.tap(`ea:${tx.id}`);
		await t.say('320 гривень.');
		expect(tx.amount).toBe(32000);
		expect(t.mem.txs).toHaveLength(1);
		expect(link().pendingEdit).toBeNull();
	});

	it('и новое описание — без точки в конце', async () => {
		await t.send('250 продукты');
		const tx = t.lastTx();
		await t.tap(`en:${tx.id}`);
		await t.say('Сільпо біля дому.');
		expect(tx.note).toBe('Сільпо біля дому');
	});

	it('без суммы — показываем, что услышали, и как сказать', async () => {
		await t.say('Привіт, як справи?');
		expect(t.tg.lastText()).toBe(T.voiceNoAmount('Привіт, як справи?'));
		expect(t.mem.txs).toHaveLength(0);
	});

	it('тишина — просим повторить', async () => {
		await t.say('   ');
		expect(t.tg.lastText()).toBe(T.voiceEmpty);
		expect(t.mem.txs).toHaveLength(0);
	});

	it('распознавание не удалось — сообщение, запись не создаётся', async () => {
		await t.say(new Error('модель не скачалась'));
		expect(t.tg.lastText()).toBe(T.voiceFailed);
		expect(t.mem.txs).toHaveLength(0);
	});

	it(`длиннее ${MAX_VOICE_SECONDS} секунд — не слушаем`, async () => {
		await t.say('250 продукты', { duration: MAX_VOICE_SECONDS + 1 });
		expect(t.tg.lastText()).toBe(T.voiceTooLong(MAX_VOICE_SECONDS));
		expect(t.asr.heard).toHaveLength(0);
		expect(t.mem.txs).toHaveLength(0);
	});

	it('распознавание не подключено — просим текст, как раньше', async () => {
		t = setup({ voice: false });
		await t.bot.handleUpdate(voiceUpdate());
		expect(t.tg.lastText()).toBe(ONLY_TEXT);
	});

	it('голосовое от непривязанного — ничего не скачиваем', async () => {
		t = setup({ linked: false });
		await t.say('250 продукты');
		expect(t.asr.heard).toHaveLength(0);
		expect(t.tg.methods()).not.toContain('getFile');
	});
});
