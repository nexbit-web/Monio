/**
 * Помощник на сервере: собирает всё вместе — кто спрашивает, его страна и
 * часовой пояс, подсчёты по базе и ИИ (DeepSeek, если задан ключ).
 *
 * ИИ получает только то, что нужно для ответа: вопрос, прошлые реплики
 * разговора и числа подсчётов. Без почты, имени и id (вместо id — хэш).
 */
import type { PrismaClient } from '../prisma/client.ts';
import type { Answer, Preset } from '../../assistant.ts';
import { ledgerOf } from '../../countries.ts';
import { dayKeyOf, isMonthKey, monthKeyOf } from '../../date.ts';
import { resolvePeriod } from '../../report-period.ts';
import { answer, type RunTool } from './agent.ts';
import {
	daysCard,
	leftCard,
	reportCard,
	searchCard,
	summaryCard,
	topCard,
	type Card
} from './cards.ts';
import { aiConfigured, anonymousId, deepseekChat, type Chat } from './deepseek.ts';
import {
	dayFacts,
	leftFacts,
	monthFacts,
	reportFacts,
	searchFacts,
	topFacts,
	type FactsContext
} from './facts.ts';

export type AskInput = {
	question: string;
	preset?: Preset;
	month?: string;
	page: string;
	history: { q: string; a: string }[];
};

export type AskUser = { id: string; timezone: string; country: string };

/** Месяц из вопроса ИИ или со страницы: только «YYYY-MM» и не позже текущего. */
function monthArg(value: unknown, thisMonth: string): string {
	return typeof value === 'string' && isMonthKey(value) && value <= thisMonth ? value : thisMonth;
}

export function toolRunner(ctx: FactsContext): RunTool {
	const code = ctx.ledger.currency;
	return async (name, args): Promise<Card | null> => {
		switch (name) {
			case 'month_summary':
				return summaryCard(await monthFacts(ctx, monthArg(args.month, ctx.thisMonth)), code);
			case 'spending_by_day':
				return daysCard(await dayFacts(ctx, monthArg(args.month, ctx.thisMonth)), code);
			case 'top_categories':
				return topCard(
					await topFacts(
						ctx,
						monthArg(args.month, ctx.thisMonth),
						args.kind === 'INCOME' ? 'INCOME' : 'EXPENSE'
					),
					code
				);
			case 'spend_left':
				return leftCard(await leftFacts(ctx), code);
			case 'period_report':
				return reportCard(
					await reportFacts(ctx, resolvePeriod(args, dayKeyOf(ctx.now, ctx.tz))),
					code
				);
			case 'find_transactions': {
				const text = typeof args.text === 'string' ? args.text.trim().slice(0, 40) : '';
				if (!text)
					return {
						answer: { text: 'Нужно слово, по которому искать.' },
						facts: { error: 'нет слова' }
					};
				const month =
					typeof args.month === 'string' && isMonthKey(args.month)
						? monthArg(args.month, ctx.thisMonth)
						: null;
				return searchCard(await searchFacts(ctx, text, month), code);
			}
			default:
				return null;
		}
	};
}

export async function askAssistant(
	{
		db,
		user,
		now = new Date(),
		chat
	}: { db: PrismaClient; user: AskUser; now?: Date; chat?: Chat },
	input: AskInput,
	signal: AbortSignal
): Promise<Answer> {
	const tz = user.timezone;
	const ledger = ledgerOf(user.country);
	const thisMonth = monthKeyOf(now, tz);
	const ctx: FactsContext = {
		db,
		userId: user.id,
		tz,
		ledger,
		now,
		thisMonth
	};

	return answer(
		{
			question: input.question,
			preset: input.preset,
			month: monthArg(input.month, thisMonth),
			page: input.page,
			history: input.history,
			thisMonth,
			today: new Intl.DateTimeFormat('ru-RU', {
				weekday: 'long',
				day: 'numeric',
				month: 'long',
				year: 'numeric',
				timeZone: tz
			}).format(now),
			currency: ledger.currency
		},
		{
			run: toolRunner(ctx),
			chat: chat ?? (aiConfigured() ? deepseekChat : null),
			userId: anonymousId(user.id),
			signal
		}
	);
}
