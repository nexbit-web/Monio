import { describe, expect, it } from 'vitest';
import {
	ACTIONS,
	COMMAND_ORDER,
	DIM_EMOJI,
	INPUT_PLACEHOLDER,
	MAIN_ROWS,
	SETTINGS_ROWS,
	btn,
	grid,
	inline,
	isOldLabel,
	mainKeyboard,
	matchButton,
	settingsKeyboard,
	type ActionId
} from './ui.ts';

const ids = Object.keys(ACTIONS) as ActionId[];
const emoji = /\p{Extended_Pictographic}/u;

describe('команды', () => {
	const names = ids.map((id) => ACTIONS[id].command);

	it('имена по правилам Telegram, у каждой — описание', () => {
		for (const id of ids) {
			expect(ACTIONS[id].command).toMatch(/^[a-z0-9_]{1,32}$/);
			expect(ACTIONS[id].description.length).toBeGreaterThan(0);
		}
	});

	it('без повторов, и в «Команди» есть каждое действие', () => {
		expect(new Set(names).size).toBe(names.length);
		expect([...COMMAND_ORDER].sort()).toEqual([...ids].sort());
	});

	it('/start не занят: он для привязки', () => {
		expect(names).not.toContain('start');
	});
});

describe('клавиатура внизу', () => {
	it('главный экран: только расход и доход, под ними — одна широкая «Налаштування»', () => {
		expect(MAIN_ROWS).toEqual([['expense', 'income'], ['settings']]);
	});

	it('экран «Налаштування»: всё остальное кнопками и путь назад', () => {
		const shown = new Set(SETTINGS_ROWS.flat());
		for (const id of ids.filter((id) => !['expense', 'income', 'settings'].includes(id)))
			expect(shown, id).toContain(id);
		expect(SETTINGS_ROWS.at(-1)).toContain('main');
		expect(SETTINGS_ROWS.every((row) => row.length <= 3)).toBe(true);
	});

	it('расход — красная кнопка, доход — зелёная, «Налаштування» и назад — синие', () => {
		expect(mainKeyboard.keyboard).toEqual([
			[
				{ text: '− Витрата', style: 'danger' },
				{ text: '+ Дохід', style: 'success' }
			],
			[{ text: '≡ Налаштування', style: 'primary' }]
		]);
		expect(settingsKeyboard.keyboard.flat()).toContainEqual({ text: '‹ Назад', style: 'primary' });
	});

	it('клавиатуру можно свернуть стрелкой, после нажатия она не пропадает', () => {
		for (const kb of [mainKeyboard, settingsKeyboard]) {
			// is_persistent: true прячет у Telegram стрелку «свернуть»
			expect(kb.is_persistent).toBe(false);
			expect(kb.one_time_keyboard).toBe(false);
		}
	});

	it('клавиатура компактная, с подсказкой в поле ввода', () => {
		for (const kb of [mainKeyboard, settingsKeyboard]) {
			expect(kb.resize_keyboard).toBe(true);
			expect(kb.input_field_placeholder).toBe(INPUT_PLACEHOLDER);
		}
		expect(INPUT_PLACEHOLDER.length).toBeLessThanOrEqual(64);
	});

	it('на цветных кнопках — простые знаки, без эмодзи: они белые на любом цвете', () => {
		for (const id of ids) {
			const { label, style } = ACTIONS[id];
			if (style) expect(label, label).not.toMatch(emoji);
		}
	});

	it('на обычных кнопках — яркий значок в начале, без тусклых', () => {
		for (const id of ids) {
			const { label, style } = ACTIONS[id];
			if (!style) expect(label, label).toMatch(/^\p{Extended_Pictographic}/u);
			for (const dim of DIM_EMOJI) expect(label).not.toContain(dim);
		}
	});

	it('надписи кнопок не повторяются', () => {
		const labels = ids.map((id) => ACTIONS[id].label);
		expect(new Set(labels).size).toBe(labels.length);
	});

	it('надписи — по-украински', () => {
		for (const id of ids) expect(ACTIONS[id].label, ACTIONS[id].label).not.toMatch(/[ыэъё]/i);
		expect(INPUT_PLACEHOLDER).toBe('Сума й на що: 250 продукти');
	});
});

describe('matchButton — какую кнопку нажали', () => {
	it.each(ids)('надпись кнопки «%s» узнаётся', (id) => {
		expect(matchButton(ACTIONS[id].label)).toBe(id);
	});

	it.each([
		// украинские слова
		['витрата', 'expense'],
		['дохід', 'income'],
		['сьогодні', 'today'],
		['місяць', 'month'],
		['рахунки', 'balance'],
		['залишки', 'balance'],
		['історія', 'last'],
		['останні', 'last'],
		['скасувати', 'undo'],
		['категорії', 'categories'],
		['допомога', 'help'],
		['команди', 'commands'],
		['ще', 'commands'],
		['налаштування', 'settings'],
		['внести', 'deposit'],
		['головне меню', 'main'],
		// русские слова
		['расход', 'expense'],
		['доход', 'income'],
		['  Сегодня  ', 'today'],
		['месяц', 'month'],
		['МЕСЯЦ', 'month'],
		['счета', 'balance'],
		['баланс', 'balance'],
		['история', 'last'],
		['отменить', 'undo'],
		['категории', 'categories'],
		['помощь', 'help'],
		['команды', 'commands'],
		['ещё', 'commands'],
		['еще', 'commands'],
		['настройки', 'settings'],
		['пополнить', 'deposit'],
		['меню', 'main'],
		['назад', 'main'],
		['help', 'help'],
		// кнопки прошлых клавиатур
		['− Расход', 'expense'],
		['➖ Расход', 'expense'],
		['➕ Доход', 'income'],
		['💳 Счета', 'balance'],
		['💰 Баланс', 'balance'],
		['🕘 Последние', 'last'],
		['📋 Команды', 'commands']
	] as const)('«%s» → %s', (text, id) => {
		expect(matchButton(text)).toBe(id);
	});

	it('старая клавиатура узнаётся, чтобы её заменить, — новая нет', () => {
		for (const text of ['− Расход', '+ Доход', '📊 Сегодня', '💳 Счета', '📋 Команды', '➖ Расход'])
			expect(isOldLabel(text), text).toBe(true);
		for (const id of ids) expect(isOldLabel(ACTIONS[id].label), id).toBe(false);
		expect(isOldLabel('месяц')).toBe(false);
	});

	it.each([
		'сегодня 250 кофе',
		'сьогодні 250 кава',
		'250',
		'кава',
		'привіт',
		'',
		'месяц '.repeat(10)
	])('«%s» — не кнопка', (text) => {
		expect(matchButton(text)).toBeNull();
	});
});

describe('кнопки под сообщениями', () => {
	it('btn: стиль только если задан', () => {
		expect(btn('Да', 'x')).toEqual({ text: 'Да', callback_data: 'x' });
		expect(btn('Нет', 'y', 'danger')).toEqual({ text: 'Нет', callback_data: 'y', style: 'danger' });
	});

	it('grid раскладывает по рядам', () => {
		const b = [1, 2, 3, 4, 5].map((n) => btn(String(n), String(n)));
		expect(grid(b).map((r) => r.length)).toEqual([2, 2, 1]);
		expect(grid(b, 3).map((r) => r.length)).toEqual([3, 2]);
		expect(grid([])).toEqual([]);
	});

	it('inline выбрасывает пустые ряды', () => {
		expect(inline([[], [btn('a', 'a')], []])).toEqual({
			inline_keyboard: [[{ text: 'a', callback_data: 'a' }]]
		});
	});
});
