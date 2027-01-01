import { describe, expect, it } from 'vitest';
import { Prisma, type PrismaClient } from '../prisma/client.ts';
import {
	DELETED_NAME,
	deleteAccount,
	purgeDeletedAccounts,
	undeleteAccount
} from './account-delete.ts';

/**
 * База в памяти — ровно те запросы, что делает account-delete.ts.
 * Уникальный индекс (userId, externalId) — как в Postgres: createMany со
 * skipDuplicates такие строки пропускает.
 */
type Acc = {
	id: string;
	userId: string;
	name: string;
	isDefault: boolean;
	archived: boolean;
	deletedAt: Date | null;
	trash: unknown;
};
type Tx = {
	id: string;
	userId: string;
	type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'DEPOSIT';
	amount: number;
	occurredAt: Date;
	accountId: string;
	toAccountId: string | null;
	categoryId: string | null;
	note: string | null;
	country: string;
	currency: string;
	source: 'WEB' | 'TELEGRAM' | 'APPLE_PAY';
	externalId: string | null;
	createdAt: Date;
};

type Where = Record<string, unknown>;
function matches(row: Record<string, unknown>, where: Where): boolean {
	return Object.entries(where).every(([k, cond]) => {
		if (k === 'OR') return (cond as Where[]).some((w) => matches(row, w));
		const v = row[k];
		if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
			const c = cond as { in?: unknown[]; not?: unknown; lt?: Date };
			if (c.in) return c.in.includes(v);
			if ('not' in c) return v !== c.not;
			if (c.lt) return v instanceof Date && v < c.lt;
		}
		return v === cond;
	});
}

const clean = (data: Record<string, unknown>) =>
	Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === Prisma.DbNull ? null : v]));

function fakeDb(accounts: Acc[], txs: Tx[], categories: string[] = []) {
	const db = {
		$transaction: (fn: (tx: unknown) => unknown) => fn(db),
		account: {
			findFirst: async ({ where }: { where: Where }) =>
				accounts.find((a) => matches(a, where)) ?? null,
			findMany: async ({ where }: { where: Where }) => accounts.filter((a) => matches(a, where)),
			update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
				const a = accounts.find((x) => x.id === where.id)!;
				Object.assign(a, clean(data));
				return a;
			},
			updateMany: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
				const hit = accounts.filter((a) => matches(a, where));
				for (const a of hit) Object.assign(a, clean(data));
				return { count: hit.length };
			},
			deleteMany: async ({ where }: { where: Where }) => {
				const { transactions, incomingTransfers, ...rest } = where;
				expect(transactions).toEqual({ none: {} });
				expect(incomingTransfers).toEqual({ none: {} });
				const gone = accounts.filter(
					(a) =>
						matches(a, rest) && !txs.some((t) => t.accountId === a.id || t.toAccountId === a.id)
				);
				for (const a of gone) accounts.splice(accounts.indexOf(a), 1);
				return { count: gone.length };
			}
		},
		transaction: {
			findMany: async ({ where }: { where: Where }) => txs.filter((t) => matches(t, where)),
			deleteMany: async ({ where }: { where: Where }) => {
				const gone = txs.filter((t) => matches(t, where));
				for (const t of gone) txs.splice(txs.indexOf(t), 1);
				return { count: gone.length };
			},
			createMany: async ({ data, skipDuplicates }: { data: Tx[]; skipDuplicates: boolean }) => {
				expect(skipDuplicates).toBe(true);
				let count = 0;
				for (const row of data) {
					const dup = txs.some(
						(t) =>
							t.id === row.id ||
							(row.externalId && t.userId === row.userId && t.externalId === row.externalId)
					);
					if (!dup) {
						txs.push(row);
						count++;
					}
				}
				return { count };
			}
		},
		category: {
			findMany: async ({ where }: { where: Where }) =>
				categories.map((id) => ({ id, userId: 'u1' })).filter((c) => matches(c, where))
		}
	};
	return db as unknown as PrismaClient;
}

const acc = (id: string, extra: Partial<Acc> = {}): Acc => ({
	id,
	userId: 'u1',
	name: id,
	isDefault: false,
	archived: false,
	deletedAt: null,
	trash: null,
	...extra
});

