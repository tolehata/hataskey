/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { Fn, If, abs, cameraPosition, cameraViewMatrix, clamp, cos, dot, float, length, max, mix, normalize, positionWorld, pow, reflect, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { copyView } from '../camera-rig.js';
import { fixtures } from './bank.js';
import { splash } from './rain.js';

// 水平方向に長く、いくつもの細い峰を結ぶ風波。整数周期を重ねて勾配と波高を別々に記録する。
function capillaryField() {
	const n = 512;
	const slope = new Float32Array(n * n * 3);
	const sine = Float32Array.from({ length: n }, (_, i) => Math.sin(i * Math.PI * 2 / n));
	let seed = 167892;
	const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
	for (let i = 0; i < 56; i++) {
		const f = 5 * Math.pow(26, random());
		const x = Math.round(f * (random() - 0.5) * 0.72);
		const z = Math.round(f * (0.81 + 0.32 * random()));
		const phase = Math.round(random() * n);
		const amplitude = 0.22 * Math.pow(24 / f, 0.18);
		for (let y = 0, j = 0; y < n; y++) {
			let p = phase + y * z;
			for (let k = 0; k < n; k++, j += 3, p += x) {
				const v = sine[p & 511] * amplitude;
				slope[j] += v * x / f * 4;
				slope[j + 1] += v;
				slope[j + 2] += sine[(p + 128) & 511] * amplitude;
			}
		}
	}
	const data = new Uint8Array(n * n * 4);
	for (let j = 0, i = 0; j < data.length; j += 4, i += 3) {
		for (let k = 0; k < 3; k++) data[j + k] = THREE.MathUtils.clamp(128 + slope[i + k] * 45, 0, 255);
		data[j + 3] = 255;
	}
	const tex = new THREE.DataTexture(data, n, n);
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.magFilter = THREE.LinearFilter;
	tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	return tex;
}

// 撮影したときの投影行列も保存する。更新を間引いたコマでも、視点を振ると水面の中の街が同じ方向へ動く。
function surface(target, u) {
	const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
	const surfaceColor = Fn(() => {
		const p = positionWorld.xz;
		const t = u.time;
		const one = float(1);
		const wave = (x, z, speed) => sin(dot(p, vec2(x, z)).add(t.mul(speed)));
		const a = wave(2.8, 8.9, -1.42);
		const b = wave(12.7, -3.9, 1.73);
		const c = wave(-8.3, 22.5, -2.27);
		const d = wave(33.6, 16.4, 2.76);
		const current = vec2(a.mul(0.31).add(b).sub(c.mul(0.18)), a.sub(b.mul(0.3)).add(c.mul(0.55)).add(d.mul(0.27)));
		const small = texture(u.field, p.mul(vec2(0.32, 0.29)).add(vec2(0.011, 0.048).mul(t))).rgb.sub(0.5);
		const cross = texture(u.field, vec2(p.x.sub(p.y.mul(0.28)), p.y.add(p.x.mul(0.22))).mul(0.175)
			.add(vec2(0.018, -0.026).mul(t))).rgb.sub(0.5);
		const grain = small.mul(0.68).add(cross.mul(0.91));
		const radial = uv().mul(2).sub(1);
		const shore = length(radial);
		const wind = u.wind.mul(0.64).add(0.68).mul(mix(1,0.48,smoothstep(0.74,1,shore)));
		const meniscus = smoothstep(0.988,1,shore).mul(0.063);
		const swellSlope = current.mul(0.0031).add(grain.xy.mul(vec2(0.019,0.053)).mul(wind))
			.add(radial.mul(vec2(-1,1)).mul(meniscus));
		// 小滝が当たる薄い白波。飛沫の足元から波が崩れながら広がる。
		const deltaFall = p.sub(u.fall);
		const distance = max(length(deltaFall), 0.001);
		const roll = length(deltaFall.add(vec2(0.179,-0.084))).mul(23.2).sub(t.mul(8.94)).add(grain.z.mul(1.1));
		const flow = sin(distance.mul(36).sub(t.mul(11.6)).add(grain.y.mul(2.2)).add(c.mul(0.72)));
		const swell = distance.mul(20.3).sub(t.mul(8.3)).add(c.mul(0.19)).add(grain.z.mul(0.59));
		const spread = one.sub(smoothstep(0, 5.13, distance));
		const echo = sin(swell).add(sin(swell.mul(1.39).add(t.mul(2.03))).mul(0.59)).add(sin(roll).mul(0.63));
		const wake = one.sub(smoothstep(0, 1.34, distance));
		const slope = swellSlope.add(deltaFall.div(distance).mul(flow.mul(wake).mul(0.048).add(echo.mul(spread).mul(0.016)))).toVar();
		// 砕けた細かな泡が水流の脇の渦に溜まり、外側の峰で消える。
		const curls = distance.add(grain.z.mul(0.21)).add(a.mul(0.049)).add(sin(roll).mul(0.062));
		const broken = smoothstep(0.13,0.45,grain.y.add(grain.x.mul(0.71)).add(flow.mul(0.3)));
		const froth = one.sub(smoothstep(0.044,0.721,curls)).mul(broken).mul(0.89);
		const shimmer = one.sub(smoothstep(0.04, 0.35, distance)).mul(grain.z.add(0.39)).add(froth)
			.add(pow(max(flow, 0), 9).mul(wake).mul(0.18)).toVar();

		// タップは床の座標で伝える。同じ距離を進むので、縦長の画面でも波紋は円になる。
		for (const pulse of u.taps) If(pulse.z.lessThan(2.45), () => {
			const delta = p.sub(pulse.xy);
			const r = max(length(delta), 0.001);
			const age = pulse.z;
			const crest = r.sub(mix(age.mul(1.38), 0.16, u.calm));
			const envelope = one.sub(smoothstep(0, 0.23, abs(crest))).mul(one.sub(smoothstep(0, 2.45, age)));
			const phase = crest.mul(40);
			slope.addAssign(delta.div(r).mul(sin(phase)).mul(envelope).mul(0.122));
			shimmer.addAssign(max(cos(phase), 0).mul(envelope));
		});
		// 雨粒ごとに中心と発生時刻をずらす。各セルの縁に届く前に消す。
		If(u.rain.greaterThan(0.001), () => {
			const { age, delta } = splash(p,t);
			const r = max(length(delta), 0.001);
			const crest = r.sub(pow(age,0.76).mul(0.24));
			const ring = one.sub(smoothstep(0, 0.035, abs(crest))).mul(one.sub(age)).mul(u.rain);
			slope.addAssign(delta.div(r).mul(ring).mul(0.055));
			shimmer.addAssign(ring.mul(0.114));
		});

		const eye = normalize(cameraPosition.sub(positionWorld));
		const normal = normalize(vec3(slope.x, 1, slope.y));
		const facing = clamp(dot(normal, eye), 0, 1);
		const fresnel = pow(one.sub(facing), 3.5);
		const clip = u.matrix.mul(vec4(positionWorld, 1));
		// TSL の描画先テクスチャは左上原点。WebGL2 で必要な上下反転は TextureNode が行う。
		const screen = clip.xy.div(max(clip.w, 0.001)).mul(vec2(0.5, -0.5)).add(0.5);
		const ripple = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0));
		const offset = vec2(ripple.x, ripple.z).mul(vec2(0.173, 0.84));
		const sample = factor => clamp(screen.add(offset.mul(factor)).sub(vec2(0,1)).mul(vec2(1,u.crop)).add(vec2(0,1)), 0.002, 0.998);
		const middle = texture(target.texture, sample(1)).rgb;
		const high = texture(target.texture, sample(0.72)).rgb;
		const low = texture(target.texture, sample(1.24)).rgb;
		const reflected = middle.mul(0.63).add(high.add(low).mul(0.185));
		const edge = max(abs(screen.x.sub(0.5)), abs(screen.y.sub(0.5)));
		const image = mix(reflected, u.sky.mul(0.33), smoothstep(0.478, 0.503, edge));
		// 明るい空全体を窓明かりとして増幅しない。昼は反射を深い青緑へ寄せ、点光源は日暮れに強める。
		const litPane = smoothstep(0.09, 0.69, max(image.r, image.b));
		const nightGlass = image.mul(vec3(1.07, 0.92, 0.73)).mul(litPane.mul(0.58).add(0.87)).div(image.mul(0.47).add(1));
		const daylight = image.mul(vec3(0.43, 0.545, 0.495)).div(image.mul(0.53).add(1));
		// 夕焼けを映したガラスのハイライトは水面の傾きに沿って縦にほどける。
		const mirror = mix(nightGlass, daylight, u.day)
			.add(vec3(0.69,0.175,0.036).mul(u.evening).mul(smoothstep(0.085,0.76,image.r)).mul(smoothstep(0.20,0.89,eye.z)));

		// 手前は石と魚が透ける浅いアクア、遠い縁は空の色。水の綾に細い集光線を残す。
		const tint = mix(vec3(0.007, 0.021, 0.018), vec3(0.011, 0.079, 0.063), u.day);
		const caustic = pow(one.sub(clamp(abs(a.add(b).add(grain.z.mul(1.64))), 0, 1)), 17);
		const close = smoothstep(0.175, 0.465, facing);
		const water = tint.add(vec3(0.019, 0.041, 0.028).mul(caustic).mul(close).mul(u.day));
		const rim = smoothstep(0.982, 1, shore);
		const light = rim.mul(u.flash.mul(0.29)).add(shimmer.mul(0.67)).mul(one.sub(u.day.mul(0.53)));
		const sun = pow(clamp(dot(reflect(eye.negate(), normal), u.sun), 0, 1), 570).mul(u.glint).mul(0.135);
		// 岸の小さな灯り。反射方向が灯りに一致する細い波頭だけを光らせる。
		const ray = reflect(eye.negate(), normal);
		const bearing = ray.x.div(max(0.35, ray.z.negate())).add(grain.x.mul(0.046));
		const trail = (x, width) => one.sub(smoothstep(0, width, abs(bearing.sub(x))));
		// 岸の照明の実際の方角と同じ位置に金色の反射を作る。縦長のときも灯りの下から伸びる。
		const lamp = ([localX,,z]) => u.fall.x.mul(localX / -2.352).sub(cameraPosition.x).div(cameraPosition.z.sub(z).max(0.45));
		const left = trail(lamp(fixtures[1]),0.017).mul(1.18).add(trail(lamp(fixtures[0]),0.011).mul(0.83));
		const right = trail(lamp(fixtures[5]),0.013).mul(1.85).add(trail(lamp(fixtures[3]),0.009).mul(0.84));
		const warm = left.add(right).add(trail(0.072, 0.016))
			.add(trail(0.196, 0.008).mul(0.69)).add(trail(0.396, 0.014)).add(trail(-0.322, 0.013).mul(0.56));
		const cool = trail(0.166, 0.006).add(trail(0.041, 0.008)).add(trail(-0.045, 0.009)).add(trail(0.327, 0.013));
		const flicker = smoothstep(0.041, 0.461, grain.z.add(grain.y.mul(0.85)).add(a.mul(0.11)).add(echo.mul(spread).mul(0.125)));
		const sparkle = vec3(1.97, 0.937, 0.329).mul(warm).add(vec3(0.19, 0.35, 0.48).mul(cool))
			.mul(flicker.mul(flicker).add(0.007)).mul(one.sub(u.day).add(u.evening.mul(0.57))).mul(smoothstep(0.3, 0.86, eye.z)).mul(smoothstep(-5.32,-3.84,p.y)).mul(mix(0.52,1,smoothstep(0.68,2.28,abs(u.fall.x))));
		const color = mix(water, mirror, fresnel.mul(0.29).add(0.63).sub(close.mul(0.26)))
			.add(vec3(0.68, 0.836, 0.924).mul(light)).add(vec3(1.5, 1.25, 0.87).mul(sun)).add(sparkle);
		const transmission = close.mul(u.day.mul(0.21).add(0.22)).add(0.065);
		return vec4(color, clamp(one.sub(transmission).add(light.mul(0.36)).add(sun), 0, 0.98));
	})();
	material.colorNode = surfaceColor.rgb;
	material.opacityNode = surfaceColor.a;
	return material;
}

