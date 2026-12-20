/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, floor, fract, hash, cameraPosition, clamp, dot, float, length, max, mix, normalWorld, normalize, positionLocal, positionWorld, pow, sin, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { createRng } from '../../logic/rng.js';
import { aerialPerspective, cityAir } from './air.js';
import { Facades } from './facades.js';

// 雲、陸地、大気、水面で共用する周期ノイズ。近くの薄雲には細かい周波数も残す。
export function weatherMap() {
	const size = 512;
	const pixels = new Uint8Array(4 * size * size);
	const rng = createRng(96301);
	const grid = Float32Array.from({ length: size * size }, () => rng() - 0.5);
	const smooth = x => x * x * (3 - 2 * x);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const offset = (y * size + x) * 4;
			let n = 0, fine = 0;
			for (let i = 0; i < 7; i++) {
				const cells = 4 << i;
				const u = x * cells / size, v = y * cells / size;
				const fx = Math.floor(u), fy = Math.floor(v);
				const a = smooth(u - fx), b = smooth(v - fy);
				const r = fy * size, s = ((fy + 1) % cells) * size;
				const next = (fx + 1) % cells;
				const sample = (1 - b) * ((1 - a) * grid[r + fx] + a * grid[r + next]) +
					b * ((1 - a) * grid[s + fx] + a * grid[s + next]);
				n += sample * 0.57 ** i;
				if (i > 1) fine += sample * 0.7 ** (i - 2);
			}
			pixels[offset] = THREE.MathUtils.clamp(128 + 173 * n, 0, 255);
			pixels[offset + 1] = THREE.MathUtils.clamp(128 + 148 * fine, 0, 255);
			pixels[offset + 2] = rng() * 255;
			pixels[offset + 3] = 255;
		}
	}
	const tex = new THREE.DataTexture(pixels, size, size);
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.magFilter = THREE.LinearFilter;
	tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	tex.needsUpdate = true;
	return tex;
}

