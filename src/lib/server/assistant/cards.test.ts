import { describe, expect, it } from 'vitest';
import { barText, dayWindow, daysCard, leftCard, searchCard, summaryCard, topCard } from './cards';

const nb = (s: string) => s.replace(/\u00a0/g, ' ');

describe('итог месяца — как в макете «Ответ с итогом»', () => {
	const card = summaryCard(
		{
			month: '2026-12',
			income: 20000,
			expense: 2135,
			count: 6,
			deposits: 29153,
			categories: [{ name: 'Продукты', amount: 2135 }],
			prev: { income: 0, expense: 0 }
		},
		'EUR'
	);

	it('подпись, число, полоска и расчёт', () => {
		expect(card.answer.label).toBe('Сэкономлено в декабре');
		expect(card.answer.value).toBe(17865);
		expect(card.answer.visual).toEqual({ kind: 'split', expense: 2135, saved: 17865 });
		expect(card.answer.rows?.map((r) => [r.label, nb(r.value)])).toEqual([
			['Доходы', '200 €'],
			['Расходы', '21,35 €']
		]);
	});

	it('фраза без рода и по каким операциям', () => {
		expect(nb(card.answer.text)).toBe(
			'Спокойный месяц: удалось сохранить 89 % дохода. Все траты ушли на «Продукты».'
		);
		expect(card.answer.basis).toBe('По 6 операциям, без внесений');
	});

	it('ИИ получает суммы словами — считать ему нечего', () => {
		expect(nb(String(card.facts.saved))).toBe('178,65 €');
		expect(card.facts.savedPercentOfIncome).toBe(89);
	});

	it('расходы больше доходов — перерасход', () => {
		const over = summaryCard(
			{
				month: '2026-11',
				income: 10000,
				expense: 15000,
				count: 3,
				deposits: 0,
				categories: [
					{ name: 'Жильё', amount: 12000 },
					{ name: 'Продукты', amount: 3000 }
				],
				prev: { income: 0, expense: 0 }
			},
			'EUR'
		);
		expect(over.answer.label).toBe('Перерасход в ноябре');
		expect(over.answer.value).toBe(5000);
		expect(nb(over.answer.text)).toBe(
			'Расходы больше доходов на 50 €. Больше всего ушло на «Жильё»: 120 €.'
		);
		expect(over.answer.basis).toBe('По 3 операциям');
	});

	it('пустой месяц — без карточки', () => {
		const empty = summaryCard(
			{
				month: '2026-10',
				income: 0,
				expense: 0,
				count: 0,
				deposits: 0,
				categories: [],
				prev: { income: 0, expense: 0 }
			},
			'EUR'
		);
		expect(empty.answer.value).toBeUndefined();
		expect(empty.answer.text).toBe('В октябре доходов и трат пока нет.');
	});
});

describe('траты по дням — как в макете «Ответ с графиком»', () => {
	const byDay = new Map([
		[23, 283],
		[24, 689],
		[30, 376],
		[31, 787]
	]);
	const card = daysCard(
		{
			month: '2026-12',
			byDay,
			lastDay: 31,
			peakItems: [{ category: 'Продукты', note: 'Lidl', amount: 787 }],
			purchases: 5
		},
		'EUR'
	);

	it('столбцы с 23 по 31, самый высокий — 31', () => {
		const bars = card.answer.visual?.kind === 'bars' ? card.answer.visual.bars : [];
		expect(bars.map((b) => b.label)).toEqual([
			'23',
			'24',
			'25',
			'26',
			'27',
			'28',
			'29',
			'30',
			'31'
		]);
		expect(bars.filter((b) => b.top).map((b) => b.label)).toEqual(['31']);
		expect(bars.map((b) => b.text)).toEqual(['2,83', '6,89', '', '', '', '', '', '3,76', '7,87']);
		expect(nb(bars[2].title)).toBe('25 декабря: трат не было');
	});

	it('подпись, фраза и по каким покупкам', () => {
		expect(card.answer.label).toBe('Больше всего, 31 декабря');
		expect(card.answer.value).toBe(787);
		expect(nb(card.answer.text)).toBe('Это «Продукты», Lidl. С 25 по 29 декабря трат не было.');
		expect(nb(card.answer.basis ?? '')).toBe('5 покупок за декабрь на 21,35 €');
	});

	it('окно — до десяти дней, пустые дни в начале отрезаны', () => {
		expect(dayWindow(new Map([[3, 100]]), 31)).toEqual([3]);
		// в последние десять дней трат нет — окно заканчивается последним днём с тратами
		expect(
			dayWindow(
				new Map([
					[1, 100],
					[20, 50]
				]),
				31
			)
		).toEqual([20]);
		expect(
			dayWindow(
				new Map([
					[25, 100],
					[31, 50]
				]),
				31
			)
		).toEqual([25, 26, 27, 28, 29, 30, 31]);
		expect(dayWindow(new Map(), 31)).toEqual([]);
	});

	it('число над столбцом влезает в узкий столбец', () => {
		expect(barText(0)).toBe('');
		expect(barText(689)).toBe('6,89');
		expect(barText(12345)).toBe('123');
		expect(barText(123456)).toBe('1,2к');
	});
});

