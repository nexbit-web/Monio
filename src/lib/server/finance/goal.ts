/**
 * Цели Наставника в базе: история «с такого-то месяца — столько-то такой
 * валюты» (SavingsGoal). Что они значат — в goal.ts.
 */
import type { PrismaClient } from '../prisma/client.ts';
import { DEFAULT_GOAL, goalAt, sameGoal, type GoalPlan, type GoalSetting } from '../../goal.ts';

type Db = Pick<PrismaClient, 'user' | 'savingsGoal' | '$transaction'>;

/** Все цели человека; своей ещё не ставили — старая цель в долларах. */
export async function goalPlan(db: Db, userId: string): Promise<GoalPlan> {
	const [user, rows] = await Promise.all([
		db.user.findUnique({ where: { id: userId }, select: { goalUsd: true } }),
		db.savingsGoal.findMany({
			where: { userId },
			orderBy: { month: 'asc' },
			select: { month: true, value: true, currency: true }
		})
	]);
	return {
		base: user ? { value: user.goalUsd, currency: 'USD' } : DEFAULT_GOAL,
		changes: rows
	};
}

/**
 * Новая цель — с месяца month и дальше. Прошлые месяцы остаются при своих
 * целях. Совпала с той, что была до этого месяца (поменяли и вернули) —
 * запись месяца просто убираем.
 */
export async function setGoal(db: Db, userId: string, month: string, goal: GoalSetting) {
	const plan = await goalPlan(db, userId);
	const before = goalAt({ ...plan, changes: plan.changes.filter((c) => c.month < month) }, month);
	await db.$transaction([
		// и цели «из будущего» — после смены часового пояса месяц мог сдвинуться
		db.savingsGoal.deleteMany({ where: { userId, month: { gte: month } } }),
		...(sameGoal(before, goal) ? [] : [db.savingsGoal.create({ data: { userId, month, ...goal } })])
	]);
}
