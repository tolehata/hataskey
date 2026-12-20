/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色（world.js）と Vue の窓口の型。これより後の部品は、景色とこの型だけで話す。
// 景色の側は Vue を呼ばない。Vue は VWorld の関数を呼び、景色は VWorldEvents の知らせを出す。
// 景色は DOM の部品を持たない。Vue が描いた要素のうち、景色が書くのはカプセルの位置（[data-capsule-id] の transform など）と、
// 景色が作って渡す入れ物（板の中身の入れ物・お知らせのダイアログの入れ物）を 3D に置くことだけ。

export type VFloor = 1 | 2 | 3;

/** 一緒にいる人（自分は含めない）。hue と motif は顔の絵が読めないときの作った顔の色と形（personLook で id から作る） */
export type VPerson = {
	id: string;
	name: string;
	handle: string;
	avatarUrl: string | null;
	muted: boolean;
	/** 作った顔の色相（0〜359 の整数） */
	hue: number;
	/** 作った顔の形（0 顔・1 夕日と波・2 葉・3 ねこ。scene/presence.js の drawAvatar の switch と同じ数） */
	motif: number;
	/** 本人のアバターの絵（読めたとき。Vue が data/avatar.ts で読んで渡す。無ければ作った顔を描く） */
	image?: HTMLImageElement | null;
};

/** 火から立ちのぼる投稿（Vue が本物の投稿を絞り込んでから渡す）。mine は自分の投稿（待たずにすぐ上がる） */
export type VCapsuleNote = { id: string; text: string; mine: boolean; greeting: 'morning' | 'night' | null };
/** 今出ているカプセル。Vue は [data-capsule-id="id"] の要素を capsuleLayer の中に描く */
export type VCapsuleView = { arrival?: 'single' | 'stagger' | 'quiet'; id: string; text: string; mine: boolean };
/** 火から湧く投稿のタイムライン（logic/capsule-timeline.js の CAPSULE_TIMELINES） */
export type VCapsuleTimeline = 'home' | 'local' | 'social' | 'global';

/**
 * ページの輪の項目（logic/page-ring.js）。臨時のページは temp・app・name・from を持つ
 * （uid は tmp-番号。写しのない画面は kind が 'app' で、app にその画面の名前（本物では道筋）、name に見出し）
 */
export type VRingEntry = {
	uid: string;
	kind: string;
	tl?: string;
	cards?: string[] | null;
	temp?: boolean;
	app?: string | null;
	name?: string | null;
	from?: string;
};
/** 臨時のページを開く頼み（uid は景色の側が付ける） */
export type VTempRequest = { kind: string; app?: string | null; name?: string | null };

/** メニューの選択など、端末ごとの保存（logic/prefs.js の normalize の形） */
export type VPrefs = {
	time: { mode: 'clock' | 'cycle' | 'fixed'; hour: number };
	weather: 'clear' | 'rainLight' | 'snow' | 'sakura' | 'leaves' | null;
	sound: boolean;
	volume: number;
	floating: boolean;
	roofTour: 'auto' | 'manual';
	olive: 'auto' | 'off';
	localOnlyInfoHidden: boolean;
	capsuleTimeline: VCapsuleTimeline;
	favorites: string[] | null;
	pages: VRingEntry[] | null;
	hatakyu: boolean;
	floor: VFloor;
	pagesUpper: VRingEntry[] | null;
};

/** 画質の値（logic/quality.js の TIER_PRESETS の 1 段） */
export type VQualityValues = {
	pixelRatio: number;
	sea: number;
	bloom: boolean;
	lensFlare: boolean;
	dof: boolean;
	shadows: boolean;
	sunShadow: number;
	particles: number;
	// 量の受け持ちごとの値（細かく決めたときだけ入る。ないときは particles と同じ。world/part-quality.ts）
	/** 天気（雨・雪・花びら）と雲のふちの光 */
	particlesWeather?: number;
	/** 火の粉と煙・炎の数 */
	particlesFire?: number;
	/** 植物の茂りと木の飾り */
	particlesPlants?: number;
	/** 光の筋に舞うほこり */
	particlesMotes?: number;
	plantSway: boolean;
	glassBlur: boolean;
	fpsCap: number;
};
export type VQualityTier = 'low' | 'medium' | 'high';
/** 保存する画質（logic/quality.js の loadQuality・saveQuality・customize の形）。null は推奨 */
export type VSavedQuality = { tier: VQualityTier; custom: VQualityValues | null; auto?: boolean };
/** 今の画質（logic/quality.js の qualityFor の戻り） */
export type VQualityState = { tier: VQualityTier; custom: VQualityValues | null; auto: boolean; label: string; q: VQualityValues };

