/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import * as THREE from 'three/webgpu';
import { Fn, If, float, vec2, vec3, uniform, exp, length, abs, smoothstep, screenSize, uv, perspectiveDepthToViewZ } from 'three/tsl';

const { smoothstep: ease } = THREE.MathUtils;

// 同一の深度バッファから直射光の可視率を取る。光源1個につき全画面パスを増やさない。
export function createLens(camera, depth, mobile = false) {
	const eye = new THREE.Vector3();
	const light = uniform(new THREE.Vector4(0,0,0,0));
	const tint = uniform(new THREE.Color());
	const sun = uniform(new THREE.Vector4(0,0,0,0));
	const near = uniform(camera.near), far = uniform(camera.far);
	const aspect = vec2(screenSize.x.div(screenSize.y), 1);
	function sample(spot, delta) {
		const z = depth.sample(spot.xy.add(delta)).r;
		const dist = perspectiveDepthToViewZ(z,near,far).negate();
		return smoothstep(-0.66,0.14,dist.sub(spot.z).add(0.34));
	}
	function flare(spot, sunlight, color) {
		const frag = uv().sub(spot.xy).mul(aspect);
		const radius = length(frag);
		const d = sunlight ? 0.0066 : 0.00163;
		const visible = sample(spot,vec2(0)).mul(0.4)
			.add(sample(spot,vec2(d,0)).add(sample(spot,vec2(-d,0)))
				.add(sample(spot,vec2(0,d))).add(sample(spot,vec2(0,-d))).mul(0.15));
		const core = exp(radius.mul(sunlight ? -34 : -135)).mul(sunlight ? 2.3 : 1.53);
		const glow = exp(radius.mul(sunlight ? -6.4 : -19)).mul(sunlight ? 0.335 : 0.106);
		const dy = abs(frag.y);
		const dx = abs(frag.x);
		const line = exp(dy.mul(-476).sub(dx.mul(sunlight ? 4.8 : 9.6))).mul(0.57)
			.add(exp(dy.mul(-110).sub(dx.mul(sunlight ? 5.7 : 14.7))).mul(0.089));
		const shaft = vec3(0.285,0.65,0.975).mul(line);
		const axis = spot.xy.sub(0.5).mul(aspect);
		const offset = uv().sub(0.5).mul(aspect);
		const ghost = (t, r) => {
			const radial = length(offset.add(axis.mul(t))).div(r);
			return float(1).sub(smoothstep(0.83,1.08,radial)).mul(radial.mul(radial).add(0.24));
		};
		const internal = vec3(0.14,0.72,0.83).mul(ghost(0.42,0.031).mul(0.096).add(ghost(1.08,0.071).mul(0.047)))
			.add(vec3(1,0.419,0.207).mul(ghost(0.59,0.016).mul(0.12).add(ghost(-0.52,0.116).mul(0.028))));
		const arc = abs(length(offset.add(axis.mul(0.94))).sub(0.213));
		const scatter = internal.add(vec3(0.32,0.6,0.8).mul(exp(arc.mul(-92)).mul(0.035)))
			.mul(smoothstep(0.04,0.35,length(axis))).mul(sunlight ? 1 : 0.41);
		return color.mul(core.add(glow)).add(shaft).add(scatter).mul(spot.w).mul(visible);
	}
	const color = Fn(()=>{
		const result = vec3(0).toVar();
		If(sun.w.greaterThan(0.001),()=>{ result.addAssign(flare(sun,true,vec3(1,0.478,0.201))); });
		If(light.w.greaterThan(0.001),()=>{ result.addAssign(flare(light,false,tint)); });
		return result;
	})();
	const star = new THREE.Vector3();
	let active = -1;
	let strength = 0;
	let last=0;
	const amber = new THREE.Color(1,0.485,0.177),ice = new THREE.Color(0.34,0.83,1),ruby = new THREE.Color(1,0.231,0.085);
	function project(pos) {
		eye.copy(pos).applyMatrix4(camera.matrixWorldInverse);
		const z = -eye.z;
		if(z<1.1) return 0;
		eye.applyMatrix4(camera.projectionMatrix);
		const edge = Math.max(Math.abs(eye.x),Math.abs(eye.y));
		eye.set(eye.x*0.5+0.5,0.5-eye.y*0.5,z);
		return 1-ease(edge,0.59,0.985);
	}
	return {color, update(ctx,frame) {
		near.value=camera.near;
		far.value=camera.far;
		const { touring,beacons }=frame;
		light.value.w=sun.value.w=0;
		const delta=ctx.timeSec-last;
		last=ctx.timeSec;
		if(!touring) { active=-1; strength=0; return; }
		star.copy(camera.position).addScaledVector(frame.sun,4100);
		const exposure = (0.23 + 0.77 * ease(camera.aspect,0.58,1.31)) * (mobile ? 0.36 : 1);
		const fade=project(star)*touring*exposure*ease(frame.sun.y,-0.02,0.09)*(1-(ctx.sky.overcast||0))*(1-frame.shade);
		sun.value.set(eye.x,eye.y,eye.z,fade);
		let best=-1, score=0;
		for (let i=0;i<beacons.length;i++){
			const beacon=beacons[i];
			star.fromArray(beacon);
			const weight=project(star)*ease(eye.z,1.1,5)*(1-ease(eye.z,2,beacon[4]||66))*(active===i?1.09:1)*(beacon[3]===2?0.69:1);
			if(weight>score){ best=i; score=weight; }
		}
		if (delta>0.5 || active===-1) { active=best; strength=1; }
		if (active!==best) {
			strength=Math.max(0,strength-delta*5.7);
			if(strength<=0) active=best;
		}
		if(active<0) return;
		const picked=beacons[active];
		const edge=project(star.fromArray(picked));
		if(active===best) strength+=Math.min(1-strength,delta*3.8);
		tint.value.copy(picked[3]===2?ruby:picked[3]?ice:amber);
		const weight=edge*ease(eye.z,1.1,5)*(1-ease(eye.z,12,picked[4]||86));
		light.value.set(eye.x,eye.y,eye.z,strength*weight*touring*exposure*(0.95-0.69*ctx.sky.capsuleDay)*(picked[3]===2?0.54:1));
	}};
}
