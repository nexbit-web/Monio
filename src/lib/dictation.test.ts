import { describe, expect, it } from 'vitest';
import { withSpeech } from './dictation.svelte';
import { MAX_QUESTION } from './assistant';

describe('голосовой ввод: текст в поле', () => {
	it('пустое поле — услышанное с большой буквы, без лишних пробелов', () => {
		expect(withSpeech('', '  сколько ушло   на кофе ')).toBe('Сколько ушло на кофе');
	});

	it('в поле уже был текст — дописываем через пробел', () => {
		expect(withSpeech('Сколько ушло ', 'на такси в декабре')).toBe(
			'Сколько ушло на такси в декабре'
		);
	});

	it('ничего не услышано — поле как было', () => {
		expect(withSpeech('Привет', '   ')).toBe('Привет');
	});

	it('не длиннее вопроса', () => {
		expect(withSpeech('', 'а'.repeat(MAX_QUESTION + 50))).toHaveLength(MAX_QUESTION);
	});
});
