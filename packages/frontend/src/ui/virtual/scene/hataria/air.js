/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, varying, uniform, max, abs, sin, smoothstep, float, mix, vec2, vec3, dot, normalize, normalWorld, length, cameraPosition, positionWorld, texture, uv, clamp, exp } from 'three/tsl';
import { createRng } from '../../logic/rng.js';

// 高さの異なる三つの光色をフレームごとに一度だけ求める。光の計算はリニア色空間。
export function createHaze() {
	const basin = uniform(new THREE.Color());
	const clear = uniform(new THREE.Color());
	const sunward = uniform(new THREE.Color());
	const density = uniform(0);
	const flow = uniform(new THREE.Vector2());
	const garden = uniform(new THREE.Color());
	const lamplight = uniform(0);
	const damp = uniform(0);
	const apricot = new THREE.Color(0.915, 0.562, 0.298);
	const upperAir = new THREE.Color(0x172840);
	const pearl = new THREE.Color(0xb1c7dc);
	const cloud = new THREE.Color(0x8499ae);
	const evening = new THREE.Color(0xad796a);
	const morning = new THREE.Color(0xd69984);
	const blueHour = new THREE.Color(0x575477);
	const daylight = new THREE.Color(0x6084ab);
	const amber = new THREE.Color(0xffac67);
	const sun = new THREE.Color(0xfff3dc);
	const night = new THREE.Color(0x395874);
	const overcast = new THREE.Color();

	function update(u, fog, base) {
		const day = u.day.value, wet = u.cloud.value, high = u.orbit.value;
		const twilight = u.sunset.value;
		const light = 1 - u.shade.value * 0.59;
		// 日の出は季節で変わるので、時計の時刻を決め打ちせず東の太陽の高さを使う。
		const dawn = u.sun.value.x > 0
			? (1 - THREE.MathUtils.smoothstep(Math.abs(u.sun.value.y - 0.042), 0.024, 0.274)) * (1 - wet) * (1 - high)
			: 0;
		// 周期の境界で同じ色につながるノイズ。長時間起動しても高さごとに模様が伸びない。
		const time = u.time.value;
		flow.value.set((time * 0.00093) % 1, (time * 0.00022) % 1);
		overcast.copy(night).lerp(cloud, day);
		basin.value.copy(night).lerp(pearl, day).lerp(evening, twilight * 0.8).lerp(morning, dawn * 0.53)
			.lerp(overcast, wet * 0.85).lerp(upperAir, high).multiplyScalar(light);
		clear.value.copy(upperAir).lerp(daylight, day).lerp(blueHour, twilight)
			.lerp(overcast, wet * 0.54).lerp(upperAir, high).multiplyScalar(light);
		sunward.value.copy(sun).lerp(amber, twilight + dawn * 0.67)
			.multiplyScalar((day * 0.065 + twilight * 0.278 + dawn * 0.173) * (1 - wet) * (1 - high) * light);
		density.value = (base * 2.36 + 0.00135 - 0.00093 * day + 0.00092 * twilight + 0.00126 * dawn) * (1 - 0.71 * high);
		// 庭園の日射と水煙の量は画素によらない。街灯の色だけ場所に合わせて合成する。
		const warmth = twilight * 0.85 + dawn * 0.49;
		const shade = 1 - 0.46 * u.shade.value;
		garden.value.setRGB(0.64, 0.77, 0.875).multiplyScalar(day).lerp(apricot, warmth).multiplyScalar(shade);
		lamplight.value = (1 - day) * (1 - warmth) * shade;
		damp.value = 0.86 - day * 0.46 + twilight * 0.51 + wet * 0.73 + dawn * 0.72;
		// 遠方の車や街路樹など、標準のフォグを使う物も同じ色へ移す。
		fog.color.copy(basin.value).lerp(clear.value, 0.22);
		fog.density = density.value * 0.82;
	}

	return { basin, clear, sunward, density, flow, garden, lamplight, damp, update };
}

// 空の雲、建物、道路、港で風向きと湿度の分布を揃える。
export function cityVapor(u) {
	const P = positionWorld;
	const pattern = vec2(P.x.add(P.z.mul(0.69)), P.z.sub(P.x.mul(0.59)).add(P.y.mul(1.44)));
	return texture(u.field, pattern.mul(0.0025).add(u.air.flow));
}

