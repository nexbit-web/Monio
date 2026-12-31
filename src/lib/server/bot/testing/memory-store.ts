/**
 * Хранилище бота в памяти — для тестов. Повторяет поведение prismaStore:
 * порядок сортировки, проверку владельца, учёт переводов в остатках.
 * Считает обращения (calls), чтобы тесты ловили лишние запросы к базе,
 * и умеет «сломаться» на нужном методе (failNext) — для проверки ошибок.
 */
import {
	DEFAULT_ACCOUNTS,
	DEFAULT_EXPENSE_CATEGORIES,
	DEFAULT_INCOME_CATEGORIES
} from '../../finance/defaults.ts';
import { monthKeyOf } from '../../../date.ts';
import { pendingFields } from '../store.ts';
import type { MonthCell, UsdRates } from '../../../advisor.ts';
import type { GoalChange, GoalPlan } from '../../../goal.ts';
import type { Ledger } from '../../../countries.ts';
import type {
	Account,
	AccountType,
	BotStore,
	Category,
	Kind,
	LearnWord,
	Link,
	NewTransfer,
	NewTx,
	Range,
	Recipient,
	ReportKind,
	Tx,
	TxPatch,
	TxType
} from '../store.ts';

type UserRow = {
	id: string;
	tz: string;
	initialized: boolean;
	weeklyReport: boolean;
	monthlyReport: boolean;
	lastWeeklyReport: string | null;
	lastMonthlyReport: string | null;
	/** цель до первой своей — в долларах */
	goalUsd: number;
	/** свои цели: с какого месяца сколько и в какой валюте */
	goals: GoalChange[];
	country: string;
};
type LinkRow = {
	telegramId: bigint;
	userId: string;
	username: string | null;
	firstName: string | null;
	pendingCategoryId: string | null;
	pendingEdit: string | null;
	pendingAt: Date | null;
};
type CategoryRow = Category & { userId: string; archived: boolean; sortOrder: number; seq: number };
type AccountRow = Account & {
	userId: string;
	archived: boolean;
	sortOrder: number;
	openingBalance: number;
	/** страна и валюта начального остатка */
	country: string;
	currency: string;
	seq: number;
};
type TxRow = {
	id: string;
	userId: string;
	type: TxType;
	amount: number;
	occurredAt: Date;
	note: string | null;
	categoryId: string | null;
	accountId: string;
	toAccountId: string | null;
	country: string;
	currency: string;
	source: 'WEB' | 'TELEGRAM' | 'APPLE_PAY';
	externalId?: string;
	seq: number;
};

export type MemoryStore = ReturnType<typeof memoryStore>;

