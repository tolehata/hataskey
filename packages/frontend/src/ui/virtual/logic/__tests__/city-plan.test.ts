/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の街の並びの決まり（遠景の設計 5.1・5.2・5.4）：海岸線・岬・川とアーチ橋・港・建物の層・並木と街灯・船の航路・山の稜線。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
	SEA_Y, LAND_Y, coastZ, LAND_X, SHORE, shoreRoadZ, RIVER, riverX, inRiver, ARCH, INNER_BRIDGES, PORT, SHIP_LANE,
	footprint, cityLayout, treeRow, lampRow, RIDGES, ridgeHeight, landFrontZ, landOutline, seaOutline, SEA_HALF,
	archY, roadLift, archLights, ARCH_RIB_DZ, ridgeZ, VILLAGE_CELL, MOUNTAIN_X,
	COAST, INNER_ROAD, hasWindows, ridgeElevation, ridgeClear,
} from '../city-plan.js';
import { ROAD_GRID } from '../land-paint.js';

const isPort = b => b.layer === 'port';

test('the sea and the land keep their heights', () => {
	assert.equal(SEA_Y, -60);
	assert.equal(LAND_Y, -56);
});

test('the coast is a very shallow bow: -1325 in the middle, about -1156 at ±2600', () => {
	assert.equal(coastZ(0), -1325);
	assert.ok(Math.abs(coastZ(2600) + 1156) < 1, coastZ(2600));
	assert.equal(coastZ(-900), coastZ(900));
});

test('the three crowned towers keep their place and height', () => {
	assert.deepEqual(cityLayout().filter(b => b.kind === 'spire').map(b => [b.x, b.z, b.h]),
		[[-380, -1480, 235], [520, -1600, 270], [1350, -1450, 205]]);
});

test('every building stands on land, behind the shore road, off the capes and out of the river', () => {
	for (const b of cityLayout().filter(b => !isPort(b))) {
		const f = footprint(b);
		const nearest = Math.min(coastZ(f.x0), coastZ(f.x1), f.x0 < 0 && f.x1 > 0 ? coastZ(0) : Infinity);
		assert.ok(f.z1 <= nearest - SHORE.cityBack, `${b.kind} ${b.x} ${b.z}`);
		assert.ok(f.x0 >= LAND_X[0] + 150 && f.x1 <= LAND_X[1] - 150, `${b.kind} ${b.x}`);
		for (const [x, z] of [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1], [b.x, b.z]]) {
			assert.ok(!inRiver(x, z, 6), `${b.kind} ${b.x} ${b.z} in the river`);
		}
	}
});

test('the city rises toward the middle: low front, tall core, a hazy far row', () => {
	const of = layer => cityLayout().filter(b => b.layer === layer && b.kind !== 'spire');
	const top = layer => Math.max(...of(layer).map(b => b.h));
	assert.ok(top('low') <= 28, top('low'));
	assert.ok(top('mid') <= 70, top('mid'));
	assert.ok(top('core') <= 240, top('core'));
	assert.ok(top('far') <= 110, top('far'));
	assert.ok(of('core').every(b => Math.abs(b.x) <= 1200));
	for (const layer of ['low', 'mid', 'core', 'far']) assert.ok(of(layer).length > 0, layer);
	// 窓の並びは 3 通り
	assert.deepEqual([...new Set(cityLayout().filter(b => !isPort(b)).map(b => b.style))].sort(), [0, 1, 2]);
});

test('the layout is the same every time and stays within the draw budget', () => {
	assert.deepEqual(cityLayout(), cityLayout());
	const n = cityLayout().filter(b => !isPort(b)).length;
	assert.ok(n >= 700 && n <= 1000, n);
});

test('the port sits on the left of the quay: three cranes, sheds and container stacks', () => {
	assert.deepEqual([PORT.x0, PORT.x1], [-980, -480]);
	const port = cityLayout().filter(isPort);
	assert.equal(port.filter(b => b.kind === 'crane').length, 3);
	assert.ok(port.some(b => b.kind === 'shed'));
	assert.ok(port.some(b => b.kind === 'stack'));
	for (const b of port) assert.ok(b.x >= PORT.x0 && b.x <= PORT.x1, `${b.kind} ${b.x}`);
});

test('the ship lane stays on open water, at least 60 m off the coast', () => {
	assert.deepEqual(SHIP_LANE, { z: -1150, span: 1300 });
	for (let x = -SHIP_LANE.span - 80; x <= SHIP_LANE.span + 80; x += 20) assert.ok(coastZ(x) <= SHIP_LANE.z - 60, x);
});

