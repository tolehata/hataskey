/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { abs, clamp, dot, float, mix, normalWorld, output, positionViewDirection, normalView, pow, smoothstep, uniform, uv, vec3, vec4, attribute } from 'three/tsl';
import { garment } from './garment.js';
import { promenadeAt } from './promenade.js';
import { buildDog } from './canine.js';
import { createResidents } from './residents.js';

const floor=0.171;

// 寄りの逆光で、毛と起毛した布の縁を通り抜ける斜光。表面を正面から見ると効果が消える。
function fibers(options, light, fur) {
	const mat=new THREE.MeshStandardNodeMaterial(options);
	const edge=float(1).sub(clamp(abs(dot(normalView,positionViewDirection)),0,1));
	const angle=smoothstep(-0.18,0.92,dot(normalWorld,vec3(0.62,0.53,-0.578)));
	const hue=attribute('color','vec3');
	const highlight=angle.mul(pow(edge,2.3)).mul(light);
	const warmth=mix(vec3(0.72,0.34,0.132),vec3(1,0.67,0.37),hue.r);
	if(fur) {
		mat.emissiveNode=warmth.mul(highlight).mul(0.684);
	} else {
		const surface=attribute('aSurface','float');
		const { albedo, rough, skin, glint, hair, cloth, brass, hide } = garment(options.map, uv(), surface);
		mat.colorNode = albedo;
		mat.roughnessNode = rough;
		mat.metalnessNode = brass.mul(0.51);
		const rim = warmth.mul(highlight).mul(skin.mul(0.225).add(hair.mul(0.474)).add(cloth.mul(0.183)).add(hide.mul(0.09)));
		mat.outputNode = vec4(clamp(output.rgb, 0, 2.6), output.a);
		// 夜は水盤と足元灯からの照り返しが下頬と服の折り目に残る。
		const fill=vec3(0.139,0.111,0.103).mul(hue).mul(float(1).sub(normalWorld.y.mul(0.59))).mul(float(1).sub(light.mul(0.68)));
		const scatter=vec3(0.059,0.024,0.018).mul(skin).mul(angle.mul(0.72).add(0.28));
		mat.emissiveNode=rim.add(scatter.add(vec3(1.29,1.42,1.52).mul(glint)).mul(light)).add(fill);
	}
	return mat;
}

