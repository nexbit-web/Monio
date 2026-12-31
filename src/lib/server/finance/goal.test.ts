import { describe, expect, it } from 'vitest';
import { goalPlan, setGoal } from './goal.ts';
import { goalAt, type GoalChange } from '../../goal.ts';

/** База в памяти: только то, что трогают цели. */
function fakeDb(goalUsd = 100, rows: (GoalChange & { userId: string })[] = []) {
	const db = {
		rows,
		user: {
			findUnique: async () => ({ goalUsd })
		},
		savingsGoal: {
			findMany: async ({ where }: { where: { userId: string } }) =>
				rows
					.filter((r) => r.userId === where.userId)
					.sort((a, b) => (a.month < b.month ? -1 : 1))
					.map(({ month, value, currency }) => ({ month, value, currency })),
			deleteMany: async ({ where }: { where: { userId: string; month: { gte: string } } }) => {
				for (let i = rows.length - 1; i >= 0; i--)
					if (rows[i].userId === where.userId && rows[i].month >= where.month.gte)
						rows.splice(i, 1);
			},
			create: async ({ data }: { data: GoalChange & { userId: string } }) => {
				rows.push(data);
			}
		},
		$transaction: async (ops: Promise<unknown>[]) => Promise.all(ops)
	};
	return db as unknown as Parameters<typeof setGoal>[0] & { rows: typeof rows };
}

describe('цели в базе', () => {
	it('своих нет — старая в долларах', async () => {
		expect(await goalPlan(fakeDb(150), 'u')).toEqual({
			base: { value: 150, currency: 'USD' },
			changes: []
		});
	});

	it('новая — с этого месяца, прошлые не трогает', async () => {
		const db = fakeDb();
		await setGoal(db, 'u', '2026-12', { value: 100, currency: 'CHF' });
		const plan = await goalPlan(db, 'u');
		expect(goalAt(plan, '2026-11')).toEqual({ value: 100, currency: 'USD' });
		expect(goalAt(plan, '2026-12')).toEqual({ value: 100, currency: 'CHF' });
		expect(goalAt(plan, '2027-03')).toEqual({ value: 100, currency: 'CHF' });
	});

	it('поменяли дважды за месяц — запись одна, последняя', async () => {
		const db = fakeDb();
		await setGoal(db, 'u', '2026-12', { value: 100, currency: 'CHF' });
		await setGoal(db, 'u', '2026-12', { value: 5_000, currency: 'UAH' });
		expect(db.rows).toEqual([{ userId: 'u', month: '2026-12', value: 5_000, currency: 'UAH' }]);
	});

	it('вернули ту, что была до этого месяца, — записи месяца нет', async () => {
		const db = fakeDb(100, [{ userId: 'u', month: '2026-10', value: 150, currency: 'USD' }]);
		await setGoal(db, 'u', '2026-12', { value: 100, currency: 'CHF' });
		await setGoal(db, 'u', '2026-12', { value: 150, currency: 'USD' });
		expect(db.rows).toEqual([{ userId: 'u', month: '2026-10', value: 150, currency: 'USD' }]);
	});

	it('цели «из будущего» убирает', async () => {
		const db = fakeDb(100, [{ userId: 'u', month: '2027-01', value: 70, currency: 'EUR' }]);
		await setGoal(db, 'u', '2026-12', { value: 90, currency: 'EUR' });
		expect(db.rows).toEqual([{ userId: 'u', month: '2026-12', value: 90, currency: 'EUR' }]);
	});
});
