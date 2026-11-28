/*
 * SPDX-FileCopyrightText: hataskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import type { WelcomeLookView } from './WelcomeLookShell.vue';

// 旗鯖fork(2026-11-19): HataGoes は Hatask に統合したので、紹介するアプリは3つ。
// 旗鯖fork(2026-11-28): 見本は今の Hatask（統合後のシェル・ホーム・Hatady v4・HataFeed v3）を本物の部品で描く（WelcomeLookMock.vue）。
// ここは見本のまわり（見出し・説明・特徴）の文と、見出しの文字の動きだけを持つ。
export type WelcomeAppId = 'hatask' | 'hatady' | 'hatafeed';
type CopyKey = WelcomeAppId | 'apps';
type PreviewProps = {
	app: WelcomeAppId; lang: 'ja' | 'en'; dark: boolean; active: boolean; motion: boolean;
};
type Feature = { icon: string; title: string; body: string };
type Copy = { ver: string; title: string; lead: string; feats: Feature[] };

const F = (icon: string, title: string, body: string): Feature => ({ icon: 'ti ti-' + icon, title, body });

const COPY: Record<'ja' | 'en', Record<CopyKey, Copy>> = {
	en: {
		hatask: { ver: 'v3.1', title: 'Plans, daily logs and every app, from one home.', lead: 'See today’s plan, to-dos, Focus, mood, meals and flowers at a glance on the home. Switch to Hatady and HataFeed from the tabs at the top.',
			feats: [F('layout-dashboard', 'Home', 'Plans, to-dos, mood and more sit side by side in columns.'), F('calendar-event', 'Plans & to-dos', 'Today’s schedule and to-dos, ticked off right there.'), F('clock', 'Focus', 'A timer that switches between focus and breaks.'), F('apps', 'Apps', 'Find screens like the calendar and meals, plus the server’s tools.')] },
		// 旗鯖fork(2026-11-19 利用者の指摘): Apps のタブに切り替えたときの説明
		apps: { ver: '', title: 'Every screen, from Apps.', lead: '“Hatask App” has the calendar, to-dos and more. “Hataskey App” gathers the server’s tools.',
			feats: [F('calendar', 'Calendar', 'See the month, week or day and add plans.'), F('checkbox', 'To-dos', 'Sort tasks by folder and tick them off.'), F('mood-smile', 'Mood & meals', 'Look back on your mood and meals by day.'), F('tools', 'Hataskey App', 'The server’s tools in one list.')] },
		hatady: { ver: 'v4', title: 'Study, hobbies, everyday things. Kept at your own pace.', lead: 'The home gathers your record status, things to do, your trail and what you did. The right column shows the timeline.',
			feats: [F('list-check', 'Record status', 'Today’s record and the book you are reading, at a glance.'), F('sparkles', 'Things to do', 'Jump to recording, adding a book or setting a goal.'), F('route', 'Trail', 'Total time, days recorded this month and goal progress.'), F('timeline', 'Timeline', 'Filter by scope, kind and period.')] },
		hatafeed: { ver: 'v3', title: 'Watch what you reported get fixed.', lead: 'What needs your action, your trail, issues and activity, together on the home.',
			feats: [F('alert-circle', 'Needs action', 'Questions to answer and held requests, at a glance.'), F('message-report', 'Issues', 'Post bugs and requests and agree with others’.'), F('mood-plus', 'Emoji applications', 'See the result and why one was held.'), F('activity', 'Activity', 'Status changes and replies, newest first.')] },
	},
	ja: {
		hatask: { ver: 'v3.1', title: '予定も、日々の記録も、アプリへの入口も。ひとつのホームから。', lead: 'ホームで、今日の予定・ToDo・Focus・きもち・ごはん・おはなを見渡せます。Hatady・HataFeed へも、上のタブから切り替えられます。',
			feats: [F('layout-dashboard', 'ホーム', '予定・ToDo・きもちなどを、列に並べて見渡せます。'), F('calendar-event', '予定とToDo', '今日の時間割と ToDo を、その場で完了できます。'), F('clock', 'Focus', '集中と休憩を切り替えるタイマーです。'), F('apps', 'Apps', 'カレンダーやごはんなどの画面と、サーバーのツールを探せます。')] },
		apps: { ver: '', title: 'Apps から、いつもの画面へ。', lead: 'カレンダー・ToDo などの「Hatask App」と、サーバーのツールをまとめた「Hataskey App」を切り替えられます。',
			feats: [F('calendar', 'カレンダー', '月・週・日で予定を見て、そのまま追加できます。'), F('checkbox', 'ToDo', 'フォルダで分けて、終わったらチェック。'), F('mood-smile', 'きもち・ごはん', 'その日の気分と食事を、日ごとに振り返れます。'), F('tools', 'Hataskey App', 'サーバーのツールを、ひとつの一覧にまとめています。')] },
		hatady: { ver: 'v4', title: '学びも、趣味も、日々のことも。自分のペースで、残していく。', lead: '記録状況・やれること・軌跡・やったことを、ホームにまとめました。右の列では、タイムラインを見られます。',
			feats: [F('list-check', '記録状況', '今日の記録や読書中の本など、続きがひと目で分かります。'), F('sparkles', 'やれること', '記録・本や作品の追加・目標などへ、すぐ進めます。'), F('route', '軌跡', '合計時間・今月の記録日・目標の進み具合を振り返れます。'), F('timeline', 'タイムライン', '範囲・種類・期間で絞り込めます。')] },
		hatafeed: { ver: 'v3', title: '言ったことが、直っていくのが見える。', lead: '対応が必要なこと・軌跡・イシュー・アクティビティを、ホームにまとめました。',
			feats: [F('alert-circle', '対応が必要', '質問への回答や、保留になった申請の確認がひと目で。'), F('message-report', 'イシュー', '不具合や要望を投稿し、ほかの人の要望に賛成できます。'), F('mood-plus', '絵文字申請', '申請の結果と、保留の理由を確認できます。'), F('activity', 'アクティビティ', '状態の変更や返信が、新しい順に並びます。')] },
	},
};

// 狭い幅（スマホ）の日本語の見出しと説明は短くする
const SHORT: Record<CopyKey, [string, string]> = {
	hatask: ['予定も記録も、ここから。', '予定・ToDo・Focus・きもち・おはな。'],
	apps: ['Apps から、いつもの画面へ。', 'Hatask App と Hataskey App。'],
	hatady: ['学びも趣味も、マイペースに。', '記録状況と軌跡を、ホームで。'],
	hatafeed: ['直っていくのが、見える。', '対応が必要なことを、ひと目で。'],
};

/** 見出しと説明の幅がこれ以下なら、狭い幅の短い文にする（見本の中の画面がスマホになる幅と同じ） */
const NARROW = 700;

