/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/*
 * 旗鯖fork: 天気エフェクト(weatherEffect)の発火マネージャ。
 *
 * TLコンポーネントから「今表示すべき天気(snow/null)」の通知を受け取り、
 * 本家由来の WeatherEffect インスタンス(body直下fixed canvas)の
 * 生成・フェードイン・フェードアウト・破棄を一元管理する。
 *
 * 設計の要点:
 *   - TLのDOMには一切触らない(本家の季節エフェクトと同じく body 直下に canvas を置く方式)。
 *     これにより TL のレイアウト/スクロールを壊すリスクを排除する。
 *   - ON/OFFは滑らかに。WeatherEffect が CSS opacity transition でフェードする。
 *   - 同じ天気の通知が連続しても無駄に作り直さない(現在の天気と比較)。
 *
 * Step A では snow のみ実装。rain / sunny はここに分岐を足して拡張する。
 */

import { hasShownWeatherTip, markWeatherTipShown } from '@/utility/weather-effect-tip-seen.js';
import type { IWeatherEffect } from '@/utility/weather-effect-create.js';
import type { WeatherKind } from '@/utility/weather-effect-detector.js';
import { i18n } from '@/i18n.js';

// 既定では使わない機能なので、演出の本体は起動の JS に入れない
const loadEffects = () => import('@/utility/weather-effect-create.js');

// 短命演出(挨拶由来 or 演出の長さ=短い)が自動で消えるまでの時間。
const EPHEMERAL_MS = 10000; // 約10秒

class WeatherEffectManager {
	private current: WeatherKind | null = null;
	private ephemeralTimer = 0;
	// TL再マウント(タブ切替)をまたいでエフェクトを継続するための遅延消去タイマー。
	// onUnmounted で即破棄せず少し待ち、その間に同じ天気の要求が来たら破棄をキャンセルする。
	private clearTimer = 0;
	private effect: IWeatherEffect | null = null;
	// フェードアウト中の古いインスタンス(破棄待ち)。多重発火時の取りこぼし防止。
	private retiring: IWeatherEffect | null = null;
	private enabled = false;
	/** 演出を出す要求の番号。読み込みを待つ間に次の要求が来たら、前の要求は捨てる */
	private request = 0;

	/**
	 * 機能全体のON/OFF。OFFにすると即座に現在のエフェクトを片付ける。
	 */
	public setEnabled(enabled: boolean) {
		this.enabled = enabled;
		if (enabled) {
			// 天気が出る前に読んでおく（失敗しても、出すときにもう一度読む）
			void loadEffects().catch(() => {});
		} else {
			this.clear();
		}
	}

	/**
	 * 今表示すべき天気を通知する。TL側から呼ぶ。
	 * - 新しい天気 → 旧エフェクトをフェードアウトし、新エフェクトをフェードイン
	 * - null → 現在のエフェクトをフェードアウトして破棄
	 */
	public setWeather(kind: WeatherKind | null, ephemeral = false) {
		if (!this.enabled) return;

		// 遅延消去が予約されていればキャンセルする。
		// (タブ切替で onUnmounted→requestClear された直後に、新しいTLが同じ天気を
		//  要求してきた場合、ここで予約を取り消すことでエフェクトを途切れさせない)
		if (this.clearTimer) {
			window.clearTimeout(this.clearTimer);
			this.clearTimer = 0;
		}

		if (kind === this.current) return; // 変化なし

		this.current = kind;

		// 短命タイマーが残っていれば解除(天気が切り替わったので)
		if (this.ephemeralTimer) {
			window.clearTimeout(this.ephemeralTimer);
			this.ephemeralTimer = 0;
		}

		// 既存エフェクトをフェードアウトして破棄
		this.fadeOutCurrent();

		if (kind == null) return;

		void this.show(kind, ephemeral);
	}

	/** 演出の本体を読んでから出す。読んでいる間に天気が替わった・消えたときは出さない */
	private async show(kind: WeatherKind, ephemeral: boolean) {
		const request = ++this.request;
		try {
			const { createWeatherEffect } = await loadEffects();
			if (request !== this.request || this.current !== kind) return;
			const effect = createWeatherEffect(kind);
			effect.render();
			effect.fadeIn();
			this.effect = effect;
			// 初回のみチュートリアルを表示
			this.maybeShowFirstTip(kind);

			// 短命(挨拶由来 or 演出の長さ=短い)なら、約10秒後に自動でフェードアウトする。
			if (ephemeral) {
				this.ephemeralTimer = window.setTimeout(() => {
					this.ephemeralTimer = 0;
					// まだこの天気が表示中なら片付ける(別の天気に切り替わっていたら何もしない)
					if (this.current === kind) {
						this.current = null;
						this.fadeOutCurrent();
					}
				}, EPHEMERAL_MS);
			}
		} catch (error) {
			// 読めない・WebGL/Canvas が使えない等で失敗しても、TLの動作には影響させない
			// eslint-disable-next-line no-console
			console.error('Failed to start weather effect:', error);
			// 同じ天気がまた来たら、もう一度試せるようにする
			if (request === this.request) {
				this.effect = null;
				this.current = null;
			}
		}
	}