// カメラと物体を結ぶ空気の層。低地ほど湿り、ビルの上ほど澄む。
// 建物の陰で青く、斜光を横切る方向で暖色に寄る。水面に映る鏡像も同じ距離と高さで評価する。
export function aerialPerspective(u, color, view, range, shelter, vapor = cityVapor(u)) {
	const air = u.air;
	const y = positionWorld.y;
	const middle = cameraPosition.y.add(y).mul(0.5);
	const pocket = vapor.r.sub(0.5);
	const level = middle.add(pocket.mul(15));
	const low = float(1).sub(smoothstep(-55, 7, level));
	const high = smoothstep(-3, 40, level);
	const density = float(1.02).add(low.mul(0.68)).sub(high.mul(0.55))
		.mul(pocket.mul(0.31).add(1));
	const depth = smoothstep(29, 288, range);
	const distance = max(0, range.sub(3.8)).mul(mix(0.3, 1, depth));
	const thickness = distance.mul(air.density).mul(density);
	const extinction = exp(thickness.negate()).oneMinus();
	const height = smoothstep(-12, 44, y.add(pocket.mul(17)));
	const forward = clamp(dot(view.negate(), u.sun), 0, 1);
	const axial = forward.mul(forward).mul(forward);
	const toward = axial.mul(axial);
	const sky = mix(air.basin, air.clear, height);
	const dusk = air.sunward.mul(toward.mul(toward).mul(toward)).mul(shelter).mul(mix(1, 0.39, height));
	const glow = mix(vec3(0.014, 0.057, 0.087), vec3(0.117, 0.053, 0.019), smoothstep(0.32, 0.73, vapor.r));
	const bounce = glow.mul(low).mul(u.lights).mul(float(1).sub(u.orbit));
	const lit = sky.mul(shelter.mul(0.41).add(0.59)).add(dusk).add(bounce);
	const radiance = lit.mul(mix(0.37, 1, depth)).mul(pocket.mul(0.29).add(0.97));
	return mix(color, radiance, extinction);
}

