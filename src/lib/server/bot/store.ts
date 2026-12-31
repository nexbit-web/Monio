/**
 * Всё, что боту нужно от базы, — одним интерфейсом. Бот не знает про Prisma:
 * в работе ему дают prismaStore(db), в тестах — хранилище в памяти
 * (testing/memory-store.ts), и все сценарии проверяются без сети и Neon.
 *
 * Каждый метод — один запрос (или одна транзакция), чтобы ответ в чате
 * приходил за минимум обращений к базе.
 */
import type { Prisma, PrismaClient } from '../prisma/client.ts';
import type { AdvisorSource, MonthCell, UsdRates } from '../../advisor.ts';
import { initializeUser } from '../finance/defaults.ts';
import { goalPlan } from '../finance/goal.ts';
import type { GoalPlan } from '../../goal.ts';
import { usdRates } from '../rates.ts';
import type { Ledger } from '../../countries.ts';
import {
	accountBalances,
	cellsByMonth,
	firstTxAt,
	inLedger,
	savedByMonth,
	totalsByCategory,
	totalsByType,
	type Range
} from '../finance/stats.ts';

export type { Range };

export type Kind = 'EXPENSE' | 'INCOME';
/** DEPOSIT — внесли деньги, которые просто есть: остаток растёт, но это не доход. */
export type TxType = 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'DEPOSIT';

/** У расхода и дохода есть категория; у перевода и внесения — нет. */
export const hasCategory = (type: TxType): type is Kind => type === 'EXPENSE' || type === 'INCOME';
export type AccountType = 'CARD' | 'CASH' | 'SAVINGS' | 'OTHER';

export type Category = {
	id: string;
	kind: Kind;
	name: string;
	icon: string;
	keywords: string[];
	monthlyBudget: number | null;
	/** обязательная трата — наставник не предлагает её урезать */
	essential: boolean;
};

export type Account = {
	id: string;
	name: string;
	icon: string;
	type: AccountType;
	isDefault: boolean;
};

export type Tx = {
	id: string;
	type: TxType;
	/** сотые доли валюты записи, всегда > 0 */
	amount: number;
	/** страна (ISO 3166) и валюта (ISO 4217) записи — в этой валюте и показываем сумму */
	country: string;
	currency: string;
	occurredAt: Date;
	note: string | null;
	category: Category | null;
	account: Account;
	toAccount: Account | null;
};

export type Link = {
	telegramId: bigint;
	userId: string;
	tz: string;
	pendingCategoryId: string | null;
	/** правим запись: «a:<id записи>:<id сообщения>» — ждём сумму, «n:…» — описание */
	pendingEdit: string | null;
	pendingAt: Date | null;
	/** присылать ли отчёт в воскресенье */
	weeklyReport: boolean;
	/** страна, в которой сейчас ведётся учёт (ISO 3166): бот видит только её записи */
	country: string;
};

/** Кому и что из отчётов пора прислать (рассылка по расписанию). */
export type Recipient = {
	userId: string;
	tz: string;
	telegramIds: bigint[];
	weeklyReport: boolean;
	monthlyReport: boolean;
	lastWeeklyReport: string | null;
	lastMonthlyReport: string | null;
	country: string;
};

export type ReportKind = 'weekly' | 'monthly';

export type NewTx = {
	userId: string;
	/** DEPOSIT — без категории */
	type: Kind | 'DEPOSIT';
	amount: number;
	occurredAt: Date;
	accountId: string;
	categoryId: string | null;
	note: string | null;
	/** страна и валюта, где записано, — текущая страна человека */
	ledger: Ledger;
	/** откуда запись; по умолчанию — Telegram */
	source?: 'TELEGRAM' | 'APPLE_PAY';
	/** ID операции с телефона: второй раз ту же не запишем */
	externalId?: string;
};

export type NewTransfer = {
	userId: string;
	amount: number;
	occurredAt: Date;
	accountId: string;
	toAccountId: string;
	note: string | null;
	ledger: Ledger;
};

export type TxPatch = Partial<{
	type: Kind;
	categoryId: string | null;
	accountId: string;
	occurredAt: Date;
	amount: number;
	note: string | null;
}>;

