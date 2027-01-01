/**
 * Telegram-бот FinTrack. Главное — записать трату за одно сообщение:
 * «250 продукты» → запись, категория узнана, ответ с кнопками исправления.
 *
 * Управление — клавиатурой внизу чата (ui.ts): главный экран и «Налаштування».
 * Тексты — render.ts, база — store.ts. Бот обращается к базе минимально:
 * запись операции — три запроса (привязка; категории + счета + траты месяца
 * параллельно; создание), карточка собирается из уже загруженного.
 */
import { Bot, GrammyError, type Context } from 'grammy';
import type { InlineKeyboardButton, InlineKeyboardMarkup, UserFromGetMe } from 'grammy/types';
import {
	DAY_MS,
	addDaysToKey,
	dayKeyOf,
	dayRange,
	isDayKey,
	isMonthKey,
	monthKeyOf,
	monthRange,
	shiftMonth
} from '../../date.ts';
import { isWeekKey, weekKeyOf } from '../../week.ts';
import { T_REPORTS, adviceView, loadMonth, weekView, type ReportUser } from './reports.ts';
import { formatDayShort, monthName } from './dates.ts';
import { bestMatch, dropNameWords, learnableWord, matchCategory } from '../finance/categorize.ts';
import { extractAccount, extractDeposit, extractSaving, parseEntry, tidyNote } from './parse.ts';
import { placeLast, toEntryText, toNoteText } from '../voice/transcript.ts';
import { goalProgressText, saveScreenText } from './advice-text.ts';
import { loadGoal } from '../../advisor.ts';
import {
	POPULAR_COUNTRIES,
	findCountry,
	flag,
	isCountry,
	ledgerOf,
	countryName,
	currencyName,
	timezoneOf,
	type Ledger
} from '../../countries.ts';
import { MAX_AMOUNT, formatMoney } from '../../money.ts';
import { createLimiter } from '../rate-limit.ts';
import { stripJpegMetadata } from '../receipt/jpeg.ts';
import type { ReceiptReading } from '../receipt/read.ts';
import {
	FAILED,
	HELP,
	HISTORY_PAGE,
	LINKED,
	LINK_EXPIRED,
	MAIN_TEXT,
	NOT_LINKED,
	NO_ACCOUNTS,
	NO_AMOUNT,
	ONLY_TEXT,
	SETTINGS_TEXT,
	T,
	UNKNOWN_COMMAND,
	WELCOME_BACK,
	askAmountText,
	askCategoryText,
	askDepositText,
	balanceText,
	cardText,
	categoriesText,
	countrySetText,
	countryText,
	commandsText,
	dayText,
	deletedText,
	depositFooter,
	historyText,
	monthText,
	newLinkAlert,
	plainIconed,
	signed,
	type CardExtra
} from './render.ts';
import { autoRetry } from './retry.ts';
import {
	hasCategory,
	pendingFields,
	withLinkCache,
	type Account,
	type BotStore,
	type Category,
	type Kind,
	type Link,
	type Tx,
	type TxPatch
} from './store.ts';
import {
	ACTIONS,
	COMMAND_ORDER,
	btn,
	grid,
	inline,
	isOldLabel,
	mainKeyboard,
	matchButton,
	settingsKeyboard,
	type ActionId
} from './ui.ts';

export type BotContext = Context & { linked?: Link };

export type BotOptions = {
	/** готовый ответ getMe — тогда бот не ходит в сеть при старте (тесты, вебхук) */
	botInfo?: UserFromGetMe;
	/** голосовые сообщения; без этого бот отвечает, что понимает только текст */
	voice?: VoiceOptions;
	/** фото чеков; без этого бот просит написать сумму текстом */
	receipt?: ReceiptOptions;
};

export type ReceiptOptions = {
	/** JPEG без метаданных → что на чеке; userId — чей чек (наружу уходит только хэш) */
	read: (
		jpeg: Uint8Array,
		hints: { categories: string[]; today: string; userId: string }
	) => Promise<ReceiptReading>;
	/** файл Telegram по file_path, не больше maxBytes; по умолчанию — с api.telegram.org */
	download?: (filePath: string, maxBytes: number) => Promise<Uint8Array>;
};

/** Фото больше — не качаем: сжатое Telegram фото чека весит сотни КБ. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** Столько чеков за минуту и за сутки на человека: каждый — запрос к платному ИИ. */
export const RECEIPTS_PER_MINUTE = 5;
export const RECEIPTS_PER_DAY = 50;

export type VoiceOptions = {
	/** OGG/Opus голосового → текст; hints — названия категорий и счетов человека */
	transcribe: (ogg: Uint8Array, hints: string[]) => Promise<string>;
	/** файл Telegram по file_path; по умолчанию — с api.telegram.org */
	download?: (filePath: string) => Promise<Uint8Array>;
};

/** Голосовое длиннее — не слушаем: запись траты укладывается в несколько секунд. */
export const MAX_VOICE_SECONDS = 60;

/** Подсказок модели не больше: длинный список размывает каждую. */
const MAX_HINTS = 150;

/** Сколько ждём сумму после выбора категории кнопкой — или новую сумму/описание при правке. */
export const PENDING_TTL_MS = 15 * 60_000;

/**
 * Нажали «💰 Внести» — ждём сумму. Хранится там же, где выбранная категория:
 * id категорий — cuid, со словом не совпадут.
 */
export const DEPOSIT_PENDING = 'deposit';

/** Как в CRM: длиннее описание не сохраняем. */
const MAX_NOTE = 500;

/** Правка записи: ждём новую сумму (a) или описание (n) для записи txId в сообщении messageId. */
type PendingEdit = { field: 'a' | 'n'; txId: string; messageId: number };

/**
 * Режим карточки: просмотр, выбор категории, меню правки («Що змінити?»),
 * ждём новую сумму, ждём новое описание.
 */
export type CardMode = 'view' | 'categories' | 'edit' | 'amount' | 'note';

const kindCode = (kind: Kind) => (kind === 'EXPENSE' ? 'E' : 'I');

/**
 * Кнопки карточки операции в режиме mode. Общие для бота и для оплат Apple Pay
 * (payments/record.ts): нажатия обрабатывает бот, где бы карточка ни появилась.
 */
export function cardKeyboard(
	tx: Tx,
	categories: Category[],
	mode: CardMode = 'view'
): InlineKeyboardMarkup {
	const remove = btn(T.remove, `del:${tx.id}`, 'danger');
	const change = btn(T.edit, `ed:${tx.id}`);
	const back = btn(T.back, `v:${tx.id}`);

	if (mode === 'edit') {
		const canLater = tx.occurredAt.getTime() + DAY_MS <= Date.now();
		return inline([
			[btn(T.editAmount, `ea:${tx.id}`), btn(T.editNote, `en:${tx.id}`)],
			[btn(T.dayEarlier, `back:${tx.id}`), ...(canLater ? [btn(T.dayLater, `fwd:${tx.id}`)] : [])],
			[back]
		]);
	}
	if (mode === 'amount') return inline([[btn(T.back, `ed:${tx.id}`)]]);
	if (mode === 'note')
		return inline([
			[...(tx.note ? [btn(T.clearNote, `ec:${tx.id}`)] : []), btn(T.back, `ed:${tx.id}`)]
		]);

	if (tx.type === 'TRANSFER') return inline([[change, remove]]);
	if (tx.type === 'DEPOSIT') return inline([[btn(T.account, `accs:${tx.id}`)], [change, remove]]);

	if (mode === 'categories' || !tx.category) {
		const kind: Kind = tx.type;
		const rows: InlineKeyboardButton[][] = grid(
			categories
				.filter((c) => c.kind === kind)
				.map((c) =>
					btn(
						plainIconed(c),
						`sc:${tx.id}:${c.id}`,
						c.id === tx.category?.id ? 'primary' : undefined
					)
				)
		);
		const toggle = btn(kind === 'EXPENSE' ? T.toIncome : T.toExpense, `tt:${tx.id}`);
		if (tx.category) rows.push([toggle, back]);
		else rows.push([toggle, change], [remove]);
		return inline(rows);
	}

	return inline([
		[btn(T.category, `cats:${tx.id}`), btn(T.account, `accs:${tx.id}`)],
		[change, remove]
	]);
}

