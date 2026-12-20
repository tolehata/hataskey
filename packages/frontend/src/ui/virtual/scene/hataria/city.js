/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { cityLighting } from '../../logic/hataria-districts.ts';
import { eventsAt } from '../../logic/hataria-events.ts';
import { cityMap, bakeCityMap } from './light-field.js';
import { buildStreets } from './streets.js';
import { buildArchitecture } from './architecture.js';
import { facadeMaterial } from './facades.js';
import { createStreetLife } from './street-life.js';
import { createOrbit, weatherMap } from './orbit.js';
import { createHaze, createGardenMist } from './air.js';
import { createTour } from './tour.js';
import { createTraffic } from './traffic.js';
import { cityVisibility, showCityPass } from '../city-visibility.js';

const { smoothstep } = THREE.MathUtils;
const space = new THREE.Color(0x020612);
const marine = new THREE.Color(0x071629);
const afterglow = new THREE.Color(0x44627a);
const duskTint = new THREE.Color(0x354f7b);
const apricot = new THREE.Color(0xff793f);

export function createOrbitalCity(options) {
	const stages = buildOrbitalCity(options);
	let stage = stages.next();
	while (!stage.done) stage = stages.next();
	return stage.value;
}

export function* buildOrbitalCity({ scene, camera, quality, reduceMotion, mobile = false }) {
	const root = new THREE.Group();
	root.name = 'HATARIA city';
	scene.add(root);
	const previousFog = scene.fog;
	const fog = new THREE.FogExp2(0x1e3451, 0.00125);
	scene.fog = fog;
	const u = {
		mobile,
		field: weatherMap(), air: createHaze(), tourMeshes: [],
		blocks:cityMap(), touring:uniform(0), zenith: uniform(new THREE.Color()), horizon: uniform(new THREE.Color()), sun: uniform(new THREE.Vector3()),
		day: uniform(0), lights: uniform(0), cloud: uniform(0), stars: uniform(0), time: uniform(0), orbit: uniform(0),
		sunset: uniform(0), flash: uniform(0), shade: uniform(0), shipX: uniform(0), aurora: uniform(0), auroraTime: uniform(0),
		planet: uniform(new THREE.Vector3(1745,-466,-3575)), switchOn: uniform(0), switchAmount: uniform(0),
	};
	let disposed = false;
	let architecture, streets, traffic, streetLife, orbit, tour;
	const fixed = mobile ? [] : null;
	const passes = mobile ? [] : null;
	const groundMaterial = facadeMaterial(u);
	try {
		yield;
		architecture = yield* buildArchitecture(root, groundMaterial, passes);
		yield;
		const aerials = bakeCityMap(root, u.blocks);
		streets = buildStreets(root, u, groundMaterial, passes);
		streets.sources.push(...aerials);
		traffic = createTraffic(root, groundMaterial, facadeMaterial(u, true), fixed);
		yield;
		streetLife = createStreetLife(root, groundMaterial, u, quality);
		orbit = createOrbit(root, u, streets.sources, fixed);
		tour = createTour(root);
	} finally {
		// 画面を閉じて組み立てを中断した場合も、途中まで作った街と地図を片付ける。
		if (!tour) dispose();
	}

	// 高架・橋脚・軌道は全長が長い。画面外の区間だけを省き、池に映る区間は残す。
	const cull = fixed ? cityVisibility(fixed, 20, true, passes) : null;
	function update(_dtMs, ctx, { viewMs, serverMs }) {
		reduceMotion = ctx.reduceMotion ?? reduceMotion;
		const { sky, hour, weather } = ctx;
		const { fog: density, lights } = cityLighting(hour, sky);
		const events = eventsAt(serverMs, sky, weather);
		const time = reduceMotion ? 0 : ctx.timeSec;
		const { train, liner } = traffic(time, events, quality);
		const altitude = sky.sunElevation * 0.83;
		const azimuth = THREE.MathUtils.clamp((hour - 12) * -0.021, -0.78, 0.78);
		const sun = u.sun.value.set(Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), -Math.cos(azimuth) * Math.cos(altitude));
		const district = tour(camera, reduceMotion ? null : viewMs, events, liner, sun, fog.color);

		const high = smoothstep(camera.position.y, 243, 820);
		u.touring.value = viewMs==null ? 0 : smoothstep(camera.position.length(),7.25,32);
		streets.update(camera);
		cull?.(camera);
		u.orbit.value = high;
		u.day.value = sky.capsuleDay;
		u.lights.value = lights;
		u.time.value = time;
		u.cloud.value = sky.overcast ?? 0;
		u.stars.value = sky.starAlpha;
		u.zenith.value.setRGB(...sky.skyTop, THREE.SRGBColorSpace).lerp(space, high);
		u.horizon.value.setRGB(...sky.skyHorizon, THREE.SRGBColorSpace).lerp(space, high * 0.86);
		// 市街地の灯りが低層の湿気に回り込む。空と惑星の色には混ぜない。
		const night = (1 - u.day.value) * (1 - high);
		const twilight = Math.exp(-(((hour - 18.21) / 0.82) ** 2)) * (1 - high) * (1 - u.cloud.value);
		u.lights.value = lights + (1 - lights) * twilight * 0.62;
		u.zenith.value.lerp(marine, night * 0.92).lerp(duskTint, twilight * 0.94);
		u.horizon.value.lerp(afterglow, night * 0.84).lerp(apricot, twilight * 0.79);
		u.sunset.value = twilight;
		const street = streetLife(camera, time);

		const aurora = events.find(e => e.kind === 'aurora');
		const wave = events.find(e => e.kind === 'lights');
		const storm = events.find(e => e.kind === 'storm');
		const shade = liner ? 1 - smoothstep(Math.abs(liner.x), 235, 540) : 0;
		u.shade.value = shade;
		u.air.update(u, fog, density);
		u.shipX.value = liner?.x ?? 0;
		u.aurora.value = aurora ? smoothstep(Math.sin(aurora.progress * Math.PI), 0, 0.22) : 0;
		u.auroraTime.value = aurora && !reduceMotion ? aurora.progress * 5.5 : 0;
		u.switchOn.value = (wave?.progress ?? 0) * 1.23;
		u.switchAmount.value = wave ? smoothstep(Math.sin(wave.progress * Math.PI), 0, 0.49) : 0;
		// 遠雷は雲がゆっくり明るくなる程度にとどめる。縦長の庭園では木の隙間を発光させない。
		u.flash.value = 0;
		if (storm && !reduceMotion && high < 0.5) {
			const t = storm.progress * 20;
			const distance = Math.min(Math.abs(t - 3.1), Math.abs(t - 9.8), Math.abs(t - 16.3));
			// 横向き端末でも樹冠の隙間に稲光を出さない。街の上空では雲が緩く明るくなる。
			const visible = mobile ? 0.22 * u.touring.value : smoothstep(camera.aspect, 0.76, 1.37);
			u.flash.value = 0.074 * visible * (1 - smoothstep(distance, 0, 1.44));
		}
		architecture(camera, quality, time);
		orbit.update(camera, events, reduceMotion);
		return { events, district, train, liner, shade, sun, passer: street?.passer, cafe: street?.cafe, tire: street?.tire, beacons:streets.sources, touring:u.touring.value };
	}

	function dispose() {
		if (disposed) return;
		disposed = true;
		scene.remove(root);
		if (scene.fog === fog) scene.fog = previousFog;
		const materials = new Set([groundMaterial]);
		root.traverse(obj => {
			if (!obj.isMesh) return;
			if (obj.isInstancedMesh) obj.dispose();
			obj.geometry.dispose();
			materials.add(obj.material);
		});
		for (const material of materials) material.dispose();
		u.blocks.dispose();
		u.field.dispose();
	}

	function reflecting(active) {
		if (passes) showCityPass(passes, active);
	}
	return { update, dispose, reflecting, tourMeshes: u.tourMeshes, createMist: parent => createGardenMist(parent, u, quality) };
}
