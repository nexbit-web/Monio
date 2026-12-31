import { describe, expect, it } from 'vitest';
import { ASSISTANT_WIDTH, clampWidth } from './assistant.svelte';

describe('ширина Помощника', () => {
	it('от 340 до 560 px', () => {
		expect(ASSISTANT_WIDTH.base).toBe(380);
		expect(clampWidth(200, 1440)).toBe(340);
		expect(clampWidth(470.4, 1440)).toBe(470);
		expect(clampWidth(900, 1440)).toBe(560);
	});

	it('не больше 45 % окна — странице остаётся место', () => {
		expect(clampWidth(560, 1000)).toBe(450);
		// узкое окно: не уже минимума
		expect(clampWidth(560, 700)).toBe(340);
	});
});
