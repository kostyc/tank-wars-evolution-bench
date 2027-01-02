import * as THREE from 'three';

const VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;

function pass(frag, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, uniforms, depthTest: false, depthWrite: false });
}

/** HDR post chain: bloom, depth of field, shockwave refraction, ACES tone mapping, grading. */
export class PostFX {
  constructor(renderer, q) {
    this.r = renderer; this.q = q;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples, depthTexture: new THREE.DepthTexture(4, 4) });
    this.mips = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, opts));
    this.ups = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(4, 4, opts));
    this.down = pass(`uniform sampler2D tSrc; uniform vec2 px; uniform float thresh;
      vec3 s(vec2 o){ vec3 c=texture2D(tSrc,vUv+o*px).rgb; return min(c,vec3(40.0)); }
      void main(){ vec3 c=(s(vec2(0))*4.0+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))/8.0;
        if(thresh>0.0){ float l=max(c.r,max(c.g,c.b)); c*=max(l-thresh,0.0)/max(l,1e-4); }
        gl_FragColor=vec4(c,1.0); }`, { tSrc: { value: null }, px: { value: new THREE.Vector2() }, thresh: { value: 0 } });
    this.up = pass(`uniform sampler2D tSrc,tAdd; uniform vec2 px;
      void main(){ vec3 c=vec3(0.0);
        for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ float w=(2.0-abs(float(x)))*(2.0-abs(float(y))); c+=texture2D(tSrc,vUv+vec2(x,y)*px).rgb*w; }
        gl_FragColor=vec4(c/16.0+texture2D(tAdd,vUv).rgb,1.0); }`, { tSrc: { value: null }, tAdd: { value: null }, px: { value: new THREE.Vector2() } });
    this.u = {
      tScene: { value: this.scene.texture }, tDepth: { value: this.scene.depthTexture }, tBloom: { value: this.ups[0].texture },
      px: { value: new THREE.Vector2() }, uBloom: { value: 0.12 }, uExposure: { value: 1 }, uFocus: { value: 1000 }, uAperture: { value: 0 },
      uNear: { value: 5 }, uFar: { value: 9000 }, uFlash: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 },
      uShock: { value: new THREE.Vector4() }, uAberr: { value: 0 }, uFade: { value: 0 }, uDesat: { value: 0 },
    };
    this.final = pass(`uniform sampler2D tScene,tDepth,tBloom; uniform vec2 px; uniform float uBloom,uExposure,uFocus,uAperture,uNear,uFar,uFlash,uTime,uAspect,uAberr,uFade,uDesat; uniform vec4 uShock;
      float lin(vec2 uv){ float z=texture2D(tDepth,uv).r*2.0-1.0; return 2.0*uNear*uFar/(uFar+uNear-z*(uFar-uNear)); }
      float coc(float d){ return clamp((abs(d-uFocus)-uFocus*0.25)/uFocus*uAperture,0.0,1.0); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      void main(){
        vec2 uv=vUv;
        if(uShock.w>0.0){ vec2 d=(uv-uShock.xy)*vec2(uAspect,1.0); float l=length(d); float e=(l-uShock.z)*18.0; float w=exp(-e*e); uv-=normalize(d+1e-5)*w*uShock.w*0.02; }
        vec3 c=texture2D(tScene,uv).rgb;
        if(uAberr>0.0){ vec2 o=(uv-0.5)*uAberr*0.012; c.r=texture2D(tScene,uv+o).r; c.b=texture2D(tScene,uv-o).b; }
        if(uAperture>0.0){
          float d0=lin(uv); float k=coc(d0);
          if(k>0.02){ vec3 acc=c; float tot=1.0;
            for(int i=0;i<16;i++){ float fi=float(i); float a=fi*2.39996; float rr=sqrt((fi+0.5)/16.0)*k*7.0;
              vec2 o=uv+vec2(cos(a),sin(a))*rr*px*(1.0/px.y/900.0);
              float w=coc(lin(o))+0.05; acc+=min(texture2D(tScene,o).rgb,vec3(20.0))*w; tot+=w; }
            c=acc/tot; }
        }
        c+=texture2D(tBloom,uv).rgb*uBloom;
        c=c*uExposure+vec3(1.0,0.92,0.8)*uFlash*6.0;
        c=aces(c);
        float l=dot(c,vec3(0.2126,0.7152,0.0722));
        c=mix(vec3(l),c,1.12-uDesat);
        c*=mix(vec3(0.96,1.0,1.06),vec3(1.04,1.0,0.96),smoothstep(0.1,0.8,l));
        vec2 v=vUv-0.5; c*=1.0-dot(v,v)*0.75;
        c=pow(max(c,0.0),vec3(1.0/2.2));
        c+=(fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;
        gl_FragColor=vec4(c*(1.0-uFade),1.0);
      }`, this.u);
  }

  setSize(w, h) {
    this.scene.setSize(w, h);
    let mw = w, mh = h;
    this.mips.forEach((m, i) => { mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1); m.setSize(mw, mh); if (this.ups[i]) this.ups[i].setSize(mw, mh); });
    this.u.px.value.set(1 / w, 1 / h); this.u.uAspect.value = w / h;
  }

  blit(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.quad, this.cam); }

  render(scene, camera) {
    this.r.setRenderTarget(this.scene);
    this.r.render(scene, camera);
    let src = this.scene;
    this.mips.forEach((m, i) => {
      this.down.uniforms.tSrc.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height);
      this.down.uniforms.thresh.value = i === 0 ? 1.0 : 0;
      this.blit(this.down, m); src = m;
    });
    for (let i = 3; i >= 0; i--) {
      this.up.uniforms.tSrc.value = src.texture; this.up.uniforms.tAdd.value = this.mips[i].texture;
      this.up.uniforms.px.value.set(1 / src.width, 1 / src.height);
      this.blit(this.up, this.ups[i]); src = this.ups[i];
    }
    this.u.uNear.value = camera.near; this.u.uFar.value = camera.far;
    this.blit(this.final, null);
  }

  dispose() {
    for (const t of [this.scene, ...this.mips, ...this.ups]) t.dispose();
    this.scene.depthTexture.dispose();
    for (const m of [this.down, this.up, this.final]) m.dispose();
  }
}
