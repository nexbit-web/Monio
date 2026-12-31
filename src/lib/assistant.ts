/**
 * Помощник: общее для браузера и сервера —
 * готовые вопросы, вид ответа и пределы. Без Svelte и базы — проверяется тестами.
 *
 * Числа в ответе всегда считает сервер по базе; ИИ только выбирает, что
 * посчитать, и пишет фразу. Поэтому ответ — это готовая карточка (подпись,
 * главное число, график или расчёт) плюс одна фраза и два следующих вопроса.
 */
import { isMonthKey, monthGen, monthTitle, shiftMonth } from './date.ts';
import { periodName, type PeriodArgs } from './report-period.ts';

/** Вопрос — не длиннее 500 символов. */
export const MAX_QUESTION = 500;
/** Сколько прошлых пар «вопрос — ответ» уходит с вопросом, чтобы был понятен контекст. */
export const MAX_HISTORY = 6;

/** Готовые вопросы: на них сервер отвечает и без ИИ. */
export type Preset = 'summary' | 'days' | 'top' | 'left' | 'report';

/** Готовый отчёт — за прошлую неделю; другие периоды понимает matchReport и ИИ. */
export const PRESET_REPORT: PeriodArgs = { period: 'last_week' };

export type Bar = {
	/** подпись под столбцом: «24» */
	label: string;
	/** для диктора: «24 декабря: 6,89 €» */
	title: string;
	/** подсказка при наведении, первая строка: «пн, 24 декабря» */
	caption?: string;
	/** подсказка, вторая строка: «6,89 €» или «трат не было» */
	amount?: string;
	/** высота — в сотых, как все суммы */
	value: number;
	/** число над столбцом: «6,89»; пусто — трат не было */
	text: string;
	/** самый важный столбец — цветом текста, остальные серые */
	top: boolean;
};

export type Visual =
	/** полоска «расходы | сэкономлено», как на Аналитике */
	| { kind: 'split'; expense: number; saved: number }
	/** столбцы по дням */
	| { kind: 'bars'; bars: Bar[] };

/** Доля в целом — полоска в списке категорий. */
export type Share = {
	label: string;
	/** сумма в сотых — длина полоски */
	value: number;
	/** «45,00 €» */
	text: string;
	/** процент от целого, 0–100 */
	share: number;
	/** подсказка при наведении: «6 операций» */
	hint?: string;
};

export type AnswerRow = {
	label: string;
	value: string;
	/** вторая строка под подписью: «Неделей раньше: 98,00 €» */
	note?: string;
};

/** Что посчитано — значок шага в чате (Trace). ai — фразу написал ИИ. */
export type StepKind = 'summary' | 'days' | 'top' | 'left' | 'search' | 'report' | 'ai';

/** Шаг, который сделал Помощник: какой подсчёт и за какой период. */
export type Step = { kind: StepKind; title: string; detail?: string };

/** Шаг «фразу написал ИИ» — честно показываем, где текст не шаблонный. */
export const AI_STEP: Step = { kind: 'ai', title: 'Фразу написал ИИ' };

export type Answer = {
	/** подпись над главным числом: «Сэкономлено в декабре» */
	label?: string;
	/** главное число в сотых; знак валюты — валюты учёта */
	value?: number;
	/** «≈ 84 €» — оценка, а не точная сумма */
	approx?: boolean;
	visual?: Visual;
	/** доли: категории полосками, от большей */
	shares?: Share[];
	/** расчёт: «Доходы — 200 €» */
	rows?: AnswerRow[];
	/** одна фраза — обычный текст, не HTML */
	text: string;
	/** по каким операциям посчитано: «По 6 операциям, без внесений» */
	basis?: string;
	/** два следующих вопроса */
	followups: string[];
	/** какие подсчёты сделаны — раскрывающийся список «Как посчитано» */
	steps?: Step[];
};

/** Текст готового вопроса. month — месяц, о котором спрашиваем (для итога). */
export function presetText(preset: Preset, month: string): string {
	switch (preset) {
		case 'summary':
			return `Подведи итог ${monthGen(month)}`;
		case 'days':
			return 'Покажи траты по дням';
		case 'top':
			return 'На что ушло больше всего?';
		case 'left':
			return 'Сколько ещё можно потратить?';
		case 'report':
			return 'Отчёт за прошлую неделю';
	}
}

