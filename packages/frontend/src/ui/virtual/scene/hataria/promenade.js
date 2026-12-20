/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 池と手すりのあいだの園路。直線と折り返しを同じ弧長で進み、歩幅と向きを連続させる。
// 左の滝と右の植栽の手前で折り返し、池越しにも足元が見える幅に収める。
const half = 2.15;
export const walkingSpeed = 0.842;
const radius = 0.445;
const midZ = -7.032;
const straight = 2 * half;
const leg = straight + Math.PI * radius;
export const promenadeLength = 2 * leg;

export function promenadeAt(distance, outside = 0) {
	const s = ((distance % promenadeLength) + promenadeLength) % promenadeLength;
	const back = s >= leg;
	const t = back ? s - leg : s;
	const angle = Math.max(0, (t - straight) / radius);
	const dir = back ? -1 : 1;
	const r = radius + outside;
	return {
		x: dir * (Math.min(t, straight) - half + r * Math.sin(angle)),
		z: midZ + dir * r * Math.cos(angle),
		heading: (back ? Math.PI : 0) + angle,
	};
}

// 通常表示の行き先。池の縁、手すり越しの街、東西の植え込み。
// 通路の幅は 1.6m。犬のいる手前と奥ですれ違い、両端には立ち止まれる余白を残す。
const outlooks = [
	[[-1.46, -6.78, -1.97], [-0.71, -6.66, -1.42], [0.43, -6.72, -1.22], [1.31, -6.79, -0.78]],
	[[1.76, -7.431, 1.06], [0.658, -7.524, 1.41], [-0.55, -7.395, 1.85], [-1.48, -7.453, 2.19]],
	[[2.47, -6.566, -1.95], [2.563, -7.401, 0.866], [2.254, -7.515, 1.96]],
	[[-2.253, -7.452, 1.136], [-2.576, -6.892, 3.14], [-2.219, -6.517, 4.988]],
];
const { cos, sin, hypot } = Math;
const saturate = x => Math.max(0, Math.min(1, x));
const ease = t => t*t*(3-2*t);
const shortest = a => Math.atan2(sin(a), cos(a));

// 頭が行き先を見てから、軸足を替えて歩き出す。一歩ごとの接地点を園路上で
// 先に決めるため、旋回中にも減速中にも体の回転で靴や前脚を引きずらない。
export function gardenVisit(index, scale) {
	const sites = outlooks[index];
	let seed = 9347 + index * 7477;
	const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
	let from = 0, to = sites.length - 1;
	let origin, dx, dz, yaw, depart, arrive, steps, travel, turn, duration, pause, cadence, stride, elapsed;
	let walked = 0;
	const dog = index === 0;
	function plan(heading) {
		origin = sites[from];
		const goal = sites[to];
		dx = goal[0] - origin[0];
		dz = goal[1] - origin[1];
		yaw = heading;
		depart = shortest(Math.atan2(-dz, dx) - yaw);
		arrive = shortest(goal[2] - yaw - depart);
		const distance = hypot(dx, dz);
		steps = Math.ceil(distance / (scale * (0.47 + random() * 0.072)));
		stride = distance / steps;
		turn = Math.ceil(Math.abs(depart) / 0.548);
		travel = turn + steps + 1;
		cadence = 0.468 + 0.118 * random();
		duration = travel + Math.ceil(Math.abs(arrive) / 0.548) + 1;
		pause = (dog ? 4 : 7) + random() * (index > 1 ? 28 : 13);
	}
	plan(sites[0][2]);
	// 入場直後から全員が同期して動くのを避ける。
	elapsed = [turn + 1.74, turn + 2.15, duration + 4.21, duration - 1.834][index] * cadence;

	// 一歩だけ加減速の余白を置き、中間は一定の歩幅に保つ。
	function ramp(q, n) {
		if (!n || q <= 0) return 0;
		if (q >= n + 1) return 1;
		if (q < 1) return q*q*0.5/n;
		if (q > n) return 1 - (n + 1 - q)**2*0.5/n;
		return (q - 0.5)/n;
	}
	function sample(q, pet) {
		const a = ramp(q, turn), b = ramp(q - travel, duration - travel - 1);
		const f = ramp(q - turn, steps);
		const heading = yaw + a*depart + b*arrive;
		const x = origin[0] + dx*f, z = origin[1] + dz*f;
		if (!pet) return { x, z, heading };
		// 犬は飼い主より外側で、先に水際へ寄り道する。反転中も手元からの距離を保つ。
		return { x: x + 0.598, z: z + 0.291 + 0.046*sin(f*Math.PI), heading };
	}

	// 片足を着いたまま、反対の足だけ次の接地点に運ぶ。犬の足取りは人の約二倍。
	function foot(body, q, offset, forward, lateral, size, pet) {
		const rate = pet ? 2.5 : 1;
		const clock = q*rate + offset;
		const last = Math.floor(clock/2)*2 - offset;
		const swing = saturate((clock - offset - last - 0.091)/0.818);
		const f = ease(swing);
		const start = sample((last - 0.5)/rate, pet), end = sample((last + 1.5)/rate, pet);
		const x = (start.x + (end.x - start.x)*f - body.x)/size;
		const z = (start.z + (end.z - start.z)*f - body.z)/size;
		const yaw = start.heading + (end.heading - start.heading)*f - body.heading;
		const dist = hypot(end.x - start.x, end.z - start.z);
		const strength = saturate((dist + 0.153*Math.abs(end.heading - start.heading))/(pet ? 0.178 : 0.422));
		const lift = sin(Math.PI*swing) ** 2 * strength;
		return {
			x: x*cos(body.heading) - z*sin(body.heading) + cos(yaw)*forward + sin(yaw)*lateral,
			z: x*sin(body.heading) + z*cos(body.heading) - sin(yaw)*forward + cos(yaw)*lateral,
			yaw, lift, pitch: -sin(2*Math.PI*swing)*lift,
		};
	}

	return dt => {
		elapsed += dt;
		if (elapsed >= duration*cadence + pause) {
			elapsed -= duration*cadence + pause;
			walked += steps*stride;
			const heading = yaw + depart + arrive;
			const old = from;
			from = to;
			// 通り過ぎた場所へすぐ引き返さず、滞在先も滞在時間も毎回選び直す。
			do to = Math.floor(random()*sites.length); while (to === from || (to === old && random() < 0.87));
			plan(heading);
			// 次の踏み出しの準備で、一歩前の支持脚を静止時と一致させる。
			elapsed -= cadence;
		}
		const q = elapsed/cadence;
		const body = sample(q, false);
		const moving = Math.min(saturate(q - turn), saturate(travel - q));
		const active = ease(saturate(q))*ease(saturate(duration - q));
		const distance = walked + ramp(q - turn, steps)*steps*stride;
		const lead = sample(q + 0.83, false);
		body.look = sin(lead.heading - body.heading);
		body.rest = 1 - active;
		body.beat = Math.max(0, Math.min(q, duration)) * Math.PI;
		body.motion = moving + (active - moving)*0.38;
		body.distance = distance;
		body.speed = moving*stride/cadence;
		body.feet = [-1,1].map((sign, k) => foot(body, q, k, sign*0.024, sign*0.097, scale, false));
		if (dog) {
			const pair = sample(q, true);
			pair.foot = (front, side, paw) => foot(pair, q, (side > 0 ? 1 : 0) + (front ? 0 : 0.52), paw.x, paw.z, 0.834, true);
			body.dog = pair;
		}
		return body;
	};
}
