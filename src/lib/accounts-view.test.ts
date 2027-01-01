import { describe, expect, it } from 'vitest';
import { formatMoney } from './money.ts';
import {
	amountCents,
	cleanAmountInput,
	deleteDialog,
	iconOfType,
	nameTaken,
	openingCents,
	opsLabel,
	percentLabel,
	plural,
	quickAmounts,
	shares,
	splitAmount,
	transferLabel,
	transferQuick,
	transferSides
} from './accounts-view.ts';

describe('доли счетов', () => {
	it('считаются среди счетов с деньгами', () => {
		const s = shares([
			{ id: 'cash', balance: 37000 },
			{ id: 'card', balance: 10018 },
			{ id: 'save', balance: 0 }
		]);
		expect(percentLabel(s.get('cash')!)).toBe('79 %');
		expect(percentLabel(s.get('card')!)).toBe('21 %');
		expect(s.has('save')).toBe(false);
	});

	it('счёт в минусе доли не получает и чужие доли не искажает', () => {
		const s = shares([
			{ id: 'a', balance: 5000 },
			{ id: 'credit', balance: -20000 }
		]);
		expect(s.get('a')).toBe(1);
		expect(s.has('credit')).toBe(false);
	});

	it('денег нет нигде — пусто', () => {
		expect(shares([{ id: 'a', balance: 0 }]).size).toBe(0);
	});

	it('малая доля — «<1 %»', () => {
		expect(percentLabel(0.003)).toBe('<1 %');
		expect(percentLabel(1)).toBe('100 %');
	});
});

describe('крупная сумма: целая часть и хвост', () => {
	it.each([
		[47018, 'EUR', '470', ',18 €'],
		[37000, 'EUR', '370', ' €'],
		[0, 'EUR', '0', ' €'],
		[125050, 'UAH', '1\u00a0250', ',50 ₴'],
		[-2000, 'EUR', '−20', ' €'],
		[150000000, 'JPY', '1\u00a0500\u00a0000', ' ¥']
	])('%i %s', (kop, code, main, rest) => {
		const text = formatMoney(kop, { code });
		const [a, b] = splitAmount(text);
		expect(a.replace(/[\u202f\u00a0]/g, '\u00a0')).toBe(main);
		expect(b).toBe(rest);
		expect(a + b).toBe(text);
	});

	it('значок впереди — не делим', () => {
		expect(splitAmount('$4.99')).toEqual(['$4.99', '']);
	});
});

describe('быстрые суммы перевода', () => {
	it.each([
		[37000, [1000, 5000]],
		[10018, [1000, 5000]],
		[1500000, [100000, 500000]],
		[1200, [100, 500]],
		[1000, [100, 500]]
	])('остаток %i → %j', (balance, expected) => {
		expect(quickAmounts(balance)).toEqual(expected);
	});

	it('обе не больше остатка', () => {
		for (const balance of [1000, 1999, 9999, 10000, 123456, 99999999]) {
			for (const q of quickAmounts(balance)) expect(q).toBeLessThanOrEqual(balance);
		}
	});

	it.each([999, 0, -5000])('остаток %i — только «Всё»', (balance) => {
		expect(quickAmounts(balance)).toEqual([]);
	});
});

