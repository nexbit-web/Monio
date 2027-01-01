<script lang="ts">
	/**
	 * «Фильтр» и «···» одной белой капсулой — по макету «Таблица операций».
	 *
	 * Фильтр открывается окошком под кнопкой и не сдвигает таблицу. Первый
	 * уровень: «Счёт», «Категория», «Источник» и что выбрано справа. Нажали на
	 * строку — в том же окошке список с галочкой, сверху «‹ Категория».
	 * Выбрали — список операций обновился сразу, окошко вернулось на первый
	 * уровень. Фильтр живёт в адресе: он остаётся при смене вкладки и месяца.
	 *
	 * На кнопке: ничего — «Фильтр», одно условие — само значение синим,
	 * два и больше — «Фильтр: 2»; крестик рядом снимает всё.
	 *
	 * Закрывается крестиком, нажатием мимо, повторным нажатием на «Фильтр»
	 * и Escape (из списка — сначала на первый уровень). Нажатие мимо только
	 * закрывает: строка под курсором при этом не открывается. В окошке и меню
	 * ходят стрелки, Home, End; после закрытия фокус — на кнопке.
	 *
	 * «···» — меню: весь период или по месяцам, скачать CSV.
	 */
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { formatDay } from '$lib/date';
	import { filterButtonLabel, SOURCE_LABEL } from '$lib/tx-list';

	type Key = 'account' | 'category' | 'source';
	type Option = { value: string; label: string; hint?: string };
	type Filters = {
		type: string | null;
		account: string | null;
		category: string | null;
		source: string | null;
		q: string;
		from: string | null;
		to: string | null;
	};

	let {
		filters: f,
		accounts,
		categories,
		allTime,
		href,
		csvHref
	}: {
		filters: Filters;
		accounts: { id: string; name: string; archived: boolean }[];
		categories: { id: string; name: string; kind: 'EXPENSE' | 'INCOME'; archived: boolean }[];
		/** показан весь период, а не месяц */
		allTime: boolean;
		/** эта же страница с изменёнными параметрами адреса */
		href: (patch: Record<string, string | null>) => string;
		csvHref: string;
	} = $props();

	/** null — закрыто, root — первый уровень, иначе — список этого условия */
	let pop = $state<null | 'root' | Key>(null);
	let more = $state(false);
	let box = $state<HTMLElement | null>(null);
	let filterButton = $state<HTMLButtonElement | null>(null);
	let moreButton = $state<HTMLButtonElement | null>(null);

	const PARAM: Record<Key, string> = { account: 'acc', category: 'cat', source: 'src' };
	const archived = (a: { archived: boolean }) => (a.archived ? 'архив' : undefined);

	const lists = $derived.by((): Record<Key, { label: string; options: Option[] }> => {
		// на вкладках «Расходы» и «Доходы» — только их категории (и уже выбранная)
		const kind = f.type === 'EXPENSE' || f.type === 'INCOME' ? f.type : null;
		const cats = categories.filter((c) => !kind || c.kind === kind || c.id === f.category);
		return {
			account: {
				label: 'Счёт',
				options: accounts.map((a) => ({ value: a.id, label: a.name, hint: archived(a) }))
			},
			category: {
				label: 'Категория',
				options: [
					...cats.map((c) => ({ value: c.id, label: c.name, hint: archived(c) })),
					{ value: 'none', label: 'Без категории' }
				]
			},
			source: {
				label: 'Источник',
				options: (['TELEGRAM', 'APPLE_PAY', 'WEB'] as const).map((s) => ({
					value: s,
					label: SOURCE_LABEL[s]
				}))
			}
		};
	});

	/** что выбрано в условии — подпись; null — ничего */
	function chosen(key: Key): string | null {
		const value = f[key];
		if (!value) return null;
		return lists[key].options.find((o) => o.value === value)?.label ?? lists[key].label;
	}

	const period = $derived(
		!f.from && !f.to
			? null
			: f.from && f.from === f.to
				? formatDay(new Date(`${f.from}T12:00:00Z`), 'UTC')
				: 'Период'
	);
	const values = $derived(
		[
			chosen('account'),
			chosen('category'),
			chosen('source'),
			f.q ? `«${f.q}»` : null,
			period
		].filter((v): v is string => !!v)
	);
	const on = $derived(values.length > 0);
	const label = $derived(filterButtonLabel(values));

	const CLEAR = { acc: null, cat: null, src: null, q: null, from: null, to: null };

	/** Перейти на уровень окошка; фокус — на строку, откуда пришли, или на выбранный вариант. */
	async function go(to: 'root' | Key) {
		const from = pop;
		pop = to;
		more = false;
		await tick();
		const target =
			to === 'root'
				? (box?.querySelector<HTMLElement>(`[data-key="${from}"]`) ??
					box?.querySelector<HTMLElement>('.prow'))
				: box?.querySelector<HTMLElement>('.opt[aria-selected="true"]');
		target?.focus({ preventScroll: true });
	}

	function close(focus = true) {
		pop = null;
		if (focus) filterButton?.focus({ preventScroll: true });
	}

	function apply(patch: Record<string, string | null>) {
		return goto(href(patch), { noScroll: true, keepFocus: true, replaceState: true });
	}

	function pick(key: Key, value: string) {
		apply({ [PARAM[key]]: value || null });
		go('root');
	}

	function clearAll() {
		apply(CLEAR);
		close();
	}

	/** Стрелки, Home и End — по кнопкам группы. */
	function walk(e: KeyboardEvent) {
		const group = e.currentTarget as HTMLElement;
		const items = [...group.querySelectorAll<HTMLElement>('button:not(:disabled), a')];
		const at = items.indexOf(document.activeElement as HTMLElement);
		const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
		if (next === undefined || !items.length) return;
		e.preventDefault();
		items[(next + items.length) % items.length].focus();
	}

	function keydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !(pop || more)) return;
		e.preventDefault();
		if (pop && pop !== 'root') go('root');
		else if (pop) close();
		else {
			more = false;
			moreButton?.focus({ preventScroll: true });
		}
	}

	/** Нажали мимо: окошко закрывается, а строка под курсором не открывается. */
	function outside(e: PointerEvent) {
		if (!(pop || more) || box?.contains(e.target as Node)) return;
		pop = null;
		more = false;
		const eat = (c: MouseEvent) => {
			c.stopPropagation();
			c.preventDefault();
		};
		document.addEventListener('click', eat, { capture: true, once: true });
		setTimeout(() => document.removeEventListener('click', eat, true), 400);
	}