function heavens(parent, u, field) {
	const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
	mat.colorNode = Fn(() => {
		const dir = normalize(positionLocal);
		const up = smoothstep(-0.065, 0.345, dir.y);
		const horizon = mix(u.horizon, u.zenith, up);
		const distance = max(dot(dir, u.sun), 0);
		// 木の葉が太陽を横切るとき、数画素の白い芯が急に現れないよう
		// タッチ端末では芯の照度を抑えて周囲の空へなだらかに広げる。
		const disc = u.mobile ? smoothstep(0.99946, 0.99999, distance).mul(1.06) : smoothstep(0.99987, 0.99994, distance).mul(10);
		const solar = pow(distance, 21).mul(0.15).add(pow(distance, 480).mul(0.88)).add(disc);
		const tile = uv().mul(vec2(472, 236));
		const index = floor(tile.x).add(floor(tile.y).mul(472));
		const offset = vec2(hash(index.add(19)), hash(index.add(451)));
		const star = length(fract(tile).sub(offset.mul(0.68).add(0.16)));
		const rays = pow(max(float(0), float(1).sub(star.mul(5.1))), 4);
		const stars = rays.mul(pow(hash(index), 9)).mul(mix(u.stars.mul(1.12), 1.35, u.orbit));
		const aureole = pow(distance, 6.4).mul(u.sunset).mul(0.26).mul(float(1).sub(smoothstep(0.081,0.245,dir.y)));
		const light = vec3(1, 0.71, 0.41).mul(solar).mul(u.day).add(vec3(2, 0.75, 0.21).mul(aureole));
		const sky = horizon.mul(float(1).sub(u.sunset.mul(0.21))).add(stars.mul(smoothstep(0.09, 0.43, dir.y))).add(light);
		const flow = u.air.flow;
		const p = dir.xz.div(max(dir.y.add(0.11), 0.1)).mul(0.092).add(flow).add(vec2(0.34, -0.21));
		const cloud = texture(field, p);
		const wisps = texture(field, p.mul(2.73).add(cloud.g.mul(0.095)));
		const cirrus = texture(field, p.mul(vec2(4.9, 11.4)).add(wisps.r.mul(0.12)));
		const fold = cloud.r.mul(0.64).add(wisps.g.mul(0.23)).add(cirrus.r.mul(0.13)).add(u.cloud.mul(0.5));
		const coverage = smoothstep(0.37, 0.77, fold);
		const clouds = mix(u.zenith, u.horizon, wisps.r.mul(0.62)).add(u.day.mul(0.19)).mul(cloud.r.add(0.41)).add(light.mul(float(1.48).sub(fold)));
		const haze = mix(clouds, vec3(1.54,0.54,0.26).mul(fold).add(u.zenith.mul(0.22)), u.sunset.mul(0.83).mul(float(1).sub(smoothstep(0.15, 0.28, dir.y))));
		const line = smoothstep(-0.019,0.135,dir.y);
		const veil = mix(u.horizon,vec3(0.069,0.137,0.212),float(1).sub(u.day).mul(0.42));
		const nearSky = mix(sky, haze, coverage.mul(float(1).sub(u.orbit)).mul(0.73).mul(line));
		const air = mix(nearSky,veil.add(light),float(1).sub(line).mul(float(1).sub(u.orbit)).mul(0.79));
		// 大気の薄い青い縁は視点と惑星の中心を結ぶ角度から求める。
		const world = u.planet.sub(cameraPosition);
		const tangent = length(dir.mul(dot(dir, world)).sub(world)).sub(1740);
		const halo = pow(float(1).sub(smoothstep(0, 206, tangent)), 3).mul(0.052)
			.add(pow(float(1).sub(smoothstep(0, 38, tangent)), 3).mul(0.21));
		const scatter = mix(vec3(0.08,0.44,1.27),vec3(2,0.77,0.39),u.sunset).mul(halo).mul(smoothstep(0, 3000, dot(world, dir))).mul(float(1).sub(u.cloud.mul(0.85)));

		// 惑星の外側に沿う光のカーテンと、遠い雲の内側の放電。
		const curtain = sin(dir.x.mul(6.4).add(u.auroraTime)).mul(0.085).add(0.345);
		const folds = texture(field, vec2(dir.x.mul(1.84), dir.y.mul(0.11).add(u.auroraTime.mul(0.13))));
		const aurora = float(1).sub(smoothstep(0, 0.09, abs(dir.y.sub(curtain).sub(folds.r.mul(0.07)))));
		const green = mix(vec3(0.17, 0.07, 0.34), vec3(0.025, 0.61, 0.46), folds.r);
		const lightning = texture(field, vec2(dir.y.mul(1.3), 0.27));
		const arc = abs(dir.x.sub(0.15).add(dir.y.mul(0.15)).add(lightning.r.mul(0.16)).add(lightning.b.mul(0.009)));
		const bolt = float(1).sub(smoothstep(0.001, 0.005, arc)).mul(smoothstep(0.06, 0.16, dir.y)).mul(float(1).sub(smoothstep(0.36, 0.43, dir.y)));
		return air.add(scatter).add(green.mul(aurora).mul(folds.g).mul(u.aurora)).add(vec3(0.78, 0.84, 1).mul(u.flash).mul(bolt.mul(15).add(cloud.r)));
	})();
	const dome = new THREE.Mesh(new THREE.SphereGeometry(6900, 48, 32), mat);
	dome.renderOrder = 900;
	dome.frustumCulled = false;
	parent.add(dome);
	return dome;
}

