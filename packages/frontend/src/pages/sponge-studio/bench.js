// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

import * as T from 'three';
import { lightGLSL, sunSlope } from './daylight.js';

// 真下からの接触影、直接光を遮る高さ、反射からレンズまでの遮蔽を記録。
// マップの縮小段階を使って、床から離れるほど輪郭を柔らかくする。
export function bench() {
	const scene = new T.Scene(),
		camera = new T.Camera();
	const target = (size = 768) =>
		new T.WebGLRenderTarget(size, size, {
			generateMipmaps: true,
			minFilter: T.LinearMipmapLinearFilter,
		});
	const contact = target(),
		castLight = target(),
		mirror = target(320);
	const caster = new T.Mesh(
		new T.BufferGeometry(),
		new T.ShaderMaterial({
			vertexShader: `
      uniform vec2 slant;
      uniform bool overhead;
      varying float h;
      void main(){
        h=max(0.,position.z);
        float z=h*.237-.97;
        gl_Position=vec4((position.xy+slant*h)/7.,overhead?z:-z,1.);
      }`,
			fragmentShader: `
      uniform bool overhead;
      varying float h;
      void main(){
        gl_FragColor=overhead?vec4(exp(-h*7.),exp(-h*1.8),exp(-h*.48),1.):vec4(1.,h/8.,exp(-h*.45),1.);
      }`,
			uniforms: { slant: { value: new T.Vector2() }, overhead: { value: false } },
			side: T.DoubleSide,
		}),
	);
	caster.frustumCulled = false;
	scene.add(caster);

	const surround = new T.Mesh(
		new T.PlaneGeometry(2, 2),
		new T.ShaderMaterial({
			depthWrite: false,
			depthTest: false,
			vertexShader: `
      varying vec3 ray;
      void main(){
        ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
			fragmentShader: `
      varying vec3 ray;
      ${lightGLSL}
      void main(){
        gl_FragColor=vec4(roomLight(normalize(ray)),1.);
      }`,
		}),
	);
	surround.renderOrder = -10;
	surround.frustumCulled = false;
	const floor = new T.Mesh(
		new T.PlaneGeometry(200, 200),
		new T.ShaderMaterial({
			uniforms: { contact: { value: contact.texture }, castLight: { value: castLight.texture } },
			vertexShader: `
      varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
			fragmentShader: `
      uniform sampler2D contact,castLight;
      varying vec2 p;
      ${lightGLSL}
      float hash(vec2 s){
        vec3 a=fract(s.xyx*vec3(.1031,.11369,.13787));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 s){
        vec2 i=floor(s),f=fract(s);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
          mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)-.5;
      }
      void main(){
        vec2 coord=shadowUV(p);
        float valid=edgeFade(coord);
        float depth=textureLod(castLight,coord,4.).g*8.;
        float blur=2.12+2.08*smoothstep(.04,1.2,depth);
        float shadow=textureLod(castLight,coord,blur-1.28).r*.27
          +textureLod(castLight,coord,blur).r*.46+textureLod(castLight,coord,blur+1.36).r*.27;
        float near=textureLod(contact,coord,1.38).r*.41
          +textureLod(contact,coord,3.15).r*.43+textureLod(contact,coord,5.12).g*.41;
        vec3 ao=textureLod(contact,coord,5.98).rgb*valid;
        float aperture=windowLight(p);
        float sun=aperture*(1.-shadow*valid*.976);
        vec3 v=normalize(cameraPosition-vec3(p,0.));
        vec3 r=vec3(-v.xy,v.z);
        float glass=windowIn(vec3(p,0.),r);
        float halo=dot(r-sunRay,r-sunRay);
        float grain=noise(p*61.)*(1.-smoothstep(.55,1.76,length(fwidth(p))*45.));
        float ripple=noise(p*10.2);
        float patina=noise(p*1.72);
        float sheen=(.32+1.28*grain+.42*ripple);
        // 床には窓の柔らかい照り返しを残す。鋭い光点をここで二重に描かない。
        float gloss=.042*exp(-26.*halo)+.144*exp(-1400.*halo)*(.6+sheen);
        vec2 offset=p+vec2(2.,-2.);
        float sky=exp(-.034*dot(offset,offset));
        vec3 col=mix(vec3(.457,.607,.658),vec3(.571,.703,.739),sky);
        col+=.016*grain+.007*ripple+.012*patina;
        col+=vec3(.038,.042,.048)*glass*(1.-shadow*valid*.76);
        col+=vec3(.168,.133,.089)*sun;
        col+=vec3(1.17,.916,.651)*gloss*sun;
        col*=1.-vec3(.565,.53,.536)*near*valid;
        col*=1.-vec3(.128,.168,.204)*ao.b;
        col+=vec3(.14,.075,-.037)*ao.g;
        float table=floorVisibility()*(1.-smoothstep(10.,52.,length(p)));
        col=mix(roomLight(-v),shoulder(col),table);
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
        gl_FragColor=vec4(col+.009*dither*table,1.);
      }`,
		}),
	);
	const passes = [contact, castLight, mirror];
	const u = caster.material.uniforms;
	return {
		floor,
		surround,
		castLight: castLight.texture,
		mirror: mirror.texture,
		shadows(renderer, geometry) {
			caster.geometry = geometry;
			const old = renderer.getRenderTarget();
			for (const light of passes) {
				u.overhead.value = light === contact;
				u.slant.value.copy(sunSlope).multiplyScalar(light === contact ? 0 : light === mirror ? 1 : -1);
				renderer.setRenderTarget(light);
				renderer.render(scene, camera);
			}
			renderer.setRenderTarget(old);
		},
		dispose() {
			surround.geometry.dispose();
			surround.material.dispose();
			floor.geometry.dispose();
			floor.material.dispose();
			caster.material.dispose();
			for (const t of passes) t.dispose();
		},
	};
}
