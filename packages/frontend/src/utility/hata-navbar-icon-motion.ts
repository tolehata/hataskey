/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI の上下のナビバーのアイコンの動き。
// 選んだボタンの丸（use-hata-nav-indicator.ts）と同じ時間・曲線で、アイコンが小さく沈んで戻る。
// 選ぶ前のボタンと、選ぶボタンでないもの（≡・投稿など）にだけ、そのアイコンらしい小さな仕草を重ねる。
// 量は、移動 2px・回転 15°（地球だけ 30°）・拡大縮小 0.9〜1.1 まで。光や粒は使わない。
import { hataIconMotionAllowed } from './hata-icon-motion.js';
import { HATA_TOP_TAB_DURATION, HATA_TOP_TAB_EASING } from './hata-top-tab-motion.js';

export type HataNavbarIconRole = 'select' | 'reselect' | 'action';
export type HataNavbarGesture =
	| 'home' | 'globe' | 'rocket' | 'flame' | 'book' | 'sparkle' | 'bell' | 'search' | 'list' | 'antenna' | 'channel'
	| 'menu' | 'pencil' | 'gear' | 'apps' | 'selector' | 'none';

const gestureById: Record<string, HataNavbarGesture> = {
	home: 'home', following: 'home', timeline: 'home', 'timeline:home': 'home',
	// 上のタブの「グローバル」の id は mixed
	local: 'globe', global: 'globe', mixed: 'globe', 'timeline:local': 'globe', 'timeline:global': 'globe', 'timeline:external-local': 'globe',
	social: 'rocket', 'timeline:social': 'rocket', 'timeline:external-home': 'rocket', 'timeline:concrnt': 'rocket',
	trending: 'flame', hatady: 'book', highlights: 'sparkle',
	notifications: 'bell', externalNotifications: 'bell', search: 'search',
	list: 'list', antenna: 'antenna', channel: 'channel',
	layout: 'menu', post: 'pencil', settings: 'gear', widgets: 'apps', selector: 'selector',
};

export function hataNavbarGesture(id: string): HataNavbarGesture {
	if (id.startsWith('list:')) return 'list';
	if (id.startsWith('antenna:')) return 'antenna';
	if (id.startsWith('channel:')) return 'channel';
	return gestureById[id] ?? 'none';
}

// null は選ぶボタンではないもの、true は選んでいるボタンの押し直し
export function hataNavbarIconRole(active: boolean | null): HataNavbarIconRole {
	if (active == null) return 'action';
	return active ? 'reselect' : 'select';
}

// 全体は等速（linear）で鳴らし、曲線は区切りごとに持たせる。
// 全体に丸と同じ強い ease-out を掛けると、沈みも仕草も最初の数フレームに詰まって見えなくなるため。
// 沈みの底は、丸がほぼ届くころ（0.32 秒の 4〜5 割）に来る。沈む側は丸と同じ曲線にする
const SWAY = 'cubic-bezier(.4,0,.2,1)';
export const HATA_NAVBAR_SINK: Keyframe[] = [
	{ transform: 'scale(1)', easing: HATA_TOP_TAB_EASING }, { transform: 'scale(.9)', offset: .45, easing: SWAY }, { transform: 'scale(1)' },
];

function swing(peaks: string[]): Keyframe[] {
	const step = 1 / (peaks.length + 1);
	return [
		{ transform: 'rotate(0)', easing: SWAY },
		...peaks.map((transform, index) => ({ transform, offset: Number(((index + 1) * step).toFixed(3)), easing: SWAY })),
		{ transform: 'rotate(0)' },
	];
}

function there(transform: string, identity = 'translate(0, 0)', offset = .45): Keyframe[] {
	return [{ transform: identity, easing: SWAY }, { transform, offset, easing: SWAY }, { transform: identity }];
}

// 大きくなる仕草は、沈みの底と重なると打ち消し合うので、戻りの途中で山を迎える
const POP = .7;

const gestures: Record<Exclude<HataNavbarGesture, 'none'>, { frames: Keyframe[]; duration: number }> = {
	home: { frames: swing(['rotate(-8deg)', 'rotate(3deg)']), duration: HATA_TOP_TAB_DURATION },
	globe: { frames: there('rotate(30deg)', 'rotate(0)', .5), duration: HATA_TOP_TAB_DURATION },
	rocket: { frames: there('translateY(-2px)'), duration: HATA_TOP_TAB_DURATION },
	flame: { frames: there('scaleY(1.08)', 'scaleY(1)').map(frame => ({ ...frame, transformOrigin: '50% 100%' })), duration: HATA_TOP_TAB_DURATION },
	book: { frames: swing(['rotate(-6deg)']), duration: HATA_TOP_TAB_DURATION },
	sparkle: { frames: there('rotate(15deg) scale(1.06)', 'rotate(0) scale(1)', POP), duration: HATA_TOP_TAB_DURATION },
	bell: { frames: swing(['rotate(-12deg)', 'rotate(10deg)', 'rotate(-6deg)', 'rotate(4deg)']).map(frame => ({ ...frame, transformOrigin: '50% 10%' })), duration: 480 },
	search: { frames: there('translate(1px, -1px) rotate(-10deg)', 'translate(0, 0) rotate(0)'), duration: HATA_TOP_TAB_DURATION },
	list: { frames: there('translateX(2px)'), duration: HATA_TOP_TAB_DURATION },
	antenna: { frames: there('scale(1.08)', 'scale(1)', POP), duration: HATA_TOP_TAB_DURATION },
	channel: { frames: swing(['rotate(-5deg)', 'rotate(4deg)']), duration: HATA_TOP_TAB_DURATION },
	menu: { frames: there('scaleX(1.1)', 'scaleX(1)', POP), duration: HATA_TOP_TAB_DURATION },
	pencil: { frames: there('translate(2px, -2px) rotate(-8deg)', 'translate(0, 0) rotate(0)'), duration: HATA_TOP_TAB_DURATION },
	gear: { frames: there('rotate(15deg)', 'rotate(0)', .5), duration: HATA_TOP_TAB_DURATION },
	apps: { frames: there('scale(1.06)', 'scale(1)', POP), duration: HATA_TOP_TAB_DURATION },
	selector: { frames: there('scale(1.06)', 'scale(1)', POP), duration: HATA_TOP_TAB_DURATION },
};

export function hataNavbarGestureFrames(gesture: HataNavbarGesture): { frames: Keyframe[]; duration: number } | null {
	return gesture === 'none' ? null : gestures[gesture];
}

export function playHataNavbarIconMotion(event: Event, id: string, active: boolean | null): void {
	if (!hataIconMotionAllowed()) return;
	const source = event.currentTarget;
	if (!(source instanceof Element)) return;
	const icon = source.matches('i, svg, img') ? source : source.querySelector('i, svg, img');
	if (icon == null || typeof icon.animate !== 'function') return;
	for (const animation of icon.getAnimations()) animation.cancel();
	icon.animate(HATA_NAVBAR_SINK, { duration: HATA_TOP_TAB_DURATION, easing: 'linear' });
	// Hatask・HataFeed の絵（svg）は、中の部品の動きを HataAppLogo の replayTap にまかせる
	if (hataNavbarIconRole(active) === 'reselect' || icon instanceof SVGElement) return;
	const gesture = hataNavbarGestureFrames(hataNavbarGesture(id));
	if (gesture == null) return;
	try {
		icon.animate(gesture.frames, { duration: gesture.duration, easing: 'linear', composite: 'add' });
	} catch {
		// composite を受け付けない環境では、沈む動きだけにする
	}
}