describe('на что ушло больше всего', () => {
	it('главная категория, её доля и следующая', () => {
		const card = topCard(
			{
				month: '2026-12',
				kind: 'EXPENSE',
				items: [
					{ name: 'Продукты', amount: 7500, count: 12 },
					{ name: 'Кафе', amount: 2500, count: 4 }
				]
			},
			'EUR'
		);
		expect(card.answer.label).toBe('Больше всего ушло на «Продукты»');
		expect(card.answer.value).toBe(7500);
		expect(nb(card.answer.text)).toBe('Это 75 % всех трат. Дальше — «Кафе»: 25 €.');
		expect(card.answer.basis).toBe('По 16 тратам за декабрь');
		// категории — полосками: доля от всех трат и подсказка
		expect(card.answer.shares?.map((x) => [x.label, x.share, nb(x.hint ?? '')])).toEqual([
			['Продукты', 75, '12 трат, в среднем 6,25 €'],
			['Кафе', 25, '4 траты, в среднем 6,25 €']
		]);
	});

	it('больше пяти категорий — остальные одной строкой', () => {
		const items = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж'].map((name, i) => ({
			name,
			amount: 1000 - i * 100,
			count: 1
		}));
		const card = topCard({ month: '2026-12', kind: 'EXPENSE', items }, 'EUR');
		expect(card.answer.shares?.map((x) => x.label)).toEqual(['А', 'Б', 'В', 'Г', 'Д', 'Остальное']);
		expect(card.answer.shares?.at(-1)?.value).toBe(500 + 400);
	});
});

describe('сколько ещё можно потратить — как «Можно тратить в день» на Обзоре', () => {
	it('≈ 84 € в день: доходы − расходы − цель на оставшиеся дни', () => {
		const card = leftCard(
			{
				month: '2026-12',
				income: 20000,
				expense: 2135,
				saved: 0,
				goal: 9400,
				goalTarget: '100 $',
				day: 31
			},
			'EUR'
		);
		expect(card.answer.label).toBe('Можно тратить в день');
		expect(card.answer.approx).toBe(true);
		expect(card.answer.value).toBe(8400);
		expect(nb(card.answer.text)).toBe(
			'До конца месяца можно потратить 84,65 € и ещё отложить 94 € на цель.'
		);
		expect(card.answer.rows?.map((r) => r.label)).toEqual([
			'До конца месяца',
			'Осталось дней',
			'Отложено на цель'
		]);
	});

	it('доходов нет — просим записать', () => {
		const card = leftCard(
			{
				month: '2026-12',
				income: 0,
				expense: 500,
				saved: 0,
				goal: 9400,
				goalTarget: '100 $',
				day: 5
			},
			'EUR'
		);
		expect(card.answer.value).toBe(0);
		expect(card.answer.text).toBe('Доходов в декабре пока нет. Запиши их, и посчитаю.');
	});
});

describe('поиск операций', () => {
	it('ничего не нашлось — так и говорим', () => {
		const card = searchCard(
			{ text: 'кофе', month: null, items: [], count: 0, expense: 0, income: 0 },
			'EUR'
		);
		expect(card.answer.text).toBe('Операций со словом «кофе» за всё время нет.');
		expect(card.answer.value).toBeUndefined();
	});

	it('итог и последние операции', () => {
		const card = searchCard(
			{
				text: 'кофе',
				month: '2026-12',
				items: [
					{ day: '2026-12-24', category: 'Кафе', note: 'кофе', amount: 350, type: 'EXPENSE' }
				],
				count: 1,
				expense: 350,
				income: 0
			},
			'EUR'
		);
		expect(card.answer.label).toBe('«кофе» в декабре');
		expect(card.answer.value).toBe(350);
		expect(card.answer.rows?.map((r) => [r.label, nb(r.value)])).toEqual([
			['24 дек · кофе', '−3,50 €']
		]);
	});
});
