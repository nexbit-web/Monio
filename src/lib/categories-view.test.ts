import { describe, expect, it } from 'vitest';
import { CATEGORY_ICONS } from './icon-keys.ts';
import { cleanKeyword, parseKeywords } from './keywords.ts';
import { groupCategories, iconChoices, keywordPreview, matchesQuery } from './categories-view.ts';

const cat = (id: string, monthTotal: number, txCount: number) => ({ id, monthTotal, txCount });
const ids = (list: { id: string }[]) => list.map((c) => c.id);

describe('раскладка категорий', () => {
	it('с тратами в этом месяце — сверху, по сумме', () => {
		const g = groupCategories([cat('кафе', 500, 7), cat('продукты', 2335, 104), cat('авто', 0, 0)]);
		expect(ids(g.busy)).toEqual(['продукты', 'кафе']);
		expect(g.idle).toEqual([]);
		expect(ids(g.rest)).toEqual(['авто']);
	});

	it('«были раньше» — где больше операций, при равенстве порядок не меняется', () => {
		const g = groupCategories([cat('a', 0, 0), cat('b', 0, 3), cat('c', 0, 7), cat('d', 0, 3)]);
		expect(ids(g.idle)).toEqual(['c', 'b', 'd']);
		expect(ids(g.rest)).toEqual(['a']);
	});

	it('без операций — все в «остальных», сколько бы их ни было', () => {
		const many = Array.from({ length: 20 }, (_, i) => cat(`c${i}`, 0, 0));
		const g = groupCategories(many);
		expect(g.idle).toEqual([]);
		expect(g.rest).toHaveLength(20);
	});

	it('возврат больше трат (сумма в минусе) — это «были раньше»', () => {
		const g = groupCategories([cat('a', -100, 2)]);
		expect(g.busy).toEqual([]);
		expect(ids(g.idle)).toEqual(['a']);
	});
});

describe('поиск категории', () => {
	const groceries = { name: 'Продукты', keywords: ['продукт', 'атб', 'сильпо'] };

	it('по названию и по слову', () => {
		expect(matchesQuery(groceries, 'прод')).toBe(true);
		expect(matchesQuery(groceries, 'АТБ')).toBe(true);
		expect(matchesQuery(groceries, 'зоопарк')).toBe(false);
	});

	it('слово с окончанием находит по основе', () => {
		expect(matchesQuery(groceries, 'продуктов')).toBe(true);
	});

	it('пустой запрос — подходит всё', () => {
		expect(matchesQuery(groceries, '  ')).toBe(true);
	});
});

describe('подпись ключевых слов', () => {
	it('четыре слова и «и ещё N»', () => {
		const words = ['продукт', 'хлеб', 'молоко', 'супермаркет', ...Array(16).fill('x')];
		expect(keywordPreview(words)).toBe('продукт, хлеб, молоко, супермаркет и ещё 16');
	});

	it('пять слов — целиком, без «и ещё 1»', () => {
		expect(keywordPreview(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c, d, e');
		expect(keywordPreview([])).toBe('');
	});
});

describe('значки в окне категории', () => {
	it('занятые другими категориями не предлагаются, частые для типа — первыми', () => {
		const choices = iconChoices('EXPENSE', ['groceries', 'cafe']);
		expect(choices).not.toContain('groceries');
		expect(choices).not.toContain('cafe');
		expect(choices[0]).toBe('transport');
	});

	it('свой значок — первым, даже если такой же есть у другой', () => {
		const choices = iconChoices('EXPENSE', ['groceries', 'pets'], 'pets');
		expect(choices[0]).toBe('pets');
		expect(choices.filter((key) => key === 'pets')).toHaveLength(1);
		expect(choices).not.toContain('groceries');
	});

	it('старые эмодзи из базы считаются тем же значком', () => {
		expect(iconChoices('EXPENSE', ['🛒'])).not.toContain('groceries');
	});

	it('сигарет и пива в выборе нет, но своя старая категория их сохраняет', () => {
		const choices = iconChoices('EXPENSE', []);
		expect(choices).not.toContain('smoking');
		expect(choices).not.toContain('drinks');
		expect(iconChoices('EXPENSE', [], 'smoking')[0]).toBe('smoking');
	});

	it('всё свободно — все значки категорий без повторов; для доходов — зарплата первой', () => {
		const all = iconChoices('INCOME', []);
		expect(new Set(all).size).toBe(CATEGORY_ICONS.length);
		expect(all[0]).toBe('salary');
	});
});

describe('ключевые слова', () => {
	it('чистятся как у бота: регистр, ё и украинские буквы', () => {
		expect(cleanKeyword('  Таксі  ')).toBe('такси');
		expect(cleanKeyword('Ёлка   новогодняя')).toBe('елка новогодняя');
		expect(cleanKeyword('м’ясо')).toBe('мясо');
	});

	it('слишком короткие и длинные — отбрасываются', () => {
		expect(cleanKeyword('я')).toBeNull();
		expect(cleanKeyword('x'.repeat(31))).toBeNull();
	});

	it('строка через запятую — без повторов', () => {
		expect(parseKeywords('АТБ, сильпо\nновус; атб')).toEqual(['атб', 'сильпо', 'новус']);
		expect(parseKeywords(undefined)).toEqual([]);
	});
});