/** 端末ごとの保存の入れ物（画質・低スペックの覚え）。本物では vStorage（鍵の頭 hataUiV:） */
export type VStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
};

/** 起動画面（モック boot-screen.js）が描くための、起動の順番の今の様子。起動の間、毎コマ出す（'done' か 'failed' で終わり） */
/**
 * 起動の間に組んでいるもの（起動の画面の下の段の字。locales の _hata._uiV.boot._steps）。
 * renderer 描き手の準備（起動の画面が出た時点から）→ balcony 空とバルコニー → city 街・山・雲・海 → fire 焚き火・船・人の席・ハタキュ →
 * lights 灯り・植物・天気 → brightness 画面の明るさ → （2F から開くとき）study 書斎 → materials 景色の素材（シェーダー）→ firstFrame 最初のコマ
 */
export type VBootStep = 'renderer' | 'balcony' | 'city' | 'fire' | 'lights' | 'brightness' | 'study' | 'materials' | 'firstFrame';

export type VBootFrame = {
	/** logic/boot-sequence.js の段 */
	phase: 'dark' | 'lighting' | 'building' | 'numeral' | 'opening' | 'fading' | 'done' | 'failed';
	/** かごの灯り（0〜1） */
	light: number;
	/** 扉の下の字と進みの線を外す度合い（0〜1） */
	fade: number;
	/** 描き手が遅いときの、細い線の階数計を出すか */
	fallbackDial: boolean;
	/** 行き先の数字が灯っているか */
	numeralLit: boolean;
	/** 見せる進み（logic/boot-progress.js の step の値。0〜1） */
	shown: number;
	/** 3D の階数計の画面の位置（r は文字盤の半径）。描き手が立ち上がる前は null（Vue は logic/doorway.js の式から出す） */
	dial: { x: number; y: number; r: number } | null;
	/** 起動の階（2F を組めずに 1F で始めるときは 1 に変わる） */
	floor: VFloor;
};

/** 毎コマの景色の様子（Vue の部品の時計と、景色に合わせて動かすもの）。同じ物を使い回すので、取っておかない */
export type VFrame = {
	/** このコマの時間（ms。clampDelta 済み） */
	dt: number;
	floor: VFloor;
	/** 焚き火（2F は書斎）のページにいる度合い（0〜1）。入力バー・＋・案内・選び板が見る */
	onFire: number;
	/** 景色の薄暗さ（dim で渡した値） */
	dim: number;
	/** 昼の度合い（0〜1） */
	day: number;
	/** 空が移っている間（メニューの「時刻の移動中」） */
	timeMoving: boolean;
	/** 階の移動。busy は扉が動いている間（全面の幕で押しを受け、skipRide を呼ぶ）。slowNote は「読み込んでいます…」、lintelY はその字を置く高さ（px）、veil は動きを減らす設定の幕の濃さ */
	ride: { busy: boolean; slowNote: boolean; lintelY: number; veil: number };
	/** 焚き火の選び板の置き場所（炎の先と火床の縁の画面の位置）。1F だけ。画面の外なら null */
	fire: { tip: { x: number; y: number } | null; rim: { x: number; y: number; w: number; h: number } | null } | null;
};