export function useWelcomeAppPreview(props: Readonly<PreviewProps>, onBack: () => void) {
	// view: 見本の中で開いている画面（Apps のときだけ説明を Apps のものにする）。w: 見本の枠の幅
	const state = reactive<{ view: WelcomeLookView | null; w: number }>({ view: null, w: 0 });
	const root = ref<HTMLElement>();
	const heading = ref<HTMLElement>();
	const mockWrap = ref<HTMLElement>();
	const headingAnimations = new Set<Animation>();
	let observer: ResizeObserver | undefined;
	let disposed = false;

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

	onMounted(() => {
		const element = mockWrap.value;
		if (element) {
			const measure = () => {
				const width = element.clientWidth;
				if (width > 0 && Math.abs(width - state.w) > 1) state.w = width;
			};
			measure();
			if (typeof ResizeObserver !== 'undefined') {
				observer = new ResizeObserver(measure);
				observer.observe(element);
			}
		}
		if (props.active) playHeading();
	});
	watch(() => props.app, () => { state.view = null; });
	watch(() => props.active, active => { stopHeadingAnimations(); if (active) playHeading(); }, { flush: 'post' });
	watch(() => props.motion, motion => { if (!motion) stopHeadingAnimations(); else playHeading(); });
	onBeforeUnmount(() => {
		disposed = true;
		observer?.disconnect();
		stopHeadingAnimations();
	});

	const model = computed(() => {
		const en = (props.lang ?? 'ja') === 'en';
		const app = props.app ?? 'hatask';
		const view = state.view ?? (app === 'hatask' ? 'home' : app);
		const brandApp: WelcomeAppId = view === 'home' || view === 'apps' ? 'hatask' : view;
		const copyKey: CopyKey = view === 'apps' ? 'apps' : brandApp;
		const c = COPY[en ? 'en' : 'ja'][copyKey];
		const segs = (text: string) => en ? (text.match(/\S+\s*|\s+/g) ?? [text]) : (text.match(/[^、。]+[、。]?/g) ?? [text]);
		const narrow = state.w > 0 && state.w < NARROW;
		const short = narrow && !en ? SHORT[copyKey] : null;
		const title = (short ? short[0] : c.title).replace(/[。.]+$/, '');
		const lead = (short ? short[1] : c.lead).replace(/[。.]+$/, '');
		const titleMotion = brandApp === 'hatady' ? 'stretch' : brandApp === 'hatafeed' ? 'scatter' : 'wipe';
		return {
			L: { back: en ? 'Back' : '戻る', hint: en ? 'A sample you can operate: switch apps, tick to-dos, log your mood, water the flower and change the theme.' : '操作できる見本です' },
			dark: props.dark, c, hasVer: !!c.ver, title, titleMotion, titleSegs: segs(title), leadSegs: en ? [lead] : segs(lead), brandApp, narrow,
			setView: (next: WelcomeLookView) => { state.view = next; },
			back: onBack,
		};
	});
	watch(() => model.value.title, playHeading, { flush: 'post' });
	return { model, root, heading, mockWrap };
}

export type WelcomeAppPreviewModel = ReturnType<typeof useWelcomeAppPreview>['model']['value'];