/** 水平面 y=0 でカメラと上方向を反転。斜めの手前クリップ面で、水面下の都市や魚を除く。 */
function mirrorProjection() {
	const primary = new THREE.PerspectiveCamera();
	let alternate;
	const direction = new THREE.Vector3();
	const plane = new THREE.Plane();
	const clip = new THREE.Vector4();
	const corner = new THREE.Vector4();
	return (camera, coordinateSystem, separate) => {
		// 主画面と同じく反射マップの有無で描画プログラムを使い分ける。
		const mirror = separate ? (alternate ??= new THREE.PerspectiveCamera()) : primary;
		copyView(mirror, camera);
		mirror.layers.disable(1);
		mirror.layers.enable(2);
		camera.getWorldPosition(mirror.position);
		mirror.position.y *= -1;
		camera.getWorldDirection(direction);
		direction.y *= -1;
		mirror.up.setFromMatrixColumn(camera.matrixWorld, 1);
		mirror.up.y *= -1;
		mirror.lookAt(direction.add(mirror.position));
		mirror.updateMatrixWorld(true);
		if (mirror.coordinateSystem !== coordinateSystem) {
			mirror.coordinateSystem = coordinateSystem;
			mirror.updateProjectionMatrix();
		}
		plane.setComponents(0, 1, 0, 0).applyMatrix4(mirror.matrixWorldInverse);
		clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
		// WebGPU の深度は 0〜1、WebGL2 は -1〜1。奥の隅を固定して射影の第3行だけを置き換える。
		const gpu = coordinateSystem === THREE.WebGPUCoordinateSystem;
		corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(mirror.projectionMatrixInverse);
		const extent = clip.dot(corner);
		if (extent > 0.00001) {
			clip.multiplyScalar((gpu ? 1 : 2) / extent);
			const e = mirror.projectionMatrix.elements;
			e[2] = clip.x;
			e[6] = clip.y;
			e[10] = clip.z + (gpu ? 0 : 1);
			e[14] = clip.w;
			mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
		}
		return mirror;
	};
}

