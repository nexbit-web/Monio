import { describe, expect, it } from 'vitest';
import { Prisma, type PrismaClient } from '../prisma/client.ts';
import { makeTransfer, transferByKey, undoTransfer } from './transfer.ts';

/**
 * База в памяти — ровно те запросы, что делает transfer.ts. Уникальный индекс
 * (userId, externalId) — как в Postgres; FOR UPDATE записывается в locks.
 */
type Acc = {
	id: string;
	userId: string;
	name: string;
	openingBalance: number;
	country: string;
	currency: string;
	archived: boolean;
};
type Row = {
	id: string;
	userId: string;
	type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'DEPOSIT';
	amount: number;
	accountId: string;
	toAccountId: string | null;
	country: string;
	currency: string;
	externalId: string | null;
	createdAt: Date;
};

type Where = Record<string, unknown>;
function matches(row: Record<string, unknown>, where: Where): boolean {
	return Object.entries(where).every(([k, cond]) => {
		const v = row[k];
		if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
			const c = cond as { in?: unknown[]; gt?: Date };
			if (c.in) return c.in.includes(v);
			if (c.gt) return (v as Date) > c.gt;
		}
		return v === cond;
	});
}

function fakeDb(accounts: Acc[]) {
	const rows: Row[] = [];
	const locks: string[] = [];
	let clock = Date.UTC(2027, 0, 1);
	let seq = 0;
	/** вклиниться перед записью — как второй такой же запрос, успевший раньше */
	let beforeCreate: (() => void) | null = null;

	const insert = (data: Omit<Row, 'id' | 'createdAt'>) => {
		if (
			data.externalId &&
			rows.some((r) => r.userId === data.userId && r.externalId === data.externalId)
		)
			throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
				code: 'P2002',
				clientVersion: 'test'
			});
		const row = { ...data, id: `tx${++seq}`, createdAt: new Date((clock += 1000)) };
		rows.push(row);
		return row;
	};

	const account = (id: string | null) => accounts.find((a) => a.id === id) ?? null;

	const db = {
		$transaction: async (fn: (tx: unknown) => unknown) => fn(db),
		$queryRaw: async (_strings: TemplateStringsArray, accountId: string, userId: string) => {
			locks.push(accountId);
			return accounts.filter((a) => a.id === accountId && a.userId === userId);
		},
		account: {
			findMany: async ({ where }: { where: Where }) => accounts.filter((a) => matches(a, where))
		},
		transaction: {
			findUnique: async ({
				where
			}: {
				where: { userId_externalId: { userId: string; externalId: string } };
			}) => {
				const { userId, externalId } = where.userId_externalId;
				return rows.find((r) => r.userId === userId && r.externalId === externalId) ?? null;
			},
			findFirst: async ({ where }: { where: Where }) => {
				const r = rows.find((x) => matches(x, where));
				return r ? { ...r, toAccount: account(r.toAccountId) } : null;
			},
			groupBy: async ({ where }: { where: Where }) => {
				const sums = new Map<string, number>();
				for (const r of rows.filter((x) => matches(x, where)))
					sums.set(r.type, (sums.get(r.type) ?? 0) + r.amount);
				return [...sums].map(([type, amount]) => ({ type, _sum: { amount } }));
			},
			aggregate: async ({ where }: { where: Where }) => ({
				_sum: {
					amount: rows.filter((x) => matches(x, where)).reduce((s, r) => s + r.amount, 0) || null
				}
			}),
			create: async ({ data }: { data: Omit<Row, 'id' | 'createdAt'> }) => {
				beforeCreate?.();
				beforeCreate = null;
				return insert(data);
			},
			delete: async ({ where }: { where: { id: string } }) => {
				const i = rows.findIndex((r) => r.id === where.id);
				return rows.splice(i, 1)[0];
			}
		}
	};

	return {
		db: db as unknown as PrismaClient,
		rows,
		locks,
		/** операция, сделанная не через перевод: доход, расход */
		add: (data: Partial<Row> & Pick<Row, 'type' | 'amount' | 'accountId'>) =>
			insert({
				userId: 'u1',
				toAccountId: null,
				country: 'DE',
				currency: 'EUR',
				externalId: null,
				...data
			}),
		race: (fn: () => void) => (beforeCreate = fn)
	};
}