let seq = 0;
const tx = (accountId: string, extra: Partial<Tx> = {}): Tx => ({
	id: `t${++seq}`,
	userId: 'u1',
	type: 'EXPENSE',
	amount: 1000,
	occurredAt: new Date('2026-12-20T10:00:00Z'),
	accountId,
	toAccountId: null,
	categoryId: null,
	note: null,
	country: 'DE',
	currency: 'EUR',
	source: 'WEB',
	externalId: null,
	createdAt: new Date('2026-12-20T10:00:00Z'),
	...extra
});

describe('удаление счёта', () => {
	it('пустой счёт — сразу: подписан «Удалённый счёт», в архиве, имя — в trash', async () => {
		const accounts = [acc('main', { isDefault: true }), acc('new', { name: 'Новый счёт' })];
		const db = fakeDb(accounts, []);
		expect(await deleteAccount(db, { userId: 'u1', id: 'new', seen: 0 })).toEqual({
			ok: true,
			name: 'Новый счёт'
		});
		const a = accounts[1];
		expect(a.name).toBe(DELETED_NAME);
		expect(a.archived).toBe(true);
		expect(a.deletedAt).toBeInstanceOf(Date);
		expect(a.trash).toMatchObject({ name: 'Новый счёт', archived: false, transactions: [] });
	});

	it('есть операции, а человек их не видел — ничего не трогаем, говорим сколько', async () => {
		const accounts = [acc('main', { isDefault: true }), acc('trip')];
		const txs = [tx('trip'), tx('trip'), tx('main', { type: 'TRANSFER', toAccountId: 'trip' })];
		const db = fakeDb(accounts, txs);
		expect(await deleteAccount(db, { userId: 'u1', id: 'trip', seen: 0 })).toEqual({
			ok: false,
			status: 409,
			own: 2,
			kept: 1
		});
		expect(txs).toHaveLength(3);
		expect(accounts[1].deletedAt).toBeNull();
	});

	it('пока было открыто окно, пришла запись из Telegram — снова спрашиваем', async () => {
		const txs = [tx('trip'), tx('trip', { source: 'TELEGRAM' })];
		const db = fakeDb([acc('main', { isDefault: true }), acc('trip')], txs);
		const result = await deleteAccount(db, { userId: 'u1', id: 'trip', seen: 1 });
		expect(result).toMatchObject({ ok: false, status: 409, own: 2 });
	});

	it('согласились — свои операции уходят со счётом, перевод остаётся у второго счёта', async () => {
		const accounts = [acc('main', { isDefault: true }), acc('trip', { name: 'Отпуск' })];
		const own = [tx('trip', { categoryId: 'c1' }), tx('trip', { type: 'INCOME' })];
		const transfer = tx('main', { type: 'TRANSFER', toAccountId: 'trip', amount: 5000 });
		const txs = [...own, transfer];
		const db = fakeDb(accounts, txs);

		expect(await deleteAccount(db, { userId: 'u1', id: 'trip', seen: 3 })).toMatchObject({
			ok: true
		});
		// у основного перевод на месте — его остаток не изменился
		expect(txs).toEqual([transfer]);
		const trash = accounts[1].trash as { transactions: { id: string; occurredAt: string }[] };
		expect(trash.transactions.map((t) => t.id)).toEqual(own.map((t) => t.id));
		expect(trash.transactions[0].occurredAt).toBe('2026-12-20T10:00:00.000Z');
	});

	it('перевод со счётом, удалённым раньше, — больше ничей, уходит вместе', async () => {
		const accounts = [
			acc('main', { isDefault: true }),
			acc('a'),
			acc('b', { name: DELETED_NAME, archived: true, deletedAt: new Date() })
		];
		const between = tx('b', { type: 'TRANSFER', toAccountId: 'a' });
		const txs = [between];
		const db = fakeDb(accounts, txs);
		expect(await deleteAccount(db, { userId: 'u1', id: 'a', seen: 0 })).toEqual({
			ok: false,
			status: 409,
			own: 1,
			kept: 0
		});
		await deleteAccount(db, { userId: 'u1', id: 'a', seen: 1 });
		expect(txs).toEqual([]);
	});

	it('основной удалить нельзя — даже прямым запросом', async () => {
		const accounts = [acc('main', { isDefault: true })];
		const db = fakeDb(accounts, []);
		expect(await deleteAccount(db, { userId: 'u1', id: 'main', seen: 99 })).toMatchObject({
			ok: false,
			status: 400
		});
		expect(accounts[0].deletedAt).toBeNull();
	});

	it('чужой и уже удалённый счёт — «не найден»', async () => {
		const accounts = [
			acc('their', { userId: 'u2' }),
			acc('gone', { deletedAt: new Date(), archived: true })
		];
		const db = fakeDb(accounts, []);
		expect(await deleteAccount(db, { userId: 'u1', id: 'their', seen: 0 })).toMatchObject({
			status: 404
		});
		expect(await deleteAccount(db, { userId: 'u1', id: 'gone', seen: 0 })).toMatchObject({
			status: 404
		});
	});
});