/** Порядок вопросов на старте зависит от страницы: первым — самый уместный. */
const ORDER: Record<string, readonly Preset[]> = {
	'/': ['left', 'summary', 'top', 'days', 'report'],
	'/transactions': ['days', 'top', 'summary', 'report', 'left'],
	'/categories': ['top', 'days', 'summary', 'report', 'left'],
	'/accounts': ['left', 'summary', 'top', 'days', 'report'],
	'/reports': ['summary', 'report', 'days', 'top', 'left'],
	'/advisor': ['left', 'summary', 'days', 'report', 'top']
};

export function pagePresets(path: string): readonly Preset[] {
	const key = Object.keys(ORDER).find((p) => p !== '/' && (path === p || path.startsWith(`${p}/`)));
	return ORDER[key ?? '/'];
}

/** После готового ответа — два следующих вопроса (как в макете). */
export const NEXT: Record<Preset, readonly [Preset, Preset]> = {
	summary: ['days', 'left'],
	days: ['top', 'summary'],
	top: ['days', 'left'],
	left: ['summary', 'top'],
	report: ['top', 'days']
};

const MONTHS_GEN = [
	'января',
	'февраля',
	'марта',
	'апреля',
	'мая',
	'июня',
	'июля',
	'августа',
	'сентября',
	'октября',
	'ноября',
	'декабря'
];

const normalize = (s: string) =>
	s
		.toLowerCase()
		.replace(/ё/g, 'е')
		.replace(/[?!.…\s]+$/u, '')
		.replace(/\s+/g, ' ')
		.trim();

/**
 * Готовый ли это вопрос — нажатый или набранный слово в слово. Для итога
 * понимает любой месяц: «Подведи итог ноября» — последний ноябрь, не позже current.
 */
export function matchPreset(
	text: string,
	current: string
): { preset: Preset; month: string } | null {
	const q = normalize(text);
	for (const preset of ['days', 'top', 'left', 'report'] as const)
		if (q === normalize(presetText(preset, current))) return { preset, month: current };

	const m = /^подведи итог ([а-я]+)$/.exec(q);
	if (!m) return null;
	const index = MONTHS_GEN.indexOf(m[1]);
	if (index < 0) return null;
	let month = current;
	while (Number(month.slice(5)) !== index + 1) month = shiftMonth(month, -1);
	return { preset: 'summary', month };
}

/** Месяц подсчёта так же, как его понимает сервер: «YYYY-MM» не позже текущего, иначе текущий. */
function stepMonth(value: unknown, thisMonth: string): string {
	return typeof value === 'string' && isMonthKey(value) && value <= thisMonth ? value : thisMonth;
}

/**
 * Шаг для чата по вызову подсчёта: «Расходы по дням · Декабрь 2026».
 * Неизвестный подсчёт — null (такой шаг не показываем).
 */
export function stepFor(
	tool: string,
	args: Record<string, unknown>,
	thisMonth: string
): Step | null {
	const month = monthTitle(stepMonth(args.month, thisMonth));
	switch (tool) {
		case 'month_summary':
			return { kind: 'summary', title: 'Итоги месяца', detail: month };
		case 'spending_by_day':
			return { kind: 'days', title: 'Расходы по дням', detail: month };
		case 'top_categories':
			return {
				kind: 'top',
				title: args.kind === 'INCOME' ? 'Доходы по категориям' : 'Расходы по категориям',
				detail: month
			};
		case 'spend_left':
			return { kind: 'left', title: 'Сколько можно потратить', detail: 'до конца месяца' };
		case 'period_report':
			return { kind: 'report', title: 'Отчёт за период', detail: periodName(args) };
		case 'find_transactions': {
			const text = typeof args.text === 'string' ? args.text.trim().slice(0, 40) : '';
			return {
				kind: 'search',
				title: text ? `Поиск «${text}»` : 'Поиск операций',
				detail: typeof args.month === 'string' && isMonthKey(args.month) ? month : 'за всё время'
			};
		}
		default:
			return null;
	}
}

/** Почему не получилось — понятным текстом; вопрос остаётся, можно повторить. */
export const FAILED = 'Не получилось ответить. Вопрос сохранён, попробуй ещё раз.';
