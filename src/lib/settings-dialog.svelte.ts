import { getContext, setContext } from 'svelte';
import { DEFAULT_SECTION, type SettingsData, type SettingsSection } from './settings';

/**
 * Окно настроек — открыть можно с любой страницы: колонка разделов, ссылки
 * «/settings#telegram», Ctrl/⌘ + запятая. Живёт в контексте лейаута, а не в
 * модуле: на сервере модуль общий для всех запросов.
 *
 * Данные грузятся при каждом открытии и после каждого сохранения; пока
 * грузятся заново, на экране остаются прежние — ничего не мигает.
 */
export class SettingsDialog {
	open = $state(false);
	section = $state<SettingsSection>(DEFAULT_SECTION);
	/** На телефоне: открыт раздел (true) или список разделов (false). */
	picked = $state(false);
	data = $state<SettingsData | null>(null);
	failed = $state(false);
	#request = 0;

	/** Без раздела — на телефоне сначала список; с разделом — сразу он. */
	show(section?: SettingsSection | null) {
		if (section) this.section = section;
		this.picked = Boolean(section);
		this.open = true;
		void this.refresh();
	}

	async refresh() {
		const id = ++this.#request;
		try {
			const response = await fetch('/settings/data', { headers: { accept: 'application/json' } });
			// без входа hooks отправит на /login — придёт HTML, а не JSON
			if (!response.ok || !response.headers.get('content-type')?.includes('json')) {
				throw new Error(`settings: ${response.status}`);
			}
			const data = (await response.json()) as SettingsData;
			if (id !== this.#request) return;
			this.data = data;
			this.failed = false;
		} catch {
			if (id === this.#request) this.failed = true;
		}
	}
}

const KEY = Symbol('settings-dialog');

export const provideSettingsDialog = () => setContext(KEY, new SettingsDialog());
export const useSettingsDialog = () => getContext<SettingsDialog>(KEY);