export function promenadeCast(parent,portrait=false,high=false) {
	const light=uniform(1);
	const residents=createResidents(parent,options=>fibers(options,light,false));
	let dog, building;
	const lead=new THREE.BufferGeometry();
	const points=new THREE.BufferAttribute(new Float32Array(29*6*3),3).setUsage(THREE.DynamicDrawUsage);
	const triangles=[];
	for (let i=0;i<28;i++) for (let j=0;j<6;j++) {
		const a=i*6+j,b=i*6+(j+1)%6;
		triangles.push(a,b,b+6,a,b+6,a+6);
	}
	lead.setIndex(triangles);
	lead.setAttribute('position',points);
	const normals = new THREE.BufferAttribute(new Float32Array(29*6*3),3);
	lead.setAttribute('normal',normals);
	const leather=new THREE.MeshStandardMaterial({color:0x713c2a,roughness:0.55,side:THREE.DoubleSide});
	const cord=new THREE.Mesh(lead,leather);
	const loop=new THREE.Mesh(new THREE.TorusGeometry(0.049,0.0046,6,24),leather);
	parent.add(loop);
	cord.frustumCulled=false;
	parent.add(cord);
	const start=new THREE.Vector3(),end=start.clone(),p=start.clone(),side=start.clone(),up=start.clone();
	const dir=start.clone(),axis=new THREE.Vector3(0,1,0);
	function leash(t,sign) {
		// 手から首輪の金具まで。手首の余りは小さい輪にし、紐の腹だけが歩調から少し遅れて揺れる。
		loop.visible=true;
		loop.position.copy(start);
		loop.position.x-=0.039*sign;
		loop.position.y-=0.025;
		loop.position.z+=0.011*sign;
		loop.scale.set(1.23,0.69,1);
		loop.rotation.set(0.54*Math.sin(4.1*t),0.26,sign*0.62);
		const slack=Math.max(0.031,0.156-start.distanceTo(end)*0.085);
		const sway=-0.052+0.018*Math.cos(5.27*t);
		for(let i=0;i<=28;i++) {
			const a=i/28;
			p.lerpVectors(start,end,a);
			p.y-=4*a*(1-a)*slack;
			p.z+=4*a*(1-a)*sway;
			dir.subVectors(end,start);
			dir.z+=4*(1-2*a)*sway;
			dir.y-=4*(1-2*a)*slack;
			side.crossVectors(axis,dir).normalize().multiplyScalar(0.0048);
			up.crossVectors(side,dir).normalize().multiplyScalar(0.0048);
			for(let j=0;j<6;j++) {
				const u=Math.cos(j*Math.PI/3),v=Math.sin(j*Math.PI/3);
				normals.setXYZ(i*6+j,(side.x*u+up.x*v)/0.0048,(side.y*u+up.y*v)/0.0048,(side.z*u+up.z*v)/0.0048);
				points.setXYZ(i*6+j,p.x+side.x*u+up.x*v,p.y+side.y*u+up.y*v,p.z+side.z*u+up.z*v);
			}
		}
		points.needsUpdate=normals.needsUpdate=true;
		cord.visible=true;
	}
	// 床の接触影。浮いた足は薄く広く、靴底と前脚の下は細く濃くする。
	const pixels=new Uint8Array(64*64*4);
	for(let j=0;j<64;j++) for(let i=0;i<64;i++) {
		const d=((i-31.5)**2+(j-31.5)**2)/1024;
		pixels.set([255,255,255,Math.max(0,Math.exp(-d*4.6)-0.012)*244],(j*64+i)*4);
	}
	const mask=new THREE.DataTexture(pixels,64,64);
	mask.magFilter=mask.minFilter=THREE.LinearFilter;
	mask.needsUpdate=true;
	const shadow=new THREE.InstancedMesh(new THREE.PlaneGeometry().rotateX(-Math.PI/2),
		new THREE.MeshBasicMaterial({map:mask,color:0x1b1513,transparent:true,opacity:0.79,depthWrite:false}),24);
	shadow.frustumCulled=false;
	parent.add(shadow);
	const dummy=new THREE.Object3D();
	function shade(x,z,w,d,y=0) {
		dummy.position.set(x,floor+0.002,z);
		dummy.scale.set(w,1,d);
		dummy.rotation.y=y;
		dummy.updateMatrix();
		shadow.setMatrixAt(shadow.count++,dummy.matrix);
	}
	function* companion(closeup) {
		while (!dog) {
			building ??= buildDog(options => fibers(options, light, true), portrait);
			const step = building.next();
			if (!step.done) {
				yield null;
				continue;
			}
			building = null;
			dog = step.value;
			dog.root.traverse(m => {
				if (!m.isMesh) return;
				m.castShadow = closeup;
				m.receiveShadow = true;
			});
			dog.root.visible = false;
			dog.root.name = 'promenade-dog';
			parent.add(dog.root);
		}
		return dog.root;
	}
	return {
		// 全員を作らず、歩行と読書のそれぞれで共有する素材を一人分ずつ用意する。
		*tourMeshes(walking, reading, withDog) {
			if (walking) {
				yield shadow;
				const actor = residents.walker(0, high);
				yield null;
				yield actor.mesh;
			}
			if (reading) {
				const reader = residents.reader(0);
				yield null;
				yield reader;
			}
			if (withDog) {
				yield cord;
				yield loop;
				const root = yield* companion(false);
				yield null;
				for (const item of root.children) if (item.isMesh) yield item;
			}
		},
		read: residents.read,
		begin(sun=1, detailed=high){
			high = detailed;
			light.value=sun;
			residents.begin();
			cord.visible=loop.visible=false;
			if(dog) dog.root.visible=false;
			shadow.count=0;
		},
		cross(i,x,z,heading,scale,t,distance,speed,withDog,wet,closeup=false,visit=null) {
			const sign = Math.cos(heading);
			// 周遊の往復で正面を通る先頭の人物は、高画質では寄りと同じ髪と目を使う。
			const actor=residents.walk(i,x,floor,z,heading,scale,t,distance/scale,withDog,wet,closeup,true,closeup || (high && i===0),visit);
			shade(x-0.106,z+0.11,0.97,0.49,0.41);
			shade(x-0.397,z+0.25,1.39,0.43,0.50);
			for (const foot of actor.ball) {
				p.copy(foot).applyMatrix4(actor.root.matrix);
				if(p.y-floor<0.111) shade(p.x+0.052*sign,p.z-0.052*Math.sin(heading),0.44,0.177,heading);
			}
			if(!withDog) return;
			if (!dog) {
				// 先読みの途中で視界に入ったら同じ作業をその場で最後まで進める。
				const stages = companion(closeup);
				while (!stages.next().done) { /* 同期で仕上げる */ }
			}
			const offset=0.935+0.068*Math.sin(t*1.14);
			const size=0.834;
			const { x: dogX, z: dogZ, heading: dogHeading } = visit?.dog ?? promenadeAt(distance + offset, 0.14 + 0.024 * Math.sin(t * 1.37));
			dog.root.position.set(dogX,floor,dogZ);
			dog.root.rotation.y=visit ? dogHeading : dogHeading-0.048*Math.cos(t*1.37);
			dog.root.scale.setScalar(size);
			dog.root.visible=true;
			dog.root.updateMatrix();
			dog.update(t,(visit ? distance : distance+offset)/size,speed/size,visit?.dog);
			start.copy(actor.grip).applyMatrix4(actor.root.matrix);
			end.copy(dog.collar).applyMatrix4(dog.root.matrix);
			leash(t,sign);
			for(const paw of dog.pawPoints??[]) {
				p.copy(paw).applyMatrix4(dog.root.matrix);
				if(p.y<floor+0.056) shade(p.x+0.012*Math.cos(dogHeading),p.z-0.012*Math.sin(dogHeading),0.21,0.123,dogHeading);
			}
			shade(dogX,dogZ,1.014,0.38,dogHeading);
			shade(dogX-0.12,dogZ+0.09,0.79,0.37,0.38);
		},
		finish(){
			shadow.visible=shadow.count>0;
			shadow.instanceMatrix.needsUpdate=true;
		},
		dispose(){
			residents.dispose();
			building = null;
			dog?.dispose();
			mask.dispose();
			shadow.dispose();
			shadow.material.dispose();
			shadow.geometry.dispose();
			loop.geometry.dispose();
			leather.dispose();
			lead.dispose();
		},
	};
}
