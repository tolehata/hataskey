// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { clamp, seedRandom, smooth, lerp } from './mold.js';
import { lightGLSL, shadowGLSL } from './daylight.js';

function tile(t) {
	t.wrapS = t.wrapT = T.RepeatWrapping;
	t.magFilter = T.LinearFilter;
	t.minFilter = T.LinearMipmapLinearFilter;
	t.generateMipmaps = true;
	t.anisotropy = 4;
	t.needsUpdate = true;
	return t;
}

// 大きい空洞から作り、余白に細かい気泡を詰める。輪郭を歪ませた後で
// 縁の法線、奥行きと膜の透け方を求める。上下左右の端はつながっている。
function bubbles() {
	const n = 1536,
		size = n * n,
		rand = seedRandom(2838);
	const height = new Float32Array(size),
		grain = new Float32Array(size),
		tone = new Float32Array(size);
	const data = new Uint8Array(4 * size);

	function addNoise(period, amount) {
		const l = n / period,
			a = Float32Array.from({ length: l * l }, () => rand() - 0.5);
		for (let y = 0; y < n; y++) {
			const i = Math.floor(y / period) * l,
				j = (i + l) % a.length,
				v = smooth(0, 1, (y % period) / period);
			for (let x = 0; x < n; x++) {
				const p = Math.floor(x / period),
					q = (p + 1) % l,
					u = smooth(0, 1, (x % period) / period);
				grain[y * n + x] += amount * lerp(lerp(a[i + p], a[i + q], u), lerp(a[j + p], a[j + q], u), v);
			}
		}
	}

	addNoise(12, 0.89);
	addNoise(4, 0.77);
	addNoise(2, 0.52);
	for (let i = 0; i < size; i++) {
		grain[i] += (rand() - 0.5) * 0.36;
		tone[i] = 0.87 + grain[i] * 0.18 + (rand() - 0.5) * 0.23;
	}
	for (const [min, max, attempts] of [
		[12, 25, 270],
		[6, 13, 2600],
		[3, 7, 26000],
		[1.2, 4, 176000],
	]) {
		for (let k = 0; k < attempts; k++) {
			const cx = rand() * n,
				cy = rand() * n;
			const r = lerp(min, max, rand() ** 2);
			const idx = (x, y) => (Math.floor(y + n) % n) * n + (Math.floor(x + n) % n);
			if (height[idx(cx, cy)] > 0.05) continue;
			const angle = rand() * Math.PI,
				a = Math.cos(angle),
				b = Math.sin(angle);
			const aspect = 0.43 + rand() * 0.56,
				depth = 0.35 + 0.53 * rand() + 0.13 * smooth(4, 17, r);
			let overlap = 0;
			for (let j = 0; j < 8; j++) {
				const s = (Math.PI / 4) * j + angle,
					x = 0.82 * r * Math.cos(s),
					y = 0.82 * r * aspect * Math.sin(s);
				if (height[idx(cx + x * a + y * b, cy + y * a - x * b)] > 0.075) overlap++;
			}
			if (overlap > 2) continue;
			const limit = Math.ceil(r * 1.35);
			for (let y = Math.floor(cy) - limit; y <= cy + limit; y++) for (let x = Math.floor(cx) - limit; x <= cx + limit; x++) {
					const dx = (x - cx) / r,
						dy = (y - cy) / r;
					const i = idx(x, y),
						u = a * dx - b * dy,
						v = (b * dx + a * dy) / aspect;
					const d = Math.sqrt(u * u + v * v) + grain[i] * 0.53;
					if (d > 1.19) continue;
					const w = 1 - smooth(0.58, 1.04, d);
					const h = depth * w * (1 - 0.42 * d * d);
					if (h > height[i]) {
						height[i] = h;
						tone[i] = 0.76 - w * (0.08 + 0.43 * depth) + grain[i] * 0.33;
					} else if (d > 1) tone[i] += 0.07;
				}
		}
	}
	for (let i = 0; i < size; i++) height[i] += grain[i] * 0.2;
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
			const i = y * n + x;
			const dx = height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)];
			const dy = height[(i + n) % size] - height[(i + size - n) % size];
			const gain = 3.5 / Math.sqrt(1 + 12.25 * (dx * dx + dy * dy));
			data[i * 4] = 128 + 126 * gain * dx;
			data[i * 4 + 1] = 128 + 126 * gain * dy;
			data[i * 4 + 2] = 255 * clamp(height[i]);
			data[i * 4 + 3] = 255 * clamp(tone[i]);
		}
	return tile(new T.DataTexture(data, n, n));
}

