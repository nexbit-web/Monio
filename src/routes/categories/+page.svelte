<script lang="ts">
	/**
	 * Категории. Сверху — куда ушли деньги в этом месяце
	 * (по сумме), ниже — «Были раньше», а ни разу не использованные — под
	 * «Остальные категории N». Поиск — по названию и ключевым словам. Строка
	 * целиком — кнопка: открывает окно с названием, значком и ключевыми словами,
	 * по которым бот узнаёт категорию. Значки линией и одним цветом.
	 *
	 * У каждой категории свой значок: занятые в окне не предлагаются, пока
	 * категорию с ним не удалят. Удалить можно любую — операции остаются, только
	 * без категории. Без вопросов «Вы уверены?»: в тосте «Отменить».
	 */
	import { invalidateAll } from '$app/navigation';
	import { enhance, markBusy } from '$lib/busy';
	import { actionError, postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import LineIcon from '$lib/components/line-icon.svelte';
	import { ICON_META, iconKey, type IconKey } from '$lib/icon-keys';
	import { cleanKeyword, KEYWORDS_LIMIT } from '$lib/keywords';
	import {
		CHIPS_VISIBLE,
		groupCategories,
		iconChoices,
		ICONS_VISIBLE,
		keywordPreview,
		matchesQuery
	} from '$lib/categories-view';
	import { plural } from '$lib/accounts-view';
	import { useMoney } from '$lib/money-context';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import Segmented from '$lib/components/ds/segmented.svelte';
	import { dialogButton, grayButton } from '$lib/ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';

	let { data } = $props();
	const money = useMoney();

	type Cat = (typeof data.categories)[number];
	type Kind = typeof data.kind;
	type Draft = { id: string; kind: Kind; name: string; icon: string; keywords: string[] };

	const OPS = ['операция', 'операции', 'операций'] as const;

	const isExpense = $derived(data.kind === 'EXPENSE');
	const live = $derived(data.categories.filter((c) => !c.archived));
	const groups = $derived(groupCategories(live));
	const archived = $derived(data.categories.filter((c) => c.archived));
	const empty = $derived(live.length === 0);

	// «Остальные категории» раскрыты только на той вкладке, где их открыли
	let expandedKind = $state<Kind | null>(null);
	const expanded = $derived(expandedKind === data.kind);

	let query = $state('');
	const searching = $derived(query.trim().length > 0);
	const found = $derived(searching ? live.filter((c) => matchesQuery(c, query)) : []);

	const tabs = $derived([
		{ value: 'EXPENSE', href: '/categories', label: 'Расходы', count: data.kindCounts.expense },
		{
			value: 'INCOME',
			href: '/categories?kind=income',
			label: 'Доходы',
			count: data.kindCounts.income
		}
	]);

	// ── окно категории ──────────────────────────────────────────────

	let open = $state(false);
	let error = $state('');
	let draft = $state<Draft>({ id: '', kind: 'EXPENSE', name: '', icon: 'other', keywords: [] });
	/** Как было до правки — «Отменить» в тосте вернёт это. */
	let before: Draft | null = null;
	/** Свободные значки и свой; считаем при открытии — от выбора ряд не перестраивается. */
	let choices = $state<IconKey[]>([]);
	let allIconsShown = $state(false);
	let allWords = $state(false);
	let word = $state('');
	let wordError = $state('');

	const current = $derived(data.categories.find((c) => c.id === draft.id));
	// одну лишнюю не прячем под «···»
	const iconRow = $derived(
		allIconsShown || choices.length <= ICONS_VISIBLE + 1 ? choices : choices.slice(0, ICONS_VISIBLE)
	);
	const wordsCut = $derived(
		!allWords && draft.keywords.length > CHIPS_VISIBLE + 1 ? CHIPS_VISIBLE : draft.keywords.length
	);

	function edit(c?: Cat) {
		// занятые другими категориями этого типа, архивные тоже: их можно вернуть
		const taken = data.categories.filter((x) => x.id !== c?.id).map((x) => x.icon);
		choices = iconChoices(data.kind, taken, c?.icon);
		draft = c
			? {
					id: c.id,
					kind: data.kind,
					name: c.name,
					icon: iconKey(c.icon),
					keywords: [...c.keywords]
				}
			: { id: '', kind: data.kind, name: '', icon: choices[0] ?? 'other', keywords: [] };
		before = c ? $state.snapshot(draft) : null;
		allIconsShown = false;
		allWords = false;
		word = '';
		wordError = '';
		error = '';
		open = true;
	}

	/** Слова из поля «Новое слово»; можно сразу несколько через запятую. */
	function addWords(): boolean {
		const fresh: string[] = [];
		let bad = false;
		for (const part of word.split(/[,;\n]+/)) {
			if (!part.trim()) continue;
			const clean = cleanKeyword(part);
			if (!clean) bad = true;
			else if (!draft.keywords.includes(clean) && !fresh.includes(clean)) {
				const owner = data.categories.find((c) => c.id !== draft.id && c.keywords.includes(clean));
				if (owner) {
					wordError = `Слово «${clean}» уже есть в категории «${owner.name}»`;
					return false;
				}
				fresh.push(clean);
			}
		}
		if (bad) {
			wordError = 'Слово — от 2 до 30 букв';
			return false;
		}
		if (draft.keywords.length + fresh.length > KEYWORDS_LIMIT) {
			wordError = `Больше ${KEYWORDS_LIMIT} слов у категории не держим`;
			return false;
		}
		if (word.trim() && !fresh.length) {
			wordError = 'Такое слово уже есть';
			return false;
		}
		// новые — в начало, чтобы их было видно среди первых меток
		draft.keywords = [...fresh, ...draft.keywords];
		word = '';
		wordError = '';
		return true;
	}

	function removeWord(w: string) {
		draft.keywords = draft.keywords.filter((k) => k !== w);
	}

	const sameAs = (a: Draft, b: Draft) =>
		a.name.trim() === b.name &&
		a.icon === b.icon &&
		a.keywords.join('\n') === b.keywords.join('\n');

	// ── действия с «Отменить» ──────────────────────────────────────

	async function run(action: string, fields: Record<string, string>, fallback: string) {
		const result = await postAction(action, fields);
		if (result.type !== 'success') {
			toast.snack(actionError(result, fallback), { mark: 'warning' });
			return false;
		}
		await invalidateAll();
		return true;
	}

	const saveFields = (d: Draft) => ({
		id: d.id,
		kind: d.kind,
		name: d.name,
		icon: d.icon,
		keywords: d.keywords.join(', ')
	});

	async function undoEdit(prev: Draft) {
		if (await run('save', saveFields(prev), 'Не удалось отменить')) {
			toast.snack('Отменено', { mark: 'check' });
		}
	}

	async function undoCreate(id: string) {
		if (await run('delete', { id }, 'Не удалось отменить'))
			toast.snack('Отменено', { mark: 'check' });
	}

	async function setArchived(id: string, value: boolean, undoable = true) {
		const ok = await run(value ? 'archive' : 'restore', { id }, 'Не получилось');
		if (!ok) return false;
		// это и было «Отменить» — коротко «Отменено», без второй отмены
		if (!undoable) toast.snack('Отменено', { mark: 'check' });
		else
			toast.snack(value ? 'Категория в архиве' : 'Категория вернулась', {
				mark: value ? 'archive' : 'check',
				undo: () => setArchived(id, !value, false)
			});
		return true;
	}

	/** Архив из окна и обратно. */
	async function toggleArchive(event: MouseEvent) {
		if (!current) return;
		const release = markBusy(event.currentTarget as HTMLElement);
		const ok = await setArchived(current.id, !current.archived);
		release();
		if (ok) open = false;
	}

	/** «Вернуть» прямо в строке архива. */
	async function restore(event: MouseEvent, id: string) {
		const release = markBusy(event.currentTarget as HTMLElement);
		await setArchived(id, false);
		release();
	}

	async function deleteCurrent(event: MouseEvent) {
		if (!current) return;
		const release = markBusy(event.currentTarget as HTMLElement);
		const result = await postAction('delete', { id: current.id });
		release();
		if (result.type !== 'success') {
			error = actionError(result, 'Не удалось удалить');
			return;
		}
		open = false;
		await invalidateAll();
		// в ответе — всё, чтобы вернуть категорию вместе с её операциями
		const saved = result.data?.restore;
		toast.snack('Категория удалена', {
			mark: 'trash',
			undo: saved ? () => undelete(saved) : undefined
		});
	}

	async function undelete(saved: unknown) {
		const ok = await run(
			'undelete',
			{ payload: JSON.stringify(saved) },
			'Не удалось вернуть категорию'
		);
		if (ok) toast.snack('Отменено', { mark: 'check' });
	}

	const canSave = $derived(draft.name.trim().length > 0);
	let nameEl = $state<HTMLInputElement | null>(null);

	// ── стили ───────────────────────────────────────────────────────

	/** Серая карточка-список: строки разделены тонкой линией. */
	const card = 'divide-y divide-border overflow-hidden rounded-[12px] bg-block';
	const sectionTitle = 'px-1 text-[15px] font-semibold';
	const field =
		'min-w-0 flex-1 rounded-[8px] bg-fill px-4 text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60';
	const quiet =
		'inline-flex min-h-11 items-center rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:min-h-8';
</script>

<svelte:head><title>Категории · FinTrack</title></svelte:head>

{#snippet row(c: Cat)}
	<li>
		<button
			type="button"
			class="flex min-h-12 w-full items-center gap-2.5 py-1.5 pr-3 pl-3.5 text-left leading-5 transition-colors outline-none hover:bg-fill focus-visible:bg-fill/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
			onclick={() => edit(c)}
		>
			<span class="grid w-5 shrink-0 place-items-center text-foreground">
				<LineIcon icon={c.icon} size={18} />
			</span>
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="truncate text-[14px] font-medium">{c.name}</span>
				<span class="truncate text-[12px] text-muted-foreground">
					{c.keywords.length ? keywordPreview(c.keywords) : 'Без ключевых слов'}
				</span>
			</span>
			{#if c.txCount}
				<span class="hidden shrink-0 text-[13px] text-muted-foreground tabular-nums sm:block">
					{plural(c.txCount, OPS)}
				</span>
			{/if}
			{#if c.monthTotal > 0}
				<span
					class="min-w-18 shrink-0 text-right text-[14px] font-medium whitespace-nowrap tabular-nums"
				>
					{money(c.monthTotal)}
				</span>
			{/if}
			<ChevronRight size={16} strokeWidth={2} class="shrink-0 text-muted-foreground" />
		</button>
	</li>
{/snippet}

{#snippet section(title: string, list: Cat[])}
	<section class="flex flex-col gap-1.5" aria-label={title}>
		<h2 class={sectionTitle}>{title}</h2>
		<ul class={card}>
			{#each list as c (c.id)}{@render row(c)}{/each}
		</ul>
	</section>
{/snippet}

<PageTitle title="Категории" />

<div class="flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<!-- описание и «Добавить» (новая категория) — на странице, под хедером -->
	<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
		<p class="max-w-130 text-[13px] text-muted-foreground">
			Бот в Telegram узнаёт категорию по ключевым словам: напишешь «атб 320», и он запишет в
			«Продукты».
		</p>
		<button type="button" class={grayButton} onclick={() => edit()}>Добавить</button>
	</div>

	<div class="flex flex-col gap-5">
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<Segmented items={tabs} value={data.kind} label="Тип категорий" />
			<label class="relative flex min-w-0 items-center text-muted-foreground sm:w-64">
				<Search size={16} strokeWidth={1.9} class="pointer-events-none absolute left-3" />
				<input
					type="search"
					bind:value={query}
					placeholder="Категория или слово"
					aria-label="Найти категорию или ключевое слово"
					autocomplete="off"
					class="h-11 w-full rounded-full bg-fill pr-3 pl-9 text-[16px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60 sm:h-9 sm:text-[14px]"
				/>
			</label>
		</div>

		{#if searching}
			{#if found.length}
				{@render section(`Найдено ${found.length}`, found)}
			{:else}
				<p class="rounded-[12px] bg-block px-4 py-7 text-center text-[14px] text-muted-foreground">
					Ничего не нашлось. Попробуй другое слово или добавь категорию.
				</p>
			{/if}
		{:else}
			{#if empty}
				<p class="rounded-[12px] bg-block px-4 py-7 text-center text-[14px] text-muted-foreground">
					Категорий пока нет. Добавь первую, и бот начнёт раскладывать по ней записи.
				</p>
			{/if}

			{#if groups.busy.length}
				{@render section(isExpense ? 'Траты в этом месяце' : 'Доходы в этом месяце', groups.busy)}
			{/if}

			{#if groups.idle.length}
				{@render section('Были раньше', groups.idle)}
			{/if}

			{#if groups.rest.length}
				<div class="flex flex-col gap-1.5">
					<button
						type="button"
						class="flex min-h-11 w-full items-center justify-between rounded-[12px] bg-block pr-3 pl-3.5 text-left text-[14px] font-medium transition-colors outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50"
						aria-expanded={expanded}
						onclick={() => (expandedKind = expanded ? null : data.kind)}
					>
						<span>
							{expanded ? 'Свернуть остальные' : 'Остальные категории'}
							<span class="ml-1.5 font-normal text-muted-foreground tabular-nums">
								{groups.rest.length}
							</span>
						</span>
						<ChevronDown
							size={16}
							strokeWidth={2}
							class="text-muted-foreground transition-transform {expanded ? 'rotate-180' : ''}"
						/>
					</button>
					{#if expanded}
						<ul class={card} aria-label="Остальные категории">
							{#each groups.rest as c (c.id)}{@render row(c)}{/each}
						</ul>
					{/if}
				</div>
			{/if}

			{#if archived.length}
				<details class="group flex flex-col gap-2">
					<summary
						class="inline-flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 px-1 text-[15px] font-semibold sm:min-h-8 [&::-webkit-details-marker]:hidden"
					>
						Архив <span class="font-normal text-muted-foreground">{archived.length}</span>
						<ChevronDown
							size={16}
							class="text-muted-foreground transition-transform group-open:rotate-180"
						/>
					</summary>
					<ul class="mt-1 {card}">
						{#each archived as c (c.id)}
							<li class="flex items-center pr-2">
								<button
									type="button"
									class="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1.5 pl-3.5 text-left text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
									onclick={() => edit(c)}
								>
									<span class="grid w-5 shrink-0 place-items-center">
										<LineIcon icon={c.icon} size={18} />
									</span>
									<span class="min-w-0 truncate text-[14px]">
										{c.name}
										{#if c.txCount}
											<span class="opacity-70">· {plural(c.txCount, OPS)}</span>
										{/if}
									</span>
								</button>
								<button
									type="button"
									class="inline-flex min-h-11 items-center px-2.5 text-[14px] text-link hover:opacity-80 sm:min-h-9"
									onclick={(e) => restore(e, c.id)}
								>
									Вернуть
								</button>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
		{/if}
	</div>
</div>

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		class="gap-4 sm:max-w-[420px]"
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			if (!draft.id) nameEl?.focus();
		}}
	>
		<div class="flex items-center justify-between">
			<Dialog.Title>
				{#if !draft.id}
					Новая категория {draft.kind === 'EXPENSE' ? 'расходов' : 'доходов'}
				{:else if current?.archived}
					Категория в архиве
				{:else}
					Категория
				{/if}
			</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<form
			method="POST"
			action="?/save"
			class="flex flex-col gap-4"
			use:enhance={({ formData, cancel }) => {
				error = '';
				if (!canSave) {
					cancel();
					return;
				}
				// слово набрали, но «Добавить» не нажали — добавим сами
				if (word.trim() && !addWords()) {
					cancel();
					return;
				}
				formData.set('keywords', draft.keywords.join(', '));
				// ничего не поменяли — просто закрываем, без запроса и тоста
				if (before && sameAs(draft, before)) {
					cancel();
					open = false;
					return;
				}
				const prev = before;
				return async ({ result, update, formElement }) => {
					if (result.type === 'failure') {
						error = String(result.data?.message ?? 'Не удалось сохранить');
						return;
					}
					if (result.type === 'error') {
						toast.snack('Не удалось сохранить', {
							mark: 'warning',
							duration: Infinity,
							actions: [{ label: 'Повторить', run: () => formElement.requestSubmit() }]
						});
						return;
					}
					if (result.type === 'success') {
						open = false;
						const id = String(result.data?.id ?? '');
						if (prev)
							toast.snack('Изменения сохранены', { mark: 'check', undo: () => undoEdit(prev) });
						else
							toast.snack('Категория добавлена', {
								mark: 'check',
								undo: id ? () => undoCreate(id) : undefined
							});
					}
					await update({ reset: false });
				};
			}}
		>
			{#if draft.id}<input type="hidden" name="id" value={draft.id} />{/if}
			<input type="hidden" name="kind" value={draft.kind} />
			<input type="hidden" name="icon" value={draft.icon} />
			<input type="hidden" name="keywords" value={draft.keywords.join(', ')} />

			<div class="flex items-center gap-3">
				<span class="grid h-11 w-7 shrink-0 place-items-center">
					<LineIcon icon={draft.icon} size={22} strokeWidth={1.75} />
				</span>
				<input
					bind:this={nameEl}
					name="name"
					bind:value={draft.name}
					maxlength={40}
					required
					placeholder="Название"
					aria-label="Название"
					class="h-11 w-full min-w-0 rounded-[10px] border-0 bg-fill px-3 text-[16px] font-semibold text-foreground transition-shadow outline-none placeholder:font-normal placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60 sm:text-[15px]"
				/>
			</div>

			{#if choices.length}
				<div
					role="radiogroup"
					aria-label="Значок"
					class="-mt-1 grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1"
				>
					{#each iconRow as key (key)}
						{@const selected = draft.icon === key}
						<button
							type="button"
							role="radio"
							aria-checked={selected}
							aria-label={ICON_META[key].label}
							title={ICON_META[key].label}
							class="grid h-11 place-items-center rounded-[8px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:h-9 {selected
								? 'bg-foreground text-popover'
								: 'text-foreground hover:bg-fill'}"
							onclick={() => (draft.icon = key)}
						>
							<LineIcon icon={key} size={18} strokeWidth={1.75} />
						</button>
					{/each}
					{#if iconRow.length < choices.length}
						<button
							type="button"
							aria-label="Все свободные значки"
							title="Все свободные значки"
							class="grid h-11 place-items-center rounded-[8px] text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 sm:h-9"
							onclick={() => (allIconsShown = true)}
						>
							<Ellipsis size={16} />
						</button>
					{/if}
				</div>
			{:else}
				<p class="-mt-2 text-[13px] text-muted-foreground">
					Свободных значков не осталось: у каждой категории свой. Удали ненужную категорию, и её
					значок освободится.
				</p>
			{/if}

			<div class="flex flex-col gap-2">
				<div class="flex flex-col gap-0.5">
					<h3 class="text-[14px] font-semibold">Ключевые слова</h3>
					<p class="text-[13px] text-muted-foreground">
						Пиши основу слова без окончания: «продукт» поймает и «продукты», и «продуктов».
					</p>
				</div>

				{#if draft.keywords.length}
					<ul class="flex flex-wrap items-center gap-1.5" aria-label="Ключевые слова">
						{#each draft.keywords.slice(0, wordsCut) as w (w)}
							<li>
								<button
									type="button"
									aria-label="Удалить слово «{w}»"
									class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-fill pr-2.5 pl-3 text-[13px] text-foreground transition-colors outline-none hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring/60 sm:min-h-8"
									onclick={() => removeWord(w)}
								>
									{w}
									<X size={12} strokeWidth={2.25} class="text-muted-foreground" />
								</button>
							</li>
						{/each}
						{#if wordsCut < draft.keywords.length}
							<li>
								<button
									type="button"
									class="inline-flex min-h-11 items-center px-2 text-[13px] text-link hover:opacity-80 sm:min-h-8"
									onclick={() => (allWords = true)}
								>
									и ещё {draft.keywords.length - wordsCut}
								</button>
							</li>
						{/if}
					</ul>
				{/if}

				<div class="flex gap-2">
					<input
						bind:value={word}
						maxlength={300}
						placeholder="Новое слово"
						aria-label="Новое ключевое слово"
						aria-invalid={wordError ? 'true' : undefined}
						autocomplete="off"
						class={field}
						oninput={() => (wordError = '')}
						onkeydown={(e) => {
							if (e.key !== 'Enter') return;
							e.preventDefault();
							addWords();
						}}
					/>
					<button
						type="button"
						class="h-11 shrink-0 rounded-[8px] bg-fill px-3.5 text-[14px] font-semibold text-link transition-colors outline-none hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50 sm:h-9"
						disabled={!word.trim()}
						onclick={addWords}
					>
						Добавить
					</button>
				</div>
				{#if wordError || error}
					<p class="-mt-1 text-[13px] text-warn" role="alert">{wordError || error}</p>
				{/if}
			</div>

			<div class="flex flex-col gap-1">
				<button type="submit" disabled={!canSave} class={dialogButton}>Сохранить</button>

				{#if current}
					<div class="-mb-2 flex items-center justify-center">
						<button type="button" class={quiet} onclick={toggleArchive}>
							{current.archived ? 'Вернуть из архива' : 'Убрать в архив'}
						</button>
						<span class="text-muted-foreground/50" aria-hidden="true">·</span>
						<button type="button" class={quiet} onclick={deleteCurrent}>Удалить</button>
					</div>
				{/if}
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