function bluePlanet(parent, u, field) {
	const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
	mat.colorNode = Fn(() => {
		const N = normalWorld;
		const V = normalize(cameraPosition.sub(positionWorld));
		const coordinates = uv().mul(vec2(3, 1.5));
		const base = texture(field, coordinates);
		const continent = texture(field, coordinates.mul(2.95).add(base.g.mul(0.046)));
		const land = smoothstep(0.54, 0.57, base.r.mul(0.68).add(continent.r.mul(0.25)).add(continent.g.mul(0.07)));
		const water = mix(vec3(0.002, 0.021, 0.074), vec3(0.015, 0.17, 0.32), base.r);
		const rock = mix(vec3(0.075, 0.118, 0.104), vec3(0.42, 0.39, 0.32), continent.g);
		const lat = vec2(uv().x.mul(6).add(u.time.mul(0.000037)), uv().y.mul(5));
		// 縞状の雲が二つの渦を回り込む。雲の流れは地表の夜景から独立させる。
		const curl = (x,y) => {
			const v = lat.sub(vec2(x,y));
			return vec2(v.y,v.x.negate()).div(dot(v,v).mul(98).add(1));
		};
		const jet = lat.add(curl(2.16,2.97).mul(1.23)).sub(curl(2.42,3.21))
			.add(sin(lat.yx.mul(vec2(13,8))).mul(vec2(0.04,0.097)));
		const weather = texture(field, jet.add(continent.r.mul(0.038)));
		const wisps = texture(field, jet.mul(vec2(2.57,5.11)).add(weather.rg.mul(0.124)));
		const jets = texture(field,jet.mul(vec2(5.7,13.2)).add(wisps.rg.mul(0.113)));
		const clouds = smoothstep(0.488, 0.708, weather.r.mul(0.54).add(wisps.r.mul(0.325)).add(jets.g.mul(0.135)));
		const daylight = smoothstep(-0.29, 0.71, dot(N, normalize(vec3(-0.15, 0.71, -1.2))));
		const edge = float(1).sub(clamp(dot(N, V), 0, 1));
		const earth = mix(mix(water, rock, land), vec3(0.66, 0.74, 0.8), clouds.mul(0.86));
		// 山脈と海岸の近くに小さな灯りが群れをなす。雲の下と昼側では見えなくなる。
		const rough = texture(field, coordinates.mul(7).add(continent.rg.mul(0.035)));
		const roads = float(1).sub(smoothstep(0.001, 0.032, abs(rough.r.sub(0.52))));
		const settlement = smoothstep(0.43, 0.78, continent.r.mul(0.47).add(rough.g.mul(0.53)));
		const lights = coordinates.mul(1450);
		const density = hash(floor(lights.x).add(floor(lights.y).mul(4481)));
		const district = texture(field, coordinates.mul(18).add(rough.rg.mul(0.035)));
		const harbors = smoothstep(0.39, 0.85, district.r);
		const roadsLit = roads.mul(0.77).add(pow(district.g, 4).mul(1.19));
		const coast = float(1).sub(smoothstep(0.0004,0.018,abs(base.r.mul(0.73).add(continent.r.mul(0.27)).sub(0.54))));
		const coastalLights = coast.mul(harbors).mul(rough.g).mul(density.mul(1.6).add(0.17)).mul(float(1).sub(clouds));
		const cities = smoothstep(0.37, 0.65, base.r).mul(settlement).mul(harbors).mul(roadsLit)
			.mul(pow(density, 5).mul(4.1).add(0.17)).add(coastalLights)
			.mul(float(1).sub(daylight.mul(0.94))).mul(float(1).sub(u.day.mul(0.93))).mul(float(1).sub(clouds.mul(0.83)));
		const night = earth.mul(daylight.mul(0.32).add(0.039)).add(vec3(0.005, 0.015, 0.031))
			.add(vec3(2.52, 0.948, 0.224).mul(cities).mul(mix(0.765,1.1,u.orbit)));
		const rim = vec3(0.021, 0.287, 1.04).mul(pow(edge, 5).mul(0.89)).add(vec3(0.34, 0.73, 1).mul(pow(edge, 21).mul(0.76)));
		const elevation = V.y.negate();
		const column = float(1).sub(smoothstep(0.014,0.28,elevation));
		const veil = smoothstep(0.112, 0.328, elevation);
		const wind = texture(field, vec2(V.x.mul(0.47), elevation.mul(5.73)).add(u.time.mul(0.00022))).r;
		const nearAir = mix(mix(u.horizon, u.zenith, smoothstep(-0.065,0.345,elevation)),
			mix(vec3(0.98,0.38,0.21), vec3(0.14,0.248,0.397), smoothstep(0.085,0.24,elevation.add(wind.mul(0.047)))), u.sunset);
		const sunsetRim = vec3(2.26, 0.881, 0.352).mul(pow(edge,8)).mul(u.sunset).mul(veil);
		const haze = u.cloud.mul(0.76).add(u.day.mul(0.514)).add(column.mul(0.819)).mul(float(1).sub(u.orbit));
		return mix(night.add(rim.mul(float(1).sub(u.sunset.mul(0.68)))), nearAir, clamp(haze, 0, 0.995)).add(sunsetRim);
	})();
	const globe = new THREE.Mesh(new THREE.SphereGeometry(1740, 80, 48), mat);
	globe.position.set(1745, -466, -3575);
	globe.rotation.z = -0.49;
	parent.add(globe);
	return globe;
}