/** お知らせのダイアログの今の形（Vue が logic/announce-phases.js の時間の流れから渡す。モック announcements.js の updateDialog） */
export type VAnnouncementPose = {
	/** 降りてくる度合い（easeOut(tl.descend)） */
	arrive: number;
	/** 本文の見えている割合（tl.body） */
	body: number;
	/** 板の大きさ（板の中の px。fullH は本文を伸ばしきった高さ） */
	size: { boxW: number; fullH: number; bodyH: number } | null;
};

export type VGoFloorResult = { ok: true } | { ok: false; reason: 'busy' | 'same' | 'locked' };

export type VStartOptions = {
	/** 軌道都市の通過時刻。庭園を読み込んだ間だけ問い合わせる */
	serverTime?: (signal: AbortSignal) => Promise<number>;
	canvas: HTMLCanvasElement;
	/** CSS3D の層（ガラスの板とお知らせのダイアログ） */
	css3d: HTMLElement;
	/** カプセルの層（Vue が [data-capsule-id] の要素を描く） */
	capsuleLayer: HTMLElement;
	prefs: VPrefs;
	/** 起動の階（logic/floors.js の startFloor で決めたもの） */
	floor: VFloor;
	/** 画質・低スペックの覚えの保存先。省くとこの画面の中だけで覚える */
	storage?: VStorage;
	/** 2F に入れるか（省くと floor が 2 のときだけ入れる） */
	upperAllowed?: boolean;
	/** 起動の前に低スペックの警告を出したか（モック main.js の lowSpecAtBoot。出したら、その回は見直しだけする） */
	lowSpecRecheck?: boolean;
	/** 動きを減らす設定（省くと prefers-reduced-motion） */
	reduceMotion?: boolean;
	/**
	 * 景色の側が DOM に書く字を、外から渡す口（移した .js は日本語の直書きなので、本物の画面は言語ファイルの字を渡す）。
	 * 省くと移した .js の日本語のまま（モックと同じ）。pageName は景色の板の aria-label（輪の項目の名前）、closePage は臨時のページの × の名前、
	 * maximizePage・restorePage は臨時のページの拡大のボタンの名前（大きくする・戻す）、pageControls はその 2 つを包むカプセルの名前
	 */
	labels?: {
		pageName?: (entry: VRingEntry) => string;
		closePage?: string;
		maximizePage?: string;
		restorePage?: string;
		pageControls?: string;
	};
};