describe('«Отменить» после удаления', () => {
	it('счёт и операции возвращаются как были — с теми же id, туда же, откуда ушли', async () => {
		const accounts = [
			acc('main', { isDefault: true }),
			acc('trip', { name: 'Отпуск', archived: true })
		];
		const own = [tx('trip', { categoryId: 'c1', note: 'билеты' }), tx('trip')];
		const txs = [...own];
		const db = fakeDb(accounts, txs, ['c1']);
		await deleteAccount(db, { userId: 'u1', id: 'trip', seen: 2 });
		expect(txs).toEqual([]);

		expect(await undeleteAccount(db, 'u1', 'trip')).toEqual({ ok: true, name: 'Отпуск' });
		expect(accounts[1]).toMatchObject({
			name: 'Отпуск',
			archived: true,
			deletedAt: null,
			trash: null
		});
		expect(txs).toEqual(own.map((t) => ({ ...t })));
	});

	it('категории уже нет — операция без категории; та же оплата уже пришла — не дублируем', async () => {
		const accounts = [acc('main', { isDefault: true }), acc('card')];
		const paid = tx('card', { source: 'APPLE_PAY', externalId: 'pay-1' });
		const txs = [tx('card', { categoryId: 'gone' }), paid];
		const db = fakeDb(accounts, txs);
		await deleteAccount(db, { userId: 'u1', id: 'card', seen: 2 });
		// пока счёт был удалён, телефон прислал ту же оплату ещё раз — на основной
		txs.push(tx('main', { source: 'APPLE_PAY', externalId: 'pay-1' }));

		await undeleteAccount(db, 'u1', 'card');
		expect(txs.filter((t) => t.externalId === 'pay-1')).toHaveLength(1);
		expect(txs.find((t) => t.accountId === 'card')?.categoryId).toBeNull();
	});

	it('не удалённый, чужой или уже стёртый — «не вернуть»', async () => {
		const accounts = [
			acc('live'),
			acc('their', {
				userId: 'u2',
				deletedAt: new Date(),
				trash: { name: 'x', archived: false, transactions: [] }
			}),
			acc('purged', { deletedAt: new Date(), trash: null })
		];
		const db = fakeDb(accounts, []);
		for (const id of ['live', 'their', 'purged', 'nope'])
			expect(await undeleteAccount(db, 'u1', id)).toMatchObject({ ok: false, status: 404 });
	});
});

describe('окончательное удаление через 30 дней', () => {
	it('старое — стираем; счёт, на который ссылается перевод, остаётся подписью', async () => {
		const now = new Date('2027-02-15T00:00:00Z');
		const old = new Date('2027-01-01T00:00:00Z');
		const fresh = new Date('2027-02-10T00:00:00Z');
		const trash = { name: 'x', archived: false, transactions: [] };
		const accounts = [
			acc('main', { isDefault: true }),
			acc('lonely', { deletedAt: old, archived: true, trash }),
			acc('linked', { deletedAt: old, archived: true, trash }),
			acc('recent', { deletedAt: fresh, archived: true, trash })
		];
		const txs = [tx('main', { type: 'TRANSFER', toAccountId: 'linked' })];
		const db = fakeDb(accounts, txs);

		await purgeDeletedAccounts(db, 'u1', now);
		expect(accounts.map((a) => a.id)).toEqual(['main', 'linked', 'recent']);
		expect(accounts.find((a) => a.id === 'linked')?.trash).toBeNull();
		expect(accounts.find((a) => a.id === 'recent')?.trash).toEqual(trash);
		expect(txs).toHaveLength(1);
	});
});