// 遠景だけの板にせず、軌道の高さまで上がると下面から天面へ見通せる二重の環。
function orbitalDeck(parent, u) {
	const geo = new Facades();
	const n = 240;
	const point = (i, dr, h) => {
		const a = i * 2 * Math.PI / n;
		const r = 2200 + dr;
		return [-1680 + r * Math.cos(a), 1510 + 0.4 * r * Math.sin(a) + h, -1200 + 0.916 * r * Math.sin(a)];
	};
	// 中空の居住区、補修通路、船渠の構造材を別の半径で重ねる。
	for (let i = 0; i < n; i++) {
		function band(a, b, h, height, metal, seed, start = i, end = i + 1) {
			const quad = (x, z, y, w, style) => geo.quad(point(start, x, y), point(end, x, y), point(end, z, w), point(start, z, w), metal, style, seed);
			quad(a, b, h, h, 0.3);
			quad(b, a, h + height, h + height, 0.1);
			quad(a, a, h + height, h, 1);
			quad(b, b, h, h + height, 1);
		}
		const inner = i % 9 < 2 ? -216 : -252;
		band(inner, 198, 0, 115, 0x71879a, i * 41);
		band(-151, -103, -37, 42, 0x8b9aa5, i * 17);
		band(107, 153, -24, 28, 0x8299b3, i * 12);
		band(-196, 176, -54, 22, 0x475f77, i * 37, i, i + 0.067);
		if (i % 8 === 0) band(-196, 197, -69, 163, 0x647584, i * 3, i + 0.37, i + 0.6);
		if (i % 3 === 0) {
			const [x, y, z] = point(i + 0.24, -109, -41);
			geo.block(x, y - 36, z, 8, 49, 8, 0x596972, 0, i + 31);
			geo.block(x, y - 39, z, 5, 4, 5, 0xe9934d, -1);
		}
	}
	const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
	mat.colorNode = Fn(() => {
		const info = attribute('aDetail', 'vec4');
		const seed = floor(info.w.add(0.5));
		const p = info.xy;
		const grid = p.mul(vec2(0.046, 0.036));
		const cell = floor(grid);
		const id = cell.x.add(cell.y.mul(83)).add(seed.mul(661));
		const rnd = hash(id);
		const fine = p.mul(0.095);
		const seam = abs(fract(grid).sub(0.5));
		const rib = smoothstep(0.385, 0.49, max(seam.x, seam.y));
		const strips = smoothstep(0.39, 0.491, abs(fract(grid.y.mul(0.19)).sub(0.5)));
		const panel = attribute('aTint','vec3').mul(rnd.mul(0.72).add(0.55)).mul(rib.mul(0.38).add(0.69)).mul(float(1).sub(strips.mul(0.75)));
		const frame = max(abs(fract(fine.x).sub(0.5)), abs(fract(fine.y).sub(0.5)));
		const star = hash(floor(fine.x).add(floor(fine.y).mul(97)).add(seed.mul(109)));
		const window = float(1).sub(smoothstep(0.085, 0.29, frame));
		const luminous = smoothstep(0.85, 0.98, star).mul(window).mul(smoothstep(0.53, 0.81, rnd));
		const port = smoothstep(0.794,0.966,rnd).mul(smoothstep(0.75,0.945,star)).mul(window);
		const glints = mix(vec3(0.53, 0.83, 1), vec3(1, 0.51, 0.19), hash(id.add(69))).mul(luminous.mul(1.16).add(port.mul(1.8)));
		const lit = panel.mul(u.day.mul(0.69).add(0.137)).add(glints.mul(u.lights.add(0.25)));
		const vapor = mix(vec3(0.032, 0.055, 0.086), u.zenith, u.day);
		return mix(lit, vapor, float(1).sub(u.orbit).mul(u.cloud.mul(0.41).add(0.25)));
	})();
	return geo.mesh(parent, mat);
}

