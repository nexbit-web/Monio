/**
 * Фото чеков в боте: настоящие обработчики, хранилище в памяти, поддельный
 * Telegram и поддельное чтение чека (что «прочитано» — задаёт тест).
 * Сам запрос к ИИ и проверку его ответа тестирует receipt/read.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '../../money.ts';
import {
	MAX_PHOTO_BYTES,
	RECEIPTS_PER_DAY,
	RECEIPTS_PER_MINUTE,
	fetchTelegramFile
} from './bot.ts';
import { NOT_LINKED, RECEIPT_LINE, T } from './render.ts';
import {
	FAKE_JPEG,
	FAKE_JPEG_CLEAN,
	TG_ID,
	documentUpdate,
	photoUpdate,
	readOk,
	setup
} from './testing/harness.ts';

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

describe('🧾 фото чека', () => {
	it('записывает расход: сумма, категория от ИИ, магазин в описании, строка «з фото чека»', async () => {
		await t.photo(readOk({ amount: 32050, merchant: 'Сільпо', category: 'Продукты' }));

		expect(t.lastTx()).toMatchObject({
			type: 'EXPENSE',
			amount: 32050,
			categoryId: t.cat('Продукты').id,
			accountId: t.acc('Карта').id,
			note: 'Сільпо',
			source: 'TELEGRAM'
		});
		const card = t.tg.lastText();
		expect(card.startsWith(`${RECEIPT_LINE}\n\n`)).toBe(true);
		expect(card).toContain(`✅ <b>−${formatMoney(32050)}</b> · 🍏 Продукты`);
		expect(card).toContain('📝 Сільпо');
	});

	it('ИИ получает фото без метаданных, категории расходов и сегодняшний день; качаем самое крупное фото', async () => {
		await t.photo();
		expect(t.ocr.downloads).toEqual([{ path: 'photos/photo1.jpg', max: MAX_PHOTO_BYTES }]);
		expect(t.ocr.reads).toHaveLength(1);
		const [{ jpeg, hints }] = t.ocr.reads;
		expect([...jpeg]).toEqual([...FAKE_JPEG_CLEAN]);
		expect(hints.today).toBe('2026-11-03');
		expect(hints.userId).toBe(t.userId);
		expect(hints.categories).toContain('Продукты');
		// только расходы: категории доходов чеку не нужны
		expect(hints.categories).not.toContain(t.cat('Зарплата', 'INCOME').name);
		expect(t.tg.calls.find((c) => c.method === 'getFile')?.payload.file_id).toBe('photo1');
	});

	it('пока читаем — «печатает…», потом один ответ и фото убрано из чата', async () => {
		await t.photo();
		expect(t.tg.methods()).toEqual(['sendChatAction', 'getFile', 'sendMessage', 'deleteMessage']);
	});

	it('расход записан — фото чека удаляем из чата, уже после карточки', async () => {
		const update = photoUpdate();
		t.ocr.next(readOk({ amount: 32050, merchant: 'Сільпо' }));
		await t.bot.handleUpdate(update);

		expect(t.mem.txs).toHaveLength(1);
		const deleted = t.tg.calls.filter((c) => c.method === 'deleteMessage');
		expect(deleted.map((c) => c.payload)).toEqual([
			{ chat_id: TG_ID, message_id: update.message!.message_id }
		]);
		const methods = t.tg.methods();
		expect(methods.indexOf('deleteMessage')).toBeGreaterThan(methods.lastIndexOf('sendMessage'));
	});

	it('не записали — фото остаётся: переснять или вписать сумму текстом', async () => {
		await t.photo(readOk({ amount: 4520, currency: 'PLN' }));
		await t.photo({ ok: false, problem: 'not_receipt' });
		await t.photo({ ok: false, problem: 'no_total' });
		await t.photo(new Error('DeepSeek 500'));
		t.ocr.file(new TextEncoder().encode('не картинка'));
		await t.photo();
		for (const a of t.mem.accounts) a.archived = true;
		t.ocr.file(FAKE_JPEG);
		await t.photo();

		expect(t.mem.txs).toHaveLength(0);
		expect(t.tg.methods()).not.toContain('deleteMessage');
	});

	it('Telegram не дал удалить (старше 48 часов) — расход всё равно записан', async () => {
		t.tg.fail('deleteMessage', "Bad Request: message can't be deleted");
		await t.photo(readOk({ amount: 32050 }));

		expect(t.mem.txs).toHaveLength(1);
		expect(t.tg.lastText()).toContain(formatMoney(32050));
		expect(console.error).toHaveBeenCalledWith(
			'[bot] фото чека не удалено:',
			expect.stringContaining("message can't be deleted")
		);
	});

	it('без категории от ИИ — узнаём по магазину; не узнали — спрашиваем кнопками', async () => {
		await t.photo(readOk({ merchant: 'АТБ' }));
		expect(t.lastTx()).toMatchObject({ categoryId: t.cat('Продукты').id, note: 'АТБ' });

		await t.photo(readOk({ merchant: 'ТОВ Зоряна' }));
		expect(t.lastTx()).toMatchObject({ type: 'EXPENSE', categoryId: null, note: 'ТОВ Зоряна' });
		expect(t.tg.lastText()).toContain('👇 Обери категорію');
	});

	it('дата с чека: покупка позавчера — запись позавчера, время — сообщения', async () => {
		await t.photo(readOk({ date: '2026-11-01' }));
		expect(t.lastTx().occurredAt.toISOString()).toBe('2026-11-01T12:00:00.000Z');
	});

	it('подпись к фото: счёт и своё описание', async () => {
		await t.photo(readOk({ merchant: 'Lidl', category: 'Продукты' }), { caption: 'готівка' });
		expect(t.lastTx()).toMatchObject({ accountId: t.acc('Наличные').id, note: 'Lidl' });

		await t.photo(readOk({ merchant: 'Rossmann' }), { caption: 'подарунок мамі' });
		expect(t.lastTx()).toMatchObject({ accountId: t.acc('Карта').id, note: 'подарунок мамі' });
	});

	it('валюта совпадает со страной — пишем; другая — не пишем и объясняем', async () => {
		await t.photo(readOk({ amount: 5000, currency: 'UAH' }));
		expect(t.mem.txs).toHaveLength(1);

		await t.photo(readOk({ amount: 4520, currency: 'PLN', merchant: 'Biedronka' }));
		expect(t.mem.txs).toHaveLength(1);
		const text = t.tg.lastText();
		expect(text).toContain(formatMoney(4520, { code: 'PLN' }));
		expect(text).toContain('польський злотий');
		expect(text).toContain('гривня');
		expect(text).toContain('🌍 Країна');
	});

	it('не чек / нет итога — не пишем, подсказываем', async () => {
		await t.photo({ ok: false, problem: 'not_receipt' });
		expect(t.tg.lastText()).toBe(T.receiptNotReceipt);
		await t.photo({ ok: false, problem: 'no_total' });
		expect(t.tg.lastText()).toBe(T.receiptNoTotal);
		expect(t.mem.txs).toHaveLength(0);
	});

	it('ИИ не ответил — короткое сообщение; в лог только текст ошибки', async () => {
		await t.photo(new Error('DeepSeek 402: Insufficient Balance'));
		expect(t.tg.lastText()).toBe(T.receiptFailed);
		expect(t.mem.txs).toHaveLength(0);
		expect(console.error).toHaveBeenCalledWith(
			'[bot] чек не прочитан:',
			'DeepSeek 402: Insufficient Balance'
		);
	});

	it('не JPEG или битый файл — ИИ не зовём', async () => {
		t.ocr.file(new TextEncoder().encode('<svg onload=alert(1)>'));
		await t.photo();
		expect(t.tg.lastText()).toBe(T.receiptBadImage);
		expect(t.ocr.reads).toHaveLength(0);
	});

	it('фото больше предела — не качаем', async () => {
		await t.photo(readOk(), {
			sizes: [{ file_id: 'photo-huge', width: 4000, height: 6000, file_size: MAX_PHOTO_BYTES + 1 }]
		});
		expect(t.tg.lastText()).toBe(T.receiptTooBig);
		expect(t.tg.methods()).not.toContain('getFile');
	});

	it('большие варианты больше предела — берём самый крупный из допустимых', async () => {
		await t.photo(readOk(), {
			sizes: [
				{ file_id: 'photo-s', width: 320, height: 568, file_size: 30_000 },
				{ file_id: 'photo-m', width: 800, height: 1422, file_size: 200_000 },
				{ file_id: 'photo-xl', width: 4000, height: 7000, file_size: MAX_PHOTO_BYTES * 2 }
			]
		});
		expect(t.tg.calls.find((c) => c.method === 'getFile')?.payload.file_id).toBe('photo-m');
	});

	it(`не больше ${RECEIPTS_PER_MINUTE} в минуту: дальше ИИ не зовём`, async () => {
		for (let i = 0; i < RECEIPTS_PER_MINUTE; i++) await t.photo();
		expect(t.ocr.reads).toHaveLength(RECEIPTS_PER_MINUTE);

		await t.photo();
		expect(t.ocr.reads).toHaveLength(RECEIPTS_PER_MINUTE);
		expect(t.tg.lastText()).toBe(T.receiptTooMany('за 1 хв'));

		// через минуту — снова можно
		vi.setSystemTime(new Date(NOW.getTime() + 61_000));
		await t.photo();
		expect(t.ocr.reads).toHaveLength(RECEIPTS_PER_MINUTE + 1);
	});

	it(`не больше ${RECEIPTS_PER_DAY} в сутки, неудачные попытки тоже считаются`, async () => {
		for (let i = 0; i < RECEIPTS_PER_DAY; i++) {
			vi.setSystemTime(new Date(NOW.getTime() + i * 61_000));
			await t.photo({ ok: false, problem: 'not_receipt' });
		}
		expect(t.ocr.reads).toHaveLength(RECEIPTS_PER_DAY);
		vi.setSystemTime(new Date(NOW.getTime() + RECEIPTS_PER_DAY * 61_000));
		await t.photo();
		expect(t.ocr.reads).toHaveLength(RECEIPTS_PER_DAY);
		expect(t.tg.lastText()).toMatch(/^🧾 Забагато фото поспіль — спробуй за \d+ год\.$/);
	});

	it('выбранная кнопкой категория расхода — берём; категорию дохода для чека — нет', async () => {
		await t.tap(`pick:${t.cat('Кафе и рестораны').id}`);
		await t.photo(readOk({ merchant: 'Aroma Kava', category: 'Продукты' }));
		expect(t.lastTx()).toMatchObject({ categoryId: t.cat('Кафе и рестораны').id });
		expect(link().pendingCategoryId).toBeNull();

		await t.tap(`pick:${t.cat('Зарплата', 'INCOME').id}`);
		await t.photo(readOk({ merchant: 'Сільпо', category: 'Продукты' }));
		expect(t.lastTx()).toMatchObject({ type: 'EXPENSE', categoryId: t.cat('Продукты').id });
	});

	it('фото отменяет правку старой записи, которую ждали', async () => {
		await t.send('кава 65');
		const tx = t.lastTx();
		await t.tap(`ea:${tx.id}`);
		expect(link().pendingEdit).toMatch(/^a:/);
		await t.photo(readOk({ merchant: 'Сільпо' }));
		expect(link().pendingEdit).toBeNull();
		await t.send('100 таксі');
		// старая запись не поменялась — это новая
		expect(t.mem.txs.find((x) => x.id === tx.id)?.amount).toBe(6500);
		expect(t.mem.txs).toHaveLength(3);
	});

	it('картинка файлом — просим отправить фото, ничего не качаем', async () => {
		await t.bot.handleUpdate(documentUpdate());
		expect(t.tg.lastText()).toBe(T.receiptAsPhoto);
		expect(t.tg.methods()).not.toContain('getFile');
		expect(t.ocr.reads).toHaveLength(0);
	});

	it('чужой Telegram — до ИИ не доходит', async () => {
		await t.bot.handleUpdate(photoUpdate({ from: 999 }));
		expect(t.tg.lastText()).toBe(NOT_LINKED);
		expect(t.ocr.reads).toHaveLength(0);
	});
});

describe('fetchTelegramFile', () => {
	const TOKEN = '123:SECRET';
	const stub = (
		body: Uint8Array<ArrayBuffer>,
		headers: Record<string, string> = {},
		status = 200
	) => {
		const fetch = vi.fn(async (_url: string) => new Response(body, { status, headers }));
		vi.stubGlobal('fetch', fetch);
		return fetch;
	};
	afterEach(() => vi.unstubAllGlobals());

	it('качает файл по пути из Telegram', async () => {
		const fetch = stub(new Uint8Array([1, 2, 3]));
		expect([...(await fetchTelegramFile(TOKEN, 'photos/file_1.jpg', 10))]).toEqual([1, 2, 3]);
		expect(fetch.mock.calls[0][0]).toBe(
			`https://api.telegram.org/file/bot${TOKEN}/photos/file_1.jpg`
		);
	});

	it('больше предела — бросает, даже если сервер не сказал размер', async () => {
		stub(new Uint8Array(11));
		await expect(fetchTelegramFile(TOKEN, 'photos/a.jpg', 10)).rejects.toThrow('больше предела');
		stub(new Uint8Array(3), { 'content-length': '999999' });
		await expect(fetchTelegramFile(TOKEN, 'photos/a.jpg', 10)).rejects.toThrow('больше предела');
	});

	it('странный путь — не качает вовсе', async () => {
		const fetch = stub(new Uint8Array(1));
		for (const path of ['../bot123/getMe', 'photos/a.jpg?x=1', 'https://evil.example/a', ''])
			await expect(fetchTelegramFile(TOKEN, path, 10)).rejects.toThrow('file_path');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('ошибки — без токена бота в тексте', async () => {
		stub(new Uint8Array(0), {}, 404);
		const err = (await fetchTelegramFile(TOKEN, 'photos/a.jpg', 10).catch((e) => e)) as Error;
		expect(err.message).toBe('файл не скачан: HTTP 404');
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				throw new TypeError(`fetch failed ${url}`);
			})
		);
		const down = (await fetchTelegramFile(TOKEN, 'photos/a.jpg', 10).catch((e) => e)) as Error;
		expect(down.message).not.toContain('SECRET');
	});
});

describe('🧾 без ключа ИИ', () => {
	it('фото — просим написать текстом', async () => {
		t = setup({ receipt: false });
		await t.bot.handleUpdate(photoUpdate());
		expect(t.tg.lastText()).toBe(T.receiptOff);
		expect(t.tg.methods()).not.toContain('getFile');
	});
});
