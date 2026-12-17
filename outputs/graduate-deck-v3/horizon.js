// 화면 전체의 원경과 수면. 책과 모형은 수면에 대칭으로 한 번 더 렌더링한다.
window.BookHorizon = function (T, renderer) {
  const mirror = new T.WebGLRenderTarget(1,1);
  mirror.texture.colorSpace = T.SRGBColorSpace;
  const landscape = new T.Scene(), lens = new T.Camera();
  const uniforms = {
    reflection: {value:mirror.texture}, aspect:{value:1}, time:{value:0},
    horizon:{value:.4}, sunset:{value:0}, offset:{value:0}
  };
  const sky = new T.ShaderMaterial({
    uniforms,
    depthWrite:false, depthTest:false,
    vertexShader:`
      varying vec2 v;
      void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader:`
    uniform sampler2D reflection;
    uniform float aspect, time, horizon, sunset, offset;
    varying vec2 v;
    float hash(vec2 p) {
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p) {
      vec2 i=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float fbm(vec2 p) {
      float a=.54, n=0.;
      for(int i=0;i<5;i++){n+=a*noise(p); p=mat2(1.78,1.04,-1.04,1.78)*p+14.; a*=.48;}
      return n;
    }
    void main(){
      float y=v.y-horizon;
      float depth=max(0.,-y);
      float x=(v.x-.5)*aspect+offset;
      vec2 r=vec2(x*12.,85.*log(1.+depth*7.));
      float wave=noise(r+vec2(time*.28,time*.67))-.5;
      wave+=.32*(noise(r*3.3+time*.55)-.5);
      float h=abs(y)+wave*.032*depth;
      float sx=(v.x-.86)*aspect+offset;
      float sun=length(vec2(sx,h-.113));
      vec3 top=mix(vec3(.41,.66,.9),vec3(.31,.43,.66),sunset);
      vec3 warm=mix(vec3(1.,.88,.75),vec3(1.,.64,.42),sunset);
      vec3 sky=mix(warm,top,1.-exp(-h*3.9));
      sky=mix(sky,vec3(.99,.955,.89),exp(-h*7.)*.52);
      float n=fbm(vec2(x*2.-time*.012,h*8.)+vec2(8.,3.));
      float wisp=fbm(vec2(x*5.+8.,h*35.+5.));
      float clouds=smoothstep(.41,.78,n*.78+wisp*.29);
      sky=mix(sky,mix(vec3(1.,.985,.94),vec3(1.,.77,.66),sunset),clouds*.82);
      sky=mix(sky,vec3(1.,.89,.68),.62*exp(-sun*3.3));
      sky+=vec3(.23,.215,.2)*exp(-sun*9.);
      float disk=1.-smoothstep(.033,.038,sun);
      sky+=vec3(.2,.21,.19)*disk*(y<0.?max(0.,wave*1.4):1.);
      for (int i=0;i<3;i++){
        float k=float(i);
        float ridge=fbm(vec2(x*3.1,15.+k*8.))*(.132-k*.027)-.019;
        ridge*=.62+.38*cos(x*5.+2.);
        vec3 rock=mix(vec3(.6,.68,.79),vec3(.57,.46,.55),sunset);
        sky=mix(sky,rock,(1.-smoothstep(ridge-.002,ridge+.001,h))*(.3+.13*k)*smoothstep(.0,.14,abs(sx)));
      }
      if (y<0.) {
        vec2 jitter=vec2(wave*.025, wave*.094)*depth;
        vec4 ref=texture2D(reflection,v+jitter);
        sky=mix(sky,top,.22*depth);
        sky+=wave*.079+smoothstep(.24,.48,wave)*.23*exp(-abs(sx)*8.);
        vec3 reflected=pow(max(ref.rgb,vec3(0.)),vec3(.4545));
        sky=mix(sky,reflected,ref.a*.55*(1.-smoothstep(.15,.55,depth)));
      }
      // 글자 영역은 부드러운 대기 원근으로 밝게 유지한다.
      float mist=1.-smoothstep(.03,.63,v.x);
      sky=mix(sky,vec3(.987,.973,.948),mist*.78);
      sky+=(hash(gl_FragCoord.xy)-.5)*.018;
      gl_FragColor=vec4(sky,1.);
    }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),sky);
  quad.frustumCulled=false;
  landscape.add(quad);
  const size=new T.Vector2();
  return (scene,camera,world,time,opening,yaw,end)=>{
    renderer.getDrawingBufferSize(size);
    mirror.setSize(Math.round(size.x*.5),Math.round(size.y*.5));
    uniforms.aspect.value=size.x/size.y;
    uniforms.time.value=time;
    uniforms.horizon.value=.30+.126*opening;
    uniforms.sunset.value=end?1:0;
    uniforms.offset.value=yaw*.085;
    const height=world.position.y;
    world.position.y=-1.42-height;
    world.scale.y=-1;
    renderer.setRenderTarget(mirror);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    world.scale.y=1;
    world.position.y=height;
    renderer.autoClear=false;
    renderer.clear();
    renderer.render(landscape,lens);
    renderer.render(scene,camera);
    renderer.autoClear=true;
  };
};