const EUR = { country: 'DE', currency: 'EUR' };
const acc = (id: string, openingBalance: number, extra: Partial<Acc> = {}): Acc => ({
	id,
	userId: 'u1',
	name: id === 'cash' ? 'Наличные' : id === 'card' ? 'Карта' : id,
	openingBalance,
	country: 'DE',
	currency: 'EUR',
	archived: false,
	...extra
});
const KEY = '0b7f6a1e-4c1d-4f59-9a61-8d1c2f3e4b5a';

describe('перевод между счетами', () => {
	it('записывает один перевод в стране учёта, с ключом попытки', async () => {
		const f = fakeDb([acc('cash', 37000), acc('card', 10018)]);
		const r = await makeTransfer(f.db, {
			userId: 'u1',
			ledger: EUR,
			from: 'cash',
			to: 'card',
			amount: 6700,
			key: KEY
		});
		expect(r).toEqual({ ok: true, id: 'tx1', duplicate: false });
		expect(f.rows).toMatchObject([
			{
				type: 'TRANSFER',
				amount: 6700,
				accountId: 'cash',
				toAccountId: 'card',
				country: 'DE',
				currency: 'EUR',
				externalId: `transfer:${KEY}`
			}
		]);
		// остаток проверялся под блокировкой счёта «откуда»
		expect(f.locks).toEqual(['cash']);
	});

	it('больше остатка — отказ, ничего не записано; остаток с учётом операций', async () => {
		const f = fakeDb([acc('cash', 37000), acc('card', 0)]);
		f.add({ type: 'EXPENSE', amount: 7000, accountId: 'cash' });
		const input = { userId: 'u1', ledger: EUR, from: 'cash', to: 'card' };
		expect(await makeTransfer(f.db, { ...input, amount: 30001 })).toMatchObject({
			ok: false,
			status: 409
		});
		expect(f.rows).toHaveLength(1);
		expect(await makeTransfer(f.db, { ...input, amount: 30000 })).toMatchObject({ ok: true });
	});

	it('пустой счёт — «На счёте нет денег»', async () => {
		const f = fakeDb([acc('cash', 0), acc('card', 0)]);
		const r = await makeTransfer(f.db, {
			userId: 'u1',
			ledger: EUR,
			from: 'cash',
			to: 'card',
			amount: 100
		});
		expect(r).toEqual({ ok: false, status: 409, message: 'На счёте нет денег' });
	});

	it('остаток другой страны не в счёт', async () => {
		const f = fakeDb([acc('cash', 37000, { country: 'UA', currency: 'UAH' }), acc('card', 0)]);
		const r = await makeTransfer(f.db, {
			userId: 'u1',
			ledger: EUR,
			from: 'cash',
			to: 'card',
			amount: 100
		});
		expect(r).toMatchObject({ ok: false, status: 409 });
	});

	it('тот же счёт, чужой, архивный, плохая сумма или ключ — отказ', async () => {
		const f = fakeDb([
			acc('cash', 37000),
			acc('card', 0),
			acc('old', 0, { archived: true }),
			acc('their', 0, { userId: 'u2' })
		]);
		const base = { userId: 'u1', ledger: EUR, from: 'cash', to: 'card', amount: 100 };
		expect(await makeTransfer(f.db, { ...base, to: 'cash' })).toMatchObject({ status: 400 });
		expect(await makeTransfer(f.db, { ...base, to: 'their' })).toMatchObject({ status: 404 });
		expect(await makeTransfer(f.db, { ...base, to: 'old' })).toMatchObject({ status: 404 });
		expect(await makeTransfer(f.db, { ...base, amount: 0 })).toMatchObject({ status: 400 });
		expect(await makeTransfer(f.db, { ...base, amount: 1.5 })).toMatchObject({ status: 400 });
		expect(await makeTransfer(f.db, { ...base, key: 'x' })).toMatchObject({ status: 400 });
		expect(f.rows).toHaveLength(0);
	});

	it('«Повторить» с тем же ключом — прежний перевод, второго нет', async () => {
		const f = fakeDb([acc('cash', 37000), acc('card', 0)]);
		const input = { userId: 'u1', ledger: EUR, from: 'cash', to: 'card', amount: 6700, key: KEY };
		const first = await makeTransfer(f.db, input);
		const again = await makeTransfer(f.db, input);
		expect(again).toEqual({ ok: true, id: first.ok ? first.id : '', duplicate: true });
		expect(f.rows).toHaveLength(1);
		expect(await transferByKey(f.db, 'u1', KEY)).toBe('tx1');
		expect(await transferByKey(f.db, 'u2', KEY)).toBeNull();
		expect(await transferByKey(f.db, 'u1', 'bad key')).toBeNull();
	});

	it('два одинаковых запроса одновременно — второй получает первый перевод', async () => {
		const f = fakeDb([acc('cash', 37000), acc('card', 0)]);
		const input = { userId: 'u1', ledger: EUR, from: 'cash', to: 'card', amount: 6700, key: KEY };
		// пока этот ждал, такой же запрос уже записал перевод
		f.race(() =>
			f.add({
				type: 'TRANSFER',
				amount: 6700,
				accountId: 'cash',
				toAccountId: 'card',
				externalId: `transfer:${KEY}`
			})
		);
		expect(await makeTransfer(f.db, input)).toEqual({ ok: true, id: 'tx1', duplicate: true });
		expect(f.rows).toHaveLength(1);
	});
});

