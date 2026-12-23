/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createHatariaClock } from '../../data/hataria-clock.ts';
import { compileQuietly, createCompileQueue } from '../../logic/quiet-compile.js';
import { applySunShadowSize, refreshShadowReceivers } from '../../world/sun-shadow.ts';
import { copyView, withArrivalView } from '../camera-rig.js';
import { compileInBatches, compileView } from '../compile-view.js';
import { fitInstanceBuffers } from '../instance-buffers.js';
import { createWeatherFx } from '../weather-fx.js';
import { uniform } from 'three/tsl';
import { coverageNoise } from './facades.js';
import { gardenNear, gardenFar } from './atrium.js';
import { buildOrbitalCity } from './city.js';
import { createDeck } from './deck.js';
import { startDeckPatterns } from './deck-materials.js';
import { promenadeAt } from './promenade.js';
import { createGardenLife } from './life.js';
import { createTerrace } from './terrace.js';
import { createTerraceVisibility } from './terrace-visibility.js';
import { createWater } from './water.js';
import { gardenRain } from './rain.js';
import { gardenEnvironment } from './environment.js';
import { createBank } from './bank.js';
import { createOptics } from './optics.js';
import { createTourPreparation } from './tour-preparation.js';

const level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/** 3Fの描画を受け持つ。レンダラー、カメラ、描画ループ、入力と在室情報はworldが所有する。 */
export function createHataria(options) {
	const stages = assemble(options);
	let stage = stages.next();
	while (!stage.done) stage = stages.next();
	return stage.value;
}

// アプリでは都市・石畳・植栽の間に扉や進捗を描く。同期で組むプレビューと同じ景色を使う。
export async function buildHataria(options, step) {
	const patterns = startDeckPatterns();
	const stages = assemble(options, patterns);
	try {
		let stage = stages.next();
		let citySteps = 0;
		while (!stage.done) {
			await step(stage.value ?? (0.2 + 0.16 * Math.min(1, ++citySteps / 6)));
			stage = stages.next();
		}
		return stage.value;
	} finally {
		patterns?.dispose();
		stages.return();
	}
}