export interface BotStore extends AdvisorSource {
	/** Привязка Telegram → пользователь; заодно создаёт стартовые счета и категории. */
	link(telegramId: bigint): Promise<Link | null>;
	/**
	 * Привязать по одноразовому коду из CRM. null — код неверный или истёк.
	 * others — Telegram, которые уже были привязаны к этому аккаунту: их
	 * предупреждаем о новом входе.
	 */
	redeemCode(
		code: string,
		telegramId: bigint,
		profile: { username: string | null; firstName: string | null }
	): Promise<{ others: bigint[] } | null>;
	/** Ждём сумму для выбранной категории; null — ничего не ждём (сбрасывает и правку). */
	setPending(telegramId: bigint, categoryId: string | null): Promise<void>;
	/** Ждём новую сумму или описание записи; null — ничего не ждём (сбрасывает и категорию). */
	setPendingEdit(telegramId: bigint, edit: string | null): Promise<void>;

	/** Активные категории в порядке из CRM; withArchived — и архивные (для отчётов). */
	categories(userId: string, withArchived?: boolean): Promise<Category[]>;
	/** Активные счета в порядке из CRM. */
	accounts(userId: string): Promise<Account[]>;
	setDefaultAccount(userId: string, accountId: string): Promise<boolean>;
	addKeyword(userId: string, categoryId: string, word: string): Promise<void>;

	/** Записать в стране input.ledger — там, где человек сейчас. */
	createTx(input: NewTx): Promise<Tx>;
	/** Перевод между своими счетами — так записываем отложенное («нз 1000»). */
	createTransfer(input: NewTransfer): Promise<Tx>;
	/** Счёта «Накопления» нет — заводим его, чтобы было куда откладывать. */
	addSavingsAccount(userId: string): Promise<Account>;
	/** null — операции нет или она чужая. */
	tx(userId: string, id: string): Promise<Tx | null>;
	updateTx(userId: string, id: string, patch: TxPatch, learn?: LearnWord): Promise<Tx | null>;
	deleteTx(userId: string, id: string): Promise<Tx | null>;
	/** Последняя записанная (по времени создания, а не операции). */
	lastCreated(userId: string): Promise<Tx | null>;
	/** Запись с ID операции с телефона (Apple Pay); null — такой ещё нет. */
	txByExternalId(userId: string, externalId: string): Promise<Tx | null>;
	/** Страна последней записи в валюте currency; null — в ней ещё не записывал. */
	lastCountryWith(userId: string, currency: string): Promise<string | null>;
	// Дальше — только записи страны ledger, в её валюте: другие страны не видны.

	/** Операции за период, по времени. */
	between(userId: string, range: Range, ledger: Ledger): Promise<Tx[]>;
	/** Последние по времени операции, с пропуском skip. */
	recent(userId: string, skip: number, take: number, ledger: Ledger): Promise<Tx[]>;

	totals(
		userId: string,
		range: Range,
		ledger: Ledger
	): Promise<{ income: number; expense: number }>;
	/** categoryId → расходы за период; ключ null — без категории. */
	spentByCategory(
		userId: string,
		range: Range,
		ledger: Ledger
	): Promise<Map<string | null, number>>;
	balances(userId: string, ledger: Ledger): Promise<Map<string, number>>;
	/** Доходы и расходы по месяцам и категориям — для наставника. */
	monthCells(userId: string, tz: string, range: Range, ledger: Ledger): Promise<MonthCell[]>;
	/** Отложено по месяцам: переводы на «Накопления» минус обратно. */
	savedByMonth(
		userId: string,
		tz: string,
		range: Range,
		ledger: Ledger
	): Promise<Map<string, number>>;
	/** Самая ранняя операция в этой стране — начало учёта. */
	firstTxAt(userId: string, ledger: Ledger): Promise<Date | null>;
	/** Цели наставника по месяцам: сколько откладывать и в какой валюте. */
	goalPlan(userId: string): Promise<GoalPlan>;
	/** Сколько валюты currency за $1 (в тестах — постоянный курс). */
	usdRates(now: Date, currency: string): Promise<UsdRates>;
	/** Сменить страну, в которой ведётся учёт, и часовой пояс вместе с ней. */
	setCountry(userId: string, country: string, tz: string): Promise<void>;