describe('окно перевода', () => {
	it('быстрые суммы есть всегда: при пустом счёте — 10 и 50 (неактивные)', () => {
		expect(transferQuick(37000)).toEqual([1000, 5000]);
		expect(transferQuick(1500000)).toEqual([100000, 500000]);
		expect(transferQuick(0)).toEqual([1000, 5000]);
		expect(transferQuick(700)).toEqual([1000, 5000]);
	});

	it.each([
		['67', '67'],
		['1 250.5', '1250,5'],
		['12,34', '12,34'],
		['12,', '12,'],
		['€67', '67'],
		['', '']
	])('ввод «%s» → «%s»', (typed, kept) => {
		expect(cleanAmountInput(typed)).toBe(kept);
	});

	it.each(['12,345', '1,2,3', '1.2.3', '1234567890', ','])('ввод «%s» не принимаем', (typed) => {
		expect(cleanAmountInput(typed)).toBeNull();
	});

	it.each([
		['67', 6700],
		['67,5', 6750],
		['67,05', 6705],
		['67,', 6700],
		['1234567,89', 123456789],
		['', 0],
		['0', 0]
	])('сумма «%s» → %i', (text, cents) => {
		expect(amountCents(text)).toBe(cents);
	});

	const acc = (id: string, balance: number, isDefault = false) => ({ id, balance, isDefault });

	it('откуда — основной с деньгами, куда — первый другой', () => {
		const list = [acc('cash', 37000, true), acc('card', 10018), acc('save', 0)];
		expect(transferSides(list)).toEqual({ from: 'cash', to: 'card' });
	});

	it('основной пустой — откуда счёт с самым большим остатком', () => {
		const list = [acc('cash', 0, true), acc('card', 10018), acc('save', 50000)];
		expect(transferSides(list)).toEqual({ from: 'save', to: 'cash' });
	});

	it('пусто везде — основной', () => {
		const list = [acc('card', 0), acc('cash', 0, true)];
		expect(transferSides(list)).toEqual({ from: 'cash', to: 'card' });
	});

	it('«Отложить сумму» у накоплений — куда они, откуда не они', () => {
		const list = [acc('cash', 37000, true), acc('card', 10018), acc('save', 0)];
		expect(transferSides(list, { to: 'save' })).toEqual({ from: 'cash', to: 'save' });
		const onlyMain = [acc('save', 90000, true), acc('card', 100)];
		expect(transferSides(onlyMain, { to: 'save' })).toEqual({ from: 'card', to: 'save' });
	});

	it('счёт один — куда пусто; чужой preset не ломает', () => {
		expect(transferSides([acc('cash', 37000, true)])).toEqual({ from: 'cash', to: '' });
		expect(transferSides([acc('cash', 1, true), acc('card', 2)], { to: 'gone' })).toEqual({
			from: 'cash',
			to: 'card'
		});
	});

	it('текст кнопки — что будет или почему нельзя', () => {
		const money = (k: number) => formatMoney(k, { code: 'EUR' }).replace(/\s/g, ' ');
		const base = { alone: false, busy: false, failed: false, cents: 0, balance: 37000 };
		expect(transferLabel(base, money)).toBe('Введи сумму');
		expect(transferLabel({ ...base, cents: 6700 }, money)).toBe('Перевести 67 €');
		expect(transferLabel({ ...base, cents: 40000 }, money)).toBe('Не хватает 30 €');
		expect(transferLabel({ ...base, balance: 0 }, money)).toBe('На счёте нет денег');
		expect(transferLabel({ ...base, cents: 6700, busy: true }, money)).toBe('Переводим…');
		expect(transferLabel({ ...base, cents: 6700, failed: true }, money)).toBe('Повторить');
		expect(transferLabel({ ...base, alone: true }, money)).toBe('Добавить счёт');
	});
});

describe('склонение', () => {
	const ops = ['операция', 'операции', 'операций'] as const;
	it.each([
		[1, '1 операция'],
		[3, '3 операции'],
		[124, '124 операции'],
		[36, '36 операций'],
		[11, '11 операций'],
		[12, '12 операций'],
		[21, '21 операция'],
		[0, '0 операций'],
		[1112, '1\u00a0112 операций']
	])('%i', (n, text) => {
		expect(plural(n, ops).replace(/[\u202f\u00a0]/g, '\u00a0')).toBe(text);
	});
});