test('the arch bridge carries the shore road over the river mouth', () => {
	const rx = riverX(ARCH.z);
	assert.ok(ARCH.x0 < rx - RIVER.half && ARCH.x1 > rx + RIVER.half);
	assert.ok(Math.abs((ARCH.x1 - ARCH.x0) - 130) <= 15, ARCH.x1 - ARCH.x0);
	assert.equal(ARCH.rise, 34);
	assert.equal(ARCH.deckY, LAND_Y + 6);
	assert.ok(ARCH.z <= coastZ(rx) - SHORE.road[0] && ARCH.z >= coastZ(rx) - SHORE.road[1]);
});

test('the inner bridges cross the river behind the coast', () => {
	assert.equal(INNER_BRIDGES.length, 2);
	for (const z of INNER_BRIDGES) assert.ok(z < coastZ(riverX(z)) - 200 && z > RIVER.end, z);
});

test('the river runs from the coast to the foot of the hills and is about 110 m wide', () => {
	assert.equal(RIVER.half, 55);
	assert.ok(inRiver(riverX(-1500), -1500));
	assert.ok(!inRiver(riverX(-1500) + 70, -1500));
	assert.ok(!inRiver(riverX(-2500), -2500), 'the river ends at the foot of the hills');
	assert.ok(!inRiver(riverX(-1300), -1250), 'the river does not run into the sea in front of the coast');
});

test('the shore road lanes lie inside the road band', () => {
	for (const x of [-2000, 0, 1700]) for (const lane of [0, 1]) {
		const back = coastZ(x) - shoreRoadZ(x, lane);
		assert.ok(back >= SHORE.road[0] && back <= SHORE.road[1], `${x} ${lane}`);
	}
});

test('trees line the promenade, skipping the port and the river mouth', () => {
	const t = treeRow();
	assert.ok(t.length >= 200 && t.length <= 400, t.length);
	for (const p of t) {
		assert.ok(p.z <= coastZ(p.x) - 2 && p.z >= coastZ(p.x) - SHORE.promenade, `${p.x} ${p.z}`);
		assert.ok(!(p.x >= PORT.x0 && p.x <= PORT.x1), p.x);
		assert.ok(!inRiver(p.x, p.z, 4), p.x);
	}
});

test('street lamps stand every 25 m on the promenade, skipping the port and the river mouth', () => {
	const l = lampRow();
	assert.ok(l.length >= 150 && l.length <= 260, l.length);
	for (const p of l) {
		assert.ok(p.z <= coastZ(p.x) - 1 && p.z >= coastZ(p.x) - SHORE.promenade);
		assert.ok(!(p.x >= PORT.x0 && p.x <= PORT.x1) && !inRiver(p.x, p.z, 2));
	}
	assert.deepEqual(lampRow(), l);
});

test('the ridges stay in their height bands, run smooth, and fall into the sea at the ends', () => {
	assert.deepEqual(RIDGES.map(r => r.z), [-2350, -2700, -2980]);
	for (let i = 0; i < 3; i++) {
		for (let x = -2800; x <= 1800; x += 50) {
			const h = ridgeHeight(i, x);
			assert.ok(h >= RIDGES[i].hMin && h <= RIDGES[i].hMax, `${i} ${x} ${h}`);
			assert.ok(Math.abs(ridgeHeight(i, x + 10) - h) < 25, `${i} ${x}`);
		}
		assert.equal(ridgeHeight(i, 2400), 0);
		assert.equal(ridgeHeight(i, -3300), 0);
	}
	const sum = i => { let s = 0; for (let x = -2800; x <= 1800; x += 50) s += ridgeHeight(i, x); return s; };
	assert.ok(sum(2) > sum(0));
});

test('the land ends in rounded capes: the front edge pulls back over the last 300 m', () => {
	assert.equal(landFrontZ(0), coastZ(0));
	assert.equal(landFrontZ(2800), coastZ(2800));
	assert.ok(Math.abs(landFrontZ(3100) - (coastZ(2800) - 300)) < 1e-9);
	assert.ok(landFrontZ(2950) < coastZ(2950));
	assert.equal(landFrontZ(-3000), landFrontZ(3000));
	// 岬の丸みは前から後ろへ単調に引く
	for (let x = 2800; x < 3100; x += 10) assert.ok(landFrontZ(x + 10) <= landFrontZ(x));
});