export function memoryStore() {
	let counter = 0;
	/** id как у cuid: 25 символов — чтобы проверять длину callback_data честно */
	const newId = () => `c${(++counter).toString(36).padStart(24, '0')}`;
	const seq = () => ++counter;

	const users = new Map<string, UserRow>();
	const links = new Map<bigint, LinkRow>();
	const codes = new Map<string, { userId: string; expiresAt: Date }>();
	const categories: CategoryRow[] = [];
	const accounts: AccountRow[] = [];
	const txs: TxRow[] = [];
	/** сколько валюты за $1: 40 ₴ — чтобы $100 = 4 000 ₴ и в тестах легко считать; 1 CHF = 50 ₴ */
	const usdPer: Record<string, number> = { UAH: 40, EUR: 0.9, PLN: 4, USD: 1, CHF: 0.8 };
	const rates = (currency: string): UsdRates => ({
		current: usdPer[currency] ?? 1,
		date: '2026-11-20',
		monthEnd: {}
	});
	/** запись страны ledger */
	const ofLedger = (t: { country: string; currency: string }, l: Ledger) =>
		t.country === l.country && t.currency === l.currency;

	const calls: Record<string, number> = {};
	const failures = new Set<string>();

	const byOrder = <T extends { sortOrder: number; seq: number }>(a: T, b: T) =>
		a.sortOrder - b.sortOrder || a.seq - b.seq;

	const toCategory = ({
		id,
		kind,
		name,
		icon,
		keywords,
		monthlyBudget,
		essential
	}: CategoryRow): Category => ({
		id,
		kind,
		name,
		icon,
		keywords: [...keywords],
		monthlyBudget,
		essential
	});
	const toAccount = ({ id, name, icon, type, isDefault }: AccountRow): Account => ({
		id,
		name,
		icon,
		type,
		isDefault
	});

	function full(row: TxRow): Tx {
		const category = row.categoryId ? categories.find((c) => c.id === row.categoryId) : null;
		const account = accounts.find((a) => a.id === row.accountId)!;
		const to = row.toAccountId ? accounts.find((a) => a.id === row.toAccountId) : null;
		return {
			id: row.id,
			type: row.type,
			amount: row.amount,
			country: row.country,
			currency: row.currency,
			occurredAt: new Date(row.occurredAt),
			note: row.note,
			category: category ? toCategory(category) : null,
			account: toAccount(account),
			toAccount: to ? toAccount(to) : null
		};
	}

	const inRange = (d: Date, r: Range) => d >= r.start && d < r.end;

	/** Стартовые счета и категории, как initializeUser. */
	function initialize(userId: string) {
		const user = users.get(userId)!;
		if (user.initialized) return;
		const add = (kind: Kind, list: typeof DEFAULT_EXPENSE_CATEGORIES) =>
			list.forEach((c, i) =>
				categories.push({
					id: newId(),
					userId,
					kind,
					name: c.name,
					icon: c.icon,
					keywords: [...c.keywords],
					monthlyBudget: null,
					essential: c.essential ?? false,
					archived: false,
					sortOrder: i,
					seq: seq()
				})
			);
		add('EXPENSE', DEFAULT_EXPENSE_CATEGORIES);
		add('INCOME', DEFAULT_INCOME_CATEGORIES);
		if (!accounts.some((a) => a.userId === userId))
			DEFAULT_ACCOUNTS.forEach((a, i) =>
				accounts.push({
					id: newId(),
					userId,
					name: a.name,
					icon: a.icon,
					type: a.type,
					isDefault: a.isDefault ?? false,
					archived: false,
					sortOrder: i,
					openingBalance: 0,
					country: 'UA',
					currency: 'UAH',
					seq: seq()
				})
			);
		user.initialized = true;
	}

	/** Оборачивает метод: считает вызовы и бросает ошибку, если попросили. */
	function track<A extends unknown[], R>(name: string, fn: (...args: A) => R) {
		return async (...args: A): Promise<Awaited<R>> => {
			calls[name] = (calls[name] ?? 0) + 1;
			if (failures.delete(name)) throw new Error(`база недоступна (${name})`);
			return await fn(...args);
		};
	}

	const store: BotStore = {
		link: track('link', (telegramId: bigint): Link | null => {
			const link = links.get(telegramId);
			if (!link) return null;
			initialize(link.userId);
			const user = users.get(link.userId)!;
			return {
				telegramId,
				userId: link.userId,
				tz: user.tz,
				pendingCategoryId: link.pendingCategoryId,
				pendingEdit: link.pendingEdit,
				pendingAt: link.pendingAt,
				weeklyReport: user.weeklyReport,
				country: user.country
			};
		}),

		redeemCode: track(
			'redeemCode',
			(
				code: string,
				telegramId: bigint,
				profile: { username: string | null; firstName: string | null }
			) => {
				const row = codes.get(code);
				if (!row || row.expiresAt.getTime() < Date.now()) return null;
				const others = [...links.values()]
					.filter((l) => l.userId === row.userId && l.telegramId !== telegramId)
					.map((l) => l.telegramId);
				links.set(telegramId, {
					telegramId,
					userId: row.userId,
					...profile,
					...pendingFields(null, null)
				});
				codes.delete(code);
				initialize(row.userId);
				return { others };
			}
		),

		setPending: track('setPending', (telegramId: bigint, categoryId: string | null) => {
			const link = links.get(telegramId);
			if (!link) throw new Error('нет привязки');
			Object.assign(link, pendingFields(categoryId, null));
		}),

		setPendingEdit: track('setPendingEdit', (telegramId: bigint, edit: string | null) => {
			const link = links.get(telegramId);
			if (!link) throw new Error('нет привязки');
			Object.assign(link, pendingFields(null, edit));
		}),

		categories: track('categories', (userId: string, withArchived = false) =>
			categories
				.filter((c) => c.userId === userId && (withArchived || !c.archived))
				.sort(byOrder)
				.map(toCategory)
		),

		accounts: track('accounts', (userId: string) =>
			accounts
				.filter((a) => a.userId === userId && !a.archived)
				.sort(byOrder)
				.map(toAccount)
		),

		setDefaultAccount: track('setDefaultAccount', (userId: string, accountId: string) => {
			const target = accounts.find((a) => a.id === accountId && a.userId === userId && !a.archived);
			if (!target) return false;
			for (const a of accounts) if (a.userId === userId) a.isDefault = a.id === accountId;
			return true;
		}),

		addKeyword: track('addKeyword', (userId: string, categoryId: string, word: string) => {
			const c = categories.find((x) => x.id === categoryId && x.userId === userId);
			if (c) c.keywords.push(word);
		}),

		createTx: track('createTx', ({ ledger, source = 'TELEGRAM', ...input }: NewTx) => {
			// как уникальный индекс (userId, externalId) в базе
			if (
				input.externalId &&
				txs.some((t) => t.userId === input.userId && t.externalId === input.externalId)
			)
				throw new Error('Unique constraint failed on the fields: (`userId`,`externalId`)');
			const row: TxRow = {
				id: newId(),
				...input,
				...ledger,
				occurredAt: new Date(input.occurredAt),
				toAccountId: null,
				source,
				seq: seq()
			};
			txs.push(row);
			return full(row);
		}),

		createTransfer: track('createTransfer', ({ ledger, ...input }: NewTransfer) => {
			const row: TxRow = {
				id: newId(),
				...input,
				...ledger,
				type: 'TRANSFER',
				categoryId: null,
				occurredAt: new Date(input.occurredAt),
				source: 'TELEGRAM',
				seq: seq()
			};
			txs.push(row);
			return full(row);
		}),

		addSavingsAccount: track('addSavingsAccount', (userId: string) =>
			toAccount(addAccount(userId, 'Накопления', { type: 'SAVINGS', icon: 'savings' }))
		),

		tx: track('tx', (userId: string, id: string) => {
			const row = txs.find((t) => t.id === id && t.userId === userId);
			return row ? full(row) : null;
		}),

		updateTx: track('updateTx', (userId: string, id: string, patch: TxPatch, learn?: LearnWord) => {
			const row = txs.find((t) => t.id === id && t.userId === userId);
			if (!row) return null;
			Object.assign(row, patch);
			if (learn) {
				const c = categories.find((x) => x.id === learn.categoryId && x.userId === userId);
				if (c) c.keywords.push(learn.word);
			}
			return full(row);
		}),

		deleteTx: track('deleteTx', (userId: string, id: string) => {
			const i = txs.findIndex((t) => t.id === id && t.userId === userId);
			if (i < 0) return null;
			const tx = full(txs[i]);
			txs.splice(i, 1);
			return tx;
		}),

		lastCreated: track('lastCreated', (userId: string) => {
			const mine = txs.filter((t) => t.userId === userId);
			const last = mine.reduce<TxRow | null>((a, b) => (!a || b.seq > a.seq ? b : a), null);
			return last ? full(last) : null;
		}),

		txByExternalId: track('txByExternalId', (userId: string, externalId: string) => {
			const row = txs.find((t) => t.userId === userId && t.externalId === externalId);
			return row ? full(row) : null;
		}),

		lastCountryWith: track('lastCountryWith', (userId: string, currency: string) => {
			const mine = txs
				.filter((t) => t.userId === userId && t.currency === currency)
				.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
			return mine[0]?.country ?? null;
		}),

		between: track('between', (userId: string, range: Range, ledger: Ledger) =>
			txs
				.filter((t) => t.userId === userId && ofLedger(t, ledger) && inRange(t.occurredAt, range))
				.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
				.map(full)
		),

		recent: track('recent', (userId: string, skip: number, take: number, ledger: Ledger) =>
			txs
				.filter((t) => t.userId === userId && ofLedger(t, ledger))
				.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime() || (b.id > a.id ? 1 : -1))
				.slice(skip, skip + take)
				.map(full)
		),

		totals: track('totals', (userId: string, range: Range, ledger: Ledger) => {
			const out = { income: 0, expense: 0 };
			for (const t of txs)
				if (t.userId === userId && ofLedger(t, ledger) && inRange(t.occurredAt, range)) {
					if (t.type === 'INCOME') out.income += t.amount;
					if (t.type === 'EXPENSE') out.expense += t.amount;
				}
			return out;
		}),

		spentByCategory: track('spentByCategory', (userId: string, range: Range, ledger: Ledger) => {
			const out = new Map<string | null, number>();
			for (const t of txs)
				if (
					t.userId === userId &&
					ofLedger(t, ledger) &&
					t.type === 'EXPENSE' &&
					inRange(t.occurredAt, range)
				)
					out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
			return out;
		}),

		balances: track('balances', (userId: string, ledger: Ledger) => {
			const out = new Map<string, number>();
			for (const a of accounts)
				if (a.userId === userId) out.set(a.id, ofLedger(a, ledger) ? a.openingBalance : 0);
			for (const t of txs) {
				if (t.userId !== userId || !ofLedger(t, ledger)) continue;
				const delta = t.type === 'INCOME' || t.type === 'DEPOSIT' ? t.amount : -t.amount;
				out.set(t.accountId, (out.get(t.accountId) ?? 0) + delta);
				if (t.type === 'TRANSFER' && t.toAccountId)
					out.set(t.toAccountId, (out.get(t.toAccountId) ?? 0) + t.amount);
			}
			return out;
		}),

		monthCells: track('monthCells', (userId: string, tz: string, range: Range, ledger: Ledger) => {
			const out = new Map<string, MonthCell>();
			for (const t of txs) {
				if (
					t.userId !== userId ||
					!ofLedger(t, ledger) ||
					(t.type !== 'INCOME' && t.type !== 'EXPENSE') ||
					!inRange(t.occurredAt, range)
				)
					continue;
				const month = monthKeyOf(t.occurredAt, tz);
				const key = `${month}|${t.type}|${t.categoryId}`;
				const cell = out.get(key) ?? { month, type: t.type, categoryId: t.categoryId, total: 0 };
				cell.total += t.amount;
				out.set(key, cell);
			}
			return [...out.values()];
		}),

		savedByMonth: track(
			'savedByMonth',
			(userId: string, tz: string, range: Range, ledger: Ledger) => {
				const type = (id: string | null) => accounts.find((a) => a.id === id)?.type;
				const out = new Map<string, number>();
				for (const t of txs) {
					if (
						t.userId !== userId ||
						!ofLedger(t, ledger) ||
						t.type !== 'TRANSFER' ||
						!inRange(t.occurredAt, range)
					)
						continue;
					const into = type(t.toAccountId) === 'SAVINGS';
					if (into === (type(t.accountId) === 'SAVINGS')) continue;
					const month = monthKeyOf(t.occurredAt, tz);
					out.set(month, (out.get(month) ?? 0) + (into ? t.amount : -t.amount));
				}
				return out;
			}
		),

		firstTxAt: track('firstTxAt', (userId: string, ledger: Ledger) => {
			const mine = txs.filter(
				(t) =>
					t.userId === userId &&
					ofLedger(t, ledger) &&
					(t.type === 'INCOME' || t.type === 'EXPENSE')
			);
			if (!mine.length) return null;
			return new Date(Math.min(...mine.map((t) => t.occurredAt.getTime())));
		}),

		goalPlan: track('goalPlan', (userId: string): GoalPlan => {
			const user = users.get(userId);
			return {
				base: { value: user?.goalUsd ?? 100, currency: 'USD' },
				changes: [...(user?.goals ?? [])].sort((a, b) => (a.month < b.month ? -1 : 1))
			};
		}),

		usdRates: track('usdRates', (_now: Date, currency: string) => rates(currency)),

		setCountry: track('setCountry', (userId: string, country: string, tz: string) => {
			const user = users.get(userId)!;
			user.country = country;
			user.tz = tz;
		}),

		setWeeklyReport: track('setWeeklyReport', (userId: string, on: boolean) => {
			users.get(userId)!.weeklyReport = on;
		}),

		reportRecipients: track('reportRecipients', (): Recipient[] =>
			[...users.values()]
				.map((u) => ({
					userId: u.id,
					tz: u.tz,
					telegramIds: [...links.values()]
						.filter((l) => l.userId === u.id)
						.map((l) => l.telegramId),
					weeklyReport: u.weeklyReport,
					monthlyReport: u.monthlyReport,
					lastWeeklyReport: u.lastWeeklyReport,
					lastMonthlyReport: u.lastMonthlyReport,
					country: u.country
				}))
				.filter((r) => r.telegramIds.length > 0)
		),

		claimReport: track('claimReport', (userId: string, kind: ReportKind, key: string) => {
			const user = users.get(userId);
			if (!user) return false;
			const field = kind === 'weekly' ? 'lastWeeklyReport' : 'lastMonthlyReport';
			const last = user[field];
			if (last !== null && last >= key) return false;
			user[field] = key;
			return true;
		}),

		releaseReport: track(
			'releaseReport',
			(userId: string, kind: ReportKind, key: string, prev: string | null) => {
				const user = users.get(userId);
				const field = kind === 'weekly' ? 'lastWeeklyReport' : 'lastMonthlyReport';
				if (user && user[field] === key) user[field] = prev;
			}
		)
	};

	// ── Наполнение для тестов ───────────────────────────────────────────

	function addUser({ tz = 'Europe/Kyiv', initialized = true } = {}) {
		const id = newId();
		users.set(id, {
			id,
			tz,
			initialized: false,
			weeklyReport: true,
			monthlyReport: true,
			lastWeeklyReport: null,
			lastMonthlyReport: null,
			goalUsd: 100,
			goals: [],
			country: 'UA'
		});
		if (initialized) initialize(id);
		return id;
	}

	function linkTelegram(userId: string, telegramId: bigint) {
		links.set(telegramId, {
			telegramId,
			userId,
			username: null,
			firstName: null,
			...pendingFields(null, null)
		});
	}

	function addCode(code: string, userId: string, expiresAt: Date) {
		codes.set(code, { userId, expiresAt });
	}

	function category(userId: string, name: string, kind?: Kind): CategoryRow {
		const c = categories.find(
			(x) => x.userId === userId && x.name === name && (!kind || x.kind === kind)
		);
		if (!c) throw new Error(`нет категории «${name}»`);
		return c;
	}

	function account(userId: string, name: string): AccountRow {
		const a = accounts.find((x) => x.userId === userId && x.name === name);
		if (!a) throw new Error(`нет счёта «${name}»`);
		return a;
	}

	function addAccount(
		userId: string,
		name: string,
		{
			type = 'OTHER' as AccountType,
			icon = 'wallet',
			openingBalance = 0,
			country = 'UA',
			currency = 'UAH'
		} = {}
	): AccountRow {
		const row: AccountRow = {
			id: newId(),
			userId,
			name,
			icon,
			type,
			isDefault: false,
			archived: false,
			sortOrder: accounts.filter((a) => a.userId === userId).length,
			openingBalance,
			country,
			currency,
			seq: seq()
		};
		accounts.push(row);
		return row;
	}

	function addTx(
		userId: string,
		t: Partial<Omit<TxRow, 'id' | 'userId' | 'seq'>> & { amount: number; occurredAt: Date }
	): TxRow {
		const row: TxRow = {
			id: newId(),
			userId,
			type: 'EXPENSE',
			note: null,
			categoryId: null,
			accountId: accounts.find((a) => a.userId === userId && a.isDefault)!.id,
			toAccountId: null,
			country: 'UA',
			currency: 'UAH',
			source: 'WEB',
			...t,
			seq: seq()
		};
		txs.push(row);
		return row;
	}

	return {
		store,
		users,
		links,
		codes,
		categories,
		accounts,
		txs,
		usdPer,
		calls,
		/** следующий вызов метода бросит ошибку */
		failNext: (method: keyof BotStore) => failures.add(method),
		resetCalls: () => {
			for (const k of Object.keys(calls)) delete calls[k];
		},
		addUser,
		linkTelegram,
		addCode,
		category,
		account,
		addAccount,
		addTx
	};
}
