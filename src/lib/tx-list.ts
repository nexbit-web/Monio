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

/**
 * Порядок таблицы операций (в URL — `?sort=`):
 * new — сначала новые, по дням (так открывается страница);
 * old — сначала старые, дни тоже в обратном порядке;
 * big — по сумме, сначала крупные расходы; plus — по сумме, сначала доходы.
 * По сумме дней нет: операции идут подряд.
 */
export type TxSort = 'new' | 'old' | 'big' | 'plus';
const SORTS: readonly TxSort[] = ['new', 'old', 'big', 'plus'];

export function parseSort(value: string | null): TxSort {
	return SORTS.includes(value as TxSort) ? (value as TxSort) : 'new';
}

/** По сумме — список подряд, без дней. */
export const isFlatSort = (sort: TxSort) => sort === 'big' || sort === 'plus';

/**
 * Нажали на заголовок колонки. «Время»: новые ⇄ старые; на «Дате» (по сумме)
 * — обратно к дням, новые сверху. «Сумма»: крупные расходы ⇄ доходы.
 */
export function nextSort(sort: TxSort, column: 'time' | 'sum'): TxSort {
	if (column === 'time') return sort === 'new' ? 'old' : 'new';
	return sort === 'big' ? 'plus' : 'big';
}

/** aria-sort для заголовка колонки. */
export function ariaSort(
	sort: TxSort,
	column: 'time' | 'sum'
): 'ascending' | 'descending' | 'none' {
	if (column === 'time')
		return sort === 'new' ? 'descending' : sort === 'old' ? 'ascending' : 'none';
	return sort === 'big' ? 'ascending' : sort === 'plus' ? 'descending' : 'none';
}

/** Сумма со знаком для сортировки: расход — минус, остальное — плюс. */
export const signedAmount = (r: { type: TxKind; amount: number }) =>
	r.type === 'EXPENSE' ? -r.amount : r.amount;

/** По сумме: big — от крупного расхода к крупному доходу, plus — наоборот; равные — новые выше. */
export function sortBySum<T extends { type: TxKind; amount: number; occurredAt: Date }>(
	rows: readonly T[],
	sort: 'big' | 'plus'
): T[] {
	const dir = sort === 'big' ? 1 : -1;
	return [...rows].sort(
		(a, b) =>
			dir * (signedAmount(a) - signedAmount(b)) || b.occurredAt.getTime() - a.occurredAt.getTime()
	);
}

/**
 * Надпись на кнопке фильтра: ничего — «Фильтр», одно условие — само
 * значение («Продукты»), два и больше — «Фильтр: 2».
 */
export function filterButtonLabel(values: readonly string[]): string {
	if (!values.length) return 'Фильтр';
	return values.length === 1 ? values[0] : `Фильтр: ${values.length}`;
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
