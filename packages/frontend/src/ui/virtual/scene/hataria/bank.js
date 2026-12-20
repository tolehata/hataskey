/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { createRng } from '../../logic/rng.js';

export const fixtures=[[-1.84,0.206,-4.96],[-1.71,0.251,-5.065],[-1.66,0.227,-5.143],
	[1.18,0.149,-5.375],[2.225,0.145,-4.21],[2.34,0.229,-4.047],[2.638,0.171,-3.304]];

// 池の奥の植栽灯。半透明の空気の散乱と、葉・人物・床に届く光を同じ光源に合わせる。
export function createBank(parent, closeup, lights = null) {
	const rng=createRng(170616);
	const root=new THREE.Group();
	root.name='HATARIA garden lighting';
	parent.add(root);
	const lamp=new THREE.Object3D();
	const data=new Uint8Array(96*96*4);
	for (let i=0;i<96*96;i++) {
		const r=Math.hypot((i%96-47.5)/48,(Math.floor(i/96)-47.5)/48);
		const v=Math.exp(-76*r*r)*0.51+Math.max(0,1-r)**3*0.49;
		data.set([255,189,94,Math.round(v*255)],i*4);
	}
	const sprite=new THREE.DataTexture(data,96,96);
	sprite.needsUpdate=true;
	sprite.magFilter=sprite.minFilter=THREE.LinearFilter;
	const scatter=new THREE.MeshBasicMaterial({map:sprite,fog:false,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
	const mist=new THREE.InstancedMesh(new THREE.PlaneGeometry(),scatter,fixtures.length);
	const marker=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({ color:0xffbf74 }),12);
	for(let i=0;i<fixtures.length;i++) {
		const [x,y,z]=fixtures[i];
		lamp.position.set(x,y,z+0.04);
		lamp.scale.setScalar(0.32+rng()*0.35);
		lamp.updateMatrix();
		mist.setMatrixAt(i,lamp.matrix);
	}
	// ガラスを受ける溝の低い位置。視線を遮らない短い足元灯だけを埋め込む。
	for (let i=0;i<12;i++) {
		lamp.position.set((i-5.5)*1.04,0.203,-7.813);
		lamp.scale.set(0.093,0.013,0.011);
		lamp.updateMatrix();
		marker.setMatrixAt(i,lamp.matrix);
	}
	root.add(mist,marker);
	const left=new THREE.PointLight(0xffab4d,0,1.75),right=new THREE.PointLight(0xffb259,0,1.95);
	if (!closeup) (lights ?? root).add(left, right);
	const walkway=new THREE.PointLight(0xffcf8a,0,4.58);
	walkway.position.set(0.62,1.39,-5.74);
	if (!closeup) (lights ?? root).add(walkway);
	return {
		update(layout,day,evening) {
			const width=layout.rx/2.8;
			const power=((1-day)*0.95+0.05+0.19*evening)*THREE.MathUtils.clamp(width*1.6,0.56,1);
			mist.scale.x=width;
			scatter.opacity=power*0.243;
			marker.material.color.setRGB(1.72,0.827,0.258).multiplyScalar(power);
			left.position.set(-1.71*width,0.348,-5.07);
			right.position.set(2.31*width,0.31,-4.133);
			left.intensity=power*0.713;
			right.intensity=power*0.688;
			walkway.intensity=power*1.476;
		},
		dispose() {
			for (const m of [mist,marker]) {
				m.dispose();
				m.geometry.dispose();
				m.material.dispose();
			}
			if (lights && !closeup) lights.remove(left, right, walkway);
			sprite.dispose();
			parent.remove(root);
		}
	};
}