export function createWater({ scene, camera, renderer, quality, reduceMotion, mobile = false, reuseCamera = false, renderView = () => camera }) {
	const saved = reuseCamera ? new THREE.PerspectiveCamera() : null;
	const target = new THREE.RenderTarget(1, 1, { type: quality.bloom ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: false });
	target.texture.name = 'HATARIA pond reflection';
	target.texture.colorSpace = THREE.NoColorSpace;
	const project = mirrorProjection();
	const frustum = new THREE.Frustum();
	const viewProjection = new THREE.Matrix4();
	const bounds = new THREE.Box3();
	const u = {
		field: capillaryField(), crop: uniform(1), calm: uniform(0),
		time: uniform(0), day: uniform(0), wind: uniform(0), rain: uniform(0), flash: uniform(0), glint: uniform(0), evening: uniform(0),
		matrix: uniform(new THREE.Matrix4()), sky: uniform(new THREE.Color()), sun: uniform(new THREE.Vector3()), fall: uniform(new THREE.Vector2()),
		taps: Array.from({ length: 3 }, () => uniform(new THREE.Vector3(0, 0, 4))),
	};
	const geometry = new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2);
	const material = surface(target, u);
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = 'HATARIA pond';
	mesh.visible = false;
	scene.add(mesh);
	let next = 0;
	let elapsed = Infinity;
	let drawing = false;
	let disposed = false;

	function ripple(x, z) {
		if (disposed || !Number.isFinite(x) || !Number.isFinite(z)) return;
		u.taps[next].value.set(x, z, 0);
		next = (next + 1) % u.taps.length;
	}

	function update(dtMs, { timeSec, hour, sky, weather, settled = false, reduceMotion: reduced = reduceMotion }, { rx, rz, cz }) {
		if (disposed) return;
		if (settled) elapsed = Infinity;
		reduceMotion = reduced;
		u.calm.value = reduced ? 1 : 0;
		mesh.position.z = cz;
		mesh.scale.set(rx, 1, rz);
		// terrace.js の cascade が池に達する位置。
		u.fall.value.set(-rx * 0.84, cz - rz * 0.5);
		u.time.value = reduceMotion ? 0 : timeSec;
		u.day.value = sky.capsuleDay;
		u.wind.value = weather.wind?.strength ?? 0;
		const rain = weather.kind === 'rainHeavy' ? weather.intensity : weather.kind === 'rainLight' ? weather.intensity * 0.43 : 0;
		u.rain.value = reduced ? 0 : rain * (quality.particlesWeather ?? quality.particles);
		u.sky.value.setRGB(...sky.skyHorizon, THREE.SRGBColorSpace);
		const altitude = sky.sunElevation * 0.83;
		const azimuth = THREE.MathUtils.clamp((hour - 12) * -0.021, -0.78, 0.78);
		u.sun.value.set(Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), -Math.cos(azimuth) * Math.cos(altitude));
		u.glint.value = sky.capsuleDay * (1 - (sky.overcast ?? 0));
		u.evening.value = Math.exp(-(((hour - 18.21) / 0.82) ** 2)) * (1 - (sky.overcast ?? 0));
		let age = 4;
		for (const pulse of u.taps) {
			pulse.value.z = Math.min(4, pulse.value.z + dtMs * 0.001);
			age = Math.min(age, pulse.value.z);
		}
		u.flash.value = 1 - THREE.MathUtils.smoothstep(age, 0, 1.45);
	}

	/**
	 * @param {number} dtMs
	 * @param {boolean} [visible]
	 * @param {((active: boolean, mirror?: THREE.PerspectiveCamera | null) => void) | null} [reflecting]
	 * @param {((mirror: THREE.PerspectiveCamera) => Promise<void>) | null} [prepare]
	 */
	function reflectScene(dtMs, visible = true, reflecting = null, prepare = null) {
		if (disposed || drawing) return;
		// デッキを外した巡回中は、別の描画物である水面だけが残らないようにする。
		if (!visible || camera.position.y <= 0.005) {
			mesh.visible = false;
			elapsed = Infinity;
			return;
		}
		if (camera.position.distanceToSquared(mesh.position) > 110 ** 2) {
			elapsed = Infinity;
			return;
		}
		camera.updateWorldMatrix(true, false);
		viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		frustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem);
		// 楕円の池を球で囲むと、縦長の端末では横を向いても反射の描画が残る。
		bounds.min.set(mesh.position.x - mesh.scale.x, -0.01, mesh.position.z - mesh.scale.z);
		bounds.max.set(mesh.position.x + mesh.scale.x, 0.01, mesh.position.z + mesh.scale.z);
		if (!frustum.intersectsBox(bounds)) {
			elapsed = Infinity;
			return;
		}
		const low = quality.pixelRatio < 0.7;
		const high = quality.pixelRatio > 0.9;
		const size = low ? 256 : high ? 1280 : mobile ? 512 : 768;
		const width = Math.max(1, Math.round(size * Math.min(1, camera.aspect)));
		// 固定視点では鏡像の下側にしか水面がない。波紋の最大振幅を含む範囲を描き、密度を保つ。
		const seated = camera.position.z >= 4.9 && camera.position.z < 5 &&
			Math.abs(camera.position.x) < 0.01 && Math.abs(camera.rotation.y) < 0.001 &&
			Math.abs(camera.rotation.x) < 0.07 && Math.abs(camera.rotation.z) < 0.001;
		const fullHeight = Math.max(1, Math.round(size * Math.min(1, 1 / camera.aspect)));
		const height = seated ? Math.ceil(fullHeight * 0.625) : fullHeight;
		const interval = 1000 / (reduceMotion ? 4 : low ? 5 : high ? 16 : mobile ? 8 : 10);
		elapsed += dtMs;
		const type = quality.bloom ? THREE.HalfFloatType : THREE.UnsignedByteType;
		if (target.texture.type !== type) {
			// サイズを替えない切り替えでも前の色バッファを再利用させない。
			if (target.width === width && target.height === height) target.dispose();
			target.texture.type = type;
			elapsed = Infinity;
		}
		if (elapsed < interval && target.width === width && target.height === height) return;
		target.setSize(width, height);
		const mirror = project(camera, renderer.coordinateSystem ?? camera.coordinateSystem, !saved && renderView() !== camera);
		const previous = renderer.getRenderTarget();
		const face = renderer.getActiveCubeFace?.() ?? 0;
		const mip = renderer.getActiveMipmapLevel?.() ?? 0;
		// 水面は自分が読む描画先に一度も描かない。初回や例外時にも描き先を元へ戻す。
		drawing = true;
		mesh.visible = false;
		try {
			u.crop.value = fullHeight / height;
			// 採取時の座標は元の画角で保持。描画先の射影だけを下辺基準で縮める。
			u.matrix.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
			if (seated) {
				const e = mirror.projectionMatrix.elements;
				e[5] *= u.crop.value;
				e[9] = (e[9] - 1) * u.crop.value + 1;
				mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
			}
			reflecting?.(true, prepare ? null : mirror);
			renderer.setRenderTarget(target);
			// three はシーンとカメラの組ごとに光源のノードを作る。同じ光源で
			// 描ける場合だけ視点を一時的に写し、主画面の素材の再生成を避ける。
			const shared = saved && renderView();
			if (saved) copyView(saved, shared);
			try {
				const view = saved ? copyView(shared, mirror) : mirror;
				if (prepare) return prepare(view);
				renderer.render(scene, view);
			} finally {
				if (saved) {
					copyView(shared, saved);
					shared.updateMatrixWorld(true);
				}
			}
			elapsed = Number.isFinite(elapsed) ? elapsed % interval : 0;
		} finally {
			renderer.setRenderTarget(previous, face, mip);
			reflecting?.(false);
			mesh.visible = true;
			drawing = false;
		}
	}

	function dispose() {
		if (disposed) return;
		disposed = true;
		mesh.removeFromParent();
		geometry.dispose();
		material.dispose();
		u.field.dispose();
		target.dispose();
	}

	return { update, reflect: reflectScene, ripple, dispose };
}
