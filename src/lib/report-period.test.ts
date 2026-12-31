import { describe, expect, it } from 'vitest';
import { matchReport, periodName, rangeText, resolvePeriod, weekday } from './report-period';

// 31 декабря 2026 — четверг
const TODAY = '2026-12-31';
const dates = (p: ReturnType<typeof resolvePeriod>) => [p.from, p.to, p.prevFrom, p.prevTo];

describe('даты периода отчёта', () => {
	it('неделя — с понедельника', () => {
		expect(weekday('2026-12-28')).toBe(0);
		expect(weekday(TODAY)).toBe(3);
	});

	it('прошлая неделя — целиком, сравниваем с неделей до неё', () => {
		const p = resolvePeriod({ period: 'last_week' }, TODAY);
		expect(dates(p)).toEqual(['2026-12-21', '2026-12-27', '2026-12-14', '2026-12-20']);
		expect(p.days).toBe(7);
		expect(p.title).toBe('за прошлую неделю');
		expect(p.before).toBe('Неделей раньше');
		expect(p.range).toBe('21–27 декабря');
	});

	it('эта неделя — до сегодня и те же дни неделей раньше', () => {
		const p = resolvePeriod({ period: 'this_week' }, TODAY);
		expect(dates(p)).toEqual(['2026-12-28', '2026-12-31', '2026-12-21', '2026-12-24']);
	});

	it('текущий месяц — до сегодня; 31-е сравниваем с последним днём короткого месяца', () => {
		const p = resolvePeriod({ period: 'this_month' }, TODAY);
		expect(dates(p)).toEqual(['2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30']);
		expect(p.title).toBe('в декабре');
		const march = resolvePeriod({ period: 'this_month' }, '2027-03-31');
		expect(march.prevTo).toBe('2027-02-28');
	});

	it('прошлый месяц и месяц по названию; будущий месяц — текущий', () => {
		expect(dates(resolvePeriod({ period: 'last_month' }, TODAY))).toEqual([
			'2026-11-01',
			'2026-11-30',
			'2026-10-01',
			'2026-10-31'
		]);
		const nov25 = resolvePeriod({ period: 'month', month: '2025-11' }, TODAY);
		expect(nov25.title).toBe('в ноябре 2025');
		expect(nov25.range).toBe('1–30 ноября 2025');
		expect(resolvePeriod({ period: 'month', month: '2027-02' }, TODAY).from).toBe('2026-12-01');
	});

	it('квартал и год', () => {
		expect(dates(resolvePeriod({ period: 'last_quarter' }, TODAY))).toEqual([
			'2026-07-01',
			'2026-09-30',
			'2026-04-01',
			'2026-06-30'
		]);
		const year = resolvePeriod({ period: 'last_year' }, TODAY);
		expect([year.from, year.to, year.title]).toEqual(['2025-01-01', '2025-12-31', 'в 2025 году']);
	});

	it('последние N дней: 14 — две недели, мусор — 7 дней', () => {
		const p = resolvePeriod({ period: 'last_days', days: 14 }, TODAY);
		expect(dates(p)).toEqual(['2026-12-18', '2026-12-31', '2026-12-04', '2026-12-17']);
		expect(p.title).toBe('за 14 дней');
		expect(resolvePeriod({ period: 'неизвестно' }, TODAY).days).toBe(7);
		expect(resolvePeriod({ period: 'last_days', days: 5000 }, TODAY).days).toBe(366);
	});

	it('свои даты: перепутанные меняем местами, будущее обрезаем, не длиннее года', () => {
		const p = resolvePeriod({ period: 'custom', from: '2026-12-15', to: '2026-12-01' }, TODAY);
		expect([p.from, p.to, p.title]).toEqual(['2026-12-01', '2026-12-15', 'за 1–15 декабря']);
		expect([p.prevFrom, p.prevTo]).toEqual(['2026-11-16', '2026-11-30']);
		expect(
			resolvePeriod({ period: 'custom', from: '2026-12-20', to: '2027-01-10' }, TODAY).to
		).toBe(TODAY);
		expect(resolvePeriod({ period: 'custom', from: '2020-01-01', to: TODAY }, TODAY).days).toBe(
			366
		);
		expect(resolvePeriod({ period: 'custom', from: 'вчера', to: TODAY }, TODAY).kind).toBe(
			'last_days'
		);
	});

	it('сегодня и вчера', () => {
		expect(dates(resolvePeriod({ period: 'yesterday' }, TODAY))).toEqual([
			'2026-12-30',
			'2026-12-30',
			'2026-12-29',
			'2026-12-29'
		]);
	});
});

describe('названия периода', () => {
	it('диапазон дат словами', () => {
		expect(rangeText('2026-11-28', '2026-12-04', 2026)).toBe('28 ноября – 4 декабря');
		expect(rangeText('2025-12-28', '2026-01-03', 2026)).toBe('28 декабря 2025 – 3 января 2026');
		expect(rangeText(TODAY, TODAY, 2026)).toBe('31 декабря');
	});

	it('шаг «Как посчитано» — без сегодняшней даты', () => {
		expect(periodName({ period: 'last_week' })).toBe('прошлая неделя');
		expect(periodName({ period: 'last_days', days: 14 })).toBe('последние 14 дней');
		expect(periodName({ period: 'month', month: '2026-11' })).toBe('Ноябрь 2026');
	});
});

describe('просьба об отчёте без ИИ', () => {
	const m = (text: string) => matchReport(text, '2026-12');

	it('нужно слово «отчёт» или «сводка» и понятный период', () => {
		expect(m('Отчёт за прошлую неделю')).toEqual({ period: 'last_week' });
		expect(m('сделай сводку за эту неделю')).toEqual({ period: 'this_week' });
		expect(m('отчет за неделю')).toEqual({ period: 'last_days', days: 7 });
		expect(m('отчёт за последние 14 дней')).toEqual({ period: 'last_days', days: 14 });
		expect(m('отчёт за прошлый месяц')).toEqual({ period: 'last_month' });
		expect(m('отчёт за вчера')).toEqual({ period: 'yesterday' });
		expect(m('отчёт за прошлый год')).toEqual({ period: 'last_year' });
	});

	it('месяц по названию — последний такой, не позже текущего', () => {
		expect(m('сводка за ноябрь')).toEqual({ period: 'month', month: '2026-11' });
		expect(m('отчёт за март')).toEqual({ period: 'month', month: '2026-03' });
		expect(m('отчёт за ноябрь 2025')).toEqual({ period: 'month', month: '2025-11' });
		expect(m('отчёт за 2025 год')).toEqual({
			period: 'custom',
			from: '2025-01-01',
			to: '2025-12-31'
		});
	});

	it('без периода или без слова «отчёт» — вопрос разберёт ИИ', () => {
		expect(m('сделай отчёт')).toBeNull();
		expect(m('сколько ушло за прошлую неделю')).toBeNull();
		expect(m('отчёт про смартфон')).toBeNull();
		expect(m('отчёт за позавчера')).toBeNull();
	});
});