export function createBot(token: string, db: BotStore, options: BotOptions = {}): Bot<BotContext> {
	const store = withLinkCache(db);
	const bot = new Bot<BotContext>(token, { botInfo: options.botInfo });
	bot.api.config.use(autoRetry());

	// ── Надёжность ──────────────────────────────────────────────────────

	// Любая ошибка — в лог и короткое сообщение человеку, а не тишина.
	// Ловим здесь, а не в bot.catch: так вебхук всегда отвечает 200 и Telegram
	// не присылает то же сообщение повторно (иначе — двойная запись).
	bot.use(async (ctx, next) => {
		try {
			await next();
		} catch (err) {
			console.error(`[bot] ошибка в обновлении ${ctx.update.update_id}:`, err);
			await tellFailure(ctx);
		}
	});

	// Только личка: в группах пишут посторонние.
	bot.use(async (ctx, next) => {
		if (ctx.chat?.type === 'private' && ctx.from && !ctx.from.is_bot) await next();
	});

	// ── Привязка ────────────────────────────────────────────────────────

	bot.command('start', async (ctx) => {
		const telegramId = BigInt(ctx.from!.id);
		const code = ctx.match.trim();

		if (code) {
			const profile = {
				username: ctx.from!.username ?? null,
				firstName: ctx.from!.first_name ?? null
			};
			const linked = await store.redeemCode(code, telegramId, profile);
			await ctx.reply(linked ? LINKED : LINK_EXPIRED, {
				parse_mode: 'HTML',
				...(linked && { reply_markup: mainKeyboard })
			});
			// Уже привязанные Telegram узнают о новом входе — если ссылку увели, это сразу видно.
			if (linked)
				await Promise.all(
					linked.others.map((id) =>
						ctx.api
							.sendMessage(Number(id), newLinkAlert(profile), { parse_mode: 'HTML' })
							.catch(() => {})
					)
				);
			return;
		}

		const link = await store.link(telegramId);
		await ctx.reply(link ? WELCOME_BACK : NOT_LINKED, {
			parse_mode: 'HTML',
			reply_markup: link ? mainKeyboard : { remove_keyboard: true }
		});
	});

	// Всё остальное — только для привязанных аккаунтов.
	bot.use(async (ctx, next) => {
		const link = await store.link(BigInt(ctx.from!.id));
		if (!link) {
			if (ctx.callbackQuery) await ctx.answerCallbackQuery();
			await ctx.reply(NOT_LINKED, { parse_mode: 'HTML', reply_markup: { remove_keyboard: true } });
			return;
		}
		ctx.linked = link;
		await next();
	});

	const me = (ctx: BotContext) => ctx.linked!;
	/** Страна, где сейчас ведётся учёт: бот видит и пишет только её записи. */
	const here = (ctx: BotContext): Ledger => ledgerOf(me(ctx).country);

	/** Категория, выбранная кнопкой, — если её выбрали недавно. */
	function pendingCategoryId(ctx: BotContext): string | null {
		const { pendingCategoryId, pendingAt } = me(ctx);
		if (!pendingCategoryId || !pendingAt) return null;
		return Date.now() - pendingAt.getTime() < PENDING_TTL_MS ? pendingCategoryId : null;
	}

	/** Правка, которую ждём, — если её начали недавно. */
	function pendingEdit(ctx: BotContext): PendingEdit | null {
		const { pendingEdit, pendingAt } = me(ctx);
		if (!pendingEdit || !pendingAt || Date.now() - pendingAt.getTime() >= PENDING_TTL_MS)
			return null;
		const m = /^([an]):(\w+):(\d+)$/.exec(pendingEdit);
		return m ? { field: m[1] as 'a' | 'n', txId: m[2], messageId: Number(m[3]) } : null;
	}

	async function setPendingEdit(ctx: BotContext, edit: string) {
		const link = me(ctx);
		await store.setPendingEdit(link.telegramId, edit);
		Object.assign(link, pendingFields(null, edit));
	}

	async function clearPending(ctx: BotContext) {
		const link = me(ctx);
		if (!link.pendingCategoryId && !link.pendingEdit) return;
		await store.setPending(link.telegramId, null);
		Object.assign(link, pendingFields(null, null));
	}

	// Нажал другую кнопку — правку, которую ждали, отменяем: иначе следующая
	// запись («250 кава») молча поменяла бы старую.
	bot.on('callback_query:data', async (ctx, next) => {
		if (me(ctx).pendingEdit && !/^e[an]:/.test(ctx.callbackQuery.data)) await clearPending(ctx);
		await next();
	});

	// ── Кнопки внизу и команды ──────────────────────────────────────────

	const actions: Record<ActionId, (ctx: BotContext) => Promise<unknown>> = {
		expense: (ctx) => askCategory(ctx, 'EXPENSE'),
		income: (ctx) => askCategory(ctx, 'INCOME'),
		deposit: (ctx) => showDeposit(ctx),
		save: (ctx) => showSave(ctx),
		today: (ctx) => showDay(ctx, dayKeyOf(new Date(), me(ctx).tz)),
		week: (ctx) => showWeek(ctx, weekKeyOf(new Date(), me(ctx).tz)),
		month: (ctx) => showMonth(ctx, monthKeyOf(new Date(), me(ctx).tz)),
		advice: (ctx) => showAdvice(ctx),
		balance: (ctx) => showBalance(ctx),
		last: (ctx) => showHistory(ctx, 0),
		undo: askUndo,
		country: (ctx) => showCountry(ctx),
		categories: async (ctx) =>
			ctx.reply(categoriesText(await store.categories(me(ctx).userId)), { parse_mode: 'HTML' }),
		help: (ctx) => ctx.reply(HELP, { parse_mode: 'HTML', reply_markup: mainKeyboard }),
		settings: (ctx) =>
			ctx.reply(SETTINGS_TEXT, { parse_mode: 'HTML', reply_markup: settingsKeyboard }),
		commands: (ctx) =>
			ctx.reply(commandsText(), { parse_mode: 'HTML', reply_markup: settingsKeyboard }),
		main: (ctx) => ctx.reply(MAIN_TEXT, { parse_mode: 'HTML', reply_markup: mainKeyboard })
	};

	async function runAction(ctx: BotContext, id: ActionId, oldKeyboard = false) {
		// Ушёл в другой раздел — значит, сумму для выбранной категории уже не ждём.
		// «Внести» сам начинает ждать сумму — ему чистить нечего.
		if (id !== 'expense' && id !== 'income' && id !== 'deposit') await clearPending(ctx);
		if (oldKeyboard) await ctx.reply(T.keyboardUpdated, { reply_markup: mainKeyboard });
		await actions[id](ctx);
	}

	for (const id of COMMAND_ORDER) bot.command(ACTIONS[id].command, (ctx) => runAction(ctx, id));

	bot.on('message:text', async (ctx, next) => {
		const text = ctx.message.text;
		if (text.startsWith('/')) return next();
		const id = matchButton(text);
		// Ждём новое описание — им может быть и слово «історія». Кнопкой считаем
		// только нажатую надпись клавиатуры, она правку отменяет.
		const editing = pendingEdit(ctx);
		const keyPressed = !!id && (text.trim() === ACTIONS[id].label || isOldLabel(text));
		if (editing && !keyPressed) return applyEdit(ctx, editing, text);
		// «країна Польща», «страна германия» — сменить страну словами
		const place = /^(?:країна|страна|country)\s+(.+)$/iu.exec(text.trim());
		if (place && !/\d/.test(text)) return setCountryByName(ctx, place[1]);
		if (id) return runAction(ctx, id, isOldLabel(text));
		await record(ctx, text);
	});

	// ── Голосовые ───────────────────────────────────────────────────────

	const voice = options.voice;
	const download =
		voice?.download ??
		(async (filePath: string) => {
			const res = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
			if (!res.ok) throw new Error(`файл голосового: HTTP ${res.status}`);
			return new Uint8Array(await res.arrayBuffer());
		});

	/** «печатает…» в шапке чата, пока слушаем: Telegram гасит его через 5 с. */
	function keepTyping(ctx: BotContext): () => void {
		const ping = () => void ctx.replyWithChatAction('typing').catch(() => {});
		ping();
		const timer = setInterval(ping, 4500);
		return () => clearInterval(timer);
	}

	/** Что человек сказал — или null, если ответ уже отправлен (длинное, не вышло, тишина). */
	async function hear(ctx: BotContext): Promise<string | null> {
		const { duration } = ctx.message!.voice!;
		if (duration > MAX_VOICE_SECONDS) {
			await ctx.reply(T.voiceTooLong(MAX_VOICE_SECONDS));
			return null;
		}
		const stop = keepTyping(ctx);
		let heard: string;
		try {
			const { userId } = me(ctx);
			const [file, categories, accounts] = await Promise.all([
				ctx.getFile(),
				store.categories(userId),
				store.accounts(userId)
			]);
			if (!file.file_path) throw new Error('Telegram не дал file_path');
			// подсказки модели: сперва названия категорий и счетов, потом слова-подсказки
			const hints = [
				...new Set([
					...categories.map((c) => c.name),
					...accounts.map((a) => a.name),
					...categories.flatMap((c) => c.keywords)
				])
			].slice(0, MAX_HINTS);
			heard = (await voice!.transcribe(await download(file.file_path), hints)).trim();
		} catch (err) {
			console.error('[bot] голосовое не распознано:', err);
			await ctx.reply(T.voiceFailed, { reply_markup: mainKeyboard });
			return null;
		} finally {
			stop();
		}
		if (!heard) {
			await ctx.reply(T.voiceEmpty);
			return null;
		}
		return heard;
	}

	if (voice)
		bot.on('message:voice', async (ctx) => {
			const heard = await hear(ctx);
			if (!heard) return;
			// ждём новую сумму или описание — голосом тоже можно
			const editing = pendingEdit(ctx);
			if (editing)
				return applyEdit(
					ctx,
					editing,
					editing.field === 'a' ? toEntryText(heard) : toNoteText(heard)
				);
			await record(ctx, toEntryText(heard), heard);
		});

	// ── Фото чеков ──────────────────────────────────────────────────────
	//
	// Чек читает ИИ (receipt/read.ts). Здесь — всё, что до и после: только
	// привязанные люди в личке (проверено выше), не чаще RECEIPTS_PER_MINUTE /
	// RECEIPTS_PER_DAY, фото не больше MAX_PHOTO_BYTES, только JPEG и без
	// метаданных (координаты съёмки наружу не уходят). Фото живёт только в
	// памяти на время запроса: не сохраняется и не пишется в лог. Записали
	// расход — бот удаляет фото и из чата Telegram.

	const receipt = options.receipt;
	const receiptsPerMinute = createLimiter({ max: RECEIPTS_PER_MINUTE, windowMs: 60_000 });
	const receiptsPerDay = createLimiter({ max: RECEIPTS_PER_DAY, windowMs: DAY_MS });
	const downloadPhoto = receipt?.download ?? ((path, max) => fetchTelegramFile(token, path, max));

	bot.on('message:photo', async (ctx) => {
		if (!receipt) {
			await ctx.reply(T.receiptOff, { parse_mode: 'HTML', reply_markup: mainKeyboard });
			return;
		}
		const { userId, tz, country } = me(ctx);
		const wait = Math.max(receiptsPerMinute.blockedFor(userId), receiptsPerDay.blockedFor(userId));
		if (wait) {
			await ctx.reply(T.receiptTooMany(waitUk(wait)));
			return;
		}
		// самое крупное из вариантов, что Telegram прислал, — но не больше предела
		const size = ctx.message.photo
			.filter((p) => (p.file_size ?? 0) <= MAX_PHOTO_BYTES)
			.sort((a, b) => b.width * b.height - a.width * a.height)[0];
		if (!size) {
			await ctx.reply(T.receiptTooBig);
			return;
		}
		// фото — новое действие: правку старой записи, которую ждали, отменяем
		if (pendingEdit(ctx)) await clearPending(ctx);
		// считаем каждую попытку: запрос к ИИ платный, даже если чек не прочитался
		receiptsPerMinute.hit(userId);
		receiptsPerDay.hit(userId);

		const today = dayKeyOf(new Date(), tz);
		const stop = keepTyping(ctx);
		let reading: ReceiptReading;
		try {
			const [file, categories] = await Promise.all([
				ctx.api.getFile(size.file_id),
				store.categories(userId)
			]);
			if (!file.file_path) throw new Error('Telegram не дал file_path');
			if ((file.file_size ?? 0) > MAX_PHOTO_BYTES) throw new Error('фото больше предела');
			const jpeg = stripJpegMetadata(await downloadPhoto(file.file_path, MAX_PHOTO_BYTES));
			if (!jpeg) {
				await ctx.reply(T.receiptBadImage);
				return;
			}
			reading = await receipt.read(jpeg, {
				categories: categories.filter((c) => c.kind === 'EXPENSE').map((c) => c.name),
				today,
				userId
			});
		} catch (err) {
			// только текст ошибки: ни фото, ни ответа ИИ, ни адреса файла с токеном
			console.error('[bot] чек не прочитан:', err instanceof Error ? err.message : err);
			await ctx.reply(T.receiptFailed, { reply_markup: mainKeyboard });
			return;
		} finally {
			stop();
		}

		if (!reading.ok) {
			const text = reading.problem === 'not_receipt' ? T.receiptNotReceipt : T.receiptNoTotal;
			await ctx.reply(text, { parse_mode: 'HTML' });
			return;
		}
		const found = reading.receipt;
		const ledger = here(ctx);
		if (found.currency && found.currency !== ledger.currency) {
			await ctx.reply(
				T.receiptOtherCurrency(
					formatMoney(found.amount, { code: found.currency }),
					currencyName(found.currency, 'uk'),
					`${flag(country)} ${countryName(country, 'uk')}, ${currencyName(ledger.currency, 'uk')}`
				),
				{ parse_mode: 'HTML' }
			);
			return;
		}

		// дата с чека (уже проверена: не в будущем и не старше месяца), время — сообщения
		const daysAgo = found.date
			? Math.round((Date.parse(today) - Date.parse(found.date)) / DAY_MS)
			: 0;
		const saved = await saveEntry(ctx, {
			amount: found.amount,
			sign: '-',
			note: (ctx.message.caption ?? '').slice(0, MAX_NOTE),
			occurredAt: new Date(ctx.message.date * 1000 - daysAgo * DAY_MS),
			receipt: { merchant: found.merchant, category: found.category }
		});
		// расход записан и карточка уже в чате — фото чека (с хвостом номера карты)
		// убираем из переписки. Не записали — фото остаётся: переснять или вписать текстом.
		// Бот в личке может удалить входящее сообщение младше 48 часов; не вышло — не беда.
		if (saved)
			await ctx.deleteMessage().catch((err: Error) => {
				console.error('[bot] фото чека не удалено:', err.message);
			});
	});

	// картинка, отправленная файлом: EXIF в ней цел, а размер — до 20 МБ; просим фото
	bot.on('message:document', async (ctx, next) => {
		if (!ctx.message.document.mime_type?.startsWith('image/')) return next();
		await ctx.reply(receipt ? T.receiptAsPhoto : T.receiptOff, { parse_mode: 'HTML' });
	});

	// ── Страна, где сейчас ведётся учёт ─────────────────────────────────

	/** Кнопки стран: частые, кроме текущей, — по две в ряд. */
	function countryKeyboard(current: string): InlineKeyboardMarkup {
		const codes = POPULAR_COUNTRIES.filter((c) => c !== current).slice(0, 12);
		return inline(grid(codes.map((c) => btn(`${flag(c)} ${countryName(c, 'uk')}`, `cty:${c}`))));
	}

	async function showCountry(ctx: BotContext) {
		const { country } = me(ctx);
		await ctx.reply(countryText(country), {
			parse_mode: 'HTML',
			reply_markup: countryKeyboard(country)
		});
	}

	/** Новая страна — и часовой пояс её: дни, месяцы и отчёты по местному времени. */
	async function changeCountry(ctx: BotContext, country: string) {
		const link = me(ctx);
		const tz = timezoneOf(country);
		await Promise.all([store.setCountry(link.userId, country, tz), clearPending(ctx)]);
		link.country = country;
		link.tz = tz;
	}

	async function setCountryByName(ctx: BotContext, name: string) {
		const country = findCountry(name);
		if (!country) {
			await ctx.reply(T.unknownCountry, { parse_mode: 'HTML' });
			return;
		}
		await changeCountry(ctx, country);
		await ctx.reply(countrySetText(country), { parse_mode: 'HTML', reply_markup: mainKeyboard });
	}

	bot.callbackQuery(/^cty:([A-Z]{2})$/, async (ctx) => {
		const country = ctx.match[1];
		if (!isCountry(country)) {
			await ctx.answerCallbackQuery({ text: T.staleButton });
			return;
		}
		await Promise.all([changeCountry(ctx, country), ctx.answerCallbackQuery()]);
		await edit(ctx, countrySetText(country), inline([]));
	});

	// ── Запись операции ─────────────────────────────────────────────────

	/** heard — запись из голосового: что бот услышал, строкой над карточкой. */
	async function record(ctx: BotContext, text: string, heard?: string) {
		const { userId, tz, telegramId } = me(ctx);
		const entry = parseEntry(text);
		if (!entry) {
			// человек, похоже, потерялся — заодно вернём кнопки, если их стёрли
			await ctx.reply(heard ? T.voiceNoAmount(heard) : NO_AMOUNT, {
				parse_mode: 'HTML',
				reply_markup: mainKeyboard
			});
			return;
		}

		const occurredAt = new Date(ctx.message!.date * 1000 - entry.daysAgo * DAY_MS);
		// «нз 1000», «відклав 500» — не трата, а отложенные деньги
		const saving = extractSaving(entry.note);
		if (saving) return recordSaving(ctx, entry.amount, saving.note, occurredAt, heard);
		// «внести 5000» или сумма после кнопки «💰 Внести» — не доход, просто деньги на счёт
		const deposit = extractDeposit(entry.note);
		if (deposit || pendingCategoryId(ctx) === DEPOSIT_PENDING)
			return recordDeposit(ctx, entry.amount, deposit?.note ?? entry.note, occurredAt, heard);

		await saveEntry(ctx, {
			amount: entry.amount,
			sign: entry.sign,
			note: entry.note,
			occurredAt,
			heard
		});
	}

	type NewEntry = {
		amount: number;
		/** «+» — доход, «−» — расход, null — решит категория */
		sign: '+' | '-' | null;
		/** слова после суммы (или подпись к фото): описание и, может быть, счёт */
		note: string;
		occurredAt: Date;
		/** из голосового — что бот услышал */
		heard?: string;
		/** с фото чека: магазин и категория, которую предложил ИИ (уже из списка человека) */
		receipt?: { merchant: string | null; category: string | null };
	};

	/**
	 * Доход или расход: счёт и категория по словам, запись, карточка с кнопками.
	 * false — не записано (нет ни одного счёта).
	 */
	async function saveEntry(ctx: BotContext, entry: NewEntry): Promise<boolean> {
		const { userId, tz, telegramId } = me(ctx);
		const { occurredAt, heard, receipt } = entry;
		const month = monthKeyOf(occurredAt, tz);
		const [categories, accounts, spent] = await Promise.all([
			store.categories(userId),
			store.accounts(userId),
			store.spentByCategory(userId, monthRange(month, tz), here(ctx))
		]);
		if (accounts.length === 0) {
			await ctx.reply(NO_ACCOUNTS, { reply_markup: mainKeyboard });
			return false;
		}

		const named = extractAccount(entry.note, accounts);
		const note = named.note;
		const account = named.account ?? accounts.find((a) => a.isDefault) ?? accounts[0];
		const expense = categories.filter((c) => c.kind === 'EXPENSE');
		const income = categories.filter((c) => c.kind === 'INCOME');

		const pending = pendingCategoryId(ctx);
		let category = pending ? (categories.find((c) => c.id === pending) ?? null) : null;
		// чек — всегда расход: категорию дохода, выбранную раньше кнопкой, не берём
		if (receipt && category?.kind !== 'EXPENSE') category = null;
		if (!category && receipt?.category)
			category = expense.find((c) => c.name === receipt.category) ?? null;
		// по чему узнавать категорию: слова человека, а у чека без подписи — магазин
		const about = note || receipt?.merchant || '';
		if (!category && about) {
			if (entry.sign === '+') category = matchCategory(about, income);
			else if (entry.sign === '-') category = matchCategory(about, expense);
			else {
				// без знака — что сильнее: «зарплата 30000» — доход, «яблоки 45» — расход,
				// «продал куртку 2000» — доход (слово «продал» сильнее товара «куртка»)
				const spent = bestMatch(about, expense);
				const earned = bestMatch(about, income);
				category = earned.score > spent.score ? earned.category : spent.category;
			}
		}

		// «продукти атб» в «Продуктах» → описание «атб»: название категории и так видно рядом;
		// из голосового — ещё и место в конец: «в АТБ хліб» → «хліб в АТБ»
		const tidy = tidyNote(category ? dropNameWords(note, category.name) : note);
		const cleanNote = (heard ? placeLast(tidy) : tidy) || receipt?.merchant || '';

		const [tx] = await Promise.all([
			store.createTx({
				userId,
				type: category ? category.kind : entry.sign === '+' ? 'INCOME' : 'EXPENSE',
				amount: entry.amount,
				occurredAt,
				accountId: account.id,
				categoryId: category?.id ?? null,
				note: cleanNote.slice(0, MAX_NOTE) || null,
				ledger: here(ctx)
			}),
			me(ctx).pendingCategoryId ? store.setPending(telegramId, null) : null
		]);

		const extra: CardExtra =
			tx.category && tx.type === 'EXPENSE'
				? { spent: (spent.get(tx.category.id) ?? 0) + tx.amount, monthKey: month, heard }
				: { heard };
		if (receipt) extra.receipt = true;
		if (!tx.category) extra.ask = { hint: learnableWord(about, categories), change: false };

		await ctx.reply(cardText(tx, tz, extra), {
			parse_mode: 'HTML',
			reply_markup: cardKeyboard(tx, categories)
		});
		return true;
	}

	// ── Отложить: перевод на «Накопления» ───────────────────────────────

	/**
	 * Отложенное — перевод с обычного счёта (названного словом или основного)
	 * на счёт «Накопления». Его нет — заводим. Только это и считается к цели.
	 */
	async function recordSaving(
		ctx: BotContext,
		amount: number,
		text: string,
		occurredAt: Date,
		heard?: string
	) {
		const { userId, tz, telegramId } = me(ctx);
		const accounts = await store.accounts(userId);
		const named = extractAccount(text, accounts);
		const regular = accounts.filter((a) => a.type !== 'SAVINGS');
		const from =
			(named.account && named.account.type !== 'SAVINGS' ? named.account : null) ??
			regular.find((a) => a.isDefault) ??
			regular[0];
		if (!from) {
			await ctx.reply(T.noSourceAccount, { reply_markup: mainKeyboard });
			return;
		}
		const to =
			(named.account?.type === 'SAVINGS' ? named.account : null) ??
			accounts.find((a) => a.type === 'SAVINGS') ??
			(await store.addSavingsAccount(userId));

		const [tx] = await Promise.all([
			store.createTransfer({
				userId,
				amount,
				occurredAt,
				accountId: from.id,
				toAccountId: to.id,
				note: tidyNote(named.note).slice(0, MAX_NOTE) || null,
				ledger: here(ctx)
			}),
			me(ctx).pendingCategoryId ? store.setPending(telegramId, null) : null
		]);
		const footer = await goalFooter(ctx, monthKeyOf(occurredAt, tz));
		await ctx.reply(cardText(tx, tz, { footer, heard }), {
			parse_mode: 'HTML',
			reply_markup: cardKeyboard(tx, [])
		});
	}

	/** «🎯 Листопад: відкладено 20 $ з 100 $ — ще 3 639 ₴» — по цели того месяца. */
	async function goalFooter(ctx: BotContext, key: string): Promise<string> {
		const { userId, tz } = me(ctx);
		// Перевод уже записан: если подсчёт не удался, отвечаем без него, а не «ошибкой» —
		// иначе человек отправит «нз» ещё раз и отложит дважды.
		try {
			const [saved, goal] = await Promise.all([
				store.savedByMonth(userId, tz, monthRange(key, tz), here(ctx)),
				loadGoal(store, { id: userId, tz, ledger: here(ctx) }, key)
			]);
			return goalProgressText(key, saved.get(key) ?? 0, goal, here(ctx).currency);
		} catch (err) {
			console.error('[bot] не посчитали, сколько отложено:', err);
			return '';
		}
	}

	/** «🐷 Відкласти»: сколько отложено в этом месяце и кнопка «отложить остаток до цели». */
	async function showSave(ctx: BotContext) {
		const { userId, tz } = me(ctx);
		const now = new Date();
		const key = monthKeyOf(now, tz);
		const [saved, goal, accounts] = await Promise.all([
			store.savedByMonth(userId, tz, monthRange(key, tz), here(ctx)),
			loadGoal(store, { id: userId, tz, ledger: here(ctx) }, key, now),
			store.accounts(userId)
		]);
		const regular = accounts.filter((a) => a.type !== 'SAVINGS');
		const view = saveScreenText({
			key,
			saved: saved.get(key) ?? 0,
			goal,
			from: (regular.find((a) => a.isDefault) ?? regular[0])?.name ?? null,
			to: accounts.find((a) => a.type === 'SAVINGS')?.name ?? null,
			code: here(ctx).currency
		});
		await ctx.reply(view.text, {
			parse_mode: 'HTML',
			reply_markup: view.rest > 0 ? inline([[btn(view.button, `sv:${view.rest}`)]]) : mainKeyboard
		});
	}

	bot.callbackQuery(/^sv:(\d{1,10})$/, async (ctx) => {
		const amount = Number(ctx.match[1]);
		// Сначала убираем кнопку, потом записываем. Второе нажатие (или повтор от
		// Telegram) кнопку уже не уберёт — Telegram ответит «не изменилось», и
		// второй раз мы не отложим.
		const removed =
			amount > 0 &&
			amount < MAX_AMOUNT &&
			(await ctx.editMessageReplyMarkup().then(
				() => true,
				() => false
			));
		await ctx.answerCallbackQuery(removed ? undefined : { text: T.staleButton });
		if (removed) await recordSaving(ctx, amount, '', new Date());
	});

	// ── Внести: деньги, которые просто есть ─────────────────────────────

	/**
	 * «внести 5000» — остаток счёта (названного словом или основного) растёт,
	 * но это не доход: в отчётах, у наставника и в цели не считается.
	 */
	async function recordDeposit(
		ctx: BotContext,
		amount: number,
		text: string,
		occurredAt: Date,
		heard?: string
	) {
		const { userId, tz, telegramId } = me(ctx);
		const accounts = await store.accounts(userId);
		const named = extractAccount(text, accounts);
		const account = named.account ?? defaultOf(accounts);
		if (!account) {
			await ctx.reply(NO_ACCOUNTS, { reply_markup: mainKeyboard });
			return;
		}
		const [tx] = await Promise.all([
			store.createTx({
				userId,
				type: 'DEPOSIT',
				amount,
				occurredAt,
				accountId: account.id,
				categoryId: null,
				note: tidyNote(named.note).slice(0, MAX_NOTE) || null,
				ledger: here(ctx)
			}),
			me(ctx).pendingCategoryId ? store.setPending(telegramId, null) : null
		]);
		const footer = await balanceFooter(ctx, account);
		await ctx.reply(cardText(tx, tz, { footer, heard }), {
			parse_mode: 'HTML',
			reply_markup: cardKeyboard(tx, [])
		});
	}

	/** «💳 Тепер на «Карта»: 12 340 ₴». Не посчитали — без строки, внесение уже записано. */
	async function balanceFooter(ctx: BotContext, account: Account): Promise<string> {
		try {
			const balances = await store.balances(me(ctx).userId, here(ctx));
			return depositFooter(account.name, balances.get(account.id) ?? 0, here(ctx).currency);
		} catch (err) {
			console.error('[bot] не посчитали остаток после внесения:', err);
			return '';
		}
	}

	/** «💰 Внести»: ждём сумму следующим сообщением — её добавим к основному счёту. */
	async function showDeposit(ctx: BotContext) {
		const { userId, telegramId } = me(ctx);
		const [accounts] = await Promise.all([
			store.accounts(userId),
			store.setPending(telegramId, DEPOSIT_PENDING)
		]);
		await ctx.reply(askDepositText(defaultOf(accounts)?.name ?? null), {
			parse_mode: 'HTML',
			reply_markup: inline([[btn(T.cancel, 'unpick')]])
		});
	}

	// ── Выбор категории перед суммой ────────────────────────────────────

	function pickerKeyboard(categories: Category[], kind: Kind): InlineKeyboardMarkup {
		return inline([
			...grid(
				categories.filter((c) => c.kind === kind).map((c) => btn(plainIconed(c), `pick:${c.id}`))
			),
			[btn(T.cancel, 'unpick')]
		]);
	}

	async function askCategory(ctx: BotContext, kind: Kind) {
		const [categories] = await Promise.all([store.categories(me(ctx).userId), clearPending(ctx)]);
		await ctx.reply(askCategoryText(kind), {
			parse_mode: 'HTML',
			reply_markup: pickerKeyboard(categories, kind)
		});
	}

	bot.callbackQuery(/^ask:([EI])$/, async (ctx) => {
		const kind: Kind = ctx.match[1] === 'E' ? 'EXPENSE' : 'INCOME';
		const [categories] = await Promise.all([
			store.categories(me(ctx).userId),
			clearPending(ctx),
			ctx.answerCallbackQuery()
		]);
		await edit(ctx, askCategoryText(kind), pickerKeyboard(categories, kind));
	});

	bot.callbackQuery(/^pick:(\w+)$/, async (ctx) => {
		const { userId, telegramId } = me(ctx);
		const category = (await store.categories(userId)).find((c) => c.id === ctx.match[1]);
		if (!category) {
			await ctx.answerCallbackQuery({ text: T.categoryGone });
			return;
		}
		await Promise.all([store.setPending(telegramId, category.id), ctx.answerCallbackQuery()]);
		await edit(
			ctx,
			askAmountText(category),
			inline([[btn(T.otherCategory, `ask:${kindCode(category.kind)}`), btn(T.cancel, 'unpick')]])
		);
	});

	bot.callbackQuery('unpick', async (ctx) => {
		await Promise.all([
			store.setPending(me(ctx).telegramId, null),
			ctx.answerCallbackQuery({ text: T.cancelled })
		]);
		await ctx.deleteMessage().catch(() => ctx.editMessageReplyMarkup().catch(() => {}));
	});

	// ── Карточка операции и её кнопки ───────────────────────────────────

	const FOOTERS: Partial<Record<CardMode, string>> = {
		edit: T.editWhat,
		amount: T.askAmount,
		note: T.askNote
	};

	/** Траты категории за месяц операции — для строки «У листопаді на …». */
	async function cardExtra(userId: string, tz: string, tx: Tx): Promise<CardExtra> {
		if (tx.type !== 'EXPENSE' || !tx.category) return {};
		const monthKey = monthKeyOf(tx.occurredAt, tz);
		// траты той страны, где записана операция
		const spent = await store.spentByCategory(userId, monthRange(monthKey, tz), {
			country: tx.country,
			currency: tx.currency
		});
		return { spent: spent.get(tx.category.id) ?? 0, monthKey };
	}

	/** Показать карточку в режиме mode — в сообщении с кнопкой или в сообщении messageId. */
	async function showCard(ctx: BotContext, tx: Tx, mode: CardMode = 'view', messageId?: number) {
		const { userId, tz } = me(ctx);
		const needCategories =
			hasCategory(tx.type) && (mode === 'categories' || (mode === 'view' && !tx.category));
		const [extra, categories] = await Promise.all([
			cardExtra(userId, tz, tx),
			needCategories ? store.categories(userId) : ([] as Category[])
		]);
		if (needCategories)
			extra.ask = {
				hint: tx.category ? null : learnableWord(tx.note, categories),
				change: !!tx.category
			};
		extra.footer = FOOTERS[mode];
		await edit(ctx, cardText(tx, tz, extra), cardKeyboard(tx, categories, mode), messageId);
	}

	const NOT_FOUND = T.txGone;

	bot.callbackQuery(/^v:(\w+)$/, async (ctx) => {
		const tx = await store.tx(me(ctx).userId, ctx.match[1]);
		await ctx.answerCallbackQuery(tx ? undefined : { text: NOT_FOUND });
		if (tx) await showCard(ctx, tx);
	});

	bot.callbackQuery(/^cats:(\w+)$/, async (ctx) => {
		const tx = await store.tx(me(ctx).userId, ctx.match[1]);
		await ctx.answerCallbackQuery(tx ? undefined : { text: NOT_FOUND });
		if (tx) await showCard(ctx, tx, 'categories');
	});

	bot.callbackQuery(/^sc:(\w+):(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const [, txId, categoryId] = ctx.match;
		const [tx, categories] = await Promise.all([store.tx(userId, txId), store.categories(userId)]);
		const category = categories.find((c) => c.id === categoryId);
		if (!tx || !category || !hasCategory(tx.type)) {
			await ctx.answerCallbackQuery({ text: T.txOrCategoryGone });
			return;
		}

		// Запоминаем слово, только если его не узнаёт ни одна категория — иначе это просто исправление.
		// «Другое» тоже учит: выбрал его для «туалет» — в следующий раз бот не спросит.
		const word = learnableWord(tx.note, categories);
		const updated = await store.updateTx(
			userId,
			tx.id,
			{ categoryId: category.id, type: category.kind },
			word ? { categoryId: category.id, word } : undefined
		);
		if (!updated) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await Promise.all([
			ctx.answerCallbackQuery({
				text: word ? T.learned(word, category.name) : plainIconed(category)
			}),
			showCard(ctx, updated)
		]);
	});

	bot.callbackQuery(/^tt:(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const tx = await store.tx(userId, ctx.match[1]);
		if (!tx || !hasCategory(tx.type)) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		const type: Kind = tx.type === 'EXPENSE' ? 'INCOME' : 'EXPENSE';
		const updated = await store.updateTx(userId, tx.id, { type, categoryId: null });
		if (!updated) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await Promise.all([
			ctx.answerCallbackQuery({ text: type === 'INCOME' ? T.nowIncome : T.nowExpense }),
			showCard(ctx, updated, 'categories')
		]);
	});

	bot.callbackQuery(/^accs:(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const txId = ctx.match[1];
		const [tx, accounts] = await Promise.all([store.tx(userId, txId), store.accounts(userId)]);
		if (!tx || tx.type === 'TRANSFER') {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await ctx.answerCallbackQuery();
		await ctx
			.editMessageReplyMarkup({
				reply_markup: inline([
					...grid(
						accounts.map((a) =>
							btn(
								plainIconed(a),
								`sa:${txId}:${a.id}`,
								a.id === tx.account.id ? 'primary' : undefined
							)
						)
					),
					[btn(T.back, `v:${txId}`)]
				])
			})
			.catch(ignoreNotModified);
	});

	bot.callbackQuery(/^sa:(\w+):(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const [, txId, accountId] = ctx.match;
		const [tx, accounts] = await Promise.all([store.tx(userId, txId), store.accounts(userId)]);
		const account = accounts.find((a) => a.id === accountId);
		if (!tx || !account || tx.type === 'TRANSFER') {
			await ctx.answerCallbackQuery({ text: T.txOrAccountGone });
			return;
		}
		const updated = await store.updateTx(userId, tx.id, { accountId: account.id });
		if (!updated) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await Promise.all([
			ctx.answerCallbackQuery({ text: plainIconed(account) }),
			showCard(ctx, updated)
		]);
	});

	bot.callbackQuery(/^back:(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const tx = await store.tx(userId, ctx.match[1]);
		const updated = tx
			? await store.updateTx(userId, tx.id, {
					occurredAt: new Date(tx.occurredAt.getTime() - DAY_MS)
				})
			: null;
		if (!updated) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await Promise.all([
			ctx.answerCallbackQuery({ text: T.movedEarlier }),
			showCard(ctx, updated, 'edit')
		]);
	});

	bot.callbackQuery(/^fwd:(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const tx = await store.tx(userId, ctx.match[1]);
		if (!tx) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		const later = new Date(tx.occurredAt.getTime() + DAY_MS);
		if (later.getTime() > Date.now()) {
			await ctx.answerCallbackQuery({ text: T.futureDay });
			return;
		}
		const updated = await store.updateTx(userId, tx.id, { occurredAt: later });
		if (!updated) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await Promise.all([
			ctx.answerCallbackQuery({ text: T.movedLater }),
			showCard(ctx, updated, 'edit')
		]);
	});

	// ── Правка суммы и описания ─────────────────────────────────────────

	bot.callbackQuery(/^ed:(\w+)$/, async (ctx) => {
		const tx = await store.tx(me(ctx).userId, ctx.match[1]);
		await ctx.answerCallbackQuery(tx ? undefined : { text: NOT_FOUND });
		if (tx) await showCard(ctx, tx, 'edit');
	});

	bot.callbackQuery(/^e([an]):(\w+)$/, async (ctx) => {
		const [, field, txId] = ctx.match;
		const tx = await store.tx(me(ctx).userId, txId);
		if (!tx) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		// запомним и сообщение с карточкой — обновим его, когда придёт новое значение
		const messageId = ctx.callbackQuery.message?.message_id ?? 0;
		await Promise.all([
			setPendingEdit(ctx, `${field}:${tx.id}:${messageId}`),
			ctx.answerCallbackQuery()
		]);
		await showCard(ctx, tx, field === 'a' ? 'amount' : 'note');
	});

	bot.callbackQuery(/^ec:(\w+)$/, async (ctx) => {
		const updated = await store.updateTx(me(ctx).userId, ctx.match[1], { note: null });
		if (!updated) {
			await ctx.answerCallbackQuery({ text: NOT_FOUND });
			return;
		}
		await Promise.all([ctx.answerCallbackQuery({ text: T.noteCleared }), showCard(ctx, updated)]);
	});

	/** Пришла новая сумма или описание: меняем запись, обновляем карточку, внизу — подтверждение. */
	async function applyEdit(ctx: BotContext, editing: PendingEdit, text: string) {
		let patch: TxPatch;
		if (editing.field === 'a') {
			const entry = parseEntry(text);
			if (!entry || entry.note) {
				await ctx.reply(T.notAmount, { parse_mode: 'HTML' });
				return;
			}
			patch = { amount: entry.amount };
		} else {
			patch = { note: text.replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE) };
		}

		const [updated] = await Promise.all([
			store.updateTx(me(ctx).userId, editing.txId, patch),
			clearPending(ctx)
		]);
		if (!updated) {
			await ctx.reply(NOT_FOUND);
			return;
		}
		await showCard(ctx, updated, 'view', editing.messageId);
		await ctx.reply(
			editing.field === 'a'
				? T.amountChanged(signed(updated.type, updated.amount))
				: T.noteChanged(updated.note ?? ''),
			{
				parse_mode: 'HTML',
				...(editing.messageId > 0 && {
					reply_parameters: { message_id: editing.messageId, allow_sending_without_reply: true }
				})
			}
		);
	}

	bot.callbackQuery(/^del:(\w+)$/, async (ctx) => {
		const tx = await store.deleteTx(me(ctx).userId, ctx.match[1]);
		if (!tx) {
			await ctx.answerCallbackQuery({ text: T.alreadyDeleted });
			await ctx.editMessageReplyMarkup().catch(() => {});
			return;
		}
		await Promise.all([ctx.answerCallbackQuery({ text: T.deleted }), edit(ctx, deletedText(tx))]);
	});

	async function askUndo(ctx: BotContext) {
		const { userId, tz } = me(ctx);
		const tx = await store.lastCreated(userId);
		if (!tx) {
			await ctx.reply(T.nothingToUndo);
			return;
		}
		await ctx.reply(`${T.askUndo}\n\n${cardText(tx, tz)}`, {
			parse_mode: 'HTML',
			reply_markup: inline([
				[btn(T.yesDelete, `del:${tx.id}`, 'danger'), btn(T.keep, `v:${tx.id}`)]
			])
		});
	}

	// ── Отчёты: день, месяц, счета, история ─────────────────────────────

	async function showDay(ctx: BotContext, key: string, inPlace = false) {
		const { userId, tz } = me(ctx);
		const txs = await store.between(userId, dayRange(key, tz), here(ctx));
		const today = dayKeyOf(new Date(), tz);
		const prev = addDaysToKey(key, -1);
		const next = addDaysToKey(key, 1);
		const label = (k: string) => formatDayShort(dayRange(k, tz).start, tz);
		const nav = inline([
			[
				btn(`‹ ${label(prev)}`, `d:${prev}`),
				...(key < today
					? [btn(next === today ? T.nextToday : `${label(next)} ›`, `d:${next}`)]
					: [])
			]
		]);
		const text = dayText(key, tz, txs, here(ctx).currency);
		if (inPlace) await edit(ctx, text, nav);
		else await ctx.reply(text, { parse_mode: 'HTML', reply_markup: nav });
	}

	bot.callbackQuery(/^d:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		const key = ctx.match[1];
		if (!isDayKey(key) || key > dayKeyOf(new Date(), me(ctx).tz)) {
			await ctx.answerCallbackQuery({ text: T.futureDay });
			return;
		}
		await Promise.all([ctx.answerCallbackQuery(), showDay(ctx, key, true)]);
	});

	async function showMonth(ctx: BotContext, key: string, inPlace = false) {
		const { userId, tz } = me(ctx);
		const currentKey = monthKeyOf(new Date(), tz);
		const prevKey = shiftMonth(key, -1);
		const text = monthText(await loadMonth(store, userId, tz, key, here(ctx)));
		const nextKey = shiftMonth(key, 1);
		const nav = inline([
			[
				btn(`‹ ${monthName(prevKey)}`, `m:${prevKey}`),
				...(key < currentKey ? [btn(`${monthName(nextKey)} ›`, `m:${nextKey}`)] : [])
			]
		]);
		if (inPlace) await edit(ctx, text, nav);
		else await ctx.reply(text, { parse_mode: 'HTML', reply_markup: nav });
	}

	bot.callbackQuery(/^m:(\d{4}-\d{2})$/, async (ctx) => {
		const key = ctx.match[1];
		if (!isMonthKey(key) || key > monthKeyOf(new Date(), me(ctx).tz)) {
			await ctx.answerCallbackQuery({ text: T.futureMonth });
			return;
		}
		await Promise.all([ctx.answerCallbackQuery(), showMonth(ctx, key, true)]);
	});

	// ── Наставник: неделя и советы ──────────────────────────────────────

	const reportUser = (ctx: BotContext): ReportUser => {
		const { userId, tz, weeklyReport } = me(ctx);
		return { id: userId, tz, weeklyReport, ledger: here(ctx) };
	};

	async function showWeek(ctx: BotContext, key: string, inPlace = false) {
		const { text, markup } = await weekView(store, reportUser(ctx), key);
		if (inPlace) await edit(ctx, text, markup);
		else await ctx.reply(text, { parse_mode: 'HTML', reply_markup: markup });
	}

	bot.callbackQuery(/^w:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		const key = ctx.match[1];
		if (!isWeekKey(key) || key > weekKeyOf(new Date(), me(ctx).tz)) {
			await ctx.answerCallbackQuery({ text: T.futureWeek });
			return;
		}
		await Promise.all([ctx.answerCallbackQuery(), showWeek(ctx, key, true)]);
	});

	bot.callbackQuery(/^wr:([01]):(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
		const on = ctx.match[1] === '1';
		const link = me(ctx);
		await store.setWeeklyReport(link.userId, on);
		link.weeklyReport = on;
		const key = ctx.match[2];
		await Promise.all([
			ctx.answerCallbackQuery({ text: on ? T_REPORTS.nowOn : T_REPORTS.nowOff }),
			isWeekKey(key) ? showWeek(ctx, key, true) : null
		]);
	});

	async function showAdvice(ctx: BotContext, inPlace = false) {
		const { text, markup } = await adviceView(store, reportUser(ctx));
		if (inPlace) await edit(ctx, text, markup);
		else await ctx.reply(text, { parse_mode: 'HTML', reply_markup: markup });
	}

	bot.callbackQuery('adv', async (ctx) => {
		await ctx.answerCallbackQuery();
		// советы — новым сообщением: отчёт, под которым нажали, остаётся в чате
		await showAdvice(ctx);
	});

	function defaultOf(accounts: Account[]): Account | undefined {
		return accounts.find((a) => a.isDefault) ?? accounts[0];
	}

	async function showBalance(ctx: BotContext, inPlace = false) {
		const { userId } = me(ctx);
		const [accounts, balances] = await Promise.all([
			store.accounts(userId),
			store.balances(userId, here(ctx))
		]);
		const main = defaultOf(accounts);
		const markup =
			accounts.length > 1
				? inline(
						grid(
							accounts.map((a) =>
								a.id === main?.id
									? btn(`✓ ${plainIconed(a)}`, `da:${a.id}`, 'primary')
									: btn(plainIconed(a), `da:${a.id}`)
							)
						)
					)
				: undefined;
		const text = balanceText(accounts, balances, here(ctx));
		if (inPlace) await edit(ctx, text, markup);
		else await ctx.reply(text, { parse_mode: 'HTML', reply_markup: markup });
	}

	bot.callbackQuery(/^da:(\w+)$/, async (ctx) => {
		const { userId } = me(ctx);
		const accounts = await store.accounts(userId);
		const account = accounts.find((a) => a.id === ctx.match[1]);
		if (!account) {
			await ctx.answerCallbackQuery({ text: T.accountGone });
			return;
		}
		if (
			defaultOf(accounts)?.id !== account.id &&
			!(await store.setDefaultAccount(userId, account.id))
		) {
			await ctx.answerCallbackQuery({ text: T.accountGone });
			return;
		}
		await Promise.all([
			ctx.answerCallbackQuery({ text: T.nowRecording(account.name) }),
			showBalance(ctx, true)
		]);
	});

	async function showHistory(ctx: BotContext, skip: number, inPlace = false) {
		const { userId, tz } = me(ctx);
		const rows = await store.recent(userId, skip, HISTORY_PAGE + 1, here(ctx));
		const page = rows.slice(0, HISTORY_PAGE);
		const nav = inline([
			[
				...(skip > 0 ? [btn(T.newer, `h:${Math.max(0, skip - HISTORY_PAGE)}`)] : []),
				...(rows.length > HISTORY_PAGE ? [btn(T.older, `h:${skip + HISTORY_PAGE}`)] : [])
			]
		]);
		const text = historyText(page, skip, tz);
		if (inPlace) await edit(ctx, text, nav);
		else await ctx.reply(text, { parse_mode: 'HTML', reply_markup: nav });
	}

	bot.callbackQuery(/^h:(\d{1,4})$/, async (ctx) => {
		const skip = Number(ctx.match[1]);
		await Promise.all([ctx.answerCallbackQuery(), showHistory(ctx, skip, true)]);
	});

	// ── Всё остальное ───────────────────────────────────────────────────

	// Клавиатура в Telegram живёт на сообщении, которое её прислало: удалили его или
	// очистили историю — кнопки пропали. Ответы «не понял» приносят их обратно.
	bot.on('message:text', (ctx) => ctx.reply(UNKNOWN_COMMAND, { reply_markup: mainKeyboard }));
	bot.on('message', (ctx) =>
		ctx.reply(ONLY_TEXT, { parse_mode: 'HTML', reply_markup: mainKeyboard })
	);
	bot.on('callback_query:data', (ctx) => ctx.answerCallbackQuery({ text: T.staleButton }));

	bot.catch((err) => {
		console.error(`[bot] ошибка в обновлении ${err.ctx.update.update_id}:`, err.error);
	});

	return bot;
}