function ocean(parent, u, field) {
	const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
	mat.colorNode = Fn(() => {
		// 岸と平行な長いうねりに、風で横切る短い波を重ねる。視線に沿う一直線の縞を避ける。
		const p = positionWorld.xz;
		const t = u.time;
		const waves = texture(field, vec2(p.x.mul(0.041).add(p.y.mul(0.009)), p.y.mul(0.021).sub(p.x.mul(0.003)))
			.add(vec2(t.mul(0.005), t.mul(0.0013))));
		const foam = texture(field, vec2(p.y.mul(0.038).sub(p.x.mul(0.049)), p.x.mul(0.095).add(p.y.mul(0.044)))
			.sub(t.mul(0.009)));
		const ripples = waves.g.mul(0.53).add(foam.r.mul(0.47));
		const dir = normalize(positionWorld.sub(cameraPosition));
		const reflected = texture(field, vec2(dir.x.mul(0.463).add(ripples.mul(0.092)), dir.z.mul(0.29).add(foam.g.mul(0.069))));
		const streak = smoothstep(0.49, 0.87, reflected.g).mul(ripples);
		const horizon = mix(u.horizon, u.zenith, clamp(dir.y.negate().add(waves.r.mul(0.34)), 0, 1));
		const depth = vec3(0.022, 0.113, 0.131).mul(u.day.mul(0.78).add(0.22));
		const fresnel = pow(clamp(float(1).add(dir.y).add(ripples.sub(0.5).mul(0.246)), 0, 1), 4);
		const water = mix(depth, horizon.mul(ripples.mul(0.53).add(0.21)), fresnel.mul(0.78).add(0.16));
		// 現在の視線と対岸の街灯列が交わる点を波の法線で崩して光の道にする。
		const z=positionWorld.z;
		const tilt=dir.x.div(max(0.21,abs(dir.z)));
		const meet=positionWorld.x.add(tilt.mul(abs(z.add(403)))).add(waves.g.sub(0.5).mul(8.7)).add(foam.g.mul(4.1));
		const glitter = texture(field, vec2(p.x.mul(0.214).add(p.y.mul(0.07)), p.y.mul(0.087)).add(foam.g.mul(0.056)).add(t.mul(0.017)));
		const arc=abs(fract(meet.div(21).add(0.5)).sub(0.5));
		const land=smoothstep(-72,-45,meet).mul(float(1).sub(smoothstep(216,254,meet)));
		const mask=land.mul(smoothstep(0.16,0.45,dir.z.negate())).mul(0.22);
		const hand=positionWorld.z.add(dir.z.div(max(0.18,dir.x)).mul(float(255).sub(positionWorld.x)))
			.add(waves.g.sub(0.5).mul(17)).add(glitter.g.mul(10));
		const crossing=texture(field,vec2(hand.mul(0.0041),glitter.g.mul(0.17))).r;
		const gate=smoothstep(-404,-371,hand).mul(float(1).sub(smoothstep(-305,-261,hand)));
		const pier=gate.mul(smoothstep(0.37,0.924,dir.x)).mul(smoothstep(0.49,0.87,crossing)).mul(0.38);
		const strand=float(1).sub(smoothstep(0.001,0.179,arc));
		const shimmer=smoothstep(0.36,0.871,glitter.g.mul(0.58).add(waves.r.mul(0.42)));
		const shore=smoothstep(-420,-405,z).mul(float(1).sub(smoothstep(-382,-272,z)));
		const glints=mix(vec3(0.091,0.346,0.48),vec3(1.53,0.61,0.176),smoothstep(0.34,0.62,reflected.r));
		const lanterns=glints.mul(strand.mul(mask).add(pier).add(0.018)).mul(shimmer).mul(shore).mul(u.lights).mul(u.touring);
		// 係留灯は埠頭に近づくと短い波の稜線にだけ映る。
		const crests = smoothstep(0.49, 0.82, glitter.g.mul(0.82).add(foam.g.mul(0.18)));
		const broken = crests.mul(0.81).add(0.21);
		const lit = water.add(lanterns.mul(broken)).add(vec3(0.88, 0.58, 0.32).mul(u.lights).mul(streak).mul(float(1).sub(u.orbit)).mul(broken).mul(0.296))
			.add(vec3(0.011, 0.049, 0.089).mul(u.orbit).mul(waves.r))
			.add(vec3(0.067, 0.24, 0.54).mul(smoothstep(1400, 1870, length(positionWorld.xz))).mul(u.orbit));
		return aerialPerspective(u, lit, dir.negate(), length(cameraPosition.sub(positionWorld)), float(1));
	})();
	const sea = new THREE.Mesh(new THREE.CircleGeometry(1890, 140), mat);
	sea.rotation.x = -Math.PI / 2;
	sea.position.y = -76;
	parent.add(sea);
	// 軌道まで出た時に見える大気の縁と雲海。低空では描画しない。
	const atmosphere = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
	const p = positionWorld.xz;
	const r = length(p);
	const drift = u.time.mul(0.00028);
	const fieldA = texture(field, p.mul(0.00049).add(drift));
	const fieldB = texture(field, p.mul(0.0011).add(fieldA.rg.mul(0.105)).sub(drift));
	const vapor = fieldA.g.mul(0.31).add(fieldB.r.mul(0.39)).add(fieldB.g.mul(0.3));
	const cirrus = smoothstep(0.31,0.89,vapor).mul(smoothstep(180,1280,r)).mul(float(1).sub(smoothstep(1200,1410,r)));
	const outer = float(1).sub(smoothstep(1886,1990,r));
	const edge = smoothstep(1828,1892,r).mul(outer);
	const halo = pow(max(0,float(1).sub(abs(r.sub(1889)).div(34))),2.7);
	atmosphere.colorNode = mix(vec3(0.078,0.158,0.244),vec3(0.66,0.74,0.87),u.day)
		.add(vec3(0.088,0.39,0.94).mul(edge)).add(vec3(0.62,0.76,1).mul(halo));
	atmosphere.opacityNode = clamp(cirrus.mul(0.63).add(edge.mul(0.64)).add(halo.mul(0.45)),0,1).mul(u.orbit);
	const air = new THREE.Mesh(new THREE.RingGeometry(180,2016,144,38), atmosphere);
	air.rotation.x = -Math.PI / 2;
	const vertices = air.geometry.attributes.position;
	for (let i=0; i<vertices.count; i++) {
		const d = Math.hypot(vertices.getX(i),vertices.getY(i));
		vertices.setZ(i, 219 - THREE.MathUtils.smoothstep(d, 704, 1730)*294);
	}
	parent.add(air);
	return air;
}