// 滝から池へ広がる水煙と、植栽・遊歩道の奥で光を受ける靄をまとめて描く。
// 板ポリゴンを交差させないので、池を横切る低い視点でも層の縁が現れない。
export function createGardenMist(parent, u, quality) {
	// 中心と半径は横・奥行きが池の半径に対する比、高さのみ実寸。
	const pockets = [
		// 遊歩道より奥。人物に霧をかぶせず、遠くの窓との間をわずかに明るくする。
		[-0.27, 0.69, -2.31, 2.94, 2.43, 0.421, 0.216],
		[-0.02, 0.146, -0.31, 0.96, 0.143, 0.68, 0.214],
		[-0.64, 0.235, -0.465, 0.43, 0.23, 0.326, 0.298],
		[0.37, 0.224, -0.56, 0.593, 0.169, 0.332, 0.142],
		// 両脇の木立。足元灯に近づくほど空の色から琥珀へ。
		[-1.03, 1.04, -0.39, 0.54, 1.21, 0.384, 0.091],
		[1.13, 1.26, -0.29, 0.61, 1.47, 0.411, 0.077],
	];
	const count = pockets.length;
	const detailLevel = uniform(quality.pixelRatio < 0.7 ? 0 : 1);
	const geometry = new THREE.BoxGeometry(2, 2, 2);
	const weights = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
	geometry.setAttribute('aPocket', weights);
	const mist = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
	const mesh = new THREE.InstancedMesh(geometry, mist, count);
	mesh.name = 'HATARIA garden mist';
	mesh.count = detailLevel.value ? count : 3;
	mesh.renderOrder = 6;
	const pose = new THREE.Matrix4();
	for (let i = 0; i < count; i++) {
		const [x, y, z, w, h, d, strength] = pockets[i];
		mesh.setMatrixAt(i, pose.makeScale(w, h, d).setPosition(x, y, z));
		weights.setXYZW(i, 1 / w, 1 / h, 1 / d, strength);
	}

	const scale = uniform(new THREE.Vector3());
	// 楕円体の中心を原点、各半径を1とした座標系で、視線が中心に最も近づく点を求める。
	const pocket = attribute('aPocket', 'vec4');
	const vertex = attribute('position', 'vec3');
	const point = varying(vertex).setInterpolation('perspective', 'centroid');
	const incident = positionWorld.sub(cameraPosition);
	const direction = incident.mul(scale).mul(pocket.xyz);
	const ray = varying(direction).setInterpolation('perspective', 'centroid');
	// 視点から各領域までの距離は頂点側で求める。カメラが領域に入る前に透明にする。
	const eye = abs(vertex.sub(direction));
	const away = smoothstep(1.19, 2.06, max(eye.x, max(eye.y, eye.z)));
	const opacity = varying(away.mul(pocket.w).mul(u.air.damp)).setInterpolation('flat');
	const t = dot(point, ray).div(max(0.0001, dot(ray, ray)));
	const offset = point.sub(ray.mul(t));
	const thickness = max(0, float(1).sub(dot(offset, offset)));
	const center = positionWorld.sub(incident.mul(t));
	const drift = u.time.mul(vec2(0.0049, 0.0011));
	const seed = center.xz.mul(vec2(0.087, 0.132)).add(center.y.mul(vec2(0.043, 0.26))).sub(drift);
	const broad = texture(u.field, seed);
	const detail = texture(u.field, seed.mul(2.13).add(broad.rg.mul(0.12)).add(drift.mul(0.69)));
	const noise = detailLevel.greaterThan(0).select(
		broad.r.mul(0.47).add(broad.g.mul(0.14)).add(detail.r.mul(0.39)),
		broad.r.mul(0.69).add(broad.g.mul(0.31)),
	);
	const curl = smoothstep(0.27, 0.811, noise);
	const fade = smoothstep(0.8, 2.65, length(center.sub(cameraPosition)));
	const behind = smoothstep(5.91, 8.24, center.z.negate());
	const tendril = mix(curl.mul(0.88).add(0.12), broad.r.mul(0.61).add(0.39), behind);
	const vapor = tendril.mul(thickness).mul(thickness).mul(fade);
	// 水際の照明だけが暖かく、手前に流れた水煙は空の色に戻る。
	const bank = smoothstep(0.11, 0.82, abs(center.x.mul(scale.x)))
		.mul(smoothstep(2.13, 4.57, center.z.negate())).mul(float(1).sub(behind))
		.mul(float(1).sub(smoothstep(0.45, 1.57, center.y)));
	const sky = mix(vec3(0.167, 0.31, 0.418), vec3(0.079, 0.187, 0.334), behind);
	const moon = mix(sky, vec3(0.813, 0.42, 0.158), bank);
	mist.colorNode = moon.mul(u.air.lamplight).add(u.air.garden);
	mist.opacityNode = vapor.mul(opacity);
	parent.add(mesh);

	return {
		update({ rx, rz, cz }) {
			detailLevel.value = quality.pixelRatio < 0.7 ? 0 : 1;
			mesh.count = detailLevel.value ? count : 3;
			mesh.position.z = cz;
			mesh.scale.set(rx, 1, rz);
			scale.value.set(1 / rx, 1, 1 / rz);
		},
		reflecting(active) { mesh.visible = !active; },
		dispose() {
			mesh.removeFromParent();
			mesh.dispose();
			mist.dispose();
			geometry.dispose();
		},
	};
}

