// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { smooth } from './mold.js';

// 床を z=0 として、窓から差し込む光を高さ 1 あたりの傾きで共有。
const azimuth = 0.645,
	elevation = 0.61;
export const sunSlope = new T.Vector3(
	-Math.sin(azimuth) / Math.tan(elevation),
	Math.cos(azimuth) / Math.tan(elevation),
	1,
);
export const source = sunSlope.clone().normalize();

export function shadowPoint(p, reverse, out) {
	const z = reverse ? p.z : -p.z;
	return out.set(p.x + sunSlope.x * z, p.y + sunSlope.y * z);
}

// 窓の開口と桟を作業面に投影したもの。半影を含む透過率を各材質とレンズで共有。
const windowX = [-10.8, 3.32, 0.79],
	windowY = [-3.44, 5.44, 0.76];
const sashX = [-3.38, -2.96, 0.31],
	sashY = [2.28, 2.68, 0.41];
const angle = 0.307,
	co = Math.cos(angle),
	si = Math.sin(angle);

function band(p, [a, b, s]) {
	return smooth(a - s, a + s, p) * (1 - smooth(b - s, b + s, p));
}

export function windowLight(x, y) {
	const u = x * co - y * si,
		v = x * si + y * co;
	return band(u, windowX) * band(v, windowY) * (1 - 0.84 * band(u, sashX)) * (1 - 0.76 * band(v, sashY));
}

export function reflection(camera, out) {
	const p = camera.position;
	shadowPoint(p, true, out);
	out.z = 0;
	if (p.z <= 0) return 0;
	// フレームの外の光もレンズの内面へ少し届く。距離を離すと照らされた範囲から外れる。
	const e = camera.matrixWorldInverse.elements;
	const x = e[0] * source.x + e[4] * source.y - e[8] * source.z;
	const y = e[1] * source.x + e[5] * source.y - e[9] * source.z;
	const z = -e[2] * source.x - e[6] * source.y + e[10] * source.z;
	if (z <= 0) return 0;
	const scale = camera.projectionMatrix.elements[5] / z;
	const edge = Math.max(Math.abs(y), Math.abs(x) / camera.aspect) * scale;
	return windowLight(out.x, out.y) * (1 - smooth(0.82, 1.59, edge)) * smooth(0.12, 0.45, z);
}

const vec = (p) => 'vec3(' + p.map((x) => x.toFixed(8)).join(',') + ')';
export const lightGLSL = `
  const vec3 lightSlope=${vec(sunSlope.toArray())};
  const vec3 sunRay=${vec(source.toArray())};
  float band(float x,vec3 s){
    return smoothstep(s.x-s.z,s.x+s.z,x)*(1.-smoothstep(s.y-s.z,s.y+s.z,x));
  }
  vec2 pane(vec2 p){
    return mat2(${co},${si},-${si},${co})*p;
  }
  float windowLight(vec2 p){
    vec2 k=pane(p);
    return band(k.x,${vec(windowX)})*band(k.y,${vec(windowY)})*
      (1.-.84*band(k.x,${vec(sashX)}))*(1.-.76*band(k.y,${vec(sashY)}));
  }
  // 仮想の窓を高さ 5 で切って、鏡面に映る窓の面積と交差する桟を求める。
  float windowIn(vec3 p,vec3 r){
    vec2 floorPoint=p.xy+r.xy*(5.-p.z)/max(.1,r.z)-5.*lightSlope.xy;
    return windowLight(floorPoint)*smoothstep(.06,.28,r.z);
  }
  vec2 shadowUV(vec2 p){
    return p/14.+.5;
  }
  float edgeFade(vec2 uv){
    vec2 d=abs(uv-.5);
    return 1.-smoothstep(.467,.5,max(d.x,d.y));
  }
  // 水平に近づいたら、床と床の滴を一緒に周囲光へ溶かす。
  float floorVisibility(){
    return smoothstep(.035,.168,viewMatrix[2][2]);
  }
  vec3 roomLight(vec3 dir){
    float lit=.5+.5*dot(dir,sunRay);
    vec3 mood=mix(vec3(.482,.629,.685),vec3(.9,.94,.922),lit);
    return mood+vec3(.081,.055,.034)*smoothstep(.8,1.,lit);
  }
  // 明るい膜や白い写真のハイライトに階調を残す。
  vec3 shoulder(vec3 c){
    const float k=.806;
    vec3 d=max(c-k,vec3(0.));
    return min(c,vec3(k))+(1.-k)*(1.-exp(-d/(1.-k)));
  }
`;

// 遮蔽マップは光の方向から見た最上面の高さ。半影の幅とバイアスで細かな凹凸を保護。
export const shadowGLSL = `
  uniform sampler2D castLight;
  float sunlight(vec3 p){
    vec2 q=p.xy-lightSlope.xy*p.z;
    vec2 uv=shadowUV(q);
    float depth=textureLod(castLight,uv,.74).g*8.;
    float occluded=smoothstep(.056,.205,depth-p.z);
    return windowLight(q)*(1.-occluded*edgeFade(uv));
  }
`;
