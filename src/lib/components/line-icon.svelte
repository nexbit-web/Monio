<script lang="ts" module>
	/**
	 * Знак категории или счёта линией, одним цветом — во всех списках CRM.
	 * Ключ — как в базе («groceries», см. icon-keys.ts). Цвет — currentColor.
	 * Иконки по одной: импорт всего @lucide/svelte в dev грузит тысячи модулей.
	 */
	import Baby from '@lucide/svelte/icons/baby';
	import BadgePercent from '@lucide/svelte/icons/badge-percent';
	import Banknote from '@lucide/svelte/icons/banknote';
	import Beer from '@lucide/svelte/icons/beer';
	import Briefcase from '@lucide/svelte/icons/briefcase';
	import BusFront from '@lucide/svelte/icons/bus-front';
	import Car from '@lucide/svelte/icons/car';
	import CarTaxiFront from '@lucide/svelte/icons/car-taxi-front';
	import Cigarette from '@lucide/svelte/icons/cigarette';
	import Coffee from '@lucide/svelte/icons/coffee';
	import Coins from '@lucide/svelte/icons/coins';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import DollarSign from '@lucide/svelte/icons/dollar-sign';
	import Dumbbell from '@lucide/svelte/icons/dumbbell';
	import Euro from '@lucide/svelte/icons/euro';
	import Fuel from '@lucide/svelte/icons/fuel';
	import Gamepad2 from '@lucide/svelte/icons/gamepad-2';
	import Gift from '@lucide/svelte/icons/gift';
	import GraduationCap from '@lucide/svelte/icons/graduation-cap';
	import Hammer from '@lucide/svelte/icons/hammer';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import HandHeart from '@lucide/svelte/icons/hand-heart';
	import Headphones from '@lucide/svelte/icons/headphones';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import House from '@lucide/svelte/icons/house';
	import Landmark from '@lucide/svelte/icons/landmark';
	import Laptop from '@lucide/svelte/icons/laptop';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Package from '@lucide/svelte/icons/package';
	import PartyPopper from '@lucide/svelte/icons/party-popper';
	import PawPrint from '@lucide/svelte/icons/paw-print';
	import PiggyBank from '@lucide/svelte/icons/piggy-bank';
	import Plane from '@lucide/svelte/icons/plane';
	import Popcorn from '@lucide/svelte/icons/popcorn';
	import Repeat from '@lucide/svelte/icons/repeat';
	import Shirt from '@lucide/svelte/icons/shirt';
	import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import SprayCan from '@lucide/svelte/icons/spray-can';
	import Tag from '@lucide/svelte/icons/tag';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import Users from '@lucide/svelte/icons/users';
	import Utensils from '@lucide/svelte/icons/utensils';
	import Wallet from '@lucide/svelte/icons/wallet';
	import Wifi from '@lucide/svelte/icons/wifi';
	import { iconKey, type IconKey } from '$lib/icon-keys';

	const LINES: Record<IconKey, typeof ShoppingCart> = {
		groceries: ShoppingCart,
		cafe: Utensils,
		coffee: Coffee,
		drinks: Beer,
		transport: BusFront,
		taxi: CarTaxiFront,
		car: Car,
		fuel: Fuel,
		travel: Plane,
		home: House,
		utilities: Lightbulb,
		mobile: Smartphone,
		internet: Wifi,
		subscriptions: Repeat,
		health: HeartPulse,
		sport: Dumbbell,
		beauty: Sparkles,
		clothes: Shirt,
		fun: Popcorn,
		games: Gamepad2,
		gifts: Gift,
		family: Users,
		charity: HandHeart,
		education: GraduationCap,
		kids: Baby,
		pets: PawPrint,
		tech: Headphones,
		household: SprayCan,
		smoking: Cigarette,
		bank: Landmark,
		salary: Briefcase,
		freelance: Laptop,
		sidejob: Hammer,
		party: PartyPopper,
		cashback: BadgePercent,
		growth: TrendingUp,
		refund: Undo2,
		sale: Tag,
		other: Package,
		card: CreditCard,
		cash: Banknote,
		savings: PiggyBank,
		moneybag: HandCoins,
		coins: Coins,
		wallet: Wallet,
		euro: Euro,
		dollar: DollarSign
	};
</script>

<script lang="ts">
	let {
		icon,
		size = 20,
		strokeWidth = 1.6,
		class: className = ''
	}: {
		icon: string | null | undefined;
		size?: number;
		strokeWidth?: number;
		class?: string;
	} = $props();

	const Glyph = $derived(LINES[iconKey(icon)]);
</script>

<Glyph {size} {strokeWidth} class="shrink-0 {className}" aria-hidden="true" />
