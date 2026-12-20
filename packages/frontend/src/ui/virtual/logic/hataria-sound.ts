/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type Point = { x: number; y: number; z: number };
export type WalkingSound = Point & {
	id: number;
	beat: number;
	moving: boolean;
	dog: { x: number; z: number } | null;
};
export type GardenAmbient = {
	camera: { position: Point; matrixWorld: { elements: ArrayLike<number> } };
	frame: {
		district: string;
		train: Point | null;
		liner: Point | null;
		shade: number;
		walkers?: readonly WalkingSound[] | null;
		passer?: WalkingSound | null;
		cafe?: Point | null;
		tire?: (Point & { speed: number; yaw: number }) | null;
		layout?: { rx: number; rz: number; cz: number };
		events: readonly { kind: string; progress: number }[];
	};
	ctx: { timeSec: number; hour?: number; weather: { kind: string; intensity: number; wind: { strength: number } } };
};

const poolLayout = { rx: 2.8, rz: 3.85, cz: -1.85 };
const streets = { x: 0, y: -16, z: -115 };
const port = { x: -209, y: 11, z: -40 };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

// カメラから音源までの線分が庭園の床を横切るか。巡回で床下へ抜けると水音がこもる。
function throughFloor(ear: Point, source: Point) {
	if ((ear.y < 0) === (source.y < 0)) return false;
	const t = ear.y / (ear.y - source.y);
	return Math.abs(ear.x + (source.x - ear.x) * t) < 10 && Math.abs(ear.z + (source.z - ear.z) * t) < 10;
}

export function soundAt(camera: GardenAmbient['camera'], pos: Point | null, range: number, level: number, hz: number) {
	const ear = camera.position;
	const m = camera.matrixWorld.elements;

	if (!pos) return { gain: 0, pan: 0, hz };
	const x = pos.x - ear.x, y = pos.y - ear.y, z = pos.z - ear.z;
	const distance = Math.max(0.1, Math.hypot(x, y, z));
	const pan = (x * m[0] + y * m[1] + z * m[2]) / distance;
	const back = clamp((x * m[8] + y * m[9] + z * m[10]) / distance);
	const close = 1 / (1 + (distance / range) ** 2);
	const covered = throughFloor(ear, pos);
	return {
		gain: level * close * (1 - back * 0.25) * (covered ? 0.28 : 1),
		pan: Math.max(-0.9, Math.min(0.9, pan)),
		hz: Math.max(70, hz * (0.2 + 0.8 * close) * (1 - back * 0.46) * (covered ? 0.3 : 1)),
	};
}

// 速度に沿ってタイヤの高さと帯域を変える。真横を通過したときだけ接近から遠ざかる音へ移る。
function tireNoise(camera: GardenAmbient['camera'], tire: GardenAmbient['frame']['tire'], rain: number) {
	if (!tire) return { gain: 0, hz: 800, pan: 0, rate: 1 };
	const x = camera.position.x - tire.x;
	const z = camera.position.z - tire.z;
	const distance = Math.hypot(x, camera.position.y - tire.y, z);
	const speed = clamp(tire.speed / 12);
	const velocity = (x * Math.cos(tire.yaw) - z * Math.sin(tire.yaw)) * tire.speed / Math.max(1, distance);
	const rate = (0.87 + speed * 0.61) * 343 / (343 - Math.max(-22, Math.min(22, velocity)));
	const gain = (0.048 + speed * 0.12) * (1 + 0.31 * rain) * clamp((20 - distance) / 8);
	return { ...soundAt(camera, tire, 5.5, gain, 1330 + 1480 * speed + 2110 * rain), rate };
}

/** 各音源の位置を映像から受け取り、今のカメラの右方向と背中方向を基準にする。 */
export function mixAt({ camera, frame, ctx }: GardenAmbient) {
	function source(pos: Point | null, range: number, level: number, hz: number) {
		return soundAt(camera, pos, range, level, hz);
	}

	const { rx, rz, cz } = frame.layout ?? poolLayout;
	const pool = { x: 0, y: 0, z: cz };
	const falls = { x: -rx * 0.6, y: 0.55, z: cz - rz * 0.8 };
	const near = source(pool, 15, 1, 1).gain;
	const wind = clamp(ctx.weather.wind.strength);
	const rain = ctx.weather.kind.startsWith('rain') ? clamp(ctx.weather.intensity) : 0;
	const t = ctx.timeSec;
	const transit = frame.district === 'rail' || frame.district === 'business' || frame.district === 'market';
	const crossing = frame.events.find(event => event.kind === 'liner');
	const pass = crossing ? clamp(Math.min(crossing.progress, 1 - crossing.progress) * 7) : 0;
	return {
		near, wind, rain,
		tire: tireNoise(camera, frame.tire, rain),
		water: source(falls, 12, 0.068 + 0.006 * Math.sin(t * 1.7) + 0.005 * Math.sin(t * 2.83), 4710),
		stream: source(pool, 9, 0.052 + 0.008 * Math.sin(t * 1.3) + 0.012 * wind, 2920),
		city: source(streets, 210, (transit ? 0.097 : 0.074) * (1 - 0.8 * near), 810),
		rail: source(frame.train, 43, 0.165, 1700),
		port: source(port, 76, 0.118, 410),
		ship: source(frame.liner, 510, (0.14 + clamp(frame.shade) * 0.135) * pass, 230),
	};
}

/** 天気・時間帯の録音は既存のプレーヤーを共有する。焚き火の値は書き換えない。 */
export function gardenLoops(loops: Record<string, number>, { near, wind }: ReturnType<typeof mixAt>) {
	const levels: Record<string, number> = {};
	for (const [id, level] of Object.entries(loops)) {
		if (id === 'fire-a' || id === 'fire-b') levels[id] = 0;
		else if (id === 'wave') levels[id] = level * (0.15 + 0.31 * wind) * near;
		else if (id === 'wind' || id.startsWith('rain-')) levels[id] = level;
		else levels[id] = level * 0.78 * near;
	}
	return levels;
}