describe('отмена перевода', () => {
	async function transferred(cardOpening = 0) {
		const f = fakeDb([acc('cash', 37000), acc('card', cardOpening)]);
		const r = await makeTransfer(f.db, {
			userId: 'u1',
			ledger: EUR,
			from: 'cash',
			to: 'card',
			amount: 10000
		});
		if (!r.ok) throw new Error(r.message);
		return { f, id: r.id };
	}

	it('удаляет этот перевод и срабатывает один раз', async () => {
		const { f, id } = await transferred();
		expect(await undoTransfer(f.db, 'u1', id)).toEqual({ ok: true });
		expect(f.rows).toHaveLength(0);
		expect(f.locks).toEqual(['cash', 'card']);
		expect(await undoTransfer(f.db, 'u1', id)).toMatchObject({ ok: false, status: 404 });
	});

	it('чужой перевод или не перевод — не найден', async () => {
		const { f, id } = await transferred();
		const expense = f.add({ type: 'EXPENSE', amount: 100, accountId: 'cash' });
		expect(await undoTransfer(f.db, 'u2', id)).toMatchObject({ status: 404 });
		expect(await undoTransfer(f.db, 'u1', expense.id)).toMatchObject({ status: 404 });
		expect(f.rows).toHaveLength(2);
	});

	it('деньги со второго счёта уже потрачены — «Не удалось отменить»', async () => {
		const { f, id } = await transferred();
		f.add({ type: 'EXPENSE', amount: 6000, accountId: 'card' });
		expect(await undoTransfer(f.db, 'u1', id)).toEqual({
			ok: false,
			status: 409,
			message: 'Не удалось отменить: деньги со счёта «Карта» уже потрачены'
		});
		expect(f.rows).toHaveLength(2);
	});

	it('потратили, но денег на счёте хватает — отменяется', async () => {
		const { f, id } = await transferred(100000);
		f.add({ type: 'EXPENSE', amount: 5000, accountId: 'card' });
		expect(await undoTransfer(f.db, 'u1', id)).toEqual({ ok: true });
	});

	it('кредитка была в минусе и до перевода — отменяется', async () => {
		const { f, id } = await transferred(-50000);
		expect(await undoTransfer(f.db, 'u1', id)).toEqual({ ok: true });
	});
});