function shootingStars(parent) {
	const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
	mat.colorNode = vec3(1.12, 1.48, 1.8);
	mat.opacityNode = pow(uv().x, 2).mul(float(1).sub(abs(uv().y.sub(0.5)).mul(2)));
	const trails = new THREE.InstancedMesh(new THREE.PlaneGeometry(), mat, 12);
	trails.frustumCulled = false;
	parent.add(trails);
	const pose = new THREE.Object3D();
	return event => {
		trails.visible = Boolean(event);
		if (!event) return;
		for (let i = 0; i < 12; i++) {
			const t = (event.progress * (11 + i % 5) + i * 0.618) % 1;
			const dx = 630 + i * 27;
			const y = 680 + (i * 107) % 460 - t * 560;
			pose.position.set(i * 183 - 1350 + t * dx, y, -1720 + i * 23);
			pose.rotation.z = -Math.atan2(560, dx);
			pose.scale.set(Math.sin(t * Math.PI) * 156, 4.2, 1);
			pose.updateMatrix();
			trails.setMatrixAt(i, pose.matrix);
		}
		trails.instanceMatrix.needsUpdate = true;
	};
}

export function createOrbit(parent, u, sources, fixed = null) {
	const field = u.field;
	const mist = cityAir(parent,u,field,sources);
	const dome = heavens(parent, u, field);
	const globe = bluePlanet(parent, u, field);
	const deck = orbitalDeck(parent, u);
	deck.name = 'HATARIA / orbital deck';
	fixed?.push(deck);
	const air = ocean(parent, u, field);
	const stars = shootingStars(parent);
	return {
		update(camera, events, reduceMotion) {
			mist(camera);
			dome.position.copy(camera.position);
			const narrow = 1-THREE.MathUtils.smoothstep(camera.aspect,0.57,1.45);
			u.planet.value.set(1685-454*narrow,-447+98*narrow,-3575);
			globe.position.copy(u.planet.value);
			air.visible = u.orbit.value > 0.015;
			stars(reduceMotion ? null : events.find(e => e.kind === 'meteors'));
		},
	};
}