function fibres() {
	const rand = seedRandom(311);
	const canvas = globalThis.document.createElement('canvas'),
		n = 768;
	canvas.width = canvas.height = n;
	const g = canvas.getContext('2d');
	g.fillStyle = '#062e2b';
	g.fillRect(0, 0, n, n);
	for (let i = 0; i < 21400; i++) {
		const x = n * rand(),
			y = n * rand(),
			s = rand() * 2 * Math.PI,
			dx = Math.cos(s),
			dy = Math.sin(s);
		const length = 14 + rand() * 74,
			curve = (rand() - 0.5) * 106;
		const c = rand() ** 2;
		g.strokeStyle =
			'rgba(' + (7 + c * 78) + ',' + (47 + c * 153) + ',' + (46 + c * 135) + ',' + (0.3 + rand() * 0.62) + ')';
		g.lineWidth = 0.65 + rand() * 2.4;
		for (let p = x > n - 112 ? -n : 0; p <= (x < 112 ? n : 0); p += n) for (let q = y > n - 112 ? -n : 0; q <= (y < 112 ? n : 0); q += n) {
				g.beginPath();
				g.moveTo(x + p, y + q);
				g.quadraticCurveTo(
					x + p + length * dx * 0.5 + curve * dy,
					y + q + length * dy * 0.5 - curve * dx,
					x + p + length * dx,
					y + q + length * dy,
				);
				g.stroke();
			}
	}
	return tile(new T.CanvasTexture(canvas));
}