export type VWorldEvents = {
	viewingChanged: { active: boolean; capture?: boolean };
	seatWave: { userId: string };
	/** 読み込みの段の進み（logic/boot-progress.js の set に渡したもの）。起動画面の進みは bootFrame.shown を使う */
	bootProgress: { stage: string; value: number };
	/** いま組んでいるもの（起動の画面の下の段に出す。描き手の準備のあと、景色の段の切り替わりごとに 1 度） */
	bootStep: { step: VBootStep };
	bootFrame: VBootFrame;
	/** 起動できなかった（描き手を立ち上げられない・景色を組めない）。overDoors は扉を描けたあとの失敗（閉じた扉の前に理由を出す） */
	rendererFailed: { message: string; overDoors: boolean };
	/** 描き手の装置を失った（眠りからの戻り・GPU の切り替え・GPU プロセスの落ち）。景色と音は止まり、戻らない。自分で片付けたときは出ない。message は描き手の出した文（空もある） */
	deviceLost: { message: string };
	/** いちばん軽い設定でも 5 fps 以下。景色と音は止まる。警告を閉じたら resumeAfterLowSpec を呼ぶ */
	lowSpec: Record<string, never>;
	/** 画質が変わった（起動のとき・setQuality・低スペックの見極めで自動に下げたとき） */
	qualityChanged: { state: VQualityState };
	/** 板の並びが縦長と横長で切り替わった（起動のときにも 1 度出す） */
	layoutChanged: { portrait: boolean };
	frame: VFrame;
	/** 景色の空いた所を押した（なぞりでない押し）。light は軽い押し（logic/tap-hide.js の isLightTap）。選び板を閉じる・まわりを隠すのは Vue */
	sceneTap: { light: boolean };
	/** 焚き火を押した（火ははぜてある）。次のタイムラインを決めて setCapsuleTimeline を呼ぶのは Vue */
	fireTap: Record<string, never>;
	/** 出ているカプセルが変わった。openId は広げているカプセル（景色が閉じたときは null で知らせる） */
	capsulesChanged: { capsules: VCapsuleView[]; openId: string | null };
	/**
	 * カプセルの本体を押した（なぞりでない押し。広げていても。広げていたものは景色が閉じ、capsulesChanged の openId: null で知らせる）。
	 * 本体は [data-capsule-main] の要素（なければカプセル全体）。リアクションなど、本体の外のボタンの押しは見ない。カードを開くのは Vue
	 */
	capsuleTap: { noteId: string };
	/** 椅子の人を押した。x・y は押した画面の位置（カードを開く所） */
	seatTap: { userId: string; floor: VFloor; x: number; y: number };
	/** 輪が変わった（setRing・階に着いた・臨時のページの出し入れ）。index は今のページ */
	ringChanged: { floor: VFloor; ring: VRingEntry[]; index: number };
	/** 臨時のページの板を大きくした・戻した（setTempMax か、板の外のカプセルの拡大のボタン）。閉じた板は知らせない */
	tempMaxChanged: { uid: string; maxed: boolean };
	/** 今のページ（点）か行き先のページが変わった */
	pageChanged: { uid: string; index: number; targetUid: string; targetIndex: number };
	/** 今のページを離れた（なぞりはじめ・行き先が替わった。logic/page-leave.js）。開いていたカードやポップアップを閉じるのは Vue */
	pageLeave: { uid: string };
	/** 輪がそのページで止まった。板の中の動きを動かしてよい（離れたら pageLeave） */
	pageSettled: { uid: string };
	/** その板に初めて近づいた（中身を描き始める）。near はいつも true（離れても中身は残す） */
	pageNear: { uid: string; near: boolean };
	/** 動きを減らす設定で、ページをその場で切り替えた（うすい幕でふわっと溶かす） */
	pageDissolve: Record<string, never>;
	/** 自分でページを送った（なぞり・矢印のキー。world/swipe.js の onPage）。「左右にスワイプ」の案内を済ませるのは Vue */
	pageSwiped: Record<string, never>;
	/** 扉が閉まり始めた（boot は起動の扉がまだ開いている途中）。開いている板・カードを閉じ、景色に貼り付いたものを隠すのは Vue */
	rideStarted: { to: VFloor; boot: boolean };
	/** 扉が開き切った */
	rideEnded: Record<string, never>;
	/** 階に着いた（扉が閉じている間に切り替えた）。quiet は読み上げない（開いたとき） */
	floorArrived: { floor: VFloor; quiet: boolean; failedBootFloor?: 2 | 3 };
	/** 行き先の階を読み込めなかった（元の階へ戻って開く） */
	floorFailed: { floor: VFloor; from: VFloor };
	/** 2F に入れなくなった（2F にいれば 1F へ下りる） */
	roleLost: Record<string, never>;
};

export type VEmitter<E> = {
	on<K extends keyof E>(k: K, fn: (p: E[K]) => void): () => void;
	emit<K extends keyof E>(k: K, p: E[K]): void;
	clear(): void;
};

