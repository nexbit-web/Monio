<script lang="ts">
	/**
	 * Documentation in English. Section titles are in docs.ts, blocks in ui/.
	 * The website is in Russian and the bot in Ukrainian, so on-screen names
	 * are quoted as they appear, with a translation where it helps.
	 */
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import Gauge from '@lucide/svelte/icons/gauge';
	import Languages from '@lucide/svelte/icons/languages';
	import Lock from '@lucide/svelte/icons/lock';
	import MessageSquareText from '@lucide/svelte/icons/message-square-text';
	import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
	import PencilLine from '@lucide/svelte/icons/pencil-line';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import ShoppingBasket from '@lucide/svelte/icons/shopping-basket';
	import Users from '@lucide/svelte/icons/users';
	import Wallet from '@lucide/svelte/icons/wallet';
	import NavIcon from '$lib/components/nav-icon.svelte';
	import { Kbd, KbdGroup } from '$lib/components/ui/kbd/index.js';
	import Section from './section.svelte';
	import Callout from './ui/callout.svelte';
	import Chat from './ui/chat.svelte';
	import Commands from './ui/commands.svelte';
	import Copy from './ui/copy.svelte';
	import Examples from './ui/examples.svelte';
	import Faq from './ui/faq.svelte';
	import Features from './ui/features.svelte';
	import Figure from './ui/figure.svelte';
	import Formula from './ui/formula.svelte';
	import SiteArt from './ui/site-art.svelte';
	import Step from './ui/step.svelte';
	import Steps from './ui/steps.svelte';
	import { CARD_CHAT, FAMILY_CHAT, KEYBOARD, LEARN_CHAT, WRITE_CHAT } from './examples';
</script>

<Section lang="en" id="start" lead="Three steps, and you can record spending from your phone.">
	<Steps>
		<Step title="Check your accounts">
			<p>
				Open <a href="/accounts">Счета</a> (Accounts) — «Карта» (card) and «Наличные» (cash) are already
				there. Set each one's opening balance: how much money is on it right now.
			</p>
		</Step>
		<Step title="Connect the Telegram bot">
			<p>
				<a href="/settings#telegram">Настройки → Telegram</a> (Settings → Telegram) →
				<span class="key">Подключить Telegram</span>. The bot opens — press Start. The link works
				once and lasts 15 minutes.
			</p>
		</Step>
		<Step title="Record your first expense">
			<p>
				Send the bot <Copy text="250 продукты" /> ("250 groceries") — the record shows up in
				<a href="/transactions">Операции</a> (Transactions) right away.
			</p>
		</Step>
	</Steps>
</Section>

<Section
	lang="en"
	id="features"
	lead="The Telegram bot and the website share the same data. The bot runs on a server, so your computer can stay off."
>
	<Features
		items={[
			{
				icon: MessageSquareText,
				title: 'One message',
				text: '"250 продукты" and the expense is recorded. The bot works out the amount, category and account.'
			},
			{
				icon: ShoppingBasket,
				title: 'Knows products',
				text: 'About 1,100 Russian and Ukrainian words: apples, bread, socks, washing powder.'
			},
			{
				icon: PencilLine,
				title: 'Learns from corrections',
				text: 'Fix a category once and the bot remembers the word next time.'
			},
			{
				icon: Users,
				title: 'Family spending',
				text: '"a jacket for my sister" or "medicine for mum" goes to Family, not Clothes or Health.'
			},
			{
				icon: ChartColumn,
				title: 'Where the money goes',
				text: 'The month by category, spending pace, and analytics for six months or a year.'
			},
			{
				icon: Gauge,
				title: 'Goal — save every month',
				text: 'Your own amount and currency: $100, 5,000 ₴, 100 CHF. Saved some money? Send the bot «нз 1000». At the end of the month the Coach tells you whether you hit the goal, and if not — why.'
			},
			{
				icon: Wallet,
				title: 'All your accounts',
				text: 'Card, cash, savings. Balances are calculated for you.'
			},
			{
				icon: Languages,
				title: 'Two languages',
				text: 'The bot replies in Ukrainian and understands both Ukrainian and Russian.'
			}
		]}
	/>
