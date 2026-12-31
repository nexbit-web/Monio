/**
 * Числа и фразы главной.
 * Без Svelte и базы — чтобы проверять тестами.
 */
import { addDaysToKey, dayKeyOf, formatTime, zonedParts } from './date.ts';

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

/**
 * Можно тратить в день: (доходы − расходы − цель) ÷ оставшиеся дни вместе с
 * сегодняшним, вниз до целого. Меньше нуля не показываем.
 * Отложенное сверх цели тоже вычитаем: эти деньги уже на «Накоплениях».
 */
export function spendPerDay(m: {
	income: number;
	expense: number;
	saved: number;
	goal: number;
	day: number;
	days: number;
}): { left: number; perDay: number; daysLeft: number } {
	const daysLeft = Math.max(1, m.days - m.day + 1);
	const left = m.income - m.expense - Math.max(m.saved, m.goal);
	const perDay = left > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0;
	return { left, perDay, daysLeft };
}

/** «Сегодня, 12:09», «Вчера, 20:34», «24 декабря, 10:05» (+ год, если не этот). */
export function whenLabel(date: Date, tz: string, now = new Date()): string {
	const key = dayKeyOf(date, tz);
	const today = dayKeyOf(now, tz);
	const time = formatTime(date, tz);
	if (key === today) return `Сегодня, ${time}`;
	if (key === addDaysToKey(today, -1)) return `Вчера, ${time}`;
	const p = zonedParts(date, tz);
	const year = p.year !== zonedParts(now, tz).year ? ` ${p.year}` : '';
	return `${p.day} ${MONTHS_GEN[p.month - 1]}${year}, ${time}`;
}

/**
 * С чем сравниваем: текущий месяц — с тем же числом прошлого («к 18 ноября»),
 * прошедший — с прошлым месяцем целиком («в ноябре»).
 */
export function compareBasis(o: {
	isCurrent: boolean;
	day: number;
	prevDays: number;
	prevMonthIndex: number;
	prevMonthPrep: string;
}): { phrase: string; same: string } {
	if (!o.isCurrent) return { phrase: `в ${o.prevMonthPrep}`, same: `в ${o.prevMonthPrep}` };
	const d = Math.min(o.day, o.prevDays);
	const label = `${d} ${MONTHS_GEN[o.prevMonthIndex]}`;
	return { phrase: `к ${label}`, same: `к ${label}` };
}

/** Разница меньше рубля (1 %) — «столько же». */
export function sameAmount(a: number, b: number): boolean {
	return Math.abs(a - b) <= Math.max(100, Math.abs(b) * 0.01);
}

/** Темп трат: сравнение потраченного к этому дню с тем же днём прошлого месяца. */
export function paceKind(current: number, previous: number): 'calm' | 'fast' | 'same' {
	if (sameAmount(current, previous)) return 'same';
	return current < previous ? 'calm' : 'fast';
}
