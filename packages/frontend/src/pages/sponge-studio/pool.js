// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { lightGLSL, shadowGLSL } from './daylight.js';

const W = 448,
	H = 340;
const maxWaves = 11;
const profile = `
  uniform sampler2D density;
  uniform vec2 extent;
  varying vec3 P;
  float field(vec2 q){
    vec2 d=texture2D(density,q).rg;
    return 5.*(d.x+d.y/255.);
  }
  float heightOf(float d){
    return .058*(1.-exp(-1.47*max(0.,d-.187)));
  }
`;

// 水柱を重ねて水深に変換。1滴ずつの輪郭を描かず、合流すると一つの縁になる。
// RGの上位・下位バイトを別々に補間して、浮動小数点テクスチャなしで勾配を保つ。
function surface(bench, texture, extent, waves) {
	return new T.ShaderMaterial({
		uniforms: {
			density: { value: texture },
			extent: { value: extent },
			plain: { value: true },
			contact: { value: bench.floor.material.uniforms.contact.value },
			castLight: { value: bench.castLight },
			waves: { value: waves },
			count: { value: 0 },
		},
		transparent: true,
		depthWrite: false,
		vertexShader:
			profile +
			`
      void main(){
        P=vec3(position.xy*extent,.002+heightOf(field(uv)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
		fragmentShader:
			profile +
			lightGLSL +
			shadowGLSL +
			`
      uniform sampler2D contact;
      uniform bool plain;
      uniform vec4 waves[${maxWaves}];
      uniform int count;
      vec2 waveSlope(vec2 p){
        vec2 slope=vec2(0.);
        for(int i=0;i<${maxWaves};i++){
          if(i>=count)break;
          vec4 w=waves[i];
          vec2 delta=p-w.xy;
          float r=length(delta);
          float f=r-w.z*2.43;
          float power=w.w*exp(-19.*f*f-4.5*w.z)*(1.-smoothstep(.35,.49,w.z));
          slope+=.29*power*sin(f*39.)*delta/(r+.022);
        }
        return slope;
      }
      void main(){
        vec2 q=P.xy/extent+.5;
        float d=field(q);
        if(d<.036)discard;
        float aa=clamp(fwidth(d)*.76,.018,.165);
        vec2 du=vec2(1.12/${W}.,0.),dv=vec2(0.,1.12/${H}.);
        vec2 slope=vec2(heightOf(field(q+du))-heightOf(field(q-du)),
          heightOf(field(q+dv))-heightOf(field(q-dv)))/((du+dv)*2.*extent);
        slope+=waveSlope(P.xy)*smoothstep(.19,.53,d);
        vec3 n=normalize(vec3(-slope,1.)),v=normalize(cameraPosition-P);
        float nv=clamp(dot(n,v),0.,1.);
        vec3 r=reflect(-v,n);
        float fresnel=.023+.977*pow(1.-nv,4.7);
        float sun=sunlight(P);
        vec3 transmitted=refract(-v,n,.751);
        vec2 foot=P.xy+transmitted.xy*heightOf(d)/max(.16,-transmitted.z);
        // 水中でずれた接触影と、低い角度に映るスポンジの底面。
        float shadow=textureLod(contact,shadowUV(foot),1.65).g;
        float shade=textureLod(castLight,shadowUV(foot),2.75).r;
        float foam=textureLod(contact,shadowUV(P.xy+r.xy*.19/max(.29,r.z)),2.54).g;
        float warm=textureLod(contact,shadowUV(P.xy+r.xy*.76/max(.34,r.z)),3.53).b;
        warm*=smoothstep(.11,.65,r.z)*(1.-foam);
        vec3 tint=mix(vec3(.195,.346,.395),vec3(.332,.563,.632),sun)*(1.-.51*shadow-.26*shade);
        vec3 reflected=mix(vec3(.736,.853,.902),vec3(.071,.205,.261),smoothstep(-.73,.18,r.z));
        float window=windowIn(P,r);
        reflected+=vec3(.861,.923,.946)*window*(.56+.44*sun);
        reflected=mix(reflected,plain?vec3(.898,.685,.324):vec3(.675,.735,.747),warm*.7);
        reflected=mix(reflected,vec3(.052,.229,.209),foam*.78);
        float edge=1.-smoothstep(.21,.81,d);
        float rim=1.-smoothstep(.0,.129,abs(d-.204));
        float sky=smoothstep(.44,.94,r.z);
        float spec=clamp(dot(r,sunRay),0.,1.);
        float glint=(.69*pow(spec,145.)+4.1*pow(spec,1750.))*sun;
        vec2 outward=n.xy/(.016+length(n.xy));
        float lightSide=dot(outward,normalize(sunRay.xy));
        float trapped=smoothstep(.08,.62,-lightSide);
        float caustic=pow(max(-lightSide,0.),2.1);
        // 入射方向の反対側に屈折した光が集まる。影では広い天窓だけを拾う。
        float bandCenter=.337+.091*trapped-.066*n.z;
        float arc=exp(-72.*(d-bandCenter)*(d-bandCenter));
        float thinArc=exp(-227.*(d-.285)*(d-.285));
        float focus=arc*caustic*(.19+.51*sun)+thinArc*sky*(.34+.21*sun);
        float shine=(window*.23+sky*.12)*(1.-foam)+glint+focus;
        float reflectedPart=clamp(fresnel+.25*sky+.44*window+.37*warm+.095,0.,1.);
        vec3 color=mix(tint,reflected,reflectedPart);
        color*=1.-(.23*rim+.16*edge)*(1.-trapped);
        color+=vec3(1.,.965,.842)*(glint+focus)+vec3(.81,.894,1.)*sky*.29;
        float visible=smoothstep(.178-aa,.178+aa,d);
        float opacity=.089+(.186*edge+.123*rim)*(1.-.65*trapped)+.43*fresnel+.81*shine+.24*foam+.19*warm;
        // メニスカスの外、湿った縁に落ちるごく薄い影。
        float outside=smoothstep(.034,.21,d)*(1.-visible)*(.13+.23*sun);
        color=mix(vec3(.09,.223,.267)+vec3(.8,.84,.79)*trapped*sun,shoulder(color),visible);
        gl_FragColor=vec4(color,clamp(visible*opacity+outside,0.,1.)*floorVisibility());
      }`,
	});
}

export function pool(scene, bench) {
	const extent = new T.Vector2();
	const density = new Float32Array(W * H),
		packed = new Uint8Array(W * H * 2);
	const texture = new T.DataTexture(packed, W, H, T.RGFormat, T.UnsignedByteType);
	texture.minFilter = texture.magFilter = T.LinearFilter;
	const waves = Array.from({ length: maxWaves }, () => new T.Vector4());
	const material = surface(bench, texture, extent, waves);
	const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 204, 154), material);
	mesh.frustumCulled = false;
	mesh.renderOrder = 1;
	scene.add(mesh);
	let source = null,
		revision = -1,
		beads = [],
		hasPool = false;

	function rebuild(tray) {
		source = tray;
		revision = tray.version;
		beads.length = 0;
		extent.set(2 * tray.bounds.x + 0.66, 2 * tray.bounds.y + 0.66);
		density.fill(0);
		hasPool = false;
		const kx = W / extent.x,
			ky = H / extent.y;
		for (const p of tray.points) {
			if (!p.neighbors && !p.streak && beads.length < 90) {
				beads.push(p);
				continue;
			}
			hasPool = true;
			const x = p.x * kx + W * 0.5 - 0.5,
				y = p.y * ky + H * 0.5 - 0.5;
			const radius = 0.251 * Math.min(1, Math.sqrt(p.m / 0.072) + 0.09);
			const stroke = p.neighbors ? 0 : p.streak;
			const extentX = radius * (1 + 1.9 * stroke),
				extentY = radius * (1 - 0.34 * stroke);
			const ca = Math.cos(p.angle),
				sa = Math.sin(p.angle);
			const ax = ca / (extentX * kx),
				ay = sa / (extentX * ky),
				bx = -sa / (extentY * kx),
				by = ca / (extentY * ky);
			const x0 = Math.max(0, Math.ceil(x - extentX * kx)),
				x1 = Math.min(W - 1, Math.floor(x + extentX * kx));
			const y0 = Math.max(0, Math.ceil(y - extentX * ky)),
				y1 = Math.min(H - 1, Math.floor(y + extentX * ky));
			const height = Math.min(1, p.m * 22 + 0.35);
			for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
					const a = (i - x) * ax + (j - y) * ay,
						b = (i - x) * bx + (j - y) * by,
						t = 1 - a * a - b * b;
					if (t > 0) density[j * W + i] += t * t * t * height;
				}
		}
		if (hasPool) {
			for (let k = 0; k < density.length; k++) {
				const d = Math.min(65025, density[k] * 13005);
				packed[k * 2] = d / 255;
				packed[k * 2 + 1] = d - packed[k * 2] * 255;
			}
			texture.needsUpdate = true;
		}
	}

	return {
		render(w, above, onFloor) {
			mesh.visible = false;
			if (!above || !w.floor?.points.length) return;
			if (w.floor !== source || revision !== w.floor.version) rebuild(w.floor);
			material.uniforms.plain.value = w.mold.kind === 'plain';
			mesh.visible = hasPool;
			for (const p of beads) onFloor(p.x, p.y, Math.cbrt(p.m / 71), 1 + 0.13 * Math.sin(145 * p.x));
			const ripples = w.floor.waves;
			material.uniforms.count.value = Math.min(maxWaves, ripples.length);
			for (let i = 0; i < material.uniforms.count.value; i++) {
				const q = ripples[i];
				waves[i].set(q.x, q.y, w.time - q.start, q.power);
			}
		},
		clear() {
			source = null;
			beads.length = 0;
			mesh.visible = false;
		},
		dispose() {
			texture.dispose();
			mesh.geometry.dispose();
			material.dispose();
		},
	};
}
