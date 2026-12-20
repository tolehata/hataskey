// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { seedRandom, clamp } from './mold.js';
import { beadLimit, surfaceBeads } from './beads.js';
import { pool } from './pool.js';
import { lightGLSL, shadowGLSL } from './daylight.js';
import { screenBlend, diffractionGLSL } from './lens.js';

const limit = 240;

// 水と空気の境界で反射する窓と、下側の縁に集まる屈折光を分けて描く。
function droplets(bench, attached = false) {
	const geometry = attached
		? new T.SphereGeometry(1, 16, 8, 0, 2 * Math.PI, 0, 0.7 * Math.PI).rotateX(Math.PI / 2)
		: new T.SphereGeometry(1, 20, 12);
	return new T.InstancedMesh(
		geometry,
		new T.ShaderMaterial({
			defines: attached ? { ATTACHED: 1 } : {},
			transparent: true,
			depthWrite: false,
			uniforms: { castLight: { value: bench.castLight } },
			vertexShader: `
      varying vec3 N,P;
      varying float onFloor;
      #ifdef ATTACHED
        varying vec3 base;
        varying float height,visibility;
      #endif
      void main(){
        P=(instanceMatrix*vec4(position,1.)).xyz;
        #ifdef ATTACHED
          mat3 axes=mat3(instanceMatrix);
          // 直交する三軸。逆転置で法線を返すので、横長の滴も圧縮後も窓が滑らない。
          vec3 squared=vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
          N=axes*(normal/squared);
          base=normalize(axes[2]);
          height=position.z;
          visibility=smoothstep(.001,.013,sqrt(squared.x));
          onFloor=0.;
        #else
        onFloor=instanceMatrix[3].z<0.?1.:0.;
        N=normal/vec3(instanceMatrix[0][0],instanceMatrix[1][1],instanceMatrix[2][2]);
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
			fragmentShader: `
      varying vec3 N,P;
      varying float onFloor;
      #ifdef ATTACHED
        varying vec3 base;
        varying float height,visibility;
      #endif
      ${lightGLSL}
      ${shadowGLSL}
      void main(){
        vec3 n=normalize(N),v=normalize(cameraPosition-P);
        vec3 r=reflect(-v,n);
        float nv=clamp(dot(n,v),0.,1.);
        float rim=pow(1.-nv,2.);
        float sky=smoothstep(-.46,.63,r.z);
        vec3 c=mix(vec3(.872,.974,1.),vec3(.236,.431,.519),sky);
        c=mix(c,vec3(.048,.208,.248),rim);
        float sun=sunlight(P);
        float glass=windowIn(P,r)*(.68+.32*sun);
        float spec=pow(max(dot(sunRay,r),0.),58.)*sun;
        float edge=pow(max(0.,1.-abs(r.z+.52)),8.);
        #ifdef ATTACHED
          // スポンジに映り込む作業台の縁は、飛沫よりも狭い。
          edge*=.23+.61*smoothstep(.16,.95,base.z);
        #endif
        float focus=pow(max(0.,dot(-r,sunRay)),9.)*(.33+.67*sun);
        c+=vec3(.91,.962,1.)*(.68*glass+.21*edge);
        c+=vec3(1.,.977,.89)*(2.5*spec+1.04*focus);
        // 陰の滴にも直射とは異なる広い天窓が映り込む。
        float diffuseSky=pow(max(0.,r.z),5.)*(1.-sun);
        c+=.47*pow(1.-nv,6.)+.57*diffuseSky;
        float opacity=.086+.62*rim+.86*glass+.205*sky+.38*edge+.76*spec+.48*focus;
        #ifdef ATTACHED
          // 泡に触れる縁は暗く、光の反対側だけに屈折した細い弧が残る。
          float light=clamp(dot(sunRay,base),0.,1.)*sun;
          float opposite=max(0.,dot(-n,sunRay-base*dot(sunRay,base)));
          float arc=pow(opposite,2.)*light*exp(-16.*(height-.29)*(height-.29));
          float contact=1.-smoothstep(-.06,.49,height);
          c=mix(c,vec3(.123,.106,.06),contact*.74);
          c+=vec3(1.,.91,.71)*arc*2.3;
          opacity=.77*opacity+.39*diffuseSky+.33*contact+1.36*arc;
          gl_FragColor=vec4(shoulder(c),clamp(opacity,0.,1.)*visibility);
        #else
          gl_FragColor=vec4(c,clamp(opacity+.44*diffuseSky,.0,1.)*mix(1.,floorVisibility(),onFloor));
        #endif
      }`,
		}),
		attached ? beadLimit : limit,
	);
}

function glints(bench) {
	return new T.InstancedMesh(
		new T.PlaneGeometry(5, 5),
		new T.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			uniforms: { castLight: { value: bench.castLight } },
			vertexShader: `
      varying vec2 p;
      varying float sun;
      ${lightGLSL}
      ${shadowGLSL}
      void main(){
        p=position.xy;
        sun=sunlight(instanceMatrix[3].xyz);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
			fragmentShader: `
      varying vec2 p;
      varying float sun;
      ${lightGLSL}
      void main(){
        vec2 offset=-normalize(sunRay.xy);
        float radius=length(p);
        float ambient=1.-smoothstep(.82,1.21,radius);
        float castShadow=1.-smoothstep(.72,1.52,length(p-.82*offset));
        float light=(1.-smoothstep(.11,.64,length(p-.91*offset)))*sun;
        float arc=(1.-smoothstep(.0,.29,abs(radius-.83)))*smoothstep(.23,.88,dot(p,offset))*sun;
        gl_FragColor=vec4(mix(vec3(.035,.154,.209),vec3(1.21,1.23,1.35),light+arc),
          (ambient*.205+castShadow*sun*.302+light*.42+arc*.32)*floorVisibility());
      }`,
		}),
		limit,
	);
}

// 楕円体で太陽をレンズへ返す位置は、法線が光線と視線の二等分線に一致する点。
// その反射点を中心に回折像を描く。奥行き判定でスポンジの後ろにある滴は隠れる。
function highlights(bench, drops, attached = false) {
	const mesh = new T.InstancedMesh(
		new T.PlaneGeometry(2, 2),
		new T.ShaderMaterial({
			...screenBlend,
			defines: attached ? { ATTACHED: 1 } : {},
			uniforms: { castLight: { value: bench.castLight } },
			vertexShader: `
      varying vec2 q;
      varying float brightness;
      ${lightGLSL}
      ${shadowGLSL}
      void main(){
        q=position.xy;
        vec3 center=instanceMatrix[3].xyz;
        vec3 view=normalize(cameraPosition-center);
        vec3 h=normalize(view+sunRay);
        #ifdef ATTACHED
        mat3 axes=mat3(instanceMatrix);
        vec3 glint=center+axes*normalize(transpose(axes)*h);
        vec3 base=normalize(axes[2]);
        float bend=smoothstep(.09,.69,dot(h,base));
        float radius=length(axes[0]);
        float power=smoothstep(.016,.081,radius);
        float factor=.74*smoothstep(-.06,.48,dot(base,sunRay));
        #else
        vec3 scale=vec3(instanceMatrix[0][0],instanceMatrix[1][1],instanceMatrix[2][2]);
        vec3 glint=center+scale*normalize(h*scale);
        float bend=smoothstep(.48,.98,h.z);
        float radius=scale.y;
        float power=smoothstep(.021,.089,radius);
        float sizeBias=smoothstep(.62,1.34,scale.x/scale.y);
        float factor=center.z<0.?(.21+.46*sizeBias)*floorVisibility():1.;
        #endif
        // 飛沫の中でも窓の全体を映せる大きな粒ほど強い。斜めの反射はぼかす。
        float polish=exp(-6.*dot(h.xy,h.xy));
        brightness=sunlight(glint)*bend*power*factor*(.25+.75*polish);
        vec4 pos=viewMatrix*vec4(glint,1.);
        pos.xy+=q*radius*(1.38+1.63*power);
        gl_Position=projectionMatrix*pos;
      }`,
			fragmentShader: `
      varying vec2 q;
      varying float brightness;
      ${diffractionGLSL}
      void main(){
        float r=length(q);
        if(r>=1.)discard;
        vec3 glow=vec3(1.,.945,.84)*(.69*exp(-8.*r)+.26*exp(-3.*r));
        vec3 rays=diffraction(q*.44)*.89;
        gl_FragColor=vec4((glow+rays)*brightness*(1.-smoothstep(.72,1.,r)),1.);
      }`,
		}),
		drops.instanceMatrix.count,
	);
	mesh.instanceMatrix = drops.instanceMatrix;
	return mesh;
}

export function water(scene, bench) {
	const pools = pool(scene, bench);
	const drops = droplets(bench),
		spots = glints(bench),
		rays = highlights(bench, drops);
	const beads = droplets(bench, true),
		beadRays = highlights(bench, beads, true);
	const renderBeads = surfaceBeads(beads);
	beads.name = 'beads';
	beadRays.name = 'bead-rays';
	const matrix = new T.Matrix4(),
		rand = seedRandom(493);
	const meshes = [drops, spots, rays, beads, beadRays];
	for (const mesh of meshes) mesh.frustumCulled = false;
	spots.renderOrder = 1;
	drops.renderOrder = beads.renderOrder = 2;
	rays.renderOrder = beadRays.renderOrder = 3;
	scene.add(...meshes);
	let flying = [],
		budget = 0;
	const onFloor = (x, y, r, k = 1) => {
		spots.setMatrixAt(spots.count++, matrix.makeScale(r * k, r, 1).setPosition(x, y, 0.001));
		drops.setMatrixAt(drops.count++, matrix.makeScale(r * k, r, r * 0.59).setPosition(x, y, -0.001));
	};

	function spray(event) {
		const { type, p, amount, speed, wet } = event;
		let count = 0,
			power = 0.5;
		if (type === 'drop') {
			budget += amount * 5.5;
			count = Math.floor(budget);
			budget -= count;
			power = speed;
		} else if (type === 'impact') {
			count = Math.round(2 * wet * Math.min(speed, 10));
			power = Math.min(speed / 12, 1);
		} else if (type === 'wet') {
			count = Math.min(9, Math.ceil(amount * 0.45));
		}
		for (let i = 0; i < count && flying.length < 108; i++) {
			const t = rand() * 2 * Math.PI,
				c = Math.cos(t),
				s = Math.sin(t),
				dist = type === 'drop' ? 0.12 + rand() * 0.25 : 0.08;
			const v = (1 + rand() * 5) * power,
				r = (0.014 + rand() ** 2 * 0.049) * (0.64 + 0.42 * power);
			flying.push({
				x: p[0] + dist * c,
				y: p[1] + dist * s,
				z: Math.max(0.025, p[2]) + (type === 'drop' ? 0.48 : 0),
				vx: v * c,
				vy: v * s,
				vz: 1.9 + 2.9 * rand() * power,
				r,
			});
		}
	}

	function render(w, dt, above, flare, surface) {
		drops.count = spots.count = 0;
		pools.render(w, above, onFloor);
		// 床のある世界では、着水まで位置も速度も物理側の水を使う。
		if (w.floor) for (const d of w.floor.air) {
				if (drops.count >= limit) break;
				const r = clamp(Math.cbrt(d.m / 122), 0.012, 0.086);
				drops.setMatrixAt(
					drops.count++,
					matrix.makeScale(r, r, r * (1 + Math.abs(d.vz) * 0.086)).setPosition(d.x, d.y, d.z),
				);
			}
		for (let i = flying.length - 1; i >= 0; i--) {
			const d = flying[i];
			d.vz -= 24 * dt;
			d.vx += 24 * dt * clamp(w.tilt[0], -1, 1);
			d.vy += 24 * dt * clamp(w.tilt[1], -1, 1);
			d.x += dt * d.vx;
			d.y += dt * d.vy;
			d.z += dt * d.vz;
			if (d.z <= 0.005) {
				flying.splice(i, 1);
				continue;
			}
			if (drops.count >= limit) continue;
			const r = d.r;
			drops.setMatrixAt(
				drops.count++,
				matrix.makeScale(r, r, r * (1 + Math.abs(d.vz) * 0.056)).setPosition(d.x, d.y, d.z),
			);
		}
		// 表面の滴は物理側の飛沫や床の描画上限から独立させる。
		renderBeads(w, surface);
		beadRays.visible = flare;
		beadRays.count = beads.count;
		rays.visible = flare;
		rays.count = drops.count;
		drops.instanceMatrix.needsUpdate = spots.instanceMatrix.needsUpdate = true;
	}

	return {
		render,
		spray,
		get active() {
			return flying.length > 0;
		},
		clear() {
			pools.clear();
			flying = [];
			budget = 0;
		},
		dispose() {
			pools.dispose();
			for (const mesh of meshes) {
				mesh.geometry.dispose();
				mesh.material.dispose();
				mesh.dispose();
			}
		},
	};
}