describe('страница «Счета»', () => {
	const eur = (kop: number) => formatMoney(kop, { code: 'EUR' });

	it('иконка — по типу, у старого «Другое» — своя', () => {
		expect(iconOfType('CARD', '🐷')).toBe('card');
		expect(iconOfType('CASH', '💵')).toBe('cash');
		expect(iconOfType('SAVINGS', 'card')).toBe('savings');
		expect(iconOfType('OTHER', 'wallet')).toBe('wallet');
	});

	it('операции в строке: «Нет операций» вместо нуля', () => {
		expect(opsLabel(0)).toBe('Нет операций');
		expect(opsLabel(7)).toBe('7 операций');
		expect(opsLabel(2)).toBe('2 операции');
	});

	it('название занято — и в архиве, и в другом регистре; своё не считается', () => {
		const list = [
			{ id: 'a', name: 'Карта' },
			{ id: 'b', name: 'Отпуск' }
		];
		expect(nameTaken('карта', list)).toBe(true);
		expect(nameTaken('  КАРТА ', list)).toBe(true);
		expect(nameTaken('Карта', list, 'a')).toBe(false);
		expect(nameTaken('Карта 2', list)).toBe(false);
		expect(nameTaken('   ', list)).toBe(false);
	});

	it('начальный остаток: цифры и запятая, два знака; пусто — 0', () => {
		expect(openingCents('')).toBe(0);
		expect(openingCents('1500')).toBe(150000);
		expect(openingCents('99,9')).toBe(9990);
		expect(openingCents('1 250.50')).toBe(125050);
		expect(openingCents('1,234')).toBeNull();
		expect(openingCents('-200')).toBeNull();
		expect(openingCents('12abc')).toBeNull();
	});

	it('окно удаления — как в макете', () => {
		const t = deleteDialog(
			{ name: 'Отпуск', archived: false, balance: 12000 },
			{ own: 3, kept: 0 },
			eur
		);
		expect(t.title).toBe('Удалить счёт «Отпуск»?');
		expect(t.text).toBe('Вместе с ним удалятся 3 операции, а 120 € уйдут из общей суммы.');
		expect(t.hint).toBe('Если счёт просто больше не нужен, убери его в архив: операции останутся.');
		expect(t.safe).toBe('Убрать в архив');
		expect(t.danger).toBe('Удалить вместе с операциями');
	});

	it('нулевой остаток — без части про деньги; одна операция — «удалится»', () => {
		const t = deleteDialog({ name: 'X', archived: false, balance: 0 }, { own: 1, kept: 0 }, eur);
		expect(t.text).toBe('Вместе с ним удалится 1 операция.');
		expect(
			deleteDialog({ name: 'X', archived: false, balance: 0 }, { own: 21, kept: 0 }, eur).text
		).toBe('Вместе с ним удалится 21 операция.');
	});

	it('глагол у суммы: 1 € уйдёт, 21 € уйдёт, 1,50 € уйдут', () => {
		const text = (balance: number) =>
			deleteDialog({ name: 'X', archived: false, balance }, { own: 2, kept: 0 }, eur).text;
		expect(text(100)).toBe('Вместе с ним удалятся 2 операции, а 1 € уйдёт из общей суммы.');
		expect(text(2100)).toContain('21 € уйдёт');
		expect(text(1100)).toContain('11 € уйдут');
		expect(text(150)).toContain('1,50 € уйдут');
	});

	it('в минусе — общая сумма вырастет', () => {
		const t = deleteDialog(
			{ name: 'X', archived: false, balance: -5000 },
			{ own: 2, kept: 0 },
			eur
		);
		expect(t.text).toBe('Вместе с ним удалятся 2 операции, а общая сумма вырастет на 50 €.');
	});

	it('переводы остаются у других счетов — так и пишем', () => {
		const only = deleteDialog(
			{ name: 'X', archived: false, balance: 5000 },
			{ own: 0, kept: 2 },
			eur
		);
		expect(only.text).toBe(
			'50 € уйдут из общей суммы. Переводы с другими счетами останутся у них.'
		);
		expect(only.danger).toBe('Удалить счёт');
		const both = deleteDialog({ name: 'X', archived: false, balance: 0 }, { own: 3, kept: 1 }, eur);
		expect(both.text).toBe(
			'Вместе с ним удалятся 3 операции. Перевод с другим счётом останется у него.'
		);
	});

	it('из архива: «Оставить в архиве», про общую сумму ни слова', () => {
		const t = deleteDialog(
			{ name: 'Отпуск', archived: true, balance: 12000 },
			{ own: 3, kept: 0 },
			eur
		);
		expect(t.text).toBe('Вместе с ним удалятся 3 операции.');
		expect(t.hint).toBe('В архиве счёт никому не мешает, а операции сохраняются.');
		expect(t.safe).toBe('Оставить в архиве');
	});
});