</Section>

<Section
	lang="en"
	id="bot-write"
	lead="An amount and what it was for — in any order, in one message."
>
	<p>
		The bot finds the amount, guesses the category, records it to your main account and replies with
		a card: what was recorded and how much you have spent in that category this month. The examples
		use Russian and Ukrainian words, because that is what the bot understands.
	</p>
	<Figure
		caption="A message and the bot's reply. At the bottom is the keyboard with the main buttons."
	>
		<Chat
			messages={WRITE_CHAT}
			keyboard={KEYBOARD}
			label="The message «250 продукти атб» and the bot's reply: a 250 ₴ expense in groceries"
		/>
	</Figure>

	<h3>Examples</h3>
	<p class="muted">Click an example to copy it, then send it to the bot.</p>
	<Examples
		groups={[
			{
				title: 'Amounts',
				rows: [
					{ say: 'кофе 65,50', get: '65.50 ₴ — kopecks after a comma or a dot' },
					{ say: '1 250 атб', get: '1,250 ₴ — a space between thousands is fine' },
					{ say: '2к фриланс', get: '2,000 ₴ — "к" means thousand' },
					{ say: '120+80 обед', get: '200 ₴ — the bot adds them up' }
				]
			},
			{
				title: 'Income or expense',
				rows: [
					{ say: '+30000 зарплата', get: 'a plus before the amount — income (salary)' },
					{ say: '-450 куртка', get: 'a minus — definitely an expense' },
					{ say: 'продал куртку 2000', get: 'no sign: the bot decides — income «Продажа» (sale)' }
				]
			},
			{
				title: 'Date',
				rows: [
					{ say: 'вчера такси 180', get: 'recorded for yesterday ("вчера", "вчора")' },
					{ say: 'позавчера кино 300', get: 'for the day before yesterday' }
				]
			},
			{
				title: 'Account',
				rows: [
					{ say: '250 обед нал', get: 'from cash: "нал", "наличными", "готівкою"' },
					{ say: '250 кофе карта', get: 'from the card: "карта", "картка", "безнал"' },
					{ say: '500 бензин моно', get: 'from an account by its name, if you have one' }
				]
			},
			{
				title: 'Amount only',
				rows: [{ say: '250', get: 'the bot asks you to pick a category with a button' }]
			}
		]}
	/>
	<Callout>
		<p>
			You can also use your voice, in your own words: «був в АТБ, купив хліб і молоко, сто двадцять»
			(was at ATB, bought bread and milk, 120) or «вчора таксі сто вісімдесят» (taxi 180 yesterday).
			The bot recognizes the speech, finds the amount and category itself, and keeps just the
			essentials in the description — «хліб і молоко в АТБ». «Отримав п'ять тисяч за проект» (got
			5000 for a project) is recorded as income. Above the card it shows what it heard: if it got
			the amount wrong, fix it with the «Змінити» (edit) button. Speech is recognized on our own
			server (Telegram's tinyasr model), and the recording isn't sent anywhere else. Voice messages
			up to one minute.
		</p>
	</Callout>
	<Callout>
		<p>
			Want to pick the category first? Press <span class="key">− Витрата</span> (expense) or
			<span class="key">+ Дохід</span> (income), choose it, then send the amount. The bot waits 15 minutes.
		</p>
	</Callout>
	<p class="muted">
		The category name is left out of the comment: «продукты атб» → comment "атб". There's no need to
		write "грн" (UAH).
	</p>
</Section>

<Section
	lang="en"
	id="bot-card"
	lead="Every record comes with buttons. Made a mistake? Fix it in one tap."
>
	<Figure caption="A record card and its buttons">
		<Chat messages={CARD_CHAT} numbered label="A record card with four buttons" />
	</Figure>
	<ol class="legend">
		<li>
			<b>Категорія</b> (category) — pick another category. It also has «Це дохід» ("this is income") in
			case the bot mixed up income and expense.
		</li>
		<li><b>Рахунок</b> (account) — move the record to another account.</li>
		<li><b>Змінити</b> (edit) — change the amount, comment or date.</li>
		<li><b>Видалити</b> (delete) — delete the record.</li>
	</ol>

	<h3>What you can edit</h3>
	<div class="doc-table">
		<table>
			<thead><tr><th>Button</th><th>What it does</th></tr></thead>
			<tbody>
				<tr>
					<td><span class="key">💰 Сума</span></td>
					<td>Send the new amount as a number, for example <code>320</code>.</td>
				</tr>
				<tr>
					<td><span class="key">📝 Опис</span></td>
					<td>Send a new comment — or press «Прибрати опис» to clear it.</td>
				</tr>
				<tr>
					<td><span class="key">⏪ −1 день</span> <span class="key">+1 день ⏩</span></td>
					<td>Move the date by a day. Forward no later than today.</td>
				</tr>
			</tbody>
		</table>
	</div>
	<Callout>
		<p>
			The bot waits 15 minutes for a new amount or comment. Press any other button and the edit is
			cancelled. You can also delete the last record with <Copy text="/undo" /> — the bot asks first.
		</p>
	</Callout>
</Section>

<Section
	lang="en"
	id="bot-keys"
	lead="At the bottom of the chat there is a keyboard with the main buttons."
>
	<p>
		Collapse the keyboard with the arrow in the input field and open it again with the four-dots
		icon. If it's gone completely, send the bot <Copy text="меню" /> (menu).
	</p>
	<p>
		The main screen has only «− Витрата» (expense) and «+ Дохід» (income), with a wide «≡
		Налаштування» (settings) below them. Everything else is there: reports, «Внести», «Відкласти»,
		accounts, history, categories.
	</p>
	<p>
		All commands are in the table: copy a command and send it to the bot, or press the same button
		in the chat.
	</p>
	<Commands
		items={[
			{
				cmd: '/expense',
				key: '− Витрата',
				text: 'Record an expense: pick a category, then send the amount'
			},
			{ cmd: '/income', key: '+ Дохід', text: 'The same for income' },
			{
				cmd: '/settings',
				key: '≡ Налаштування',
				text: 'All the other buttons; «‹ Назад» goes back'
			},
			{
				cmd: '/deposit',
				key: '💰 Внести',
				text: 'Money you simply have: «внести 5000» raises the account balance, but it is not income and stays out of reports'
			},
			{
				cmd: '/today',
				key: '📊 Сьогодні',
				text: "The day's transactions; «‹» goes to earlier days"
			},
			{
				cmd: '/week',
				key: '📈 Тиждень',
				text: 'Weekly report; the bot sends it itself every Sunday evening'
			},
			{
				cmd: '/month',
				key: '📅 Місяць',
				text: "The month's summary: income, expenses, where the money went and a comparison with last month"
			},
			{
				cmd: '/save',
				key: '🐷 Відкласти',
				text: 'How much of the goal you saved this month; to save — «нз 1000» or «відклав 1000»'
			},
			{
				cmd: '/country',
				key: '🌍 Країна',
				text: 'The country you are in: records and reports are only its own, in its currency; switch — «країна Польща»'
			},
			{
				cmd: '/advice',
				key: '💡 Поради',
				text: 'Coach: how the month is going, whether income covers the goal and how much you can spend'
			},
			{
				cmd: '/balance',
				key: '💳 Рахунки',
				text: 'Account balances; press an account to make it the main one'
			},
			{ cmd: '/last', key: '🧾 Історія', text: 'Recent transactions, 10 at a time, with paging' },
			{ cmd: '/undo', key: '↩️ Скасувати', text: 'Delete the last record — the bot asks first' },
			{
				cmd: '/categories',
				key: '🏷 Категорії',
				text: 'Categories and the words the bot recognises them by'
			},
			{ cmd: '/commands', key: '📋 Команди', text: 'List of all commands' },
			{ cmd: '/menu', key: '‹ Назад', text: 'Bring back the main buttons' },
			{ cmd: '/help', key: '❓ Допомога', text: 'A short help message in the chat' }
		]}
	/>
	<p class="muted">
		Commands also work as plain words in Ukrainian or Russian: "сьогодні" / "сегодня" (today),
		"місяць" (month), "баланс", "історія" (history), "скасувати" (undo). A message with digits is
		always a record: «сьогодні 250 кава» records a coffee.
	</p>
</Section>

<Section
	lang="en"
	id="categorize"
	lead="The bot looks at the words in your message and picks the category they fit best."
>
	<p>The rules, from strongest to weakest:</p>
	<Steps>
		<Step title="A category picked with a button">
			<p>
				If you pressed «− Витрата» and chose a category before the amount, the record goes there.
			</p>
		</Step>
		<Step title="Who it was for">
			<p>
				Anything bought for a relative goes to Семья (family). This beats any product: <Copy
					text="сестре куртка 2000"
				/> (a jacket for my sister) is family, not clothes.
			</p>
		</Step>
		<Step title="Your keywords">
			<p>
				Words listed in <a href="/categories">Категории</a> (Categories) and the ones the bot
				learned:
				<Copy text="такси 180" /> (taxi) — transport.
			</p>
		</Step>
		<Step title="The product dictionary">
			<p>
				About 1,100 Russian and Ukrainian words: <Copy text="носки 150" /> (socks) — clothes,
				<Copy text="хліб 25" /> (bread) — groceries.
			</p>
		</Step>
		<Step title="The start of a word">
			<p>The keyword «продукт» catches «продукты» and «продуктов» too.</p>
		</Step>
	</Steps>
	<Callout>
		<p>
			Shops are weaker than products: <Copy text="атб порошок 200" /> (washing powder at ATB) is household,
			while just <Copy text="250 атб" /> is groceries.
		</p>
	</Callout>

	<h3>Family spending</h3>
	<p>
		If you say which relative it was for, the expense goes to family — even when the message names a
		product. The bot understands маме / мамі (to mum), папе / татові (to dad), брату (brother),
		сестре / сестрі (sister), бабушке / бабусі (grandma), дедушке (grandpa), сыну (son), дочке
		(daughter), жене (wife), мужу (husband), детям (children), родителям (parents) and «для мамы»
		(for mum).
	</p>
	<Examples
		groups={[
			{
				rows: [
					{ say: 'сестре куртка 2000', get: 'family, not clothes' },
					{ say: 'маме лекарства 450', get: 'family, not health' },
					{ say: 'папе дал денег 500', get: 'family' },
					{ say: 'для мамы торт 600', get: 'family' }
				]
			}
		]}
	/>
	<Figure caption="A jacket for my sister and medicine for mum — both go to family">
		<Chat messages={FAMILY_CHAT} label="Spending on a sister and on mum, both recorded as family" />
	</Figure>
	<Callout kind="warn">
		<p>
			«від мами 500» (from mum) or «мама дала» (mum gave) is money given to you, not spent on mum.
			Record it as income: <Copy text="+500 від мами" />
		</p>
	</Callout>

	<h3>How the bot learns</h3>
	<Steps>
		<Step title="You write a word the bot doesn't know">
			<p>For example, <Copy text="чебурек 90" /> (a pastry).</p>
		</Step>
		<Step title="You pick a category">
			<p>The bot shows category buttons — press «Кафе и рестораны» (cafés and restaurants).</p>
		</Step>
		<Step title="The bot remembers the word">
			<p>Next time "чебурек" goes straight to cafés.</p>
		</Step>
	</Steps>
	<Figure caption="The bot doesn't know the word and asks you to pick a category">
		<Chat messages={LEARN_CHAT} label="The bot asks for a category for the word «чебурек»" />
	</Figure>
	<p>
		Fixing a category with «Категорія» teaches it too. Learned words are listed in
		<a href="/categories">Категории</a>: open a category and type your own into «Новое слово» (new
		word) — a stem without the ending. Your own word always beats the dictionary.
	</p>
	<p>
		Every category has its own icon: icons already in use aren't offered. A category you don't need
		can be archived or deleted — its transactions stay, just «Без категории» (uncategorized), and
		its icon is freed. Any change can be undone right away with «Отменить» (undo) at the bottom of
		the screen.
	</p>
	<p class="muted">
		"For whom" words («маме») and choosing «Другое» (other) are not remembered — that's a fix for
		one record, not a rule.
	</p>
</Section>

<Section
	lang="en"
	id="apple-pay"
	lead="Pay with your phone and the expense records itself: amount, shop and category. With no internet the payment waits on the iPhone and goes later."
>
	<Steps>
		<Step title="Issue a key">
			<p>
				<a href="/settings#applepay">Settings → Apple Pay</a> →
				<span class="key">Подключить</span> (Connect). Copy the key and the address — the key is shown
				only once.
			</p>
		</Step>
		<Step title="Create a queue folder">
			<p>
				In Files, open iCloud Drive → Shortcuts and create a folder named <code>FinTrack</code>.
				Payments wait there until they are sent.
			</p>
		</Step>
		<Step title="Build the “FinTrack: send” shortcut">
			<p>It sends the queued files and deletes the ones that arrived.</p>
		</Step>
		<Step title="Add two automations">
			<p>
				“Transaction” saves every payment and calls “send” right away. “Time of Day” sends once a
				day whatever couldn't go without internet.
			</p>
		</Step>
	</Steps>

	<h3>The “FinTrack: send” shortcut</h3>
	<p>
		Shortcuts → <span class="key">+</span>, name it <code>FinTrack: send</code> and add these actions:
	</p>
	<ol>
		<li><b>Get Contents of Folder</b> — iCloud Drive → Shortcuts → FinTrack.</li>
		<li><b>Repeat with Each</b> item in “Contents of Folder”.</li>
		<li>
			Inside the loop — <b>Get Contents of URL</b>: the address from settings (<code
				>…/api/transactions</code
			>), method <b>POST</b>, headers <code>Authorization</code> =
			<code>Bearer</code>, a space and the key, and <code>Content-Type</code> =
			<code>application/json</code>, request body — <b>File</b> → “Repeat Item”.
		</li>
		<li><b>Get Dictionary Value</b> for the key <code>ok</code> in “Contents of URL”.</li>
		<li>
			<b>If</b> “Dictionary Value” <b>has any value</b> → <b>Delete Files</b> “Repeat Item” with
			“Confirm Before Deleting” off. <b>Otherwise</b> → <b>Show Notification</b> with “Contents of URL”
			— it says what went wrong.
		</li>
	</ol>

	<h3>The “Transaction” automation — save the payment</h3>
	<p>
		Shortcuts → Automation → <span class="key">+</span> → <b>Transaction</b>: pick your cards and
		turn on <b>Run Immediately</b>. Actions:
	</p>
	<ol>
		<li>
			<b>Current Date</b> → <b>Format Date</b> with the custom format
			<code>yyyyMMddHHmmssSSS</code>, and once more as <b>ISO 8601</b> with time.
		</li>
		<li><b>Random Number</b> between 1000 and 9999.</li>
		<li>
			<b>Dictionary</b> with text fields: <code>id</code> — the first date, a hyphen and the random
			number; <code>amount</code> — Amount from Shortcut Input; <code>merchant</code> — Merchant;
			<code>card</code> — Card or Pass; <code>date</code> — the ISO 8601 date.
		</li>
		<li><b>Set Name</b> of the dictionary: the same id followed by <code>.json</code>.</li>
		<li>
			<b>Save File</b>: “Ask Where to Save” off, subpath <code>FinTrack</code>.
		</li>
		<li><b>Run Shortcut</b> “FinTrack: send”.</li>
	</ol>
	<p>
		Second automation: <b>Time of Day</b>, say 21:00 daily, <b>Run Immediately</b> →
		<b>Run Shortcut</b> “FinTrack: send”.
	</p>

	<Callout>
		Every payment arrives in the bot as a “📲 Оплата Apple Pay” card — change the category or delete
		the record right there. Pick a category for an unknown shop and the bot remembers it. If you
		paid in another currency (on a trip), the record goes to that currency's country.
	</Callout>
	<Callout kind="warn">
		The automation fires only when you pay with your phone or watch in a shop — it doesn't see
		online or in-app purchases. Sometimes it's late or fires on a declined payment: delete such a
		record with the button on its card.
	</Callout>
</Section>

<Section
	lang="en"
	id="site"
	lead="Everything you record in the bot is on the website: by month, category and account."
>
	<Figure>
		<SiteArt
			label="The FinTrack window: sidebar, the month's figures, spending by category and pace"
		/>
	</Figure>
	<p>
		The sections are in the sidebar on the left (on a phone, in the bar at the bottom). At the top
		of the sidebar are the country you keep records in (click it to switch) and «Новая операция»
		(new transaction), which works from any section. The icon next to the logo, or <KbdGroup
			><Kbd>Ctrl</Kbd><span>+</span><Kbd>B</Kbd></KbdGroup
		>, collapses the sidebar into a narrow column of icons. Click a category, a table cell or an
		account to see its transactions. The website interface is in Russian.
	</p>
	<div class="doc-table">
		<table>
			<thead><tr><th>Section</th><th>What's there</th></tr></thead>
			<tbody>
				<tr>
					<td><span class="navcell"><NavIcon name="overview" size={16} /> Обзор</span></td>
					<td
						>Overview: income, expenses, balance, where the money goes and spending pace for the
						month.</td
					>
				</tr>
				<tr>
					<td><span class="navcell"><NavIcon name="advisor" size={16} /> Наставник</span></td>
					<td>Coach: the monthly goal — how much is saved, how much you can spend, past months.</td>
				</tr>
				<tr>
					<td><span class="navcell"><NavIcon name="transactions" size={16} /> Операции</span></td>
					<td
						>Every record by day: filter by account, category and source, export to CSV. Deleted by
						mistake — «Отменить» at the bottom brings it back.</td
					>
				</tr>
				<tr>
					<td><span class="navcell"><NavIcon name="stats" size={16} /> Аналитика</span></td>
					<td>3, 6 or 12 months: average income and spending, savings rate, spending by month.</td>
				</tr>
				<tr>
					<td><span class="navcell"><NavIcon name="categories" size={16} /> Категории</span></td>
					<td>Names, icons and keywords for the bot. Archive what you don't need.</td>
				</tr>
				<tr>
					<td><span class="navcell"><NavIcon name="accounts" size={16} /> Счета</span></td>
					<td>Cards, cash, savings, their balances and the main account.</td>
				</tr>
				<tr>
					<td><span class="navcell"><NavIcon name="settings" size={16} /> Настройки</span></td>
					<td
						>Theme, time zone, password, devices, the Telegram bot and exporting all transactions.</td
					>
				</tr>
			</tbody>
		</table>
	</div>
</Section>

<Section
	lang="en"
	id="advisor"
	lead="One goal — save your own amount every month, in any currency. The Coach tracks whether it's working and tells you how much you can spend."
>
	<Steps>
		<Step title="Saved money — tell the bot">
			<p>
				<Copy text="нз 1000" /> or <Copy text="відклав 1000" /> — the bot moves the money from your main
				account to the «Накопления» (savings) account, creating it if needed. On the website — the «Отложить»
				(put aside) button in <a href="/advisor">Наставник</a> (Coach).
			</p>
		</Step>
		<Step title="See how much is left">
			<p>
				The «🐷 Відкласти» button in the bot or the <a href="/advisor">Наставник</a> (Coach) section:
				how much of the goal you've saved and how much you can spend per day to still save the rest.
			</p>
		</Step>
	</Steps>
	<Callout>
		Only <b>what you set aside yourself</b> counts toward the goal — not what's simply left on the
		card. The goal starts at $100; change the amount and currency in
		<a href="/advisor">Наставник</a> (Coach): «Изменить цель». A goal in another currency is converted
		to your ledger currency at the current rate (dollar to hryvnia — NBU): you save in hryvnias, the goal
		is, say, 100 francs. A new goal applies from this month on until you change it; past months keep the
		goal they had.
	</Callout>
	<p>
		The Coach also tells you whether your income covers the goal in a usual month and how much you
		can spend then. On the 1st the bot sends the result: whether you hit the goal and by how much,
		and if not — why: the money was there but not set aside, income was lower than usual, or
		spending was higher. Every Sunday — a weekly report (<Copy text="/week" />). Turn it off with
		the button under the report or in <a href="/settings#reports">Настройки → Telegram</a>.
	</p>
</Section>

<Section
	lang="en"
	id="countries"
	lead="Records are kept per country: pick a country and the website and the bot show only its records, in its currency."
>
	<Steps>
		<Step title="Arrived in another country">
			<p>
				Send the bot <Copy text="країна Польща" /> (or tap «🌍 Країна» in «≡ Налаштування»), or pick the
				country in <a href="/settings#country">Настройки</a>. The time zone switches to the local
				one by itself.
			</p>
		</Step>
		<Step title="Record as usual">
			<p>
				<Copy text="250 продукты" /> means 250 złoty in Poland. Totals, accounts, the Coach and the goal
				are Polish only too, in złoty.
			</p>
		</Step>
		<Step title="Back home — switch back">
			<p><Copy text="країна Україна" /> — and everything is in hryvnias again.</p>
		</Step>
	</Steps>
	<Callout>
		Other countries' records don't disappear and aren't converted. To compare where you earned and
		spent more, see <a href="/reports#countries">Аналитика</a> → «По странам».
	</Callout>
</Section>

<Section lang="en" id="accounts" lead="FinTrack works out how much money is on each account.">
	<Figure caption="How an account balance is calculated">
		<Formula terms={['Opening balance', 'Income', 'Expenses', 'Transfers', 'Balance']} />
	</Figure>
	<div class="doc-table">
		<table>
			<thead><tr><th>Transaction</th><th>What it is</th></tr></thead>
			<tbody>
				<tr><td>Expense</td><td>Money went out: groceries, a taxi, a subscription.</td></tr>
				<tr><td>Income</td><td>Money came in: salary, freelance work, cashback.</td></tr>
				<tr>
					<td>Transfer</td>
					<td>
						Money moved between your own accounts — say, cash withdrawn from a card. It's neither
						income nor an expense: only the balances change.
					</td>
				</tr>
			</tbody>
		</table>
	</div>
	<ul>
		<li>
			<b>Opening balance</b> — what the account held when you started tracking. It can be negative, for
			a credit card for example.
		</li>
		<li>
			<b>Main account</b> — where the bot records. Change it in <a href="/accounts">Счета</a> or in
			the bot:
			<Copy text="/balance" /> → press the account. For a single record, name it in the message:
			<Copy text="250 кофе нал" />
		</li>
		<li>
			<b>Transfers</b> are made on the website: «Счета» (Accounts) → «Перевести» (transfer) — amount,
			from and to. Before you confirm you see what each balance will become; afterwards there's «Отменить»
			(undo). «Отложить сумму» (put aside) on an empty savings account opens a transfer straight into
			it. The bot can't record transfers.
		</li>
		<li>
			<b>Archive</b> hides an account but keeps its transactions: the «···» menu → «Убрать в архив». Make
			another account the main one first («Сделать основным»). Only an account with no transactions can
			be deleted for good.
		</li>
	</ul>
</Section>

<Section lang="en" id="safety" lead="Only you can see your data.">
	<Features
		items={[
			{
				icon: Lock,
				title: 'Your own account',
				text: 'Each person sees only their own transactions, accounts and categories. Someone else gets a separate account, created by the FinTrack owner.'
			},
			{
				icon: ShieldCheck,
				title: 'Guessing protection',
				text: 'Passwords are at least 10 characters. After 5 wrong attempts, sign-in for that email is blocked for 15 minutes.'
			},
			{
				icon: MonitorSmartphone,
				title: 'Devices',
				text: 'Changing the password signs out every other device. In Settings you can sign out everywhere except here.'
			},
			{
				icon: BellRing,
				title: 'Only your Telegram',
				text: 'The bot answers only connected Telegram accounts. Every new connection triggers a warning.'
			}
		]}
	/>
	<Callout kind="warn">
		<p>
			Don't share your email and password: that person would see and could change all of your data.
		</p>
	</Callout>
</Section>

<Section lang="en" id="faq">
	<div class="faqs">
		<Faq q="The buttons at the bottom of the chat are gone">
			<p>
				Send the bot <Copy text="меню" /> and they come back. They may just be collapsed: tap the four-dots
				icon in the input field.
			</p>
		</Faq>
		<Faq q="The bot picked the wrong category">
			<p>
				Under the record, press <span class="key">🏷 Категорія</span> and choose the right one. The bot
				remembers the word and gets it right next time.
			</p>
		</Faq>
		<Faq q="Wrong account, amount or date">
			<p>
				Account — <span class="key">💳 Рахунок</span>; amount, comment and date —
				<span class="key">✏️ Змінити</span>. Or open the transaction on the website and change any
				field.
			</p>
		</Faq>
		<Faq q="Income recorded as an expense">
			<p>
				<span class="key">🏷 Категорія</span> → <span class="key">↔️ Це дохід</span>. Next time put
				"+" before the amount.
			</p>
		</Faq>
		<Faq q="How do I delete a record?">
			<p>
				<span class="key">✕ Видалити</span> under the record, or <Copy text="/undo" /> for the last one.
				On the website, open the transaction and press «Удалить» (delete).
			</p>
		</Faq>
		<Faq q="How do I record a transfer between accounts?">
			<p>Only on the website: new transaction → «Перевод» → from and to accounts.</p>
		</Faq>
		<Faq q="Why does «від мами 500» have no category?">
			<p>
				That's money you were given, not spending on mum. Record it with a plus: <Copy
					text="+500 від мами"
				/>
			</p>
		</Faq>
		<Faq q="Can I connect a second phone?">
			<p>
				Yes: <a href="/settings#telegram">Настройки → Telegram</a> →
				<span class="key">Подключить ещё один</span>.
			</p>
		</Faq>
		<Faq q="How do I export transactions to Excel?">
			<p>
				All transactions — <a href="/settings#data">Настройки → Общие</a> (Settings → General) →
				«Скачать CSV». Only the filtered ones — «Скачать CSV» in
				<a href="/transactions">Операции</a>. The file opens in Excel and Google Sheets.
			</p>
		</Faq>
		<Faq q="An expense landed on the wrong day">
			<p>
				Check your time zone: <a href="/settings#region">Настройки → Общие</a> (Settings → General). FinTrack
				uses it to decide where a day and a month end.
			</p>
		</Faq>
		<Faq q="How do I turn on dark mode?">
			<p>
				<a href="/settings#appearance">Настройки → Общие</a> → «Тема» (theme): light, dark or follow the
				system.
			</p>
		</Faq>
		<Faq q="The bot doesn't answer">
			<p>
				Check in <a href="/settings#telegram">Настройки</a> that your Telegram is connected. If the bot
				says "прив'яжи акаунт" (link your account), connect it again. The bot runs on a server; your computer
				isn't needed.
			</p>
		</Faq>
	</div>
</Section>
