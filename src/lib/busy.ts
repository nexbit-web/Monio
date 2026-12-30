import { enhance as kitEnhance } from '$app/forms';
import type { SubmitFunction } from '@sveltejs/kit';

/**
 * Спиннер на кнопке, пока идёт действие.
 *
 * `markBusy(el)` вешает на элемент `data-loading` — содержимое прячется, по
 * центру крутится кольцо цвета текста (стили — в app.css). Возвращает функцию,
 * которая снимает спиннер.
 *
 * `enhance` — тот же `use:enhance` из SvelteKit, только кнопка, которой
 * отправили форму, крутит спиннер до конца запроса (вместе с обновлением
 * данных страницы), а повторная отправка той же формы в это время
 * игнорируется — двойной клик не запишет операцию дважды.
 */
export function markBusy(el: HTMLElement): () => void {
	// Кольцо позиционируется по центру элемента — нужен relative, если своего
	// позиционирования у элемента нет.
	const reposition = getComputedStyle(el).position === 'static';
	if (reposition) el.style.position = 'relative';
	el.setAttribute('data-loading', '');
	el.setAttribute('aria-busy', 'true');
	return () => {
		el.removeAttribute('data-loading');
		el.removeAttribute('aria-busy');
		if (reposition) el.style.removeProperty('position');
	};
}

type Data = Record<string, unknown> | undefined;

export function enhance<Success extends Data, Failure extends Data>(
	form: HTMLFormElement,
	submit: SubmitFunction<Success, Failure> = () => {}
) {
	return kitEnhance<Success, Failure>(form, async (input) => {
		if (form.hasAttribute('data-busy')) {
			input.cancel();
			return;
		}

		let cancelled = false;
		const after = await submit({
			...input,
			cancel() {
				cancelled = true;
				input.cancel();
			}
		});
		if (cancelled) return;

		const button =
			input.submitter instanceof HTMLElement
				? input.submitter
				: form.querySelector<HTMLElement>('[type="submit"]');
		form.setAttribute('data-busy', '');
		const release = button ? markBusy(button) : undefined;

		return async (options) => {
			try {
				if (typeof after === 'function') await after(options);
				else await options.update();
			} finally {
				form.removeAttribute('data-busy');
				release?.();
			}
		};
	});
}
