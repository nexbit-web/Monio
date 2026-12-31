/**
 * Подписи и итоги для списка операций: что писать над днём, в пустом списке
 * и под окном операции. Без зависимостей от Svelte — проверяется тестами.
 */
import { dayKeyOf, monthPrep } from './date.ts';

export type TxKind = 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'DEPOSIT';
export type TxSourceKind = 'WEB' | 'TELEGRAM' | 'APPLE_PAY';

/** Итоги дня по видам, в копейках. */
export type DayTotals = { expense: number; income: number; deposit: number; transfer: number };

const FIELD: Record<TxKind, keyof DayTotals> = {
	EXPENSE: 'expense',
	INCOME: 'income',
	DEPOSIT: 'deposit',
	TRANSFER: 'transfer'
};

/** Складывает операции по дням (в часовом поясе человека): «2026-12-31» → итоги. */
export function totalsByDay(
	rows: readonly { type: TxKind; amount: number; occurredAt: Date }[],
	tz: string
): Record<string, DayTotals> {
	const out: Record<string, DayTotals> = {};
	for (const r of rows) {
		const key = dayKeyOf(r.occurredAt, tz);
		const day = (out[key] ??= { expense: 0, income: 0, deposit: 0, transfer: 0 });
		day[FIELD[r.type]] += r.amount;
	}
	return out;
}

/**
 * Что показать справа от дня: «Потрачено 7,87 €», «Получено 200 €»,
 * «Внесено 291,53 €». Переводы деньги не меняют — их итог только на вкладке
 * «Переводы», где других сумм нет.
 */
export function dayTotalParts(
	t: DayTotals,
	onlyTransfers: boolean
): { label: string; amount: number; tone: 'plain' | 'plus' }[] {
	if (onlyTransfers)
		return t.transfer ? [{ label: 'Переведено', amount: t.transfer, tone: 'plain' }] : [];
	const parts: { label: string; amount: number; tone: 'plain' | 'plus' }[] = [];
	if (t.expense) parts.push({ label: 'Потрачено', amount: t.expense, tone: 'plain' });
	if (t.income) parts.push({ label: 'Получено', amount: t.income, tone: 'plus' });
	if (t.deposit) parts.push({ label: 'Внесено', amount: t.deposit, tone: 'plain' });
	return parts;
}

const EMPTY_WORD: Record<TxKind | 'ALL', string> = {
	ALL: 'Операций',
	EXPENSE: 'Расходов',
	INCOME: 'Доходов',
	DEPOSIT: 'Внесений',
	TRANSFER: 'Переводов'
};

/**
 * Пустая вкладка: «Переводов в декабре не было», «Доходов в мае 2025 не было»,
 * за всё время — «Внесений пока не было».
 * `month` — «2026-12», «all» или null (произвольные дни from–to).
 */
export function emptyListText(type: TxKind | null, month: string | null, currentYear: number) {
	const word = EMPTY_WORD[type ?? 'ALL'];
	if (month === 'all') return `${word} пока не было`;
	if (!month) return `${word} за эти дни не было`;
	const year = Number(month.slice(0, 4));
	return `${word} в ${monthPrep(month)}${year !== currentYear ? ` ${year}` : ''} не было`;
}

/** Сколько фильтров включено — для «Фильтр: 2». Вкладка и месяц — не фильтры. */
export function activeFilterCount(f: {
	category: string | null;
	account: string | null;
	source: string | null;
	q: string;
	from: string | null;
	to: string | null;
}): number {
	return [f.category, f.account, f.source, f.q, f.from || f.to].filter(Boolean).length;
}

export const SOURCE_LABEL: Record<TxSourceKind, string> = {
	WEB: 'Сайт',
	TELEGRAM: 'Telegram',
	APPLE_PAY: 'Apple Pay'
};

/** Подпись под окном операции: «Записано через Telegram в 12:09». */
export function recordedVia(source: TxSourceKind, time: string): string {
	return source === 'WEB'
		? `Записано на сайте в ${time}`
		: `Записано через ${SOURCE_LABEL[source]} в ${time}`;
}

const SUBMIT_WORD: Record<TxKind, string> = {
	EXPENSE: 'расход',
	INCOME: 'доход',
	DEPOSIT: 'внесение',
	TRANSFER: 'перевод'
};

/** Кнопка новой операции: «Записать расход 12,40 €»; без суммы — «Записать расход». */
export function submitLabel(type: TxKind, amount: string | null): string {
	return `Записать ${SUBMIT_WORD[type]}${amount ? ` ${amount}` : ''}`;
}
