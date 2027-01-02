// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { lightGLSL, reflection } from './daylight.js';

// 発光は残りの明度に応じて加算。色が飽和する部分ほど寄与が少なくなる。
export const screenBlend = {
	transparent: true,
	depthWrite: false,
	blending: T.CustomBlending,
	blendSrc: T.OneMinusDstColorFactor,
	blendDst: T.OneFactor,
};

export const diffractionGLSL = `
  // 八枚絞り。長い波長ほど外側に回折する。光条の強い部分だけがほぼ白。
  vec3 diffraction(vec2 p){
    p=mat2(.9816,.1908,-.1908,.9816)*p;
    float r=length(p);
    float x=min(abs(p.x),abs(p.y)),y=min(abs(p.x-p.y),abs(p.x+p.y))*.7071;
    float blade=min(x,y);
    // 羽根の対ごとに光条の長さとにじみ幅がわずかに異なる。
    float pair=step(y,x);
    float l=mix(mix(1.,.86,step(abs(p.x),abs(p.y))),mix(.61,.79,step(0.,p.x*p.y)),pair);
    float width=.0052+(.022-.006*pair)*r;
    float ray=width/(width+blade);
    float fan=width/(width+.285*blade);
    vec3 spread=exp(-r*vec3(2.61,3.24,3.93)/l);
    return (.69*ray*ray+.28*fan*fan)*spread;
  }
`;

// 各レンズ面の反射を光軸を挟んだ倍率、像の大きさ、透過色、ぼけの種類で記述。
// 反射点の光源像、絞りの輪郭、フレネルの弧だけを小さな板に描く。
const ghosts = [
	[1, 1.31, 1, 0.934, 0.817, 0],
	[0.75, 0.43, 0.148, 0.069, 0.024, 1],
	[0.54, 0.126, 0.043, 0.16, 0.142, 1],
	[0.31, 0.036, 0.116, 0.183, 0.136, 1],
	[-0.29, 0.162, 0.057, 0.107, 0.158, 1],
	[-0.81, 0.117, 0.157, 0.227, 0.093, 1],
	[-0.945, 0.046, 0.134, 0.28, 0.167, 1],
	[-1.05, 0.452, 0.214, 0.094, 0.044, 1],
	[-1.2, 0.276, 0.38, 0.42, 0.45, 2],
	[0.71, 0.64, 0.19, 0.127, 0.166, 2],
];

export function lens(bench) {
	const p = new T.Vector3(),
		projected = new T.Vector3(),
		flareOrigin = new T.Vector2();
	const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2, 2));
	geometry.instanceCount = ghosts.length;
	const attr = (name, select) =>
		geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(ghosts.flatMap(select)), 3));
	attr('placement', (row) => [row[0], row[1], row[5]]);
	attr('coating', (row) => row.slice(2, 5));
	const material = new T.ShaderMaterial({
		...screenBlend,
		depthTest: false,
		uniforms: {
			room: bench.room,
			glint: { value: p },
			flareOrigin: { value: flareOrigin },
			intensity: { value: 0 },
			castLight: { value: bench.castLight },
			mirror: { value: bench.mirror },
		},
		vertexShader: `
      uniform vec3 glint;
      uniform vec2 flareOrigin;
      uniform float intensity;
      uniform sampler2D castLight,mirror;
      attribute vec3 placement,coating;
      varying vec2 q,axis;
      varying vec3 hue;
      varying float shape;
      ${lightGLSL}
      void main(){
        // 窓→作業面→レンズの両方の光路で、視野に入る半影を平均する。
        vec2 uv=shadowUV(glint.xy);
        float shade=.64*textureLod(castLight,uv,3.55).r+.36*textureLod(castLight,uv,4.97).r;
        float hidden=.64*textureLod(mirror,uv,2.29).r+.36*textureLod(mirror,uv,3.71).r;
        float trans=(1.-shade*edgeFade(uv))*(1.-hidden*edgeFade(uv));
        vec4 a=projectionMatrix*viewMatrix*vec4(glint,1.);
        float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
        vec2 offset=a.xy/a.w*vec2(aspect,1.);
        vec2 direction=offset/max(.12,length(offset));
        axis=direction;
        shape=placement.z;
        float radius=placement.y*min(1.,.48+.52*aspect);
        q=position.xy;
        float lensFalloff=.42+.58*smoothstep(.18,.89,length(offset));
        hue=coating*trans*intensity*dim()*dim()*(shape<.5?1.:lensFalloff);
        vec2 center=shape<.5?flareOrigin:offset*placement.x;
        gl_Position=vec4((center+q*radius)/vec2(aspect,1.),0.,1.);
      }`,
		fragmentShader: `
      varying vec2 q,axis;
      varying vec3 hue;
      varying float shape;
      ${diffractionGLSL}
      float iris(vec2 d){
        d=abs(d);
        float r=max(max(d.x,d.y),.7071*(d.x+d.y));
        return mix(r,length(d),.52);
      }
      void main(){
        float r=length(q);
        if(r>=1.)discard;
        vec3 emissive;
        if(shape<.5){
          vec3 broad=vec3(1.,.7,.44)*(.54*exp(-3.51*r)+.34*exp(-17.*r));
          vec3 core=vec3(1.,1.,.96)*(.72*exp(-42.*r)+.38*exp(-204.*r*r));
          float ring=(r-.23)/.05;
          emissive=core+broad+diffraction(q)*1.32+.074*vec3(1.,.44,.09)*exp(-ring*ring);
        }else if(shape<1.5){
          vec3 d=vec3(iris(q-.064*axis),iris(q),iris(q+.064*axis));
          vec3 fill=1.-smoothstep(vec3(.56),vec3(.92),d);
          vec3 edge=(d-.76)*14.;
          emissive=fill*(.38+.33*dot(q,axis))+.83*exp(-edge*edge);
        }else{
          vec3 band=(r-vec3(.812,.758,.707))/.061;
          float cap=pow(max(0.,-dot(q,axis)/max(.01,r)),1.65);
          emissive=exp(-band*band)*cap*(.83+.17*cos(74.*r));
        }
        gl_FragColor=vec4(emissive*hue*(1.-smoothstep(.87,1.,r)),1.);
      }`,
	});
	const mesh = new T.Mesh(geometry, material);
	mesh.frustumCulled = false;
	mesh.renderOrder = 50;
	return {
		mesh,
		update(camera, enabled) {
			const strength = enabled ? reflection(camera, p) : 0;
			material.uniforms.intensity.value = strength;
			mesh.visible = strength > 0.001;
			if (!mesh.visible) return;
			projected.copy(p).project(camera);
			// 光源像だけを上端の外へ置く。画面半高を基準に、白い芯が減衰する半径の
			// 16% を空ける。光軸を横切っても移動先の辺を切り替えず、左右の動きを保つ。
			// 影と色分散した反射には、床の本来の反射点 p をそのまま渡す。
			const radius = ghosts[0][1] * Math.min(1, 0.48 + 0.52 * camera.aspect);
			flareOrigin.set(projected.x * camera.aspect, Math.max(projected.y, 1 + 0.16 * radius));
		},
		dispose() {
			mesh.geometry.dispose();
			mesh.material.dispose();
		},
	};
}