export interface VWorld {
	readonly events: VEmitter<VWorldEvents>;
	/** 確かめ用（調べる板）に、景色の中身を出す。start の前は null */
	readonly internals: Record<string, unknown> | null;
	/** 描き手を立ち上げ、景色を組み、回し始める。失敗しても投げずに rendererFailed を出して終わる */
	start(o: VStartOptions): Promise<void>;
	/** 止めて片付ける。start の前・途中でも呼べる */
	dispose(): void;
	/** メニューの選択（時間・天気・ハタキュ・オリーブ・音）。輪（pages・pagesUpper・favorites）と capsuleTimeline と floor は見ない */
	setPrefs(prefs: VPrefs): void;
	setViewing(active: boolean): void;
	setReduceMotion(reduced: boolean): void;
	setSound(enabled: boolean, volume: number): void;
	/** 画質を選ぶ（null は推奨）。保存して当て直す（モック main.js の chooseQuality） */
	setQuality(saved: VSavedQuality | null): void;
	/** 低スペックの警告を閉じた。景色と音を動かし直す */
	resumeAfterLowSpec(): void;
	/** その階の集まりの人（来た順。自分は含めない）。席は景色の側が logic/presence.js の PresenceRoom で決める */
	setPeople(floor: VFloor, others: readonly VPerson[]): void;
	/** その人が手を振った（自分の id なら何もしない） */
	wave(userId: string): void;
	/** 今の階でその人が座っている席の頭の上（画面の px）。いなければ・見えない階なら null（一覧から人のカードを開く所。モックの seatAnchor） */
	seatAnchor(userId: string): { x: number; y: number; visible: boolean } | null;
	/** カプセルの待ちの列に入れる。mine は列を飛ばしてすぐ上がる（1F のときだけ） */
	emitCapsule(note: VCapsuleNote): void;
	/** 火から湧くタイムラインを切り替えた：間合いを変え、待ちを捨て、出ているものをそっと消し、次の 1 件をすぐ上げる */
	setCapsuleTimeline(id: VCapsuleTimeline): void;
	/** カプセルを広げた・閉じた（Vue の見極め）。size は広げきった大きさ（画面に収めるのに使う） */
	setCapsuleOpen(id: string | null, size?: { w: number; h: number } | null): void;
	/** その階の輪（臨時のページも含めた並び）。今の階なら板と点を組み直し、ほかの階なら着いたときに使う */
	setRing(floor: VFloor, ring: readonly VRingEntry[]): void;
	/** そのページへ近い向きに回る。輪になければ false */
	goToPage(uid: string): boolean;
	/** 臨時のページを開く（今のページのすぐ右。同じものがあればそこへ回る）。開いた・回った先の uid。閉じている途中なら null */
	openTemp(entry: VTempRequest, afterUid?: string): string | null;
	closeTemp(uid: string): void;
	/** 臨時のページの板を、板を置いてよい上下いっぱい・窓の横いっぱいに一時的に大きくする（false で戻す。logic/temp-max.js）。臨時でなければ何もしない */
	setTempMax(uid: string, maxed: boolean): void;
	/** 板の中身の入れ物（Teleport の先）。焚き火・書斎と、輪にないページは null */
	pageHost(uid: string): HTMLElement | null;
	/** 板を置いてよい上と下の端（画面の px。上のナビの下の縁＋12、下のページの点の上−8）。null は収めない */
	setPageRoom(room: { top: number; bottom: number } | null): void;
	/** 景色の物（焚き火・人・カモメ・マスコット・ハタキュ）の押しを止めるか。true を返す間、押しは sceneTap だけが流れる。null で外す */
	setTapGate(gate: (() => boolean) | null): void;
	goFloor(floor: VFloor): VGoFloorResult;
	/** 扉の動きを飛ばす（移動の間の全面の幕を押した） */
	skipRide(): void;
	/** 2F に入れるか。入れなくなったら、2F にいれば 1F へ下ろす（roleLost） */
	setUpperAllowed(allowed: boolean): void;
	/** 海の上のダイアログの入れ物（CSS3D）。start の前から同じ要素 */
	announcementHost(): HTMLElement;
	/** ダイアログの今の形。null で入れ物を隠す */
	setAnnouncementPose(pose: VAnnouncementPose | null): void;
	/** 景色をうっすら暗くする（0〜1。true は 1） */
	dim(k: number | boolean): void;
	/** お知らせの帯を欠片にして霧散させる（小さなUI 5.6）。origin はほどけ始める所（帯の中の px）。帯を消してよくなったら解決する */
	shatter(el: HTMLElement, origin?: { x: number; y: number }): Promise<void>;
	/** 火がぱちっとはぜる（集中が終わったとき） */
	stoke(): void;
	/** マスコットの椅子。null は椅子を隠す（モック main.js の setMascot と mascotChair.setArt） */
	setMascot(art: readonly HTMLImageElement[] | null): void;
}
