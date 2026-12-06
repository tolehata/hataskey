/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画質の段階・推奨の決め方・保存。three も DOM も使わない。

export const TIERS = ['low', 'medium', 'high'];

export const TIER_PRESETS = {
	// lensFlare＝レンズフレアと横に伸びる光の筋、dof＝ピントの合わない所のぼけ、shadows＝火の明かりの影、sunShadow＝日の光の影の細かさ（どの画質でも落とす）
	low: { pixelRatio: 0.6, sea: 1, bloom: false, lensFlare: false, dof: false, shadows: false, sunShadow: 512, particles: 0.35, plantSway: true, glassBlur: false, fpsCap: 30 },
	medium: { pixelRatio: 0.8, sea: 1, bloom: true, lensFlare: false, dof: false, shadows: false, sunShadow: 1024, particles: 0.65, plantSway: true, glassBlur: true, fpsCap: 60 },
	high: { pixelRatio: 1, sea: 2, bloom: true, lensFlare: true, dof: true, shadows: true, sunShadow: 2048, particles: 1, plantSway: true, glassBlur: true, fpsCap: 60 },
};

/**
 * 推奨の段階。画面の画素の数も見る（WebGL2 のデスクトップで 4.5K のような大きな画面は、軽い段階から始める）
 * @param {{ backend: string, isMobile: boolean, memoryGb: number | null, screenPx?: number }} info
 */
export function recommendTier({ backend, isMobile, memoryGb, screenPx = 0 }) {
	if (memoryGb != null && memoryGb <= 3) return 'low';
	if (isMobile) return backend === 'WebGPU' ? 'medium' : 'low';
	if (backend === 'WebGPU') return 'high';
	return screenPx >= 8_000_000 ? 'low' : 'medium';
}

const KEY = 'campfire-mock:quality';

export function loadQuality(storage) {
	try {
		const raw = storage.getItem(KEY);
		if (raw == null) return null;
		const v = JSON.parse(raw);
		if (!v || !TIERS.includes(v.tier)) return null;
		const custom = v.custom && typeof v.custom === 'object' ? { ...TIER_PRESETS[v.tier], ...v.custom } : null;
		// 以前の版が「開いた直後の fps で下げた推奨の段階」に付けた auto を、推奨として読む（選んだ段階・カスタムは今までどおりの形）
		return v.auto === true && !custom ? { tier: v.tier, custom, auto: true } : { tier: v.tier, custom };
	} catch {
		return null;
	}
}

export function saveQuality(storage, value) {
	try {
		storage.setItem(KEY, JSON.stringify(value));
	} catch {
		// 保存できない環境（プライベートウィンドウなど）では何もしない。
	}
}

const TIER_LABEL = { low: '低', medium: '中', high: '高' };

/**
 * 今の画質を決める。保存がなければ推奨の段階。以前の版が fps で下げて保存した段階も「推奨」のまま扱う。
 * 「視差効果を減らす」の端末では、段階の値（推奨・低・中・高）の粒を半分にし、植物を揺らさない。利用者が選んだ項目（カスタム）はそのまま。
 * @returns {{ tier: string, custom: object | null, auto: boolean, label: string, q: object }}
 */
export function qualityFor(saved, recommended, { reduceMotion = false } = {}) {
	const auto = !saved || saved.auto === true;
	const tier = saved ? saved.tier : recommended;
	const custom = saved?.custom ?? null;
	let q = custom ? { ...custom } : { ...TIER_PRESETS[tier] };
	if (!custom && reduceMotion) q = { ...q, particles: q.particles / 2, plantSway: false };
	return { tier, custom, auto: auto && !custom, label: custom ? 'カスタム' : auto ? '推奨' : TIER_LABEL[tier], q };
}

/** 項目を1つ変える。段階の残りの値はそのまま、カスタムになる */
export function customize(current, key, value) {
	return { tier: current.tier, custom: { ...(current.custom ?? TIER_PRESETS[current.tier]), [key]: value } };
}