	/**
	 * その天気種別のエフェクトが初めて出た時に、1度だけ説明ダイアログを出す。
	 * 「おや、〇〇が降ってきました。不要なら設定から無効にできます」を案内。
	 */
	// セッション内で既にチュートリアルを出した天気種別(メモリ上の二重ガード)。
	// preference保存が何らかの理由で間に合わない/効かない場合でも、
	// タブ・UI切り替えでの再表示を確実に防ぐ。
	private tipShownThisSession = new Set<WeatherKind>();

	private maybeShowFirstTip(kind: WeatherKind) {
		// セッション内で既に出していたら何もしない(最優先のガード)
		if (this.tipShownThisSession.has(kind)) return;

		// 端末ローカルで既に表示済みなら何もしない(端末ごとに一度ずつ案内する)
		if (hasShownWeatherTip(kind)) {
			this.tipShownThisSession.add(kind); // 以後セッション内でも弾く
			return;
		}
		// 先にフラグを立てる(多重表示防止)
		this.tipShownThisSession.add(kind);
		markWeatherTipShown(kind);

		const copy = i18n.ts._hata._weatherEffects;
		const phrase = kind === 'sunny'
			? copy.sunny
			: kind === 'snow'
				? copy.snow
				: kind === 'heavyRain'
					? copy.heavyRain
					: kind === 'windy'
						? copy.windy
						: kind === 'shootingStar'
							? copy.shootingStar
							: kind === 'freshGreen'
								? copy.freshGreen
								: kind === 'summerLeaves'
									? copy.summerLeaves
									: copy.rain;

		// os は Vue 外のこのモジュールからは動的importで読む(循環import回避)。
		import('@/os.js').then(os => {
			os.alert({
				type: 'info',
				title: copy.title,
				text: copy.description.replace('{weather}', phrase),
			});
		}).catch(() => { /* 表示に失敗しても致命的ではない */ });
	}

	private fadeOutCurrent() {
		const old = this.effect;
		this.effect = null;
		if (old == null) return;
		// 直前のフェードアウト待ちが残っていたら先に即破棄(インスタンスの溜まりを防ぐ)
		if (this.retiring) {
			this.retiring.stop();
			this.retiring = null;
		}
		this.retiring = old;
		old.fadeOut(() => {
			old.stop();
			if (this.retiring === old) this.retiring = null;
		});
	}

	/**
	 * 即座に全て片付ける(フェードなし)。機能OFF時や画面破棄時に使う。
	 */
	/**
	 * 遅延付きで現在のエフェクトを消す。TL の onUnmounted から呼ぶ。
	 * すぐには消さず短い猶予を置き、その間に setWeather で同じ(または別の)天気が
	 * 要求されれば消去はキャンセルされる。これによりタブ切替(TL再マウント)で
	 * 同じ天気が続く場合にエフェクトが途切れない。
	 * 猶予内に何も要求が来なければ(=本当にTLが無くなった)エフェクトを片付ける。
	 */
	public requestClear() {
		if (!this.enabled) return;
		if (this.current == null) return; // 既に何も出ていない
		if (this.clearTimer) window.clearTimeout(this.clearTimer);
		this.clearTimer = window.setTimeout(() => {
			this.clearTimer = 0;
			this.current = null;
			this.fadeOutCurrent();
			if (this.ephemeralTimer) {
				window.clearTimeout(this.ephemeralTimer);
				this.ephemeralTimer = 0;
			}
		}, 150); // 150ms: unmount→再mountの間隔より十分長く、体感では一瞬
	}

	private clear() {
		this.current = null;
		if (this.ephemeralTimer) {
			window.clearTimeout(this.ephemeralTimer);
			this.ephemeralTimer = 0;
		}
		if (this.clearTimer) {
			window.clearTimeout(this.clearTimer);
			this.clearTimer = 0;
		}
		if (this.effect) {
			this.effect.stop();
			this.effect = null;
		}
		if (this.retiring) {
			this.retiring.stop();
			this.retiring = null;
		}
	}
}

// アプリ全体で1つだけ(canvasを画面に複数出さないため)。
// モジュール読み込み時の即時生成は循環import時の初期化順序問題
// (can't access lexical declaration before initialization)を起こしうるため、
// 遅延生成(初回アクセス時に生成)にする。
let _instance: WeatherEffectManager | null = null;
export function getWeatherEffectManager(): WeatherEffectManager {
	if (_instance == null) _instance = new WeatherEffectManager();
	return _instance;
}