function photo(m) {
	if (!m.pixels) return null;
	// 輪郭の補間で黒い縁が出ないよう、近い画素の色を外へ広げる。
	const pixels = new Uint8Array(m.pixels);
	const queue = [];
	for (let i = 0; i < m.mask.length; i++) {
		if (m.mask[i] >= 128 && pixels[4 * i + 3]) queue.push(i);
		else pixels[4 * i + 3] = 0;
	}
	for (let j = 0; j < queue.length; j++) {
		const i = queue[j];
		for (const k of [i - m.width, i + m.width, i - 1, i + 1]) {
			if (k < 0 || k >= m.mask.length || pixels[4 * k + 3] || Math.abs((i % m.width) - (k % m.width)) > 1) continue;
			pixels.copyWithin(4 * k, 4 * i, 4 * i + 4);
			queue.push(k);
		}
	}
	const texture = new T.DataTexture(pixels, m.width, m.height);
	texture.minFilter = texture.magFilter = T.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

const foamVS = `
attribute vec3 rest,axis,detail;
attribute vec2 condition;
varying vec3 P,Q,A,N,D;
varying vec2 W,U;
void main(){
  P=position; Q=rest; A=axis; N=normal; D=detail; W=condition; U=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const foamFS = `
${lightGLSL}
${shadowGLSL}
uniform sampler2D cells,pad,pattern;
uniform bool plain,printed;
uniform vec3 tint;
varying vec3 P,Q,A,N,D;
varying vec2 W,U;
void main(){
  vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
  vec3 v=normalize(cameraPosition-P);
  vec3 l=sunRay;
  vec3 axis=normalize(A);
  vec3 weight=pow(abs(axis),vec3(5.));
  weight/=dot(weight,vec3(1.));
  vec3 q=Q/4.23;
  vec4 fx=texture2D(cells,q.yz+vec2(.6,.2));
  vec4 fy=texture2D(cells,q.xz+vec2(.1,.75));
  vec4 fz=texture2D(cells,q.xy+vec2(.53,.48));
  vec4 f=fx*weight.x+fy*weight.y+fz*weight.z;
  vec3 bumps=vec3(0.,fx.xy-.5)*weight.x+vec3(fy.x-.5,0.,fy.y-.5)*weight.y+vec3(fz.xy-.5,0.)*weight.z;
  // 変形した面の接平面に素材上の勾配を移す。
  vec3 u=cross(dFdy(P),n),b=cross(n,dFdx(P));
  float den=dot(u,dFdx(P));
  vec3 g=(u*dot(dFdx(Q),bumps)+b*dot(dFdy(Q),bumps))/max(1.e-9,abs(den))*sign(den);
  float wet=smoothstep(.005,.55,W.x*(1.+(f.a-.53)*.42));
  float load=W.y;
  vec3 normalB=normalize(n+1.7*g*(1.-.58*wet));
  float diffuse=dot(n,l);
  float wrap=clamp(.50+.52*diffuse,0.,1.);
  float glancing=pow(1.-clamp(dot(n,v),0.,1.),3.);
  float noise=texture2D(cells,q.xy*2.15+q.z*.22).a;
  float cavities=clamp((1.-f.a)*.55+f.b*.51,0.,1.);
  // 穴の奥に残る細い膜。視線が斜めになるほど壁に隠れて見える位置がずれる。
  vec2 shift=vec2(dot(v,u),dot(v,b))/max(1.e-9,abs(den))*sign(den);
  vec3 offset=(dFdx(q)*shift.x+dFdy(q)*shift.y)*f.b*.024;
  vec3 inner=q-offset;
  float innerDepth=texture2D(cells,(inner.xy+inner.z*vec2(.36,.93))*1.6).a;
  cavities*=1.16-.4*innerDepth;
  float variation=.96+.045*noise+.14*(f.a-.5);
  float sun=sunlight(P);
  float sides=smoothstep(-.05,.82,n.z);
  vec3 base=plain?mix(tint,vec3(1.,.976,.59),.622):tint;
  if(printed)base=texture2D(pattern,U).rgb;
  // 明るい天頂、作業面からの回り込み、窓からの暖かい直射。
  float bounce=smoothstep(-2.7,2.7,dot(P,vec3(-1.,.55,.16)));
  float sky=.694+.077*n.z+.044*wrap+.083*bounce;
  float direct=sun*(.087+.29*max(diffuse,0.));
  float shading=sky+direct;
  vec3 fill=mix(vec3(.943,.977,1.02),vec3(1.04,.988,.82),plain?1.-sides:0.);
  vec3 color=base*(fill*sky*ambient()+vec3(1.077,.995,.854)*beam()*direct);
  float cellShade=dot(normalB-n,l);
  vec3 amber=plain?vec3(.394,.59,.82):vec3(.467);
  color*=mix(1.,variation,.7)*(1.-amber*cavities*.98);
  float scattered=dim()*cellShade*(.105+.18*sun*wrap);
  color+=scattered*mix(base,vec3(1.,.94,.84),plain?.29:.08);
  float membrane=smoothstep(.43,.94,f.a);
  color+=vec3(1.,.949,.814)*(.026+.047*sun)*membrane*mix(vec3(1.),base,.54);
  float edge=1.-smoothstep(.0,.108,D.z);
  color+=vec3(1.,.936,.79)*(.025+.069*sun)*glancing*(.54+.46*membrane);
  color+=.021*D.y;
  color+=vec3(.086,.077,.052)*edge*sun*wrap;
  color+=vec3(.053,.052,.048)*bounce*sun*sides*membrane;
  vec3 h=normalize(v+l);
  float gloss=max(0.,dot(normalB,h));
  color+=vec3(1.,.972,.89)*(.114*sun+.027)*pow(gloss,47.)*membrane;
  if(plain){
    float level=D.x+(f.a-.68)*.019;
    float isPad=1.-smoothstep(.198,.213,level);
    vec3 fiber=texture2D(pad,Q.yz*.66).rgb*weight.x
      +texture2D(pad,Q.xz*.66).rgb*weight.y+texture2D(pad,Q.xy*.66).rgb*weight.z;
    color*=.82+.18*smoothstep(.203,.246,level);
    color=mix(color,fiber*(shading+.19+.32*cellShade)*(.76+.52*f.a),isPad);
  }
  color*=1.-.135*load;
  color*=mix(vec3(1.),vec3(.72,.61,.56),wet);
  // 水膜は濡れた部分でだけ細く窓を映す。傾斜の変化で直射の筋が走る。
  vec3 reflected=reflect(-v,normalB);
  float window=windowIn(P,reflected);
  float spec=pow(gloss,169.)*sun;
  float film=pow(max(0.,dot(n,h)),13.);
  color+=(window*(.119+.12*glancing)+film*.044+glancing*.085)*wet*vec3(.813,.939,1.);
  color+=vec3(1.,.967,.866)*spec*(.572-.393*cavities)*wet;
  color*=.61+.39*smoothstep(-.09,.28,P.z);
  if(room==4)color+=base*vec3(.05,.07,.13)*glancing;
  gl_FragColor=vec4(shoulder(color),1.);
}`;

export function foamMaterial(bench) {
	const material = new T.ShaderMaterial({
		vertexShader: foamVS,
		fragmentShader: foamFS,
		side: T.DoubleSide,
		uniforms: {
			room: bench.room,
			castLight: { value: bench.castLight },
			cells: { value: bubbles() },
			pad: { value: fibres() },
			pattern: { value: null },
			tint: { value: new T.Color() },
			plain: { value: true },
			printed: { value: false },
		},
	});
	const u = material.uniforms;
	material.setMold = (m) => {
		u.pattern.value?.dispose();
		u.pattern.value = photo(m);
		u.printed.value = !!m.pixels;
		u.plain.value = m.kind === 'plain';
		u.tint.value.set(m.color).convertLinearToSRGB();
	};
	material.addEventListener('dispose', () => {
		u.cells.value.dispose();
		u.pad.value.dispose();
		u.pattern.value?.dispose();
	});
	return material;
}
