/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 値を目標へなめらかに寄せる（小さなUI 仕様 5.5）。three も DOM も使わない。

/** 今の値 cur を、目標 target へ時定数 tauMs で dtMs だけ寄せる */
export function easeToward(cur, target, dtMs, tauMs = 600) {
	return target + (cur - target) * Math.exp(-dtMs / tauMs);
}

/** 書き込むほど変わったか（前の値がまだなければ書く） */
export function changedEnough(prev, next, step) {
	return prev === undefined || Math.abs(next - prev) >= step;
}

/**
 * 書く値。今の値 cur から目標 target の側へ、1 刻み step だけ先回りする（目標は越えない）。
 * 書くのは刻みごとなので、そのままだと書いた値が最大 1 刻み遅れ、濃くしている途中で足りない時間ができる。
 */
export function aheadToward(cur, target, step) {
	// 1 刻みの内なら目標そのもの（丸めない。使う側が「着いた」を === で見分ける）
	if (Math.abs(target - cur) <= step) return target;
	const v = cur + Math.sign(target - cur) * step;
	return Math.round(v * 1e9) / 1e9;
}

/**
 * 少し前までのいちばん明るい値（ゆらぎの山）を保つ。samples に { v, at } を足し、holdMs より古いものを捨てて、残りの最大を返す。
 * 焚き火の明かりのゆらぎで後ろの明るさは数 % 上下するので、山に合わせておき、ゆらぐたびに足りなくならないようにする。
 * @param {Array<{ v: number, at: number }>} samples 板ごとに持つ（この関数が書き換える）
 */
export function holdPeak(samples, value, now, holdMs) {
	samples.push({ v: value, at: now });
	while (samples.length && now - samples[0].at > holdMs) samples.shift();
	let peak = -Infinity;
	for (const s of samples) if (s.v > peak) peak = s.v;
	return peak;
}

/**
 * 読みやすくなる向きは速く（attackMs）、薄くなる向きはゆっくり（releaseMs）寄せる。
 * safer は、値が大きくなるほど読みやすいなら +1（暗さ・薄い文字の濃さ・影）、小さくなるほど読みやすいなら -1（照り）。
 * 後ろが明るくなったときに足りない時間を短くし、暗くなったときは今までどおりなめらかに戻す。
 * 薄くなる向きは、さらに 1 秒に releaseRate までしか動かさない（大きく下がるときも、ちらつかずに静かに戻る。濃いままの時間が延びるだけで読みやすさは損なわない）。
 */
export function easeSafer(cur, target, dtMs, safer, attackMs, releaseMs, releaseRate = Infinity) {
	if (Math.sign(target - cur) === safer) return easeToward(cur, target, dtMs, attackMs);
	const v = easeToward(cur, target, dtMs, releaseMs);
	const max = releaseRate * dtMs / 1000;
	return Math.abs(v - cur) > max ? cur + Math.sign(v - cur) * max : v;
}
