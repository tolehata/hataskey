/*
 * SPDX-FileCopyrightText: hataskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HatagoesHomeData } from '@/utility/hatagoes-home.js';

export type WelcomeAppId = 'hatagoes' | 'hatask' | 'hatady' | 'hatafeed';
type PreviewView = 'home' | Exclude<WelcomeAppId, 'hatagoes'>;
type PaneId = 'calendar' | 'todo' | 'mood' | 'meal' | 'flower';
type RitualId = 'mood' | 'meal' | 'todo' | 'water' | 'reading';
type PreviewPalette = {
	bg: string; surface: string; fg: string; fg2: string; rule: string;
	accent: string; accentInk: string; onAccent: string; accent2: string;
	shadow: string; cardR: string; caseR: string; fontHead: string;
};
type PreviewState = {
	view: PreviewView | null; theme: number; homeTheme: number; settings: boolean;
	done: Record<number, boolean>; mood: number; meals: Record<number, boolean>;
	watered: boolean; readOnce: boolean; open: RitualId | null;
	taskTab: number; focus: PaneId | null; hyTab: number; feedTab: number;
	rec: number; added: number; agreed: Record<number, boolean>; w: number; previewHeight: number; contentWidth: number; contentHeight: number;
};
type PreviewProps = {
	app: WelcomeAppId; lang: 'ja' | 'en'; dark: boolean; active: boolean; motion: boolean;
};

// The supplied interactive sample is isolated from account data and never writes to an API.
export function useWelcomeAppPreview(props: Readonly<PreviewProps>, onBack: () => void) {
	const state = reactive<PreviewState>({
		view: null, theme: 0, homeTheme: 0, settings: false, done: { 2: true }, mood: 0,
		meals: { 0: true }, watered: false, readOnce: false, open: null,
		taskTab: 0, focus: null, hyTab: 0, feedTab: 0, rec: 0, added: 0, agreed: {}, w: 0, previewHeight: 0, contentWidth: 0, contentHeight: 0,
	});
	const root = ref<HTMLElement>();
	const heading = ref<HTMLElement>();
	const mockWrap = ref<HTMLElement>();
	const previewFrame = ref<HTMLElement>();
	const scroller = ref<HTMLElement>();
	const animations = new Set<Animation>();
	const headingAnimations = new Set<Animation>();
	let observer: ResizeObserver | undefined;
	let frame: number | undefined;
	let disposed = false;

	function update(patch: Partial<PreviewState> | ((current: PreviewState) => Partial<PreviewState>)) {
		Object.assign(state, typeof patch === 'function' ? patch(state) : patch);
	}

	function stopAnimations() {
		for (const animation of animations) animation.cancel();
		animations.clear();
		stopHeadingAnimations();
	}

	function stopHeadingAnimations() {
		for (const animation of headingAnimations) animation.cancel();
		headingAnimations.clear();
	}

	function playHeading() {
		stopHeadingAnimations();
		if (disposed || !props.active || !props.motion || !heading.value) return;
		const letters = [...heading.value.querySelectorAll<HTMLElement>('[data-title-char]')];
		const mode = model.value.titleMotion;
		letters.forEach((letter, index) => {
			if (typeof letter.animate !== 'function') return;
			// Preserve the previous entrance's wipe / stretch / scatter character poses.
			let transform = 'translate3d(0,88px,0) rotate(5deg)';
			if (mode === 'stretch') transform = 'translate3d(0,26px,0) scale(2.1,.58)';
			if (mode === 'scatter') {
				const rx = Math.sin(index * 12.9898) * 43758.5453 % 1;
				const ry = Math.sin(index * 78.233) * 12345.6789 % 1;
				transform = `translate3d(${((rx - .5) * 210).toFixed(2)}px,${((ry - .5) * 150).toFixed(2)}px,0) rotate(${((rx - .5) * 90).toFixed(2)}deg) scale(.65)`;
			}
			const first = { opacity: 0, transform, filter: 'blur(5px)' };
			const last = { opacity: 1, transform: 'none', filter: 'none' };
			const start = index / letters.length * .55;
			const animation = letter.animate([
				{ ...first, offset: 0 },
				...(start > 0 ? [{ ...first, offset: start }] : []),
				{ ...last, offset: Math.min(1, start + .45) },
				{ ...last, offset: 1 },
			], { duration: 1400, delay: 60, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
			headingAnimations.add(animation);
			animation.finished.then(() => headingAnimations.delete(animation), () => headingAnimations.delete(animation));
		});
	}

	function stagger(element: Element | null | undefined, deep = false) {
		if (!element || !props.active || !props.motion) return;
		const real = (item: Element | null): Element | null => {
			while (item?.children.length && !item.getBoundingClientRect().width) item = item.firstElementChild;
			return item;
		};
		const target = real(element);
		if (!target || !target.animate) return;
		let elements = Array.from(target.children).map(real).filter((item): item is Element => item != null);
		if (deep && elements.length <= 2) elements = elements.flatMap(item => Array.from(item.children)).map(real).filter((item): item is Element => item != null);
		const bounds = target.getBoundingClientRect();
		if (!bounds.width) return;
		const center = bounds.left + bounds.width / 2;
		elements.slice(0, 24).forEach((item, index) => {
			const rect = item.getBoundingClientRect();
			if (!rect.width) return;
			const offset = (rect.left + rect.width / 2 - center) / bounds.width;
			const dx = Math.abs(offset) > 0.12 ? Math.sign(offset) * 24 : 0;
			const dy = dx ? 6 : (index === 0 ? -14 : 18);
			const animation = item.animate([
				{ opacity: 0, transform: `translate(${dx}px,${dy}px)` },
				{ opacity: 1, transform: 'none' },
			], { duration: 560, delay: 60 + Math.min(index, 10) * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
			animations.add(animation);
			animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
		});
	}

	async function go(view: PreviewView, patch: Partial<PreviewState> = {}) {
		update({ view, settings: false, ...patch });
		stopAnimations();
		await nextTick();
		if (disposed) return;
		const element = scroller.value;
		if (element) {
			element.scrollTop = 0;
			if (frame != null) cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const visible = [...element.children].find(child => child instanceof HTMLElement && child.style.display !== 'none');
				stagger(visible, true);
			});
		}
	}

	onMounted(() => {
		const element = mockWrap.value;
		if (!element) return;
		const measure = () => {
			const width = element.clientWidth;
			if (width > 0 && Math.abs(width - state.w) > 1) state.w = width;
			const previewHeight = previewFrame.value?.clientHeight ?? 0;
			if (previewHeight > 0 && Math.abs(previewHeight - state.previewHeight) > 1) state.previewHeight = previewHeight;
			const contentWidth = scroller.value?.clientWidth ?? 0;
			if (contentWidth > 0 && Math.abs(contentWidth - state.contentWidth) > 1) state.contentWidth = contentWidth;
			const height = scroller.value?.clientHeight ?? 0;
			if (height > 0 && Math.abs(height - state.contentHeight) > 1) state.contentHeight = height;
		};
		measure();
		observer = new ResizeObserver(measure);
		observer.observe(element);
		if (previewFrame.value) observer.observe(previewFrame.value);
		if (scroller.value) observer.observe(scroller.value);
		if (props.active) { stagger(root.value); playHeading(); }
	});
	watch(() => props.app, () => { state.view = null; });
	watch(() => props.active, async active => {
		stopAnimations();
		if (active) { await nextTick(); if (!disposed) { stagger(root.value); playHeading(); } }
	});
	watch(() => props.motion, motion => { if (!motion) stopAnimations(); else playHeading(); });
	onBeforeUnmount(() => {
		disposed = true;
		observer?.disconnect();
		if (frame != null) cancelAnimationFrame(frame);
		stopAnimations();
	});

	const model = computed(() => {
		const s = state, dark = !!props.dark, en = (props.lang ?? 'ja') === 'en';
		const pApp = props.app ?? 'hatagoes';
		const view = s.view ?? (pApp === 'hatagoes' ? 'home' : pApp);
		const isHome = view === 'home';
		const brandApp: WelcomeAppId = view === 'home' ? 'hatagoes' : view;
		const names = { hatagoes: 'HataGoes', hatask: 'Hatask', hatady: 'Hatady', hatafeed: 'HataFeed' };
		const F = (icon, title, body) => ({ icon: 'ti ti-' + icon, title, body });
		const C = en ? {
			hatagoes: { ver: '', title: 'Every Hataskey app starts here', lead: 'Access Hatask, Hatady, HataFeed and every other Hataskey app. Check your plans and records, then open the app you need',
															feats: [F('home', 'Home', '“Today’s log” shows five daily records: mood, meals, to-dos, watering and reading.'), F('apps', 'All apps and the + menu', 'Find any screen under “All App” and pin up to eight items to the + menu.'), F('search', 'Search across apps', 'Look up plans, to-dos, books, records and issues in one search.'), F('settings', 'Settings', 'Choose a home theme and which cards appear, and in what order.')] },
			hatask: { ver: 'v3.1', title: 'Plans and daily logs, from one home.', lead: 'Schedule, to-dos, mood, meals and flowers. Keep your usual layout and tidy your day in the theme you like.',
													feats: [F('calendar-event', 'Schedule & to-dos', 'Today’s plans and tasks sit side by side.'), F('mood-smile', 'Mood & meals', 'Log how you feel and what you ate: morning, noon and night.'), F('flower', 'Flowers', 'Water your flower and watch it grow.'), F('palette', 'Six themes', 'Switch the look of the whole app in one tap.')] },
			hatady: { ver: 'v2', title: 'Study, hobbies, everyday things. Kept at your own pace.', lead: 'Study and reading, films, games, exercise, work. Look back at records and collections from the home.',
													feats: [F('clock', 'Records', 'Log what you did in minutes, by category.'), F('books', 'Collections', 'Shelve books and titles as “reading” or “finished”.'), F('home', 'Home', 'Recent records and collections on one screen.'), F('users', 'Community', 'See what other members logged today.')] },
			hatafeed: { ver: 'v3', title: 'Watch what you reported get fixed.', lead: 'Bugs, requests and emoji applications. Check planned improvements, results and issue threads.',
															feats: [F('message-report', 'Bugs & requests', 'Post an issue and agree with others’.'), F('route', 'Roadmap', 'Each issue shows its status: in progress, planned or solved.'), F('mood-plus', 'Emoji applications', 'See the result and how many you have left.'), F('messages', 'Threads', 'Talk with the admin inside the issue.')] },
		} : {
			hatagoes: { ver: '', title: 'すべてのHataskeyアプリへ、ここから', lead: 'Hatask・Hatady・HataFeedをはじめ、Hataskeyのアプリ群にアクセスできます。予定や記録を確認し、使いたいアプリへ進めます',
															feats: [F('home', 'ホーム', '「きょうの記録」で、\n各種記録状況が分かります'), F('apps', 'アプリ一覧と＋メニュー', '「すべての App」から画面を探せます。よく使う項目は＋メニューに8件まで追加できます。'), F('search', '横断検索', '予定やToDo、本、記録、イシューなどをまとめて検索できます。'), F('settings', '設定', 'ホームのテーマと、\nカードの表示・並び順を選べます。')] },
			hatask: { ver: 'v3.1', title: '予定も、日々の記録も。ひとつのホームから。', lead: '予定・ToDo・きもち・ごはん・おはな。いつもの配置のまま、好きなテーマで一日を整えます。',
													feats: [F('calendar-event', '予定とToDo', '今日の予定とやることが、並んで表示されます。'), F('mood-smile', 'きもち・ごはん', 'その日の気分と、朝・昼・夜の食事を記録できます。'), F('flower', 'おはな', '水をあげて、おはなの育ち具合を確認できます。'), F('palette', '6つのテーマ', '暁・苔・季・花信・刷・ハタキュ。ワンタップで切り替え。')] },
			hatady: { ver: 'v2', title: '学びも、趣味も、日々のことも。自分のペースで、残していく。', lead: '勉強・読書、映画、ゲーム、運動、作業。ホームから、記録やコレクションを振り返れます。',
													feats: [F('clock', '記録', 'やったことを、種類ごとに分単位で残せます。'), F('books', 'コレクション', '本や作品を「読書中」「読了」などで整理できます。'), F('home', 'ホーム', '最近の記録とコレクションを1画面で振り返れます。'), F('users', 'コミュニティ', 'ほかの人の今日の記録が見えます。')] },
			hatafeed: { ver: 'v3', title: '言ったことが、直っていくのが見える。', lead: '不具合も要望も絵文字申請も。改善予定、申請の結果、イシューの会話を確認できます。',
															feats: [F('message-report', '不具合・要望', 'イシューを投稿し、ほかの人の要望に賛成できます。'), F('route', '改善予定', '「対応中」「予定」「解決」の状態がイシューごとに分かります。'), F('mood-plus', '絵文字申請', '申請の結果と、残り回数を確認できます。'), F('messages', 'イシューの会話', '管理者とのやり取りは、そのイシューの中で。')] },
		};
		const c = C[brandApp];
		const segs = (text: string) => en ? (text.match(/\S+\s*|\s+/g) ?? [text]) : (text.match(/[^、。]+[、。]?/g) ?? [text]);

		const narrow = s.w > 0 && (isHome ? s.w <= 850 : s.w < 700), wide = !narrow;
		const homeTablet = isHome && wide && s.w <= 1100;
		const inner = isHome ? s.w || 1100 : narrow ? Math.max(s.w, 390) : Math.max(s.w || 1100, 1060);
		const zoom = isHome ? 1 : s.w ? Math.min(1, s.w / inner) : 1;
		// The surrounding explanation keeps its natural size; the preview uses the
		// remaining grid row instead of adding a fixed screen height to the page.
		const outerH = s.previewHeight;
		const previewHeight = outerH > 0 ? Math.round(outerH / zoom) + 'px' : '100%';
		const m = narrow
			? { inner: inner + 'px', height: previewHeight, headCols: 'minmax(0,1fr) auto', headPad: '8px 6px 4px', brandSize: '21px', setMargin: '0 12px 8px', navPad: '2px 8px 8px', bodyPad: '6px 12px 86px',
							launchOrder: 1, launchPad: '14px', launchH: '1 1 100%', launchCols: 4, cDaily: 'span 12', rDaily: 'auto', dailyPad: '18px 16px 6px', greetSize: '19px', cWide: 'span 12', cHalf: 'span 12',
							bodyDir: 'column', taskGap: '12px', sideW: 'auto', s8: 'span 12', s4: 'span 12', s6: 'span 12', recTitle: '19px', feedCols: 1 }
			: { inner: inner + 'px', height: previewHeight, headCols: 'minmax(0,1fr) auto minmax(0,1fr)', headPad: '14px 24px 8px', brandSize: '24px', setMargin: '0 24px 8px', navPad: '2px 24px 12px', bodyPad: '8px 24px 28px',
							launchOrder: -1, launchPad: '12px 18px 12px 22px', launchH: '0 0 118px', launchCols: 12, cDaily: 'span 5', rDaily: 'span 2', dailyPad: '22px 24px', greetSize: '22px', cWide: 'span 7', cHalf: 'span 6',
							bodyDir: 'row', taskGap: '20px', sideW: '280px', s8: 'span 8', s4: 'span 4', s6: 'span 6', recTitle: '25px', feedCols: 3 };
		if (isHome) {
			m.bodyPad = '12px';
			m.headPad = narrow ? '8px 6px 4px' : '16px 28px 8px';
			m.brandSize = narrow ? '22px' : '25px';
			if (homeTablet) m.headCols = 'minmax(0,1fr) auto';
		}
		const homeWidth = Math.max(0, (s.contentWidth || s.w || 1100) - 24);
		const homeHeight = Math.max(0, (s.contentHeight || outerH - (narrow ? 56 + 78 : homeTablet ? 132 : 78)) - 24);

		const SHORT = { hatagoes: ['すべてのHataskeyアプリへ', 'ここから、使いたいアプリにアクセスできます'], hatask: ['予定も記録も、ひとつで。', '予定・ToDo・きもち・ごはん・おはな。'], hatady: ['学びも趣味も、マイペースに。', '記録とコレクションを振り返れます。'], hatafeed: ['直っていくのが、見える。', '不具合・要望・絵文字申請をまとめて。'] };
		const short = narrow && !en ? SHORT[brandApp] : null;
		const title = (short ? short[0] : c.title).replace(/[。.]+$/, '');
		const lead = (short ? short[1] : c.lead).replace(/[。.]+$/, '');
		const titleMotion = brandApp === 'hatady' ? 'stretch' : brandApp === 'hatafeed' ? 'scatter' : 'wipe';
		const maru = '\'Zen Maru Gothic\',\'HkHead\',sans-serif';
		const T: Array<[string, string, PreviewPalette, Partial<PreviewPalette>]> = [
			['暁', '#b02e56', { bg: '#fff3ec', surface: '#fff7f2', fg: '#2b1f2c', fg2: '#6b5560', rule: '#e9d4d8', accent: '#b02e56', accentInk: '#b02e56', onAccent: '#ffffff', accent2: '#ffb36b', shadow: '0 2px 6px #50324618', cardR: '24px', caseR: '28px', fontHead: maru },
				{ bg: 'linear-gradient(135deg,#4e2836,#1b1424,#291c33)', surface: '#302035', fg: '#f6ecf3', fg2: '#c8b5c6', rule: 'rgba(255,255,255,.18)', accent: '#ff7fa3', accentInk: '#ff7fa3', onAccent: '#26101c', shadow: '0 20px 40px -28px rgba(0,0,0,.8)' }],
			['苔', '#486642', { bg: '#e7eee2', surface: '#f8fbf4', fg: '#203326', fg2: '#4c6149', rule: '#c6d3bd', accent: '#486642', accentInk: '#486642', onAccent: '#ffffff', accent2: '#d5dfba', shadow: '0 2px 8px #30432a08,0 12px 32px -20px #30432a24', cardR: '24px', caseR: '999px', fontHead: maru },
				{ bg: '#142018', surface: '#213025', fg: '#edf3e7', fg2: '#c0ceba', rule: '#425640', accent: '#accb99', accentInk: '#b9d8a6', onAccent: '#172513', accent2: '#c1cc96', shadow: '0 2px 8px #0002,0 12px 32px -20px #0006' }],
			['季', '#8a3d1f', { bg: '#f4f1ea', surface: '#fffdf8', fg: '#211d18', fg2: '#5f574c', rule: '#d7cfbf', accent: '#8a3d1f', accentInk: '#8a3d1f', onAccent: '#ffffff', accent2: '#e8cd9e', shadow: '0 2px 0 #d8cfbf55,0 12px 32px -28px #4936214d', cardR: '6px', caseR: '8px', fontHead: '\'Shippori Mincho B1\',\'Hiragino Mincho ProN\',serif' },
				{ bg: '#17140f', surface: '#242018', fg: '#f1ece1', fg2: '#c3b9a8', rule: '#463e31', accent: '#e0966a', accentInk: '#e8aa83', onAccent: '#21170f', accent2: '#d4bc8b', shadow: '0 2px 0 #0004,0 12px 30px -26px #0008' }],
			['花信', '#ff6b4a', { bg: '#fff5e6', surface: '#fffdf7', fg: '#25201c', fg2: '#5f574c', rule: '#dacaba', accent: '#ff6b4a', accentInk: '#a3331d', onAccent: '#25201c', accent2: '#ffc23c', shadow: 'inset 0 0 0 1px #25201c,3px 4px 0 #25201c1f', cardR: '22px', caseR: '24px', fontHead: maru },
				{ bg: '#1b1726', surface: '#292231', fg: '#fbf3e6', fg2: '#c7bcd2', rule: '#534252', accent: '#ff9274', accentInk: '#ffad94', onAccent: '#241621', accent2: '#ffcf5c', shadow: 'inset 0 0 0 1px #bca3a0,3px 4px 0 #0005' }],
			['刷', '#2a52c0', { bg: '#efe7d4', surface: '#fffdf6', fg: '#1a1a2e', fg2: '#4a4a5a', rule: '#b8afa2', accent: '#2a52c0', accentInk: '#2a52c0', onAccent: '#ffffff', accent2: '#ffd851', shadow: 'inset 0 0 0 1px #1a1a2e,3px 3px 0 #f17eac', cardR: '0px', caseR: '0px', fontHead: '\'Zen Kaku Gothic Antique\',\'HkHead\',sans-serif' },
				{ bg: '#14141f', surface: '#20202f', fg: '#ece7dc', fg2: '#bfb9cc', rule: '#5d566a', accent: '#96acff', accentInk: '#a7b9ff', onAccent: '#14141f', accent2: '#ffe14f', shadow: 'inset 0 0 0 1px #c3b8d0,3px 3px 0 #c85a92' }],
			['ハタキュ', '#1466c9', { bg: '#c9975f', surface: '#fdf6e6', fg: '#3b2a1c', fg2: '#685538', rule: '#d5bd90', accent: '#1466c9', accentInk: '#145fb8', onAccent: '#ffffff', accent2: '#f4d68f', shadow: '0 2px 2px #65441c17,0 12px 20px -14px #4c2a11b3,inset 0 1px 0 #fff9', cardR: '3px', caseR: '5px', fontHead: maru },
				{ bg: '#4a3a2b', surface: '#332b22', fg: '#f4ece0', fg2: '#d3c5ab', rule: '#665039', accent: '#80b3ff', accentInk: '#94bfff', onAccent: '#152233', accent2: '#e8b96b', shadow: '0 2px 2px #0003,0 14px 24px -15px #000b,inset 0 1px 0 #f4ece015' }],
		];
		// Hatady / HataFeed keep their own palette inside the shell (hatady-ui.css)
		const HY = dark ? { bg: '#192321', surface: '#25312d', fg: '#e7eeea', fg2: '#b0c1b8', rule: '#40504a', accent: '#a9d8bd', accentInk: '#a9d8bd', onAccent: '#14211b', accent2: '#c9b98a', shadow: 'none', cardR: '24px', caseR: '28px', fontHead: '\'HkHead\',sans-serif' }
			: { bg: '#eef2f3', surface: '#ffffff', fg: '#263b35', fg2: '#596b62', rule: '#e0e7e3', accent: '#357359', accentInk: '#357359', onAccent: '#ffffff', accent2: '#e2cf9c', shadow: 'none', cardR: '24px', caseR: '28px', fontHead: '\'HkHead\',sans-serif' };
		const hyApp = view === 'hatady' || view === 'hatafeed';
		const selectedTheme = isHome ? s.homeTheme : s.theme;
		const k = hyApp ? HY : (dark ? { ...T[selectedTheme][2], ...T[selectedTheme][3] } : T[selectedTheme][2]);
		const homeTheme = ['akatsuki', 'koke', 'kisetsu', 'kashin', 'suri', 'hatakyu'][s.homeTheme];
		const themes = T.map(([name, color], i) => ({ name, color, on: i === selectedTheme, border: i === selectedTheme ? 'var(--ac)' : 'var(--rule)', pick: () => update(isHome ? { homeTheme: i } : { theme: i }) }));
		const palette = isHome ? { colorScheme: dark ? 'dark' : 'light' } : {
			colorScheme: dark ? 'dark' : 'light', '--bg-image': 'none',
			'--bg': k.bg, '--sf': k.surface, '--fg': k.fg, '--f2': k.fg2, '--rule': k.rule,
			'--ac': k.accent, '--ai': k.accentInk, '--oa': k.onAccent, '--a2': k.accent2,
			'--cr': k.cardR, '--kr': k.caseR, '--sh': k.shadow, '--fh': k.fontHead,
		};
		const act = on => ({ bg: on ? 'var(--ac)' : 'transparent', fg: on ? 'var(--oa)' : 'var(--f2)' });
		const brand = '\'HkBrand\',Righteous,sans-serif';
		const shellDefs: Array<[PreviewView, WelcomeAppId, string]> = [['home', 'hatagoes', 'ホーム'], ['hatask', 'hatask', 'Hatask'], ['hatady', 'hatady', 'Hatady'], ['hatafeed', 'hatafeed', 'HataFeed']];
		const shellApps = shellDefs.map(([id, mark, label]) => {
			const on = view === id; return { mark, label, on, ...act(on), fg: on ? 'var(--oa)' : 'var(--fg)', font: id === 'home' ? 'inherit' : brand, size: id === 'home' ? '13px' : '15px', weight: id === 'home' ? 800 : 400, pick: () => go(id) };
		});
		const bottomDefs: Array<[PreviewView | null, WelcomeAppId | null, string]> = [['home', 'hatagoes', 'ホーム'], ['hatask', 'hatask', 'Hatask'], [null, null, '作成'], ['hatady', 'hatady', 'Hatady'], ['hatafeed', 'hatafeed', 'HataFeed']];
		const bottomNav = bottomDefs.map(([id, mark, label]) => {
			const on = !!id && view === id; return { mark: mark || 'hatagoes', label, on, isApp: !!id, isPlus: !id, bg: on ? 'var(--ac)' : 'transparent', fg: on ? 'var(--oa)' : 'var(--fg)', pick: id ? () => go(id) : () => {} };
		});
		const scr = (defs: string[][], cur: number, key: 'taskTab' | 'hyTab' | 'feedTab') => defs.map(([icon, label], i) => { const on = i === cur; return { icon: 'ti ti-' + icon, label, on, show: on || wide, ...act(on), pick: () => go(view, { [key]: i }) }; });
		const taskDefs = [['home', 'きょう'], ['calendar', 'カレンダー'], ['checkbox', 'ToDo'], ['mood-smile', 'きもち'], ['bowl', 'ごはん'], ['flower', 'おはな']];
		const screens = view === 'hatask' ? scr(taskDefs, s.taskTab, 'taskTab')
			: view === 'hatady' ? scr([['home', 'ホーム'], ['notebook', '記録'], ['books', 'コレクション'], ['user', 'じぶん']], s.hyTab, 'hyTab')
			: view === 'hatafeed' ? scr([['home', 'ホーム'], ['message-report', 'イシュー'], ['map', 'ロードマップ']], s.feedTab, 'feedTab') : [];

		// shared records
		const todoDefs = [['読みかけの本を返す', '今日 · くらし', '高'], ['週末の予定を決める', '今日', '中'], ['メモを整理する', '作業', '']];
		const todos = todoDefs.map(([text, tag, pri], i) => {
			const d = !!s.done[i];
			return { id: String(i), text, tag, pri, hasPri: !!pri && !d, done: d, icon: d ? 'ti ti-square-check-filled' : 'ti ti-square', iconColor: d ? 'var(--ac)' : 'var(--f2)', deco: d ? 'line-through' : 'none', op: d ? .55 : 1,
												toggle: () => update(z => ({ done: { ...z.done, [i]: !z.done[i] } })) };
		});
		const openTodos = todos.filter(x => !x.done).length, doneTodos = todos.length - openTodos;
		const moodDefs = [['mood-sad', 'つらい'], ['mood-confuzed', 'いまいち'], ['mood-empty', 'ふつう'], ['mood-smile', 'いい'], ['mood-happy', 'さいこう']];
		const moodChoices = moodDefs.map(([icon, label], i) => { const on = s.mood === i + 1; return { icon: 'ti ti-' + icon, label, on, bg: on ? 'var(--ac)' : 'var(--faint)', fg: on ? 'var(--oa)' : 'var(--ai)', pick: () => update({ mood: on ? 0 : i + 1 }) }; });
		const moodStatus = s.mood ? moodDefs[s.mood - 1][1] + ' · きもちを記録しました' : 'きもち未記録';
		const mealDefs = [['sunrise', '朝ごはん', '朝', 'トーストとコーヒー'], ['sun', '昼ごはん', '昼', ''], ['moon', '夜ごはん', '夜', '']];
		const meals = mealDefs.map(([icon, label, short, note], i) => {
			const rec = !!s.meals[i];
			return { icon: 'ti ti-' + icon, label, short, recorded: rec, note: rec ? (note || '記録済み') : '記録する', status: rec ? '記録済み' : '記録する', border: rec ? 'var(--ac)' : 'var(--rule)',
												chipBg: rec ? 'color-mix(in srgb,var(--ac) 14%,transparent)' : 'transparent', chipFg: rec ? 'var(--ai)' : 'var(--f2)', toggle: () => update(z => ({ meals: { ...z.meals, [i]: !z.meals[i] } })) };
		});
		const mealCount = meals.filter((x, i) => s.meals[i]).length;
		const fp = s.watered ? 76 : 72;
		const flower = { progress: fp, pct: fp + '%', drops: s.watered ? 2 : 3, label: s.watered ? 'きょうは水やり済み' : '水をあげる', short: s.watered ? '済み' : '水をあげる',
																			btnBg: s.watered ? 'var(--faint)' : 'var(--ac)', btnFg: s.watered ? 'var(--f2)' : 'var(--oa)' };
		const page = s.readOnce ? 96 : 84;
		const reading = { page, pct: Math.round(page / 240 * 100) + '%', label: s.readOnce ? '12ページ記録しました' : '続きを記録', icon: s.readOnce ? 'ti ti-check' : 'ti ti-player-play' };
		const doneMap = { mood: !!s.mood, meal: mealCount > 0, todo: doneTodos > 0, water: s.watered, reading: s.readOnce };
		const dailyCount = Object.values(doneMap).filter(Boolean).length;
		const toTask = tab => () => go('hatask', { taskTab: tab });
		const ritualDefs: Array<[RitualId, string, string, string, () => void]> = [['mood', 'きもち', 'mood-smile', s.mood ? moodDefs[s.mood - 1][1] : '未記録', toTask(3)], ['meal', 'ごはん', 'soup', mealCount + ' / 3 食', toTask(4)], ['todo', 'ToDo', 'checkbox', '残り ' + openTodos + ' 件', toTask(2)],
																																																																													['water', s.watered ? '水やり済み' : '水やり', 'droplet', '成長 ' + fp + '%', toTask(5)], ['reading', '読書', 'book-2', page + ' / 240 ページ', () => go('hatady', { hyTab: 2 })]];
		const rituals = ritualDefs.map(([id, label, icon, summary, go]) => {
			const done = doneMap[id], open = s.open === id;
			return { id, label, icon: 'ti ti-' + icon, summary, done, go, open, mark: done ? 'ti ti-check' : 'ti ti-arrow-up-right', bg: done ? 'var(--ac)' : 'var(--faint)', fg: done ? 'var(--oa)' : 'var(--fg)',
												seg: done ? 'var(--ac)' : 'var(--faint)', chev: open ? 'ti ti-chevron-up' : 'ti ti-chevron-down', toggle: () => update({ open: open ? null : id }),
												isMood: id === 'mood', isMeal: id === 'meal', isTodo: id === 'todo', isWater: id === 'water', isReading: id === 'reading' };
		});
		const heat = [100, 80, 100, 60, 100, 100, 40, 100, 80, 100, 100, 60, 100, dailyCount * 20].map(v => v + '%');
		const now = new Date(), h = now.getHours();
		const greeting = dailyCount === 5 ? 'きょうの記録がそろいました。' : (h >= 5 && h < 11 ? 'おはようございます' : h >= 11 && h < 18 ? 'こんにちは' : 'こんばんは') + '、ゲストさん';
		const remaining = dailyCount === 5 ? 'ぜんぶ記録できました' : 'あと ' + (5 - dailyCount) + ' つでそろいます';
		const dow = ['日', '月', '火', '水', '木', '金', '土'];
		const week = Array.from({ length: 7 }, (_, i) => {
			const d = new Date(now); d.setDate(d.getDate() - (6 - i)); const today = i === 6;
			return { label: dow[d.getDay()], icon: today ? (s.mood ? 'ti ti-' + moodDefs[s.mood - 1][0] : 'ti ti-circle-dashed') : (i % 3 === 1 ? 'ti ti-mood-smile' : 'ti ti-mood-happy'), bg: today ? 'color-mix(in srgb,var(--ac) 14%,transparent)' : 'transparent' };
		});
		const lau = (icon: string, label: string, action?: () => void) => ({ icon: 'ti ti-' + icon, label, go: action ?? (() => {}) });
		const launcherAll = [lau('calendar', 'カレンダー', toTask(1)), lau('checkbox', 'ToDo', toTask(2)), lau('mood-smile', 'きもち', toTask(3)), lau('bowl', 'ごはん', toTask(4)), lau('flower', 'おはな', toTask(5)),
																							lau('notebook', '記録', () => go('hatady', { hyTab: 1 })), lau('books', 'コレクション', () => go('hatady', { hyTab: 2 })), lau('message-report', 'イシュー', () => go('hatafeed', { feedTab: 1 })),
																							lau('map', 'ロードマップ', () => go('hatafeed', { feedTab: 2 })), lau('book', 'HataIntro'), lau('scan', 'HATAlyze')];
		const launcher = narrow ? [...launcherAll.slice(0, 7), lau('layout-grid', 'すべて')] : launcherAll;
		const homeDestinations: Array<[string, 'hatask' | 'hatady' | 'hatafeed', string, string, () => void]> = [
			['hatady.home', 'hatady', 'Hatady ホーム', 'home', () => go('hatady', { hyTab: 0 })],
			['hatask.today', 'hatask', 'きょう', 'home', toTask(0)],
			['hatady.collection', 'hatady', 'Hatady コレクション', 'books', () => go('hatady', { hyTab: 2 })],
			['hatafeed.home', 'hatafeed', 'HataFeed ホーム', 'home', () => go('hatafeed', { feedTab: 0 })],
			['hatady.records', 'hatady', 'Hatady 記録', 'notebook', () => go('hatady', { hyTab: 1 })],
			['hatady.profile', 'hatady', 'Hatady じぶん', 'user', () => go('hatady', { hyTab: 3 })],
			['hatask.cal', 'hatask', 'カレンダー', 'calendar', toTask(1)],
			['hatask.todo', 'hatask', 'ToDo', 'checkbox', toTask(2)],
			['hatask.mood', 'hatask', 'きもち', 'mood-smile', toTask(3)],
			['hatask.meal', 'hatask', 'ごはん', 'bowl', toTask(4)],
			['hatask.garden', 'hatask', 'おはな', 'flower', toTask(5)],
			['hatafeed.issues', 'hatafeed', 'イシュー', 'message-report', () => go('hatafeed', { feedTab: 1 })],
			['hatafeed.roadmap', 'hatafeed', 'ロードマップ', 'map', () => go('hatafeed', { feedTab: 2 })],
		];
		const homeLauncher: HatagoesCatalogEntry[] = homeDestinations.map(([id, app, label, icon]) => ({ id, app, label, icon: `ti ti-${icon}`, path: id }));
		const homeNavigate = (id: string) => {
			if (id === 'schedule') { toTask(1)(); return; }
			if (id === 'issues') { void go('hatafeed', { feedTab: 1 }); return; }
			const ritual = rituals.find(item => item.id === id);
			if (ritual) { ritual.go(); return; }
			homeDestinations.find(([destination]) => destination === id)?.[4]();
		};
		const homeMoodChoices = moodChoices.map((choice, index) => ({ ...choice,
			label: ['とてもつらい', 'つらい', 'ふつう', 'いい', 'とてもいい'][index],
			icon: `ti ti-${['mood-sad-2', 'mood-sad', 'mood-neutral', 'mood-smile', 'mood-happy'][index]}`,
			pick: () => update({ mood: index + 1 }),
		}));
		const homeRituals = rituals.map(ritual => ({ ...ritual, path: ritual.id,
			label: ritual.id === 'water' ? '水やり' : ritual.label,
			icon: ritual.done ? 'ti ti-check' : ritual.icon,
			summary: ritual.id === 'mood' ? s.mood ? `「${homeMoodChoices[s.mood - 1].label}」で記録` : '未記録'
				: ritual.id === 'meal' ? `${mealCount}/3 記録`
					: ritual.id === 'todo' ? `${doneTodos ? 'きょうは完了済み · ' : ''}残り ${openTodos}件`
						: ritual.id === 'water' ? s.watered ? '水やり済み' : `花しずく ${flower.drops}個`
							: `日々を編む · ${page}/240ページ`,
		}));
		const homeDaily = { greeting, date: now.toLocaleDateString('ja', { month: 'long', day: 'numeric', weekday: 'long' }), time: now.toLocaleTimeString('ja', { hour: '2-digit', minute: '2-digit', hour12: false }), count: dailyCount, streak: 24, known: true, status: 'ready' as const };
		const homeTodoData: HatagoesHomeData = { total: openTodos, rows: todos.filter(todo => !todo.done).map(todo => ({ id: todo.id, title: todo.text, detail: todo.tag, path: 'todo', priority: todo.pri === '高' ? 'high' : todo.pri === '中' ? 'medium' : 'none' })) };

		// Hatask
		const paneDefs = { calendar: ['ti ti-calendar-event', '予定', '午後の予定を、ここで確認'], todo: ['ti ti-checkbox', 'ToDo', 'きょうのやること'], mood: ['ti ti-mood-smile', 'きもち', 'いまのきもちを記録'], meal: ['ti ti-soup', 'ごはん', 'おいしい時間も記録に'], flower: ['ti ti-flower', 'おはな', '少しずつ育っています'] };
		const tabPanes: Array<PaneId | null> = [null, 'calendar', 'todo', 'mood', 'meal', 'flower'];
		const tabPane = tabPanes[s.taskTab];
		const taskHome = s.taskTab === 0, shown = tabPane || s.focus || 'calendar';
		const pane = { icon: paneDefs[shown][0], label: paneDefs[shown][1], reason: paneDefs[shown][2], isCal: shown === 'calendar', isTodo: shown === 'todo', isMood: shown === 'mood', isMeal: shown === 'meal', isFlower: shown === 'flower' };
		const focusDefs: Array<[PaneId | null, string, string]> = [[null, 'ti ti-sparkles', 'おすすめ'], ...(['calendar', 'todo', 'mood', 'meal'] as const).map((id): [PaneId, string, string] => [id, paneDefs[id][0], paneDefs[id][1]])];
		const focusOpts = focusDefs.map(([id, icon, label]) => {
			const on = s.focus === id; return { icon, label, on, bg: on ? 'color-mix(in srgb,var(--ac) 14%,transparent)' : 'transparent', fg: on ? 'var(--ai)' : 'var(--f2)', pick: () => update({ focus: id }) };
		});
		const statDefs: Array<[string, number, string]> = [['きょうのToDo', openTodos, '件'], ['きょうの予定', 2, '件'], ['咲いたおはな', 12, '本']];
		const stats = statDefs.map(([label, value, unit]) => ({ label, value, unit }));

		// Hatady
		const recs = [['読了・おすすめ', '風の便り', '遠くの友人と交わした手紙をめぐる短編集。', '#5f8f9a'], ['読書中', '日々を編む', '暮らしの小さな習慣をつづるエッセイ。', '#b08a5f'], ['映画', '雨あがりの街', '雨の止んだ一日を追う、静かな群像劇。', '#8a78b8']];
		const rr = recs[s.rec % recs.length];
		const rowDefs: Array<[string, string, string, number]> = [['book-2', '朝の読書', '読書 · 朝', 30], ['pencil', '日々のスケッチ', '趣味', 40], ['walk', '川沿いを散歩', '運動', 25], ['notebook', 'ことばのノート', '勉強', 20], ['photo', '写真の整理', '作業', 45], ['stretching', 'ストレッチ', '運動', 10]];
		const newRows = Array.from({ length: s.added }, (_, i): [string, string, string, number] => ['clock', 'いまの記録 ' + (s.added - i), 'たった今', 15]);
		const allRows = [...newRows, ...rowDefs].map(([i, title, tags, min]) => ({ icon: 'ti ti-' + i, title, tags, min }));
		const total = 170 + s.added * 15;
		const hy = { home: s.hyTab === 0, profile: s.hyTab === 3, showRecords: s.hyTab <= 1, showBooks: s.hyTab === 0 || s.hyTab === 2, recCol: s.hyTab === 1 ? '1 / -1' : m.s6, bookCol: s.hyTab === 2 ? '1 / -1' : m.s6,
															bookWrap: s.hyTab === 2 ? 'wrap' : 'nowrap', recTitle: s.hyTab === 1 ? '記録' : 'さいきんの記録', days: 6 + (s.added ? 1 : 0), total: Math.floor(total / 60) + '時間' + (total % 60) + '分' };
		const barDefs: Array<[string, number]> = [['水', 40], ['木', 0], ['金', 65], ['土', 30], ['日', 80], ['月', 20], ['火', Math.min(100, 55 + s.added * 15)]];
		const bars = barDefs.map(([label, v], i) => ({ label, h: Math.max(4, v) + '%', bg: i === 6 ? 'var(--ac)' : 'var(--faint)' }));
		const hyBooks = [['日々を編む', '読書中', '#b08a5f'], ['風の便り', '読了', '#5f8f9a'], ['余白のつくり方', '本', '#6f8f63'], ['雨あがりの街', '映画', '#8a78b8'], ['小さな旅の手帖', 'ゲーム', '#d98a5b']].map(([title, status, color]) => ({ title, status, color }));

		// HataFeed
		const ST = { open: ['受付中', 'ti ti-circle-dot'], inProgress: ['対応中', 'ti ti-progress'], planned: ['予定', 'ti ti-calendar-event'], resolved: ['解決', 'ti ti-circle-check'] };
		const issueDefs: Array<[number, string, keyof typeof ST, string, number, string, number, number]> = [[32, 'ご意見・不具合報告はこちらへ', 'open', 'その他', 5, 'こはる', 1, 0], [35, '予定をもっと見つけやすくしたい', 'inProgress', '要望', 12, 'なぎ', 0, 0], [36, '記録を一覧で振り返りたい', 'planned', '要望', 7, 'あお', 0, 0], [31, '小さい画面でメニューが重なる', 'resolved', 'バグ', 9, 'みお', 0, 1]];
		const feed = { home: s.feedTab === 0, showList: s.feedTab <= 1, roadmap: s.feedTab === 2 };
		const visible = feed.home ? issueDefs.slice(0, 3) : issueDefs;
		const issues = visible.map(([no, title, st, cat, agree, author, pinned, closed], i) => {
			const on = !!s.agreed[no];
			return { no, title, cat, author, status: ST[st][0], icon: pinned ? 'ti ti-pin' : ST[st][1], iconColor: pinned ? 'var(--f2)' : 'var(--ai)', bt: i ? '1px solid var(--rule)' : '0', op: closed ? .6 : 1,
												agree: agree + (on ? 1 : 0), agreed: on, heart: on ? 'ti ti-heart-filled' : 'ti ti-heart', agreeBg: on ? 'color-mix(in srgb,var(--ac) 16%,transparent)' : 'var(--faint)', agreeFg: on ? 'var(--ai)' : 'var(--f2)',
												agreeToggle: () => update(z => ({ agreed: { ...z.agreed, [no]: !z.agreed[no] } })) };
		});
		const plans = issueDefs.slice(1, 3).map(x => ({ no: x[0], title: x[1], status: ST[x[2]][0], icon: ST[x[2]][1] }));
		const roadmap = (['inProgress', 'planned', 'resolved'] as const).map(st => ({ label: ST[st][0], icon: ST[st][1], items: issueDefs.filter(x => x[2] === st).map(x => ({ no: x[0], title: x[1], cat: x[3] })) }));
		const emojiReqs = [['hatakyu_wave', 'ti ti-hand-stop', '承認済み', 'ti ti-circle-check'], ['hatakyu_heart', 'ti ti-heart', '審査中', 'ti ti-clock']].map(([name, icon, status, stIcon]) => ({ name, icon, status, stIcon }));
		const activity = [['なぎ', 'が予定を更新しました', '予定をもっと見つけやすくしたい', '#9fdcc4'], ['こはる', 'の絵文字が追加されました', ':hatakyu_wave:', '#f6cf4a']].map(([user, verb, label, color]) => ({ user, verb, label, color, initial: user.slice(0, 1) }));

		return { L: { back: en ? 'Back' : '戻る', hint: en ? 'A sample you can operate: switch apps, tick to-dos, log mood and meals, water the flower.' : '操作できる見本です' },
											dark, c, hasVer: !!c.ver, title, titleMotion, titleSegs: segs(title), leadSegs: en ? [lead] : segs(lead), brandApp, brandName: names[brandApp],
											zoom, m, wide, narrow, k, themes, palette, homeTheme, homeTablet, homeWidth, homeHeight,
											homeDaily, homeRituals, homeMoodChoices, homeLauncher, homeTodoData, homeNavigate,
											toggleHomeTodo: (id: string) => todos.find(todo => todo.id === id)?.toggle(),
											homeCards: [{ id: 'schedule', label: 'いま', summary: '午後の読書', detail: '14:00–15:00', icon: 'ti ti-calendar-event', path: 'schedule', order: 1 }, { id: 'issues', label: 'イシュー', summary: issueDefs[1][1], detail: `#${issueDefs[1][0]} · ${ST[issueDefs[1][2]][0]}`, icon: 'ti ti-message-report', path: 'issues', order: 2 }],
											settingsOpen: s.settings, settingsRows: s.settings && !hyApp ? '1fr' : '0fr', settingsBg: s.settings ? 'var(--faint)' : 'transparent', toggleSettings: () => update(z => ({ settings: !z.settings })),
											shellApps, bottomNav, screens, inApp: !isHome, isHome, isHatask: view === 'hatask', isHatady: view === 'hatady', isHatafeed: view === 'hatafeed', goHome: () => go('home'),
											todayLabel: now.toLocaleDateString('ja', { month: 'long', day: 'numeric', weekday: 'short' }), clockLabel: now.toLocaleTimeString('ja', { hour: '2-digit', minute: '2-digit', hour12: false }),
											greeting, remaining, dailyCount, ringPct: dailyCount * 20 + '%', rituals, heat, launcher, todos, openTodos, moodChoices, moodStatus, meals, flower, reading, week,
											water: () => update({ watered: true }), read: () => update({ readOnce: true }),
											goCal: toTask(1), goIssues: () => go('hatafeed', { feedTab: 1 }), goRoadmap: () => go('hatafeed', { feedTab: 2 }), homeIssues: issueDefs.slice(1, 3).map(x => ({ no: x[0], title: x[1], status: ST[x[2]][0] })),
											taskHome, taskMax: taskHome ? 'none' : '720px', pane, focusOpts, stats,
											hy, rec: { reason: rr[0], title: rr[1], desc: rr[2], color: rr[3] }, nextRec: () => update(z => ({ rec: z.rec + 1 })), bars, hyBooks,
											hyRows: s.hyTab === 1 ? allRows : allRows.slice(0, 3), addRecord: () => update(z => ({ added: z.added + 1 })),
											feed, issues, issueCount: visible.length, plans, roadmap, emojiReqs, activity,
											back: onBack };
	});
	watch(() => model.value.title, playHeading, { flush: 'post' });
	return { model, root, heading, mockWrap, previewFrame, scroller };
}

export type WelcomeAppPreviewModel = ReturnType<typeof useWelcomeAppPreview>['model']['value'];