// 港の海霧、屋台や換気口からの湯気。建物に隠れる半透明の層を世界空間に置く。
export function cityAir(parent,u,field,sources) {
	const rng=createRng(591208), pose=new THREE.Object3D();
	const steam=new THREE.MeshBasicNodeMaterial({transparent:true,fog:false,side:THREE.DoubleSide,depthWrite:false});
	steam.forceSinglePass=true;
	const dist=length(positionWorld.sub(cameraPosition));
	const below=float(1).sub(smoothstep(-68,-58,positionWorld.y)).mul(smoothstep(-75,-70,positionWorld.y));
	const hue=mix(vec3(0.107,0.224,0.34),vec3(0.72,0.398,0.19),below);
	steam.colorNode=mix(mix(hue,vec3(0.76,0.87,0.96),u.day),vec3(0.92,0.524,0.296),u.sunset.mul(0.78));
	steam.opacityNode=Fn(()=>{
		const p=uv().sub(0.5).mul(2);
		// 上昇するにつれて横へ広がり、風下でほどける。各露店を同じ太さの白い柱にしない。
		const driftX = sin(u.time.mul(0.37).add(positionWorld.z.mul(0.61)).add(p.y.mul(2.4))).mul(0.17);
		const plume = vec2(p.x.add(driftX.mul(p.y.add(0.57))).mul(float(1.14).sub(p.y.mul(0.36))), p.y);
		const shape=float(1).sub(smoothstep(0.02,1,length(plume)));
		const world=vec2(positionWorld.x.add(positionWorld.z.mul(0.797)),positionWorld.y);
		const drift=vec2(u.time.mul(0.018),u.time.mul(-0.028));
		const seed=world.mul(0.017).add(uv().mul(vec2(0.69,0.34))).add(drift);
		const f=texture(field,seed);
		const b=texture(field,seed.mul(1.94).sub(drift.mul(0.92)).add(f.rg.mul(0.127)));
		const vapor=smoothstep(0.315,0.828,f.r.mul(0.43).add(f.g.mul(0.22)).add(b.r.mul(0.35)));
		const fade=smoothstep(1.7,9.8,dist).mul(float(1).sub(smoothstep(140,380,dist)));
		const edge=smoothstep(0.062,0.55,abs(dot(normalWorld,normalize(cameraPosition.sub(positionWorld)))));
		const surface=smoothstep(-75.85,-72.65,positionWorld.y);
		return surface.mul(edge).mul(shape).mul(vapor).mul(fade).mul(u.touring).mul(u.cloud.mul(0.085).add(mix(0.198,0.102,below)));
	})();
	const sheets=[];
	function layer(x,y,z,angle,w,h){sheets.push([x,y,z,angle,w,h]);}
	for(let i=0;i<22;i++){
		const sign=i%2?1:-1;
		layer(13+i*5.68+2*rng(),-68.35+0.81*rng(),-115+sign*(5.1+1.07*rng()),1.02+rng(),2.34+2.6*rng(),2.69+1.62*rng());
	}
	for(let i=0;i<13;i++){
		layer(3*rng()-1,-69+3*rng(),-77-i*15,0.52-rng(),16+9*rng(),5+5*rng());
		layer(27*i-93,-72.9+1.7*rng(),-365+rng()*79,rng()*2,58+rng()*36,7+rng()*9);
	}
	for(let i=0;i<90;i++) {
		const a=rng()*2*Math.PI, r=52+235*rng();
		layer(Math.sin(a)*r,rng()*97-55,Math.cos(a)*r-67,a+0.59*rng(),52+48*rng(),13+33*rng());
	}
	const banks=new THREE.InstancedMesh(new THREE.PlaneGeometry(),steam,sheets.length);
	for(let i=0;i<sheets.length;i++) {
		const [x,y,z,a,w,h]=sheets[i];
		pose.position.set(x,y,z);
		pose.rotation.set(0,a,0);
		pose.scale.set(w,h,1);
		pose.updateMatrix();
		banks.setMatrixAt(i,pose.matrix);
	}
	banks.renderOrder=2;
	parent.add(banks);
	// 街灯の輪郭から下へ広がる散乱光。アルファは外側と床で滑らかにゼロへ落とす。
	const material=new THREE.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
	material.forceSinglePass=true;
	material.colorNode=vec3(1);
	const p=uv().sub(vec2(0.5,0.78));
	const cone=clamp(p.y.negate(),0,0.78);
	const beam=float(1).sub(smoothstep(0.021,0.47,abs(p.x).div(cone.add(0.145))));
	const pool=beam.mul(cone).mul(1.36).mul(float(1).sub(smoothstep(0.37,0.77,cone)));
	const scatter=exp(length(p.mul(vec2(0.77,1))).mul(-13.7));
	material.opacityNode=scatter.mul(0.28).add(pool.mul(0.121)).mul(smoothstep(1.76,4.1,dist))
		.mul(float(1).sub(smoothstep(52,148,dist))).mul(u.lights).mul(u.touring);
	const lamps=sources.filter(s=>s[3]!==2);
	const fans=new THREE.InstancedMesh(new THREE.PlaneGeometry(),material,lamps.length);
	const color=new THREE.Color();
	for(let i=0;i<lamps.length;i++){
		const [x,y,z,cool]=lamps[i];
		const h=(y+70)/0.78;
		pose.position.set(x,y-h*0.28,z);
		pose.rotation.set(0,Math.abs(z+115)<6?1.4:0.29,0);
		pose.scale.set(h*1.27,h,1);
		pose.updateMatrix();
		fans.setMatrixAt(i,pose.matrix);
		fans.setColorAt(i,color.setHex(cool?0x87dfff:0xffbc72));
	}
	fans.renderOrder=3;
	parent.add(fans);
	u.tourMeshes?.push(banks, fans);
	return camera=>{
		banks.visible=!!u.touring.value && camera.position.y<307;
		fans.visible=!!u.touring.value && camera.position.y<74;
	};
}