function* assemble({ renderer, camera, quality: initialQuality, tier: initialTier, reduceMotion, serverTime, previewTime = null, closeup = false, mobile = false }, patterns = null) {
	const quality = { ...initialQuality };
	const scene = new THREE.Scene();
	scene.name = 'HATARIA';
	const layout = { rx: 2.8, rz: 3.85, cz: -1.85 };
	const local = new THREE.Group();
	const precipitation = new THREE.Group();
	local.add(precipitation);
	const ambient = new THREE.HemisphereLight(0xc7dfff, 0xb49480);
	const plainSun = new THREE.DirectionalLight();
	const shadowSun = new THREE.DirectionalLight();
	shadowSun.castShadow = true;
	let sun = plainSun;
	// three はシーンとカメラの組ごとに光源を記憶する。影の有無で視点だけを
	// 分け、段階を戻すたびに街全体の描画プログラムを組み直すのを避ける。
	const plainView = renderer.shadowMap?.enabled ? new THREE.PerspectiveCamera() : camera;
	let view = plainView;
	// 光源は生成順にたどれるように置く。Three.js が影や反射の準備中に光源を
	// ID 順に並べても、主カメラの次のコマで全素材のキャッシュが外れないようにする。
	// モバイルでは鏡像も同じ太陽で照らす。光源の組み合わせを変えると
	// 庭園の全素材について別のシェーダーを生成する必要がある。
	const fill = renderer.shadowMap?.enabled && !mobile ? plainSun : null;
	scene.add(ambient, sun);
	// 庭園を離れて近景を隠しても光源の並びは保つ。街は点光源を使わないが、
	// 光源の組が変わると Three.js が街の描画プログラムまで一斉に組み直す。
	const lights = new THREE.Group();
	scene.add(local, lights);
	const hit = new THREE.Vector3();
	const resources = [];
	function own(part) {
		resources.push(part);
		return part;
	}
	function dispose() {
		for (const part of resources.splice(0).reverse()) part.dispose();
		for (const item of precipitation.children) item.material.dispose();
		precipitation.clear();
		scene.clear();
	}
	let complete = false;
	try {
		const city = own(yield* buildOrbitalCity({ scene, camera, quality, reduceMotion, mobile }));
		yield 0.36;
		const env = own(gardenEnvironment(scene, quality, renderer.backend));
		const deck = own(createDeck(local, mobile && !closeup && quality.pixelRatio < 0.9, patterns?.take(), closeup ? null : lights));
		deck.chairs.visible=!closeup;
		yield 0.44;
		const terrace = own(createTerrace({ scene: local, quality, reduceMotion, layout, closeup, mobile }));
		const terraceView = mobile ? createTerraceVisibility(terrace.group) : null;
		yield 0.52;
		const lamps = own(createBank(local, closeup, lights));
		const mist = own(city.createMist(local));
		const life = own(createGardenLife({ scene: local, quality, reduceMotion, closeup }));
		const water = own(createWater({ scene, camera, renderer, quality, reduceMotion, mobile, reuseCamera: mobile, renderView: () => view }));
		const weather = createWeatherFx(precipitation, quality);
		const rain = own(gardenRain(local, quality, reduceMotion));
		// 庭園の近景と街側の遠景を同じ閾値で交互に描く。境界で一斉に切り替えない。
		const coverage = uniform(1);
		const nearMask = coverageNoise().lessThan(coverage);
		local.traverse(obj => {
			if (obj.isMesh && obj.material.isNodeMaterial && !obj.material.maskNode) obj.material.maskNode = nearMask;
		});
		fitInstanceBuffers(scene, renderer);
		// 不透明な物は、手前の庭園から描く。素材ごとに一つへまとめた物は中心が揃っていて距離では並ばず、
		// 作った順（奥の街が先）に描いて、あとから木と石で隠していた。深度で決まる絵は変わらない。
		local.traverse(obj => {
			if (obj.isMesh && !obj.material.transparent && obj.renderOrder === 0) obj.renderOrder = -1;
		});
		// 小さな庭の範囲だけを正射影する。太陽が移動した時だけ影を描き直す。
		let lastAzimuth = NaN, lastWidth = -1;
		let restoreLayer = false;
		function releaseCamera() {
			if (restoreLayer) camera.layers.disable(1);
			restoreLayer = false;
		}
		if (fill) {
			shadowSun.layers.set(1);
			own({ dispose: releaseCamera });
		}
		const shadow = own(shadowSun.shadow);
		shadow.autoUpdate = false;
		shadow.bias = -0.00024;
		shadow.normalBias = 0.012;
		shadow.radius = 2;
		Object.assign(shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 1, far: 38 });
		shadow.camera.updateProjectionMatrix();
		// three r180 は同じライトで castShadow を切ると、コンパイル済みの
		// 素材が参照する ShadowNode も破棄する。影あり・なしで光源を分ける。
		const clippedIndices = [];
		if (renderer.shadowMap?.enabled) {
			for (const obj of [deck.group, deck.chairs, local.getObjectByName('HATARIA terrace')]) {
				obj?.traverse(mesh => {
					if (!mesh.isMesh || mesh.material.transparent || (!mesh.material.isMeshStandardMaterial && !mesh.material.isMeshStandardNodeMaterial)) return;
					mesh.castShadow = !closeup;
					mesh.receiveShadow = true;
					const { index, drawRange } = mesh.geometry;
					if (terraceView && index && drawRange.count !== Infinity) clippedIndices.push(index);
				});
			}
		}
		function syncShadows(tier, initial = false) {
			// 低の標準設定では影を省き、中・高はにじみとは独立して 512 まで選べる。
			// 段階の指定がない従来のプレビューだけは、従来どおりにじみの有無を参照する。
			const low = tier == null ? !quality.bloom : tier === 'low';
			const enabled = !!renderer.shadowMap?.enabled && (!low || quality.sunShadow > 512);
			const next = enabled ? shadowSun : plainSun;
			const resized = enabled && applySunShadowSize(shadowSun, quality.sunShadow);
			if (sun === next && !resized) return false;
			if (sun !== next) {
				sun.removeFromParent();
				sun = next;
				view = enabled ? camera : plainView;
				scene.add(sun);
				if (enabled && fill) {
					fill.layers.set(2);
					scene.add(fill);
				} else {
					plainSun.layers.set(0);
					releaseCamera();
				}
				// 光源を生成順でたどれるよう、局所光は太陽より後に置く。
				scene.add(lights);
			}
			shadow.needsUpdate = enabled;
			// 影のノードは保持し、大きなテクスチャだけを解放する。
			if (!enabled || resized) shadow.map?.setSize(1, 1);
			if (enabled && !initial) {
				refreshShadowReceivers(local);
				// 部分描画する幹などは drawRange を変更できない。索引の版を進めて
				// 画面外から戻った時にも影の参照を更新する。転送は最小の整列単位だけ。
				for (const index of clippedIndices) {
					if (!index.updateRanges.length) index.addUpdateRange(0, 2);
					index.needsUpdate = true;
				}
			}
			return true;
		}
		syncShadows(initialTier, true);
		let clock = createHatariaClock(serverTime);
		own({ dispose() { clock?.dispose(); } });
		function pause() {
			releaseCamera();
			clock?.dispose();
			clock = null;
		}
		function resume() {
			if (clock) return;
			clock = createHatariaClock(serverTime);
			lastWidth = -1;
		}
		const garden = new THREE.Sphere(new THREE.Vector3(0,0,-3),21);
		const sight = new THREE.Frustum(), projection = new THREE.Matrix4();
		const optics = own(createOptics(renderer, scene, view, quality, closeup, mobile));
		const moonColor = new THREE.Color(0xb7d8f7);
		const sunsetColor = new THREE.Color(0xffad74);
		const dayColor = new THREE.Color(0xfff0d7);
		const dusk = new THREE.Color(0xafcddd);
		const blue = new THREE.Color(0xe4efff);
		// 樹冠の下に落ちる植栽照明と、反対側の水際から返る反射光。
		const arbor = new THREE.PointLight(0xffbc6a, 0, 5.6);
		const bank = new THREE.PointLight(0xffc377, 0, 5.3);
		const cascade = new THREE.PointLight(0xffd8aa, 0, 3.2);
		lights.add(arbor, bank, cascade);

		const parallel = renderer.backend?.isWebGLBackend && renderer.backend.parallel;
		function* tourMeshes() {
			if (parallel) yield* city.tourMeshes;
			yield* life.tourMeshes();
			if (!parallel) return;
			for (const obj of terrace.hall.children) if (obj.isMesh) yield obj;
		}
		// WebGL 2 は並列リンクのある端末だけで行う。同期リンクしかない場合に
		// 周回の前半へ長い停止を移さない。WebGPU の未完成のパイプラインも共有しない。
		const prepareTour = !closeup
			? createTourPreparation(scene, parallel ? optics.compile : null, tourMeshes())
			: null;

		function setQuality(next, tier) {
			// 量の個別指定を外したときも、以前のカスタム値を残さない。
			Object.assign(quality, { particlesWeather: undefined, particlesPlants: undefined }, next);
			const shadowsChanged = syncShadows(tier);
			return optics.setQuality(quality, { shadowsChanged, view });
		}

		function update(dt, ctx, seats, viewMs) {
			reduceMotion = ctx.reduceMotion ?? reduceMotion;
			// 準備中はまだ下の階を描いている。カメラの光源レイヤーは到着後に切り替える。
			if (fill && sun.castShadow && !camera.layers.isEnabled(1)) {
				camera.layers.enable(1);
				restoreLayer = true;
			}
			// 目線を水面に近づけ、庭の縁を手前に残す。ページ移動の方位はそのまま使う。
			const portrait = 1 - THREE.MathUtils.smoothstep(camera.aspect, 0.58, 1.3);
			camera.position.set(0, 1.246 + 0.074 * portrait, 4.94 - 0.03 * portrait);
			camera.rotateX(0.061 + portrait * 0.049);
			if (ctx.walk != null) {
				const { x, z } = promenadeAt(ctx.walk);
				const lead = promenadeAt(ctx.walk + 0.94, 0.14);
				const sweep = Math.tanh(x*0.63);
				camera.position.set(0.81+x-1.96*sweep,0.865-0.114*sweep+0.195*portrait,-3.015-0.75*portrait-0.39*sweep*sweep);
				const toX = (x + lead.x) / 2 + 0.036 * portrait - 0.085 * sweep;
				const toZ = (z + lead.z) / 2;
				const dist=Math.hypot(camera.position.x-toX,toZ-camera.position.z);
				ctx.focusDistance = dist;
				camera.fov = 360/Math.PI*Math.atan(Math.max(1.20+0.113*sweep*sweep,1.226/camera.aspect)/dist);
				camera.lookAt(toX,0.987+0.017*sweep,toZ);
				camera.updateProjectionMatrix();
			}
			const frame = city.update(dt, ctx, { viewMs, serverMs: previewTime ? previewTime() : clock.now() });
			camera.updateMatrixWorld(true);
			if (view !== camera) copyView(view, camera);
			optics.update?.(ctx, frame);
			const day = ctx.sky.capsuleDay;
			env.update(day, ctx.sky.overcast ?? 0);
			const bright = THREE.MathUtils.smoothstep(ctx.sky.sunElevation, 0.02, 0.63);
			const evening = Math.exp(-(((ctx.hour - 18.21) / 0.82) ** 2));
			const direct = (1 - frame.shade * 0.88) * (1 - 0.85 * (ctx.sky.overcast ?? 0));
			sun.position.copy(frame.sun);
			sun.position.y = Math.max(0.24, sun.position.y);
			sun.position.multiplyScalar(18);
			sun.color.copy(sunsetColor).lerp(dayColor, bright).lerp(moonColor, 1 - day).lerp(sunsetColor, evening * 0.87);
			sun.intensity = (0.545 + day * 1.77 + bright * 2.62 + evening * 2.14) * direct;
			if (fill && sun.castShadow) {
				fill.position.copy(sun.position);
				fill.color.copy(sun.color);
				fill.intensity = sun.intensity * 0.74;
			}
			ambient.color.copy(dusk).lerp(blue, day);
			ambient.intensity = (0.774 + day * 1.176 + evening * 0.142) * (1 - frame.shade * 0.4);
			sight.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
			coverage.value = 1 - THREE.MathUtils.smoothstep(camera.position.length(), gardenNear, gardenFar);
			local.visible = coverage.value > 0 && sight.intersectsSphere(garden);
			if (local.visible) {
				// 縦長では両端の席も画角に収める。池と座席の形状は画面の比率が変わった時だけ更新。
				layout.rx = closeup ? 3.235 : THREE.MathUtils.clamp(camera.aspect * 2.08 - 0.086 + portrait * 0.125, 0.969, 3.235);
				lamps.update(layout,day,evening);
				arbor.position.set(-layout.rx - 0.78, 1.094, -1.62);
				bank.position.set(layout.rx + 0.19, 1.17, -2.31);
				cascade.position.set(-layout.rx * 0.71, 0.82, -3.01);
				arbor.intensity = 4.15 * (1 - day + 0.2*evening);
				bank.intensity = 4.73 * (1 - day + 0.25*evening);
				cascade.intensity = 2.71 * (1 - day + 0.21*evening);
				if (ctx.walk != null) {
					arbor.position.set(-2.16,2.84,-4.99);
					arbor.color.setHex(0xd1deff);
					bank.position.set(3.16,2.23,-4.92);
					cascade.position.set(-1.43,2.56,-8.24);
					arbor.intensity=2.37;
					bank.intensity=3.81;
					cascade.intensity=4.82;
					const { x } = promenadeAt(ctx.walk + 0.45);
					sun.target.position.set(x,0.74,-6.83);
					sun.target.updateMatrixWorld();
					sun.position.set(x+4.51,4.14,-12.81);
					sun.intensity=(2.81 + evening*2.97)*direct;
					sun.color.setHex(0xffbb72).lerp(moonColor, (1-day)*(1-evening));
					if(sun.castShadow) {
						Object.assign(sun.shadow.camera,{left:-2.7,right:2.7,top:2.7,bottom:-2.7,near:1,far:13});
						sun.shadow.camera.updateProjectionMatrix();
						sun.shadow.normalBias=0.0038;
						sun.shadow.radius=3;
						sun.shadow.needsUpdate=true;
					}
				}
				if (sun.castShadow && (lastWidth !== layout.rx || !Number.isFinite(lastAzimuth) || Math.abs(ctx.hour - lastAzimuth) > 0.14 || ctx.settled)) {
					sun.shadow.needsUpdate = true;
					lastAzimuth = ctx.hour;
					lastWidth = layout.rx;
				}
				if (mobile && !closeup) deck.setCompact(quality.pixelRatio < 0.9);
				deck.update(ctx, layout, seats);
				const trim = ctx.walk == null && viewMs == null && camera.aspect <= 1.91 && camera.aspect >= 0.417
					&& Math.abs(camera.rotation.y) < 0.001 && !sun.shadow.needsUpdate;
				terrace.update(dt, ctx, layout, trim);
				life.update(dt, ctx, layout);
				water.update(dt, ctx, layout);
				mist.update(layout);
				weather.setQuality({ particles: reduceMotion || ctx.weather.kind.startsWith('rain') ? 0 : quality.particlesWeather ?? quality.particles });
				weather.update(dt, ctx);
				rain.update(ctx);
			}
			if (!reduceMotion && local.visible && !frame.events.length) prepareTour?.(dt, viewMs);
			return { ...frame, layout, walkers: local.visible ? life.walkers : null };
		}

		function reflecting(active, mirror = null) {
			// 実際に反射を描くコマだけ、水底・家具・小葉の描画数を切り替える。
			if (active && mirror) terraceView?.hide(mirror, { mirror: true, omitFineDetail: !closeup && quality.pixelRatio < 0.9 });
			if (!active) terraceView?.restore();
			city.reflecting(active);
			if (camera.position.z > 4.5 && Math.abs(camera.position.x) < 0.05) deck.reflecting(active);
			terrace.reflecting(active);
			mist.reflecting(active);
			deck.group.visible = !active;
		}

		// 水面が現れる瞬間に初めて鏡像の素材を組むと、扉が開き切るところで止まる。
		// まだ下の階を描くので、カメラと描き先を戻してから両方の完了を待つ。
		async function prepare(ctx, seats, step) {
			env.prepare(renderer);
			const pose = withArrivalView(camera, 3, () => {
				try {
					update(0, ctx, seats, null);
					return copyView(new THREE.PerspectiveCamera(), camera);
				} finally {
					releaseCamera();
				}
			});

			const pending = createCompileQueue();
			for (const reflected of [false, true]) {
				const compile = select => withArrivalView(camera, 3, () => {
					copyView(camera, pose);
					if (!reflected) return compileView(scene, view, optics.compile, select);
					return water.reflect(0, local.visible, reflecting, mirror =>
						compileView(scene, mirror, () => compileQuietly(renderer, () => renderer.compileAsync(scene, mirror)), select));
				});
				await compileInBatches(compile, pending, amount => step((reflected ? 0.76 : 0.56) + amount * 0.2));
			}
			await pending.finish();
		}

		function render(dt, visible) {
			// 影を描き直すより先に、鏡像や正面の素材が影のテクスチャを参照することがある。
			// 庭園が画面内に入った時だけ、正面と鏡像のどちらよりも先に描き先を作り直す。
			if (local.visible && sun.castShadow && shadow.map?.width === 1) {
				const previous = renderer.getRenderTarget();
				const face = renderer.getActiveCubeFace?.() ?? 0;
				const mip = renderer.getActiveMipmapLevel?.() ?? 0;
				try {
					shadow.map.setSize(shadow.mapSize.x, shadow.mapSize.y);
					renderer.setRenderTarget(shadow.map);
					renderer.clear();
				} catch (error) {
					// 未初期化のまま使わず、描画のガードが再試行する次のコマでやり直す。
					shadow.map.setSize(1, 1);
					throw error;
				} finally {
					renderer.setRenderTarget(previous, face, mip);
				}
			}
			// 鏡像では小葉や家具を省く。その状態で影を焼き直すと次の正面にも欠けが残る。
			const refresh = mobile && sun.castShadow && sun.shadow.needsUpdate;
			if (refresh) sun.shadow.needsUpdate = false;
			try {
				water.reflect(dt, visible && local.visible && (!closeup || camera.aspect<0.89), reflecting);
			} finally {
				if (refresh) sun.shadow.needsUpdate = true;
			}
			if (!terraceView || !local.visible || (sun.castShadow && sun.shadow.needsUpdate)) return optics.render();
			try {
				terraceView.hide(camera);
				optics.render();
			} finally {
				terraceView.restore();
			}
		}
		function tap(ray) {
			if (!ray.intersectPlane(level, hit)) return false;
			const u = hit.x / layout.rx, v = (hit.z - layout.cz) / layout.rz;
			if (u * u + v * v > 1) return false;
			water.ripple(hit.x, hit.z);
			life.disturb(hit.x, hit.z);
			return true;
		}
		function arrival(seed, mode) {
			if (mode !== 'quiet' && !reduceMotion) water.ripple((seed - 0.5) * 0.8, layout.cz);
		}
		complete = true;
		return { scene, update, render, tap, arrival, setQuality, prepare, anchor: deck.anchor, pause, resume, dispose };
	} finally {
		if (!complete) dispose();
	}
}
