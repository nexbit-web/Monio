import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import CountryPicker from './country-picker.svelte';

describe('выбор страны', () => {
	it('поле показывает страну и валюту, в форму уходит код', () => {
		const { body } = render(CountryPicker, { props: { value: 'PL', id: 'country-select' } });
		expect(body).toContain('type="hidden" name="country" value="PL"');
		expect(body).toContain('id="country-select"');
		expect(body).toContain('Польша');
		expect(body).toContain('zł');
		// меню закрыто — списка в разметке нет
		expect(body).not.toContain('role="listbox"');
	});
});