	/** Включить или выключить отчёт по воскресеньям. */
	setWeeklyReport(userId: string, on: boolean): Promise<void>;
	/** Пользователи с привязанным Telegram — для рассылки отчётов. */
	reportRecipients(): Promise<Recipient[]>;
	/**
	 * Забронировать отправку отчёта за период key: true, только если его ещё не
	 * отправляли (last < key). Две рассылки одновременно не пришлют его дважды.
	 */
	claimReport(userId: string, kind: ReportKind, key: string): Promise<boolean>;
	/** Отчёт не ушёл — вернуть прежнюю отметку, чтобы следующая рассылка попробовала снова. */
	releaseReport(userId: string, kind: ReportKind, key: string, prev: string | null): Promise<void>;
}

/** Слово, которое запоминаем за категорией вместе со сменой категории. */
export type LearnWord = { categoryId: string; word: string };

/** Ждём что-то одно: сумму для категории или правку записи. */
export function pendingFields(categoryId: string | null, edit: string | null) {
	return {
		pendingCategoryId: categoryId,
		pendingEdit: categoryId ? null : edit,
		pendingAt: categoryId || edit ? new Date() : null
	};
}

/** Сколько помним привязку Telegram → пользователь. */
export const LINK_CACHE_MS = 60_000;

/**
 * Привязку спрашиваем у базы на каждое сообщение, а меняется она редко.
 * Помним её минуту: несколько записей подряд — без лишнего запроса (~150 мс
 * до Neon). Выбор категории (pending) меняет сам бот — его обновляем на месте.
 * Отвязку в CRM или смену часового пояса бот заметит не позже чем через минуту.
 */
export function withLinkCache(store: BotStore, ttlMs = LINK_CACHE_MS): BotStore {
	const cache = new Map<bigint, { link: Link; at: number }>();
	return {
		...store,
		async link(telegramId) {
			const hit = cache.get(telegramId);
			if (hit && Date.now() - hit.at < ttlMs) return { ...hit.link };
			const link = await store.link(telegramId);
			if (link) cache.set(telegramId, { link: { ...link }, at: Date.now() });
			else cache.delete(telegramId);
			return link;
		},
		async redeemCode(code, telegramId, profile) {
			cache.delete(telegramId);
			return store.redeemCode(code, telegramId, profile);
		},
		async setPending(telegramId, categoryId) {
			await store.setPending(telegramId, categoryId);
			const hit = cache.get(telegramId);
			if (hit) Object.assign(hit.link, pendingFields(categoryId, null));
		},
		async setPendingEdit(telegramId, edit) {
			await store.setPendingEdit(telegramId, edit);
			const hit = cache.get(telegramId);
			if (hit) Object.assign(hit.link, pendingFields(null, edit));
		},
		async setWeeklyReport(userId, on) {
			await store.setWeeklyReport(userId, on);
			for (const hit of cache.values()) if (hit.link.userId === userId) hit.link.weeklyReport = on;
		},
		async setCountry(userId, country, tz) {
			await store.setCountry(userId, country, tz);
			for (const hit of cache.values()) {
				if (hit.link.userId !== userId) continue;
				hit.link.country = country;
				hit.link.tz = tz;
			}
		}
	};
}

// ── Prisma ──────────────────────────────────────────────────────────────

const ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

const CATEGORY_FIELDS = {
	id: true,
	kind: true,
	name: true,
	icon: true,
	keywords: true,
	monthlyBudget: true,
	essential: true
} satisfies Prisma.CategorySelect;

const ACCOUNT_FIELDS = {
	id: true,
	name: true,
	icon: true,
	type: true,
	isDefault: true
} satisfies Prisma.AccountSelect;

const TX_FIELDS = {
	id: true,
	type: true,
	amount: true,
	country: true,
	currency: true,
	occurredAt: true,
	note: true,
	category: { select: CATEGORY_FIELDS },
	account: { select: ACCOUNT_FIELDS },
	toAccount: { select: ACCOUNT_FIELDS }
} satisfies Prisma.TransactionSelect;

