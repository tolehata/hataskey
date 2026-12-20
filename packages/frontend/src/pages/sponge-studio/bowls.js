// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { lightGLSL, shadowGLSL } from './daylight.js';

export const glazes = ['#126b98', '#a03e47', '#146c52'];

// 作業面にはめ込んだ浅い器。内側の上縁を、着水を量る円（半径1）に合わせる。
// 口にほとんど段差をつけず、スポンジをそのまま滑らせられるようにする。
const profile = [
	[1.124, 0.002],
	[1.12, 0.027],
	[1.105, 0.069],
	[1.075, 0.094],
	[1.04, 0.092],
	[1.018, 0.078],
	[1, 0.062],
	[0.964, 0.04],
	[0.87, 0.017],
	[0.74, 0.011],
	[0, 0.009],
];
const vertexShader = `
  varying vec3 pos,face;
  varying vec2 local;
  void main(){
    pos=(modelMatrix*vec4(position,1.)).xyz;
    local=position.xy;
    face=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`;
const fragmentShader = `
  varying vec3 pos,face;
  varying vec2 local;
  uniform vec3 glaze;
  uniform sampler2D stamp;
  uniform float amount,age,limit;
  uniform vec2 splash;
  ${lightGLSL}
  ${shadowGLSL}
  void main(){
    vec3 v=normalize(cameraPosition-pos);
    vec3 n=normalize(face);
    float r=length(local);
    float angle=atan(local.x,local.y);
    float progress=fract(angle/6.2831853);
    float light=sunlight(pos);
    float sky=textureLod(castLight,shadowUV(pos.xy),2.8).r;
    float shade=1.-.29*sky;
    float ring=smoothstep(.995,1.009,r)*(1.-smoothstep(1.084,1.099,r));
    float speckle=fract(sin(dot(floor(local*209.),vec2(13.2,79.1)))*4253.75);
    vec3 clay=vec3(.912,.965,.953)+.032*speckle;
    float tick=smoothstep(.975,.994,cos(angle*32.))*smoothstep(.82,.851,r)*(1.-smoothstep(.91,.92,r));
    clay=mix(clay,glaze,.68*tick);
    vec3 color=mix(clay,glaze,ring);
    float glazeFill=1.-smoothstep(amount-.002,amount+.002,progress);
    color=mix(color,amount>limit?vec3(1.,.36,.21):vec3(.42,1.,.93),ring*glazeFill*.94);
    float stampInk=texture2D(stamp,local*.5+.5).a;
    color=mix(color,glaze,stampInk);
    float lip=smoothstep(.77,.985,r)*(1.-smoothstep(.99,1.015,r));
    color*=1.-.23*lip;
    float diff=max(dot(n,sunRay),0.);
    vec3 base=color*(.67+.1*n.z+.08*diff+light*vec3(.31,.264,.21)*diff);
    vec3 ray=reflect(-v,n);
    float gloss=pow(max(dot(ray,sunRay),0.),78.)*light;
    base+=(gloss*.87+windowIn(pos,ray)*.21+pow(1.-abs(dot(n,v)),4.)*.105)*shade;
    // 水は陶器の内側で広がる。波紋の始点に最後の滴の着水位置を使う。
    float spread=length(local-splash)-age*2.9;
    float wave=exp(-14.*abs(spread))*cos(40.*spread)*exp(-age*2.);
    float edge=r-.93*pow(clamp(amount,0.,1.),.29)-.022*wave;
    float water=1.-smoothstep(-.014,.0,edge);
    float film=exp(-68.*abs(edge));
    vec3 pool=mix(base,vec3(.077,.671,.81),.41-.27*stampInk);
    pool+=.14*wave+vec3(.1,.2,.21)*film;
    pool+=.09*windowIn(pos,reflect(-v,normalize(vec3(local*.25+wave*.4,1.))));
    base=mix(base,pool,water);
    gl_FragColor=vec4(shoulder(base*shade),1.);
  }`;

function label(index, bowl) {
	const canvas = globalThis.document.createElement('canvas');
	canvas.width = canvas.height = 256;
	const ctx = canvas.getContext('2d');
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.font = 'bold 50px sans-serif';
	ctx.fillText('ABC'[index], 128, 97);
	ctx.font = 'bold 41px sans-serif';
	ctx.fillText(bowl.goal + ' mL', 128, 157);
	return new T.CanvasTexture(canvas);
}

export function mountBowls(scene, bowls) {
	const group = new T.Group();
	scene.scene.add(group);
	const rim = new T.LatheGeometry(
		profile.map((p) => new T.Vector2(...p)),
		112,
	).rotateX(Math.PI / 2);
	const shadow = new T.PlaneGeometry(2.9, 2.9);
	const contact = new T.ShaderMaterial({
		transparent: true,
		depthWrite: false,
		vertexShader,
		fragmentShader: `
      varying vec2 local;
      void main(){
        float distanceToShade=length(local-vec2(.055,-.065));
        float ao=length(local);
        gl_FragColor=vec4(.04,.18,.24,.21*(1.-smoothstep(1.09,1.25,distanceToShade))+.37*(1.-smoothstep(1.08,1.18,ao)));
      }`,
	});
	const inks = bowls.map((b, i) => {
		const uniforms = {
			glaze: { value: new T.Color(glazes[i]).convertLinearToSRGB() },
			stamp: { value: label(i, b) },
			limit: { value: 1 + b.tolerance / b.goal },
			amount: { value: 0 },
			splash: { value: new T.Vector2() },
			age: { value: 2 },
			castLight: { value: scene.bench.castLight },
		};
		const vessel = new T.Mesh(rim, new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms }));
		const shade = new T.Mesh(shadow, contact);
		for (const mesh of [vessel, shade]) {
			mesh.scale.set(b.r, b.r, b.r);
			mesh.position.set(b.x, b.y, 0.002);
			group.add(mesh);
		}
		return uniforms;
	});
	return {
		splash(i, x, y) {
			const u = inks[i],
				b = bowls[i];
			if (u.age.value < 0.21) return;
			u.age.value = 0;
			u.splash.value.set((x - b.x) / b.r, (y - b.y) / b.r);
		},
		update(amounts, dt) {
			group.visible = scene.bench.floor.visible;
			for (const [i, u] of inks.entries()) {
				u.amount.value = amounts[i] / bowls[i].goal;
				u.age.value += dt;
			}
			return inks.some((u) => u.age.value < 0.71);
		},
		dispose() {
			scene.scene.remove(group);
			rim.dispose();
			shadow.dispose();
			contact.dispose();
			for (const mesh of group.children) if (mesh.material !== contact) {
					mesh.material.uniforms.stamp.value.dispose();
					mesh.material.dispose();
				}
		},
	};
}
