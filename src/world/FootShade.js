import * as THREE from 'three';

// One soft contact patch for each visible, grounded actor. This complements
// the moving silhouette and remains available on phones without shadow maps.
export class FootShade {
  constructor(scene) {
    const n=64, pixels=new Uint8Array(n*n*4);
    for(let i=0;i<n*n;i++){
      const x=(i%n+0.5)/32-1, z=(Math.floor(i/n)+0.5)/32-1;
      pixels[4*i+3]=Math.round(148*Math.max(0,1-x*x-z*z)**2.4);
    }
    const map=new THREE.DataTexture(pixels,n,n);
    map.magFilter=THREE.LinearFilter;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.needsUpdate=true;
    const mat=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    const mesh=this.mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),mat,12);
    mesh.name='foot-contact';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;
    mesh.count=0;
    this.matrix=new THREE.Matrix4();
    scene.add(mesh);
  }
  update(views,sim){
    const m=this.mesh;
    m.count=0;
    for(const v of views){
      if(!v?.root.visible || m.count>=12) continue;
      const p=sim.players[v.actorId];
      if(!p?.alive || !p.onGround || p.mantle) continue;
      const {x,y,z}=v.root.position;
      if (y<0 || (y<0.1 && sim.occ.waterAt?.(x,z)>0)) continue;
      const size=1.05+0.18*p.crouch;
      this.matrix.makeScale(size,1,size*.83).setPosition(x,y+0.025,z);
      m.setMatrixAt(m.count++,this.matrix);
    }
    if(m.count) m.instanceMatrix.needsUpdate=true;
  }
}