/** Prisma бросает P2025, если записи под условием нет, — для бота это просто «не нашлось». */
function notFound(err: unknown): null {
	if (err && typeof err === 'object' && 'code' in err && err.code === 'P2025') return null;
	throw err;
}

export function prismaStore(db: PrismaClient): BotStore {
	return {
		async link(telegramId) {
			const link = await db.telegramLink.findUnique({
				where: { telegramId },
				select: {
					telegramId: true,
					userId: true,
					pendingCategoryId: true,
					pendingEdit: true,
					pendingAt: true,
					user: {
						select: {
							timezone: true,
							initializedAt: true,
							weeklyReport: true,
							country: true
						}
					}
				}
			});
			if (!link) return null;
			if (!link.user.initializedAt) await initializeUser(db, link.userId);
			return {
				telegramId: link.telegramId,
				userId: link.userId,
				tz: link.user.timezone,
				pendingCategoryId: link.pendingCategoryId,
				pendingEdit: link.pendingEdit,
				pendingAt: link.pendingAt,
				weeklyReport: link.user.weeklyReport,
				country: link.user.country
			};
		},

		async redeemCode(code, telegramId, profile) {
			const row = await db.telegramLinkCode.findUnique({ where: { code } });
			if (!row || row.expiresAt.getTime() < Date.now()) return null;
			const [, , others] = await db.$transaction([
				db.telegramLink.upsert({
					where: { telegramId },
					create: { telegramId, userId: row.userId, ...profile },
					update: { userId: row.userId, ...profile, ...pendingFields(null, null) }
				}),
				db.telegramLinkCode.delete({ where: { code } }),
				db.telegramLink.findMany({
					where: { userId: row.userId, NOT: { telegramId } },
					select: { telegramId: true }
				})
			]);
			await initializeUser(db, row.userId);
			return { others: others.map((o) => o.telegramId) };
		},

		async setPending(telegramId, categoryId) {
			await db.telegramLink.update({
				where: { telegramId },
				data: pendingFields(categoryId, null)
			});
		},

		async setPendingEdit(telegramId, edit) {
			await db.telegramLink.update({ where: { telegramId }, data: pendingFields(null, edit) });
		},

		categories: (userId, withArchived = false) =>
			db.category.findMany({
				where: { userId, ...(!withArchived && { archived: false }) },
				orderBy: ORDER,
				select: CATEGORY_FIELDS
			}),

		accounts: (userId) =>
			db.account.findMany({
				where: { userId, archived: false },
				orderBy: ORDER,
				select: ACCOUNT_FIELDS
			}),

		async setDefaultAccount(userId, accountId) {
			const account = await db.account.findFirst({
				where: { id: accountId, userId, archived: false },
				select: { id: true }
			});
			if (!account) return false;
			await db.$transaction([
				db.account.updateMany({
					where: { userId, isDefault: true, id: { not: accountId } },
					data: { isDefault: false }
				}),
				db.account.update({ where: { id: accountId }, data: { isDefault: true } })
			]);
			return true;
		},

		async addKeyword(userId, categoryId, word) {
			await db.category.updateMany({
				where: { id: categoryId, userId },
				data: { keywords: { push: word } }
			});
		},

		createTx: ({ ledger, source = 'TELEGRAM', ...input }) =>
			db.transaction.create({
				data: { ...input, ...inLedger(ledger), source },
				select: TX_FIELDS
			}),

		createTransfer: ({ ledger, ...input }) =>
			db.transaction.create({
				data: {
					...input,
					...inLedger(ledger),
					type: 'TRANSFER',
					categoryId: null,
					source: 'TELEGRAM'
				},
				select: TX_FIELDS
			}),

		async addSavingsAccount(userId) {
			const count = await db.account.count({ where: { userId } });
			return db.account.create({
				data: { userId, name: 'Накопления', type: 'SAVINGS', icon: 'savings', sortOrder: count },
				select: ACCOUNT_FIELDS
			});
		},

		tx: (userId, id) => db.transaction.findFirst({ where: { id, userId }, select: TX_FIELDS }),

		async updateTx(userId, id, patch, learn) {
			const update = db.transaction.update({
				where: { id, userId },
				data: patch,
				select: TX_FIELDS
			});
			if (!learn) return update.catch(notFound);
			const [tx] = (await db
				.$transaction([
					update,
					db.category.updateMany({
						where: { id: learn.categoryId, userId },
						data: { keywords: { push: learn.word } }
					})
				])
				.catch(notFound)) ?? [null];
			return tx;
		},

		deleteTx: (userId, id) =>
			db.transaction.delete({ where: { id, userId }, select: TX_FIELDS }).catch(notFound),

		lastCreated: (userId) =>
			db.transaction.findFirst({
				where: { userId },
				orderBy: { createdAt: 'desc' },
				select: TX_FIELDS
			}),

		txByExternalId: (userId, externalId) =>
			db.transaction.findUnique({
				where: { userId_externalId: { userId, externalId } },
				select: TX_FIELDS
			}),

		async lastCountryWith(userId, currency) {
			const row = await db.transaction.findFirst({
				where: { userId, currency },
				orderBy: { occurredAt: 'desc' },
				select: { country: true }
			});
			return row?.country ?? null;
		},

		between: (userId, range, ledger) =>
			db.transaction.findMany({
				where: { userId, ...inLedger(ledger), occurredAt: { gte: range.start, lt: range.end } },
				orderBy: { occurredAt: 'asc' },
				select: TX_FIELDS
			}),

		recent: (userId, skip, take, ledger) =>
			db.transaction.findMany({
				where: { userId, ...inLedger(ledger) },
				orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
				skip,
				take,
				select: TX_FIELDS
			}),

		totals: (userId, range, ledger) => totalsByType(db, userId, range, ledger),
		spentByCategory: (userId, range, ledger) =>
			totalsByCategory(db, userId, range, 'EXPENSE', ledger),
		balances: (userId, ledger) => accountBalances(db, userId, ledger),
		monthCells: (userId, tz, range, ledger) => cellsByMonth(db, userId, tz, range, ledger),
		savedByMonth: (userId, tz, range, ledger) => savedByMonth(db, userId, tz, range, ledger),
		firstTxAt: (userId, ledger) => firstTxAt(db, userId, ledger),
		goalPlan: (userId) => goalPlan(db, userId),
		usdRates: (now, currency) => usdRates(now, currency),

		async setCountry(userId, country, tz) {
			await db.user.update({ where: { id: userId }, data: { country, timezone: tz } });
		},

		async setWeeklyReport(userId, on) {
			await db.user.update({ where: { id: userId }, data: { weeklyReport: on } });
		},

		async reportRecipients() {
			const users = await db.user.findMany({
				where: { telegramLinks: { some: {} } },
				select: {
					id: true,
					timezone: true,
					weeklyReport: true,
					monthlyReport: true,
					lastWeeklyReport: true,
					lastMonthlyReport: true,
					country: true,
					telegramLinks: { select: { telegramId: true }, orderBy: { createdAt: 'asc' } }
				}
			});
			return users.map((u) => ({
				userId: u.id,
				tz: u.timezone,
				telegramIds: u.telegramLinks.map((l) => l.telegramId),
				weeklyReport: u.weeklyReport,
				monthlyReport: u.monthlyReport,
				lastWeeklyReport: u.lastWeeklyReport,
				lastMonthlyReport: u.lastMonthlyReport,
				country: u.country
			}));
		},

		async claimReport(userId, kind, key) {
			const field = kind === 'weekly' ? 'lastWeeklyReport' : 'lastMonthlyReport';
			// одно условное обновление: из двух одновременных рассылок пройдёт только одна
			const { count } = await db.user.updateMany({
				where: { id: userId, OR: [{ [field]: null }, { [field]: { lt: key } }] },
				data: { [field]: key }
			});
			return count === 1;
		},

		async releaseReport(userId, kind, key, prev) {
			const field = kind === 'weekly' ? 'lastWeeklyReport' : 'lastMonthlyReport';
			await db.user.updateMany({ where: { id: userId, [field]: key }, data: { [field]: prev } });
		}
	};
}