</script>

<svelte:document onpointerdown={outside} onkeydown={keydown} />

{#snippet icon(d: string, size: number, width: number)}
	<svg width={size} height={size} viewBox="0 0 24 24" stroke-width={width} aria-hidden="true">
		<path {d} />
	</svg>
{/snippet}

{#snippet closeButton()}
	<button type="button" class="pclose" aria-label="Закрыть фильтр" onclick={() => close()}>
		<svg width="11" height="11" viewBox="0 0 24 24" stroke-width="3" aria-hidden="true">
			<path d="M5 5l14 14M19 5L5 19" />
		</svg>
	</button>
{/snippet}

<div class="tools" class:on bind:this={box}>
	<button
		type="button"
		class="filter"
		bind:this={filterButton}
		aria-haspopup="dialog"
		aria-expanded={!!pop}
		onclick={() => (pop ? close() : go('root'))}
	>
		<svg
			class="filter-icon"
			width="16"
			height="16"
			viewBox="0 0 24 24"
			stroke-width="1.75"
			aria-hidden="true"
		>
			<path d="M4 7h16M7 12h10M10 17h4" />
		</svg>
		<span>{label}</span>
	</button>
	{#if on}
		<button
			type="button"
			class="clear"
			aria-label="Сбросить фильтр"
			title="Сбросить фильтр"
			onclick={clearAll}
		>
			<svg width="11" height="11" viewBox="0 0 24 24" stroke-width="3" aria-hidden="true">
				<path d="M5 5l14 14M19 5L5 19" />
			</svg>
		</button>
	{/if}
	<button
		type="button"
		class="more"
		bind:this={moreButton}
		aria-label="Ещё"
		aria-haspopup="menu"
		aria-expanded={more}
		onclick={() => {
			more = !more;
			pop = null;
		}}
	>
		<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" class="dots">
			<circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle
				cx="19"
				cy="12"
				r="1.9"
			/>
		</svg>
	</button>

	{#if pop}
		<div class="pop" role="dialog" aria-label="Фильтр">
			{#if pop === 'root'}
				<div class="ptop">
					<span class="ptitle">Фильтр</span>
					{@render closeButton()}
				</div>
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<div class="card" role="group" onkeydown={walk}>
					{#each ['account', 'category', 'source'] as const as key (key)}
						{@const value = chosen(key)}
						<button
							type="button"
							class="prow"
							class:set={!!value}
							data-key={key}
							onclick={() => go(key)}
						>
							<span>{lists[key].label}</span>
							<span>{value ?? 'Все'}</span>
							{@render icon('M9 5l7 7-7 7', 12, 2.4)}
						</button>
					{/each}
				</div>
				<button type="button" class="reset" disabled={!on} onclick={() => apply(CLEAR)}>
					Сбросить всё
				</button>
			{:else}
				{@const key = pop}
				<div class="ptop">
					<button
						type="button"
						class="back"
						aria-label="Назад к фильтру"
						onclick={() => go('root')}
					>
						{@render icon('M15 5l-7 7 7 7', 15, 2.2)}
						{lists[key].label}
					</button>
					{@render closeButton()}
				</div>
				<div
					class="options"
					role="listbox"
					tabindex="-1"
					aria-label={lists[key].label}
					onkeydown={walk}
				>
					{#each [{ value: '', label: 'Все' }, ...lists[key].options] as o (o.value)}
						<button
							type="button"
							class="opt"
							role="option"
							aria-selected={(f[key] ?? '') === o.value}
							onclick={() => pick(key, o.value)}
						>
							{@render icon('M5 12.5l4.5 4.5L19 7.5', 13, 2.8)}
							<span class="opt-label">{o.label}</span>
							{#if o.hint}<span class="opt-hint">{o.hint}</span>{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	{#if more}
		<div class="menu" role="menu" tabindex="-1" onkeydown={walk}>
			<a
				role="menuitem"
				href={href({ m: allTime ? null : 'all', from: null, to: null })}
				data-sveltekit-noscroll
				onclick={() => (more = false)}
			>
				{allTime ? 'Показать по месяцам' : 'Показать весь период'}
			</a>
			<a
				role="menuitem"
				href={csvHref}
				data-sveltekit-reload
				download
				onclick={() => (more = false)}
			>
				Скачать CSV
			</a>
		</div>
	{/if}
</div>

<style>
	/* Размеры — из operations.css дизайнера; цвета — токены приложения,
	   в тёмной теме графитовые. */
	.tools {
		--cell: #f2f2f5;
		--stripe: rgb(0 0 0 / 0.038);
		--lift: 0 0 0 0.5px rgb(0 0 0 / 0.12), 0 24px 64px rgb(0 0 0 / 0.24);
		position: relative;
		display: flex;
		align-items: center;
		border-radius: 16px;
		background: var(--pill);
		box-shadow: var(--pill-ring);
		font-size: 13px;
		line-height: 20px;
	}
	:global(.dark) .tools {
		--cell: #303030;
		--stripe: rgb(255 255 255 / 0.06);
		--lift: 0 0 0 0.5px rgb(255 255 255 / 0.16), 0 24px 64px rgb(0 0 0 / 0.6);
	}
	button,
	a {
		font: inherit;
		color: inherit;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
		text-decoration: none;
	}
	button:disabled {
		cursor: not-allowed;
	}
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	svg {
		flex: 0 0 auto;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.dots {
		fill: currentColor;
		stroke: none;
	}

	.filter {
		height: 32px;
		padding: 0 14px;
		border-radius: 16px;
		font-weight: 500;
		white-space: nowrap;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.filter span {
		max-width: 150px;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.on .filter {
		color: var(--link);
		padding-right: 8px;
	}
	.clear {
		width: 26px;
		height: 32px;
		border-radius: 16px;
		color: var(--muted-foreground);
		display: grid;
		place-items: center;
	}
	.more {
		position: relative;
		width: 32px;
		height: 32px;
		border-radius: 16px;
		display: grid;
		place-items: center;
	}
	.more::before {
		content: '';
		position: absolute;
		left: 0;
		top: 9px;
		height: 14px;
		width: 1px;
		background: var(--line-strong);
	}
	.tools > button[aria-expanded='true'] {
		background: var(--pill-on);
	}

	/* ---------- меню «···» ---------- */
	.menu {
		position: absolute;
		z-index: 20;
		right: 0;
		top: 38px;
		width: 200px;
		box-sizing: border-box;
		padding: 5px;
		border-radius: 14px;
		background: var(--popover);
		box-shadow: var(--lift);
		display: flex;
		flex-direction: column;
		outline: none;
		animation: pop-in 0.16s cubic-bezier(0.32, 0.72, 0, 1);
		transform-origin: 80% 0;
	}
	.menu a {
		display: flex;
		align-items: center;
		min-height: 28px;
		padding: 0 10px;
		border-radius: 9px;
	}
	.menu a:focus-visible {
		background: var(--primary);
		color: #ffffff;
		outline: none;
	}

	/* ---------- окошко фильтра: поверх таблицы, её не сдвигает ---------- */
	.pop {
		position: absolute;
		z-index: 20;
		right: 0;
		top: 40px;
		width: 272px;
		box-sizing: border-box;
		padding: 12px;
		border-radius: 20px;
		background: var(--popover);
		color: var(--foreground);
		box-shadow: var(--lift);
		font-size: 14px;
		animation: pop-in 0.16s cubic-bezier(0.32, 0.72, 0, 1);
		transform-origin: 80% 0;
	}
	@keyframes pop-in {
		from {
			opacity: 0;
			transform: scale(0.96);
		}
	}
	.ptop {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 28px;
		margin-bottom: 10px;
	}
	.ptitle {
		padding-left: 4px;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}
	.back {
		height: 28px;
		margin-left: -4px;
		padding: 0 10px 0 4px;
		border-radius: 14px;
		font-size: 15px;
		font-weight: 600;
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.pclose {
		position: relative;
		width: 28px;
		height: 28px;
		border-radius: 14px;
		background: var(--cell);
		color: var(--muted-foreground);
		display: grid;
		place-items: center;
	}
	.pclose::after {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.card {
		border-radius: 12px;
		background: var(--cell);
		overflow: hidden;
	}
	.prow {
		position: relative;
		width: 100%;
		height: 40px;
		padding: 0 10px 0 12px;
		text-align: left;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.prow + .prow::before {
		content: '';
		position: absolute;
		left: 12px;
		right: 0;
		top: 0;
		border-top: 0.5px solid var(--border);
	}
	.prow:focus-visible {
		outline-offset: -2px;
		border-radius: 12px;
	}
	.prow span:nth-child(2) {
		flex: 1 1 0;
		min-width: 0;
		text-align: right;
		color: var(--muted-foreground);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.prow.set span:nth-child(2) {
		color: var(--link);
	}
	.prow svg {
		color: var(--soft);
	}
	.reset {
		width: 100%;
		height: 32px;
		margin-top: 8px;
		border-radius: 16px;
		color: var(--link);
		font-weight: 500;
	}
	.reset:disabled {
		color: var(--muted-foreground);
		opacity: 0.6;
	}
	.options {
		max-height: 308px;
		overflow-y: auto;
		margin: 0 -6px -6px;
	}
	.opt {
		width: 100%;
		min-height: 32px;
		padding: 0 10px 0 8px;
		border-radius: 9px;
		text-align: left;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.opt svg {
		opacity: 0;
	}
	.opt[aria-selected='true'] svg {
		opacity: 1;
	}
	.opt-label {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.opt-hint {
		font-size: 12px;
		color: var(--muted-foreground);
	}
	.opt:focus-visible {
		background: var(--primary);
		color: #ffffff;
		outline: none;
	}
	.opt:focus-visible .opt-hint {
		color: #ffffff;
	}

	@media (hover: hover) {
		.tools > button:hover {
			background: var(--pill-on);
		}
		.clear:hover {
			color: var(--foreground);
		}
		.menu a:hover,
		.opt:hover {
			background: var(--primary);
			color: #ffffff;
		}
		.opt:hover .opt-hint {
			color: #ffffff;
		}
		.back:hover {
			background: var(--cell);
		}
		.pclose:hover {
			color: var(--foreground);
		}
		.prow:hover {
			background: var(--stripe);
		}
		.reset:hover:not(:disabled) {
			background: var(--cell);
		}
	}

	/* ---------- узкая страница ---------- */
	@container page (max-width: 760px) {
		.filter span {
			max-width: 84px;
		}
	}

	/* ---------- телефон ---------- */
	@container page (max-width: 640px) {
		.tools,
		.filter,
		.more {
			border-radius: 22px;
		}
		.filter,
		.clear,
		.more {
			height: 44px;
		}
		.filter-icon {
			display: none;
		}
		.more {
			width: 44px;
		}
		.clear {
			width: 36px;
		}
		.more::before {
			top: 15px;
		}
		.menu {
			right: auto;
			left: 0;
			top: 50px;
			transform-origin: 20% 0;
		}
		.menu a {
			min-height: 44px;
		}
		.pop {
			right: auto;
			left: 0;
			top: 52px;
			width: calc(100cqw - 32px);
			transform-origin: 20% 0;
		}
		.prow,
		.opt {
			min-height: 44px;
		}
		.reset {
			height: 44px;
			border-radius: 22px;
		}
		.options {
			max-height: 400px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pop,
		.menu {
			animation: none;
		}
	}
</style>