// ── Помощники ───────────────────────────────────────────────────────────

/** Скачивание файла из Telegram дольше — бросаем: вебхуку нужно ответить за 25 с. */
const DOWNLOAD_TIMEOUT_MS = 8_000;

/**
 * Файл из Telegram по file_path — не больше maxBytes, даже если сервер
 * соврал о размере. В адресе — токен бота, поэтому в ошибки он не попадает.
 */
export async function fetchTelegramFile(
	token: string,
	filePath: string,
	maxBytes: number
): Promise<Uint8Array> {
	// file_path приходит от Telegram, но проверим: только путь внутри хранилища файлов
	if (!/^[\w\-./]{1,256}$/.test(filePath) || filePath.includes('..'))
		throw new Error('странный file_path');
	const res = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`, {
		signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
	}).catch((err: Error) => {
		throw new Error(`файл не скачан: ${err.name}`);
	});
	if (!res.ok || !res.body) throw new Error(`файл не скачан: HTTP ${res.status}`);
	if (Number(res.headers.get('content-length') ?? 0) > maxBytes) {
		await res.body.cancel();
		throw new Error('файл больше предела');
	}
	const chunks: Uint8Array[] = [];
	let size = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > maxBytes) {
			await reader.cancel();
			throw new Error('файл больше предела');
		}
		chunks.push(value);
	}
	const out = new Uint8Array(size);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out;
}

/** «за 40 с» / «за 14 хв» */
function waitUk(ms: number): string {
	const sec = Math.ceil(ms / 1000);
	if (sec < 60) return `за ${sec} с`;
	const min = Math.ceil(sec / 60);
	return min < 60 ? `за ${min} хв` : `за ${Math.ceil(min / 60)} год`;
}

/** Telegram ругается, если отредактировать сообщение тем же самым текстом, — это не ошибка. */
function ignoreNotModified(err: unknown) {
	if (err instanceof GrammyError && err.description.includes('message is not modified')) return;
	throw err;
}

/**
 * Обновить сообщение на месте: то, под которым нажали кнопку, или messageId
 * (0 — неизвестно какое, сразу шлём новым). Если его уже нельзя править
 * (старше 48 часов или удалено) — пришлём новым сообщением, чтобы ничего не пропало.
 */
async function edit(
	ctx: Context,
	text: string,
	reply_markup?: InlineKeyboardMarkup,
	messageId?: number
) {
	try {
		if (messageId === 0) await ctx.reply(text, { parse_mode: 'HTML', reply_markup });
		else if (messageId)
			await ctx.api.editMessageText(ctx.chat!.id, messageId, text, {
				parse_mode: 'HTML',
				reply_markup
			});
		else await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup });
	} catch (err) {
		if (!(err instanceof GrammyError)) throw err;
		if (err.description.includes('message is not modified')) return;
		if (/message to edit not found|message can't be edited/.test(err.description)) {
			await ctx.reply(text, { parse_mode: 'HTML', reply_markup });
			return;
		}
		throw err;
	}
}

async function tellFailure(ctx: Context) {
	try {
		if (ctx.callbackQuery) {
			await ctx.answerCallbackQuery({ text: FAILED, show_alert: true });
			return;
		}
	} catch {
		// на нажатие уже ответили — скажем в чат
	}
	try {
		if (ctx.chat) await ctx.reply(FAILED);
	} catch {
		// Telegram тоже недоступен — остаётся запись в логе
	}
}
