import { describe, expect, it } from 'vitest';
import { NEXT, matchPreset, pagePresets, presetText, stepFor } from './assistant';

describe('готовые вопросы Помощника', () => {
	it('тексты как в макете', () => {
		expect(presetText('summary', '2026-12')).toBe('Подведи итог декабря');
		expect(presetText('days', '2026-12')).toBe('Покажи траты по дням');
		expect(presetText('top', '2026-12')).toBe('На что ушло больше всего?');
		expect(presetText('left', '2026-12')).toBe('Сколько ещё можно потратить?');
	});

	it('порядок зависит от страницы; на Аналитике — как в макете', () => {
		expect(pagePresets('/reports')).toEqual(['summary', 'report', 'days', 'top', 'left']);
		expect(pagePresets('/transactions')[0]).toBe('days');
		expect(pagePresets('/categories')[0]).toBe('top');
		expect(pagePresets('/')[0]).toBe('left');
		expect(pagePresets('/help')).toEqual(pagePresets('/'));
	});

	it('следующие вопросы после итога и трат по дням — как в макете', () => {
		expect(NEXT.summary.map((p) => presetText(p, '2026-12'))).toEqual([
			'Покажи траты по дням',
			'Сколько ещё можно потратить?'
		]);
		expect(NEXT.days.map((p) => presetText(p, '2026-12'))).toEqual([
			'На что ушло больше всего?',
			'Подведи итог декабря'
		]);
	});
});

describe('matchPreset — нажатый или набранный слово в слово', () => {
	it('без учёта регистра, ё и знаков в конце', () => {
		expect(matchPreset('покажи траты по дням', '2026-12')).toEqual({
			preset: 'days',
			month: '2026-12'
		});
		expect(matchPreset('  Сколько ЕЩЕ можно потратить  ', '2026-12')?.preset).toBe('left');
		expect(matchPreset('На что ушло больше всего', '2026-12')?.preset).toBe('top');
	});

	it('итог любого месяца — последний такой, не позже текущего', () => {
		expect(matchPreset('Подведи итог декабря', '2026-12')).toEqual({
			preset: 'summary',
			month: '2026-12'
		});
		expect(matchPreset('подведи итог ноября', '2026-12')?.month).toBe('2026-11');
		expect(matchPreset('Подведи итог января', '2026-12')?.month).toBe('2026-01');
		expect(matchPreset('Подведи итог декабря', '2027-02')?.month).toBe('2026-12');
	});

	it('свободный вопрос — не готовый', () => {
		expect(matchPreset('Сколько я трачу на кофе?', '2026-12')).toBeNull();
	});

	it('готовый отчёт — за прошлую неделю', () => {
		expect(presetText('report', '2026-12')).toBe('Отчёт за прошлую неделю');
		expect(matchPreset('отчет за прошлую неделю', '2026-12')?.preset).toBe('report');
		expect(matchPreset('Подведи итог года', '2026-12')).toBeNull();
	});
});

describe('шаги «Как посчитано»', () => {
	it('подсчёт за месяц — название и месяц', () => {
		expect(stepFor('month_summary', { month: '2026-11' }, '2026-12')).toEqual({
			kind: 'summary',
			title: 'Итоги месяца',
			detail: 'Ноябрь 2026'
		});
		expect(stepFor('top_categories', { kind: 'INCOME' }, '2026-12')).toMatchObject({
			title: 'Доходы по категориям',
			detail: 'Декабрь 2026'
		});
	});

	it('месяц из будущего или кривой — текущий, как на сервере', () => {
		expect(stepFor('spending_by_day', { month: '2027-03' }, '2026-12')?.detail).toBe(
			'Декабрь 2026'
		);
		expect(stepFor('spending_by_day', { month: 'вчера' }, '2026-12')?.detail).toBe('Декабрь 2026');
	});

	it('поиск — слово в кавычках; без месяца — за всё время', () => {
		expect(stepFor('find_transactions', { text: ' кофе ' }, '2026-12')).toEqual({
			kind: 'search',
			title: 'Поиск «кофе»',
			detail: 'за всё время'
		});
		expect(
			stepFor('find_transactions', { text: 'Lidl', month: '2026-10' }, '2026-12')?.detail
		).toBe('Октябрь 2026');
	});

	it('неизвестный подсчёт не показываем', () => {
		expect(stepFor('drop_table', {}, '2026-12')).toBeNull();
	});
});