/** 点が多角形の内か（光線を横に飛ばして数える） */
function inside(pts, x, z) {
	let c = false;
	for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
		const [xi, zi] = pts[i], [xj, zj] = pts[j];
		if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
	}
	return c;
}

test('the land outline holds the city, leaves the river open and stops at the coast', () => {
	const land = landOutline();
	for (const [x, z] of [[0, -1600], [2000, -1400], [-2500, -1300], [riverX(-2600), -2600]]) assert.ok(inside(land, x, z), `${x} ${z}`);
	for (const [x, z] of [[riverX(-1600), -1600], [riverX(-2200), -2200], [0, -1200], [3050, -1250]]) assert.ok(!inside(land, x, z), `${x} ${z}`);
});

test('the sea outline covers the bay, the ship lane and the river, and stays off the land', () => {
	const sea = seaOutline();
	assert.equal(SEA_HALF, 3000);
	for (const [x, z] of [[0, 0], [1300, SHIP_LANE.z], [-1300, SHIP_LANE.z], [riverX(-1800), -1800], [2900, 2900]]) assert.ok(inside(sea, x, z), `${x} ${z}`);
	for (const [x, z] of [[0, -1600], [2000, -1400], [riverX(-2600), -2600], [riverX(-1800) + 80, -1800]]) assert.ok(!inside(sea, x, z), `${x} ${z}`);
});

test('the arch is a parabola from the deck at both ends to 34 m above it in the middle', () => {
	const xc = (ARCH.x0 + ARCH.x1) / 2;
	assert.equal(archY(ARCH.x0), ARCH.deckY);
	assert.equal(archY(ARCH.x1), ARCH.deckY);
	assert.equal(archY(xc), ARCH.deckY + ARCH.rise);
});

test('the shore road climbs onto the arch deck over 60 m ramps and is level elsewhere', () => {
	const xc = (ARCH.x0 + ARCH.x1) / 2;
	assert.equal(roadLift(xc), ARCH.deckY - LAND_Y);
	assert.equal(roadLift(ARCH.x0 - 10), ARCH.deckY - LAND_Y);
	assert.equal(roadLift(ARCH.x1 + 10), ARCH.deckY - LAND_Y);
	assert.ok(Math.abs(roadLift(ARCH.x1 + 40) - (ARCH.deckY - LAND_Y) / 2) < 1e-9);
	assert.equal(roadLift(ARCH.x0 - 70), 0);
	assert.equal(roadLift(0), 0);
	assert.equal(roadLift(-2000), 0);
});

test('each arch rib carries a row of lights that sits on the rib', () => {
	const l = archLights();
	assert.equal(ARCH_RIB_DZ, 9);
	for (const dz of [-ARCH_RIB_DZ, ARCH_RIB_DZ]) {
		const rib = l.filter(p => p.z === ARCH.z + dz);
		assert.ok(rib.length >= 17 && rib.length <= 24, rib.length);
	}
	assert.equal(l.length, l.filter(p => Math.abs(p.z - ARCH.z) === ARCH_RIB_DZ).length);
	for (const p of l) {
		assert.ok(p.x >= ARCH.x0 && p.x <= ARCH.x1);
		assert.ok(Math.abs(p.y - (archY(p.x) + 1)) < 1e-9);
	}
});

test('each ridge sways at most 60 m back and forth around its line, and the three never touch', () => {
	for (let i = 0; i < 3; i++) {
		for (let x = -3400; x <= 2600; x += 25) {
			assert.ok(Math.abs(ridgeZ(i, x) - RIDGES[i].z) <= 60 + 1e-9, `${i} ${x}`);
			if (i > 0) assert.ok(ridgeZ(i, x) < ridgeZ(i - 1, x) - 100, `${i} ${x}`);
		}
	}
});

test('village light cell ids stay positive over the whole mountain curtain (hash() clamps negatives to 0)', () => {
	const { cellW, kx, offset } = VILLAGE_CELL;
	// 灯りの出る高さ（陸の面より上）では縦のます目の番号は 0 以上なので、一番小さい番号は高さ 0 の所
	for (let x = MOUNTAIN_X[0]; x <= MOUNTAIN_X[1]; x += 1) {
		const id = Math.floor(x / cellW) * kx + offset;
		assert.ok(id > 0, `x=${x} id=${id}`);
	}
});

