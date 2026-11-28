/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey 14.0 のリリースフィルム。時刻 t（0〜30秒）から全部の動きの値を出す。
// ⚠️値はすべて prog の掛け合わせで作る（どこでも連続になる）。継ぎ目の前後はカードが止まり、背景だけが漂う。

export const FILM_DURATION = 30;
export const FILM_POSTER_TIME = 26.5;
export const FILM_CUES = { hatask: 0, feed: 6, dady: 11, compose: 16, logout: 20.5, login: 24, back: 28 } as const;
export type FilmScene = keyof typeof FILM_CUES;

const sceneOrder = Object.entries(FILM_CUES) as [FilmScene, number][];

export function wrapTime(t: number): number {
	return ((t % FILM_DURATION) + FILM_DURATION) % FILM_DURATION;
}

export function sceneAt(t: number): FilmScene {
	const time = wrapTime(t);
	let scene: FilmScene = 'hatask';
	for (const [name, start] of sceneOrder) if (time >= start) scene = name;
	return scene;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const ease = {
	out: (x: number) => 1 - (1 - x) ** 3,
	inOut: (x: number) => x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2,
	pop: (x: number) => { const c = 1.70158; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; },
	linear: (x: number) => x,
};

export function prog(t: number, start: number, end: number, curve: (x: number) => number = ease.out): number {
	const x = clamp01((t - start) / (end - start));
	// 端は曲線に関係なく 0 と 1 ちょうどにする（静止の判定を等号でできるように）。
	return x === 0 ? 0 : x === 1 ? 1 : curve(x);
}

/** 周期30秒（の整数分の1）の波。どの時刻でも 30 秒後と同じ値・同じ速さになる。 */
export function loopWave(t: number, cycles: number, phase = 0): number {
	return Math.sin(2 * Math.PI * cycles * t / FILM_DURATION + phase);
}

export type FilmState = {
	app: number;
	hataskIn: number; todoDone: number; focus: number;
	feedIn: number; feedVote: number; feedTerms: number;
	dadyIn: number; dadyGrid: number; dadyBars: number;
	/** Hatady の＋で開く「今日は、何をした？」 */
	dadyPick: number;
	composeOpen: number; composeType: number; arrowMorph: number; arrowPress: number; noteFly: number;
	/** PC：サイドメニューを広げる。スマホ：左から引き出す */
	menuOpen: number;
	/** アカウントのメニュー（プロフィール・アカウントを追加・アカウントを管理・ログアウト） */
	accountMenu: number;
	logoutPress: number; dissolve: number;
	loginIn: number; heroIn: number; heroSweep: number; notesScroll: number; loginPress: number; reveal: number;
	/** 指し示す先の番号（連続値）。0 休み・1 HataFeed のタブ・2 Hatady のタブ・3 Hatady の＋・4 投稿・5 「↑」・6 サイドメニュー・7 アカウント・8 ログアウト・9 ログイン */
	cursorPath: number; cursorAlpha: number; tap: number;
	/** スマホだけ：Hatask の×を押す（3 と 4 の間）と、本体の画面（タイムライン）に戻る。投稿とログアウトは本体の画面から */
	closeTap: number; mainUi: number;
	camX: number; camY: number; camZoom: number;
};

export const CURSOR_STOPS = 10;

// UI がすべて光に溶けている間（23.35〜23.45）に、アプリの画面からログイン画面へ中身を差し替える。
const SWAP: [number, number] = [23.35, 23.45];
// ログイン画面が Hatask の円に覆われ切った直後に、ログイン画面の値を戻す。
const UNSWAP: [number, number] = [29.1, 29.15];

export function filmState(t: number): FilmState {
	const time = wrapTime(t);
	const p = (start: number, end: number, curve?: (x: number) => number) => prog(time, start, end, curve);
	const swap = p(...SWAP), unswap = p(...UNSWAP);
	const login = swap * (1 - unswap);
	// 見えていない間に戻す値（Hatady から先へ進んだ後・溶けた後）。
	const afterFeed = p(12, 12.4), afterDady = p(24, 24.4);
	const bump = (rise: number, peak: number, fall: number) => p(rise, peak) - p(peak, fall);
	return {
		app: p(6, 6.8, ease.inOut) + p(11, 11.8, ease.inOut) - 2 * swap,
		hataskIn: 1 - swap + p(28.3, 29.2),
		todoDone: p(2, 2.6) - p(8, 8.4),
		focus: 0.2 + 0.25 * p(0.8, 5.5, ease.inOut) - 0.25 * p(9, 10),
		feedIn: p(6.2, 7.2) - afterFeed,
		feedVote: p(8.2, 8.6, ease.pop) - afterFeed,
		feedTerms: p(9.2, 9.7) - afterFeed,
		dadyIn: p(11.2, 12.2) - afterDady,
		dadyGrid: p(11.6, 14, ease.inOut) - afterDady,
		dadyBars: p(12.2, 13.6) - afterDady,
		dadyPick: p(13.6, 14.05, ease.out) - p(15, 15.35, ease.inOut),
		composeOpen: p(16, 16.7) - p(19.6, 20.2),
		composeType: p(16.7, 17.6, ease.linear) - afterDady,
		arrowMorph: p(17.6, 18.3, ease.inOut) - afterDady,
		arrowPress: bump(18.55, 18.65, 18.95),
		noteFly: p(18.8, 19.9, ease.inOut) - afterDady,
		menuOpen: p(20.5, 21) - swap,
		accountMenu: p(21.25, 21.45) - swap,
		logoutPress: bump(21.7, 21.8, 22.1),
		dissolve: p(22.2, 23.2, ease.inOut) - p(23.5, 24.5, ease.inOut),
		loginIn: login,
		heroIn: p(24.6, 25.8) * (1 - unswap),
		heroSweep: p(25.4, 27.4, ease.inOut) * (1 - unswap),
		notesScroll: p(23.4, 29.1, ease.linear) * (1 - unswap),
		loginPress: bump(27.8, 27.9, 28.2),
		reveal: 1 - swap + p(28.1, 29.1, ease.inOut),
		cursorPath: p(4.6, 5.5, ease.inOut) + p(9.6, 10.5, ease.inOut) + p(12.6, 13.3, ease.inOut) + p(14.9, 15.5, ease.inOut)
			+ p(17.5, 18.35, ease.inOut) + p(19.5, 20.2, ease.inOut) + p(20.7, 21.1, ease.inOut) + p(21.3, 21.6, ease.inOut)
			+ p(26.6, 27.6, ease.inOut) - (CURSOR_STOPS - 1) * p(29.2, 29.3),
		cursorAlpha: p(4.3, 4.8) - p(22.3, 22.7) + p(26.3, 26.8) - p(28.4, 28.9),
		tap: bump(5.75, 5.85, 6.15) + bump(10.75, 10.85, 11.15) + bump(13.45, 13.55, 13.85) + bump(15.75, 15.85, 16.15)
			+ bump(18.55, 18.65, 18.95) + bump(20.35, 20.45, 20.75) + bump(21.1, 21.2, 21.45) + bump(21.7, 21.8, 22.1) + bump(27.8, 27.9, 28.2),
		closeTap: bump(15.1, 15.2, 15.45),
		mainUi: p(15.25, 15.65, ease.inOut) - afterDady,
		camX: 6 * loopWave(time, 1, 0.3),
		camY: 4 * loopWave(time, 2, 1.1),
		camZoom: 1 + 0.012 * loopWave(time, 1, 2) + 0.05 * (p(17.4, 18, ease.inOut) - p(19.2, 19.8, ease.inOut)),
	};
}