test('tree seeds stay in 0..1 on both banks, so the left bank is not darker', () => {
	const t = treeRow();
	for (const p of t) assert.ok(p.seed >= 0 && p.seed < 1, `${p.x} ${p.seed}`);
	const mean = a => a.reduce((s, p) => s + p.seed, 0) / a.length;
	const left = t.filter(p => p.x < RIVER.x), right = t.filter(p => p.x > RIVER.x);
	assert.ok(Math.abs(mean(left) - mean(right)) < 0.1, `${mean(left)} ${mean(right)}`);
});

test('the coast bow is one pair of numbers that the shaders read too', () => {
	assert.deepEqual(COAST, { z0: -1325, bow: 0.000025 });
	for (const x of [-2600, -300, 0, 1800]) assert.equal(coastZ(x), COAST.z0 + COAST.bow * x * x);
});

test('the inner bridge roads run on painted streets with no building standing on them', () => {
	for (const z of INNER_BRIDGES) {
		// 陸の道の筋（ROAD_GRID.z おき、筋の中心は半周期ずれ）の上を通る
		assert.equal((((z - ROAD_GRID.z / 2) % ROAD_GRID.z) + ROAD_GRID.z) % ROAD_GRID.z, 0, `${z}`);
		const cx = riverX(z);
		const strip = { x0: cx - INNER_ROAD.half, x1: cx + INNER_ROAD.half, z0: z - INNER_ROAD.side, z1: z + INNER_ROAD.side };
		const hit = cityLayout().map(footprint).filter(f => f.x0 < strip.x1 && strip.x0 < f.x1 && f.z0 < strip.z1 && strip.z0 < f.z1);
		assert.deepEqual(hit, [], `${z}`);
	}
});

test('the inner bridge road reservation only removes the buildings standing on those roads', () => {
	const n = cityLayout().filter(b => !isPort(b)).length;
	assert.ok(n >= 600, n);
	assert.deepEqual(cityLayout().filter(b => b.kind === 'spire').map(b => b.h), [235, 270, 205]);
});

test('sheds, container stacks and cranes have no lit windows; buildings do', () => {
	for (const kind of ['shed', 'stack', 'crane']) assert.equal(hasWindows({ kind }), false, kind);
	for (const kind of ['box', 'round', 'step', 'slant', 'spire']) assert.equal(hasWindows({ kind }), true, kind);
});

const EYE1 = { x: 0, y: 1.55, z: 4 };
const EYE2 = { x: 0, y: 4.45, z: 3 };

test('straight ahead the ridges stand about 4 to 10 degrees above the eye', () => {
	for (const eye of [EYE1, EYE2]) {
		const el = ridgeElevation(0, -1, eye) * 180 / Math.PI;
		assert.ok(el > 4 && el < 10, `${eye.y} ${el}`);
	}
});

test('toward the open sea on the right (past the ridge end) the horizon is flat', () => {
	// x = 2500 で稜線は海に落ちている（ridgeHeight = 0）
	const dx = 2700, dz = -2400, n = Math.hypot(dx, dz);
	assert.ok(ridgeElevation(dx / n, dz / n, EYE1) < 0.005);
});

test('the sun is cleared of the ridges only once it is above the silhouette in its own direction', () => {
	for (const az of [-0.45, -0.1, 0.2, 0.38]) {
		const dx = Math.sin(az), dz = -Math.cos(az);
		const ridge = ridgeElevation(dx, dz, EYE2);
		const dir = el => ({ x: dx * Math.cos(el), y: Math.sin(el), z: dz * Math.cos(el) });
		assert.equal(ridgeClear(dir(ridge - 0.03), EYE2), 0, `${az} below`);
		assert.equal(ridgeClear(dir(ridge + 0.03), EYE2), 1, `${az} above`);
		const mid = ridgeClear(dir(ridge), EYE2);
		assert.ok(mid > 0 && mid < 1, `${az} ${mid}`);
	}
	// 日が地平線より下なら 0、高く上がれば 1
	assert.equal(ridgeClear({ x: 0, y: -0.1, z: -0.995 }, EYE1), 0);
	assert.equal(ridgeClear({ x: 0, y: 0.8, z: -0.6 }, EYE1), 1);
});

test('the moon low over the right (az 32 degrees) is behind the ridges at 2.3 degrees and clear of them at 8', () => {
	const az = 32 * Math.PI / 180;
	const dir = d => { const el = d * Math.PI / 180; return { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: -Math.cos(az) * Math.cos(el) }; };
	assert.equal(ridgeClear(dir(2.3), EYE1), 0);
	assert.equal(ridgeClear(dir(8), EYE1), 1);
});
