// 팝업북의 좌표계에서 y는 높이, +z는 독자 쪽이다. 세 장이 렌더러 하나를 공유한다.
(() => {
  const T = window.THREE;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const ink = 0x202941, blue = 0x3262db, sky = 0x91c3ff, orange = 0xf35c30,
    brick = 0xbe4826, gold = 0xffb427, white = 0xfffdf5, paper = 0xfff9e9, green = 0x348873;
  const pi = Math.PI;
  const group = (p, x=0, y=0, z=0) => {
    const g = new T.Group();
    g.position.set(x,y,z);
    p.add(g);
    return g;
  };
  const mats = new Map();
  function mesh(p, geo, color, x,y,z) {
    if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({color, roughness:.78}));
    const m = new T.Mesh(geo, mats.get(color));
    m.position.set(x,y,z);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  }
  function box(p,c,x,y,z,w,h,d) {
    return mesh(p, new T.BoxGeometry(w,h,d), c,x,y,z);
  }
  function cylinder(p,c,x,y,z,r,h,top=r,sides=32) {
    return mesh(p,new T.CylinderGeometry(top,r,h,sides),c,x,y,z);
  }
  function ball(p,c,x,y,z,r,h=r,d=r) {
    const m = mesh(p,new T.SphereGeometry(1,24,18),c,x,y,z);
    m.scale.set(r,h,d);
    return m;
  }
  function tube(p,c,pts,r) {
    const path = new T.CatmullRomCurve3(pts.map(a=>new T.Vector3(...a)));
    return mesh(p,new T.TubeGeometry(path,24,r,8,false),c,0,0,0);
  }
  function panel(p,c,x,y,z,w,h,d,r) {
    const s = new T.Shape(), a=w/2, b=h/2;
    s.moveTo(-a+r,-b);
    s.lineTo(a-r,-b); s.quadraticCurveTo(a,-b,a,-b+r);
    s.lineTo(a,b-r); s.quadraticCurveTo(a,b,a-r,b);
    s.lineTo(-a+r,b); s.quadraticCurveTo(-a,b,-a,b-r);
    s.lineTo(-a,-b+r); s.quadraticCurveTo(-a,-b,-a+r,-b);
    return mesh(p,new T.ExtrudeGeometry(s,{depth:d,bevelThickness:.025,bevelSize:.025,bevelSegments:3}),c,x,y,z-d/2);
  }

  let shade;
  function shadow(p,x,y,z,w,d,opacity=.25) {
    if (!shade) {
      const cv=document.createElement("canvas");
      cv.width=cv.height=128;
      const ctx=cv.getContext("2d"), grad=ctx.createRadialGradient(64,64,0,64,64,64);
      grad.addColorStop(0,"#321e12"); grad.addColorStop(.45,"rgba(45,27,18,.54)"); grad.addColorStop(1,"rgba(45,27,18,0)");
      ctx.fillStyle=grad; ctx.fillRect(0,0,128,128);
      shade=new T.CanvasTexture(cv);
    }
    const m=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:shade,opacity,transparent:true,depthWrite:false}));
    m.rotation.x=-pi/2;
    m.position.set(x,y,z);
    p.add(m);
    return m;
  }
  function book(p) {
    shadow(p,.17,-.64,.18,11.6,8.15,.32);
    for (const side of [-1,1]) {
      const leaf=group(p);
      panel(leaf,ink,side*2.24,-.52,0,4.55,5.88,.09,.14).rotation.x=-pi/2;
      shadow(leaf,side*2.28,-.62,.04,6.84,7.36,.33);
      // 종이는 책등 가까이에서 휘어지고 바깥쪽은 얇은 층이 드러난다.
      for (let i=0;i<8;i++) {
        const w=4.36-i*.011;
        const geo=new T.BoxGeometry(w,i===0?.15:.039,5.55,42,1,1);
        const v=geo.attributes.position;
        for(let j=0;j<v.count;j++){
          const u=side*v.getX(j)/w+.5;
          v.setY(j,v.getY(j) + i/7*(-.28*Math.exp(-u*18)-.085*u**4+.045*Math.sin(pi*u)));
        }
        geo.computeVertexNormals();
        mesh(leaf,geo,i===7?white:i%2?0xe9decb:paper,side*(w/2+.018),i===0?-.38:-.33+(i-1)*.047,0);
      }
    }
    box(p,ink,0,-.445,0,.3,.21,5.81);
    const mark = new T.Shape();
    mark.moveTo(0,0); mark.lineTo(.42,0); mark.lineTo(.42,-1.07); mark.lineTo(.21,-.89); mark.lineTo(0,-1.07);
    const ribbon = mesh(p,new T.ExtrudeGeometry(mark,{depth:.018,bevelEnabled:false}),orange,1.18,-.244,2.49);
    ribbon.rotation.x=-1.39;
  }

  function office(p,x,y,z,w,h,d,body,glass,cols,rows) {
    const g=group(p,x,y,z);
    box(g,body,0,h/2,0,w,h,d);
    for(const sign of [-1,1]) {
      box(g,glass,0,h/2,sign*(d/2+.006),w-.12,h-.14,.015);
      box(g,glass,sign*(w/2+.006),h/2,0,.015,h-.14,d-.1);
      for(let i=0;i<=cols;i++){
        box(g,body,w*(i/cols-.5),h/2,sign*(d/2+.025),.065,h,.074);
        box(g,body,sign*(w/2+.025),h/2,d*(i/cols-.5),.074,h,.065);
      }
    }
    for(let i=0;i<=rows;i++) box(g,body,0,h*i/rows,0,w+.09,.085,d+.09);
    box(g,white,0,h+.045,0,w+.12,.065,d+.13);
    box(g,0x7898c8,0,h+.106,-.06,w*.62,.088,d*.52);
    return g;
  }
  function company(p) {
    const g=group(p,-2.18,.04,-1.12);
    g.rotation.y=.24;
    shadow(g,0,.012,0,4,3.8,.36);
    box(g,0xdee6f6,0,.06,0,2.88,.12,2.02);
    office(g,-.48,.145,-.16,1.42,3.94,1.22,blue,0x214282,4,7);
    office(g,.65,.145,.29,1.03,2.46,1.18,0x80b2fd,0x3560b0,3,5);
    box(g,white,0,.77,.81,1.05,.1,.68);
    box(g,ink,0,.43,.8,.8,.56,.15);
    box(g,sky,0,.43,.89,.024,.56,.025);
    for (const [x,y] of [[-1.01,3.79],[-.30,2.68],[-.66,2.12],[-1.01,1.56]]) box(g,0xffd458,x,y,.476,.253,.417,.02);
    return g;
  }
  function pediment(p,c,w,h,z,d) {
    const s=new T.Shape(); s.moveTo(-w/2,0); s.lineTo(w/2,0); s.lineTo(0,h); s.closePath();
    return mesh(p,new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false}),c,0,1.96,z);
  }
  function campus(p) {
    const g=group(p,2.13,.045,-1.27);
    g.rotation.y=-.29;
    shadow(g,0,.013,0,4,3,.36);
    for (let i=0;i<3;i++) box(g,i===0?0xe4cfaf:white,0,.06+i*.115,.11,3.04-i*.16,.115,2.23-i*.26);
    box(g,brick,0,1.1,-.27,2.52,1.5,1.14);
    box(g,ink,0,.86,.317,.53,1.02,.05);
    for(const x of [-1.12,-.67,-.31,.31,.67,1.12]) {
      cylinder(g,white,x,1.09,.72,.105,1.43,.087,12);
      for (const y of [.44,1.71]) box(g,paper,x,y,.72,.26,.16,.25);
    }
    box(g,white,0,1.865,0,2.88,.23,1.89);
    pediment(g,orange,3.08,.68,-1,2.03);
    pediment(g,white,2.65,.56,1.033,.034);
    pediment(g,brick,2.2,.43,1.07,.012);
    cylinder(g,white,0,2.15,1.1,.14,.05).rotation.x=pi/2;
    cylinder(g,white,0,2.63,-.22,.42,.68,.42,8);
    cylinder(g,orange,0,2.99,-.22,.54,.12,.51,8);
    cylinder(g,brick,0,3.27,-.22,.49,.5,.05,8);
    cylinder(g,gold,0,3.7,-.22,.024,.46);
    box(g,orange,.23,3.82,-.22,.45,.24,.035);
    for (let i=0;i<8;i++) {
      const win=group(g,0,2.74,-.22);
      win.rotation.y=i*pi/4+pi/8;
      box(win,ink,0,0,.392,.14,.29,.02);
    }
    return g;
  }
  function tree(p,x,z,s,c) {
    const g=group(p,x,.02,z);
    g.scale.setScalar(s);
    shadow(g,0,.023,0,1.5,1,.32);
    cylinder(g,0x604132,0,.48,0,.049,.96,.036,8);
    const crown=mesh(g,new T.DodecahedronGeometry(.48,0),c,0,1.11,0);
    crown.scale.set(.82,1.45,.85);
  }
  function fork(p) {
    const buildings=[company(p),campus(p)];
    for(const side of [-1,1]){
      const path=group(p,0,0,1.88);
      path.rotation.y=-side*.79;
      for (let i=0;i<8;i++) {
        const t=i/8;
        box(path,side<0?blue:orange,0,.045-.194*Math.exp(-t*8),-t*2.66,.34,.04,.236);
      }
    }
    for (const args of [[-3.69,.04,.87,green],[-3.54,.81,.5,0x9ac797],[-2.2,1.06,.72,gold],
        [-.56,-1.13,.83,0x4ba986],[.46,-.8,.53,green],[3.61,.14,1,green],[3.76,.78,.55,gold],[2.44,1.18,.69,0x7bab7a]]) tree(p,...args);
    const person=group(p);
    shadow(person,0,0,0,.85,.62,.52);
    for(const i of [-1,1]) {
      cylinder(person,ink,i*.076,.205,0,.055,.41);
      box(person,0x141821,i*.076,.039,-.025,.115,.078,.19);
      cylinder(person,ink,i*.183,.56,0,.051,.37);
      ball(person,0xf9b785,i*.183,.365,0,.054);
    }
    cylinder(person,ink,0,.58,0,.161,.42,.173);
    cylinder(person,white,0,.8,0,.113,.056);
    ball(person,0xf6b482,0,.93,0,.135,.16,.135);
    ball(person,0x201d24,0,.99,.025,.152,.137,.15);
    box(person,0xb85429,.26,.235,.012,.093,.197,.283);
    return {person,buildings};
  }

  function cap(p,x,y,z,s) {
    const g=group(p,x,y,z);
    g.scale.setScalar(s);
    cylinder(g,0x152443,0,-.34,0,.94,.74,1.05);
    cylinder(g,blue,0,-.68,0,.96,.09,.96);
    box(g,ink,0,.079,0,2.78,.148,2.78);
    box(g,0x354367,0,.157,0,2.77,.023,2.77);
    cylinder(g,gold,0,.21,0,.116,.09);
    tube(g,gold,[[0,.21,0],[.7,.2,.24],[1.3,.21,.46],[1.46,.12,.49],[1.52,-.54,.51]],.032);
    ball(g,gold,1.52,-.59,.51,.095);
    cylinder(g,gold,1.52,-.88,.51,.125,.47,.06);
    return g;
  }
  function insight(p) {
    for(const [i,h] of [1.5,2.7,2,3.5,4.3].entries()){
      const x=(i-2)*1.15;
      shadow(p,x,.047,0,2,1.85);
      box(p,[blue,sky,blue,sky,orange][i],x,h/2,0,.87,h,.91);
    }
    const glass=group(p,-.25,2.32,1.16);
    glass.rotation.z=.78;
    mesh(glass,new T.TorusGeometry(1.23,.135,14,64),ink,0,0,0);
    cylinder(glass,gold,0,-1.46,0,.132,.45);
    cylinder(glass,ink,0,-2.15,0,.186,1.23);
    cylinder(glass,orange,0,-2.74,0,.195,.12);
  }
  function balance(p) {
    shadow(p,0,.05,0,5,2,.36);
    cylinder(p,ink,0,.14,0,1,.28,.95);
    cylinder(p,blue,0,1.5,0,.17,2.59,.12);
    box(p,ink,0,2.77,0,5.65,.162,.21);
    cylinder(p,gold,0,2.76,.1,.246,.26).rotation.x=pi/2;
    for(const side of [-1,1]) {
      const x=side*2.41;
      cylinder(p,side===-1?blue:orange,x,2.92,0,1.42,.17);
      shadow(p,x,.042,0,3.8,2.5);
    }
    const bag=group(p,-2.4,3.76,0);
    bag.rotation.y=.23;
    panel(bag,ink,0,.74,0,.84,.52,.14,.07);
    panel(bag,blue,0,0,0,2.07,1.43,.55,.14);
    panel(bag,0x5489f9,0,.276,.28,2.05,.84,.052,.115);
    panel(bag,gold,0,-.09,.367,.33,.32,.05,.035);
    cap(p,2.4,3.52,0,.72).rotation.y=-.38;
  }
  function calculator(p) {
    const g=group(p,0,2.25,0);
    g.rotation.set(-.38,-.25,.08);
    shadow(p,0,.04,0,6,2.5,.36);
    panel(g,ink,0,0,0,3.45,4.64,.6,.28);
    panel(g,0x405175,0,0,.3,3.37,4.54,.072,.23);
    panel(g,0xdaebe1,0,1.42,.36,2.9,1,.1,.09);
    for(const x of [.19,.66,1.13]){
      panel(g,ink,x,1.42,.43,.267,.52,.02,.045);
      box(g,0xdaebe1,x,1.42,.475,.141,.377,.022);
    }
    for(let i=0;i<4;i++) for(let j=0;j<4;j++){
      const x=.75*i-1.125, y=.389-j*.685;
      panel(g,i===3?orange:j===0?sky:white,x,y,.412,.56,.48,.18,.08);
      if(i===3){
        box(g,white,x,y,.54,.276,.045,.022);
        if(j===1) box(g,white,x,y,.54,.045,.286,.022);
        if(j===3) box(g,white,x,y-.105,.54,.276,.045,.022);
        if(j===0) for(const dy of [-.12,.12]) ball(g,white,x,y+dy,.54,.036);
      }
    }
    for(const [x,z,n] of [[2.35,.1,6],[2.74,1.08,3],[-2.68,.65,4]]){
      shadow(p,x,.04,z,1.87,1.46);
      for(let i=0;i<n;i++) cylinder(p,i%2?gold:0xec8720,x,.1+i*.15,z,.58,.14);
    }
  }
  function finale(p) {
    const hat=cap(p,0,2.64,0,1.54);
    const floor=shadow(p,0,.06,0,6.6,3.8,.27);
    const pieces=Array.from({length:36},(_,i)=>{
      const t=i*2.4, r=2.15+(i*17%19)/10;
      const m=box(p,[blue,orange,gold,sky,green][i%5],r*Math.cos(t),.5+i%8*.53,r*Math.sin(t)*.64,.12,.31,.035);
      m.rotation.set(t,t*2,t*.74);
      return m;
    });
    return {hat,pieces,floor};
  }

  // 첫 장은 책 위에 인쇄된 종이다. 카메라가 물러나면 종이와 책이 함께 눕는다.
  function titleSheet(world) {
    const cv=document.createElement("canvas");
    cv.width=2560; cv.height=1640;
    const map=new T.CanvasTexture(cv);
    map.colorSpace=T.SRGBColorSpace;
    const sheet=new T.Mesh(new T.PlaneGeometry(8.65,5.54),new T.MeshBasicMaterial({map,transparent:true}));
    sheet.rotation.x=-pi/2;
    sheet.position.y=.07;
    world.add(sheet);
    function print(meta,aspect) {
      const ctx=cv.getContext("2d"), w=Math.min(2520,1600*aspect), h=w/aspect;
      const u=Math.min(w/100,h/56.25);
      ctx.fillStyle="#fff"; ctx.fillRect(0,0,cv.width,cv.height);
      ctx.save();
      ctx.translate(cv.width/2,cv.height/2);
      ctx.textAlign="center"; ctx.textBaseline="middle";
      function line(t,y,size,weight,c) {
        ctx.fillStyle=c;
        ctx.font=weight+" "+size*u+"px 'Pretendard Variable', sans-serif";
        ctx.fillText(t,0,y*u);
      }
      line(meta.title.join(" "),-3.2,6.25,650,"#17191e");
      line(meta.subtitle,4.05,2.18,450,"#63666f");
      line(meta.course+"    ·    "+meta.author,Math.min(h/u/2-4,34),1.4,500,"#676b75");
      ctx.restore();
      ctx.fillStyle="#3865bd";
      ctx.fillRect(0,cv.height/2+h*.491,cv.width,h*.012);
      map.needsUpdate=true;
    }
    return {sheet,print};
  }

  function engine() {
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    const canvas=renderer.domElement;
    canvas.setAttribute("aria-hidden","true");
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(30,1,.03,180);
    const landscape=window.BookHorizon(T,renderer);
    scene.add(new T.HemisphereLight(0xfffaff,0xf4e4d4,1.74));
    const sun=new T.DirectionalLight(0xfff6e8,1.85);
    sun.position.set(-4,9,5);
    sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.2,far:26});
    sun.shadow.normalBias=.018;
    sun.shadow.bias=-.00038;
    scene.add(sun);
    const world=group(scene);
    book(world);
    const {sheet,print}=titleSheet(world);
    const chapters=Array.from({length:5},()=>group(world));
    const {person,buildings}=fork(chapters[0]);
    insight(chapters[1]); balance(chapters[2]); calculator(chapters[3]);
    const {hat,pieces,floor}=finale(chapters[4]);

    let frame=0, host, current=0, face=0, focus=0, walk=0, yaw=0, tilt=0, last=0, start=0, thrown=0;
    let targetYaw=0, targetTilt=0;
    let title=false, end=false, change=null, direction=-1, layout, progress=0;
    let breeze=0, idleTimer=0;
    const smooth=(low,high,t)=>T.MathUtils.smoothstep(t,low,high);
    const mix=T.MathUtils.lerp;
    const duration=3100;
    function compose(now,still) {
      const {w,h,rect}=layout;
      const aspect=w/h;
      const t=still || change===null ? 1 : T.MathUtils.clamp((now-change)/duration,0,1);
      progress=title ? (direction===1?t:1-t) : 1;
      const away=smooth(0,.62,progress);
      const fold=smooth(.34,.80,progress);
      const shift=smooth(.37,.92,progress);
      const pop=smooth(.665,1,progress);
      const angle=(1-fold)*pi/2;
      const targetX=rect.left+rect.width/2, targetY=rect.top+rect.height/2;
      const distance=Math.min(8.515/aspect,5.405)/(2*Math.tan(camera.fov*pi/360));
      const zoom=still?1:1-.105*Math.abs(walk);
      const finalDistance=10.55*h/rect.height*zoom/(2*Math.tan(camera.fov*pi/360));
      const dist=mix(distance,finalDistance,away);
      const rise=mix(0,.43,fold);
      world.position.y=2.99*Math.sin(angle)+.62*Math.cos(angle)-.62;
      world.rotation.set(angle+tilt*fold,(.14+yaw)*shift-.34*Math.sin(progress*pi),0,"YXZ");
      const aim=mix(world.position.y,1.06,fold);
      camera.position.set(0,aim+Math.sin(rise)*dist,Math.cos(rise)*dist+.07*(1-fold));
      camera.lookAt(0,aim,0);
      camera.setViewOffset(w,h,(w/2-targetX)*shift,(h/2-targetY)*shift,w,h);
      sheet.visible=progress<.67;
      sheet.material.opacity=1-smooth(.48,.67,progress);
      chapters[current].visible=pop>0;
      host.closest(".story").classList.toggle("unfolding",progress<.69);
      return {pop,progress};
    }
    function paint(now) {
      frame=0;
      if (!host?.isConnected || document.hidden || canvas.hidden) return;
      const still=motion.matches, dt=Math.max(0, Math.min(80,now-last));
      last=now;
      const ease=still?1:1-Math.exp(-dt/135);
      const elapsed=still?1:Math.min(1,Math.max(0,(now-start)/850));

      const goal=still?0:targetYaw+focus*.16;
      yaw+=(goal-yaw)*ease;
      tilt+=((still?0:targetTilt)-tilt)*ease;
      const entry=compose(now,still);
      const pop=title ? entry.pop : 1-(1-elapsed)**4;
      // 책장에 붙은 아랫면을 축으로 모형을 펼친다.
      chapters[current].scale.setScalar(.4+pop*.6);
      chapters[current].rotation.x=(1-pop)*.58;
      chapters[current].rotation.y=(1-pop)*-.24;
      walk+=(face-walk)*(still?1:1-Math.exp(-dt/260));
      const dist=Math.abs(walk);
      person.position.set(1.67*walk,.06-.225*Math.exp(-dist*9)+.045*Math.abs(Math.sin(dist*6*pi)),1.96-dist*1.71);
      person.rotation.y=-walk*.78;
      buildings.forEach((g,i)=>g.scale.y=1+.085*Math.max(0,walk*(i?1:-1)));
      let flying=false;
      if(current===4) {
        const t=still||!thrown?1:Math.min(1,Math.max(0,(now-thrown)/1300));
        const wave=Math.sin(pi*t);
        hat.position.y=2.48+wave*1.22;
        hat.rotation.set(-.12+wave*.32,-.59+pi*2*t,.16-wave*.35);
        floor.material.opacity=.27-wave*.12;
        pieces.forEach((m,i)=>{
          m.position.y=.48+i%8*.50+wave*(1+i%5*.32);
          m.rotation.z=i*1.77+t*pi*2;
        });
        flying=t<1;
      }
      if (!still && progress>0) breeze+=dt*.001;
      if (entry.progress===0) renderer.render(scene,camera);
      else landscape(scene,camera,world,breeze,entry.progress,yaw,end);
      if (!still && ((title && change!==null && now-change<duration) || (!title && elapsed<1) || flying || Math.abs(yaw-goal)+Math.abs(tilt-targetTilt)+Math.abs(face-walk)>.0005)) draw();
      else if (!still && entry.progress===1) idleTimer=setTimeout(draw,55);
    }
    function draw() {
      clearTimeout(idleTimer);
      if(!frame && host?.isConnected) frame=requestAnimationFrame(paint);
    }
    function resize(){
      if(!host?.isConnected) return;
      const w=innerWidth, h=innerHeight;
      // 장표 전환 중 레이어 전체에 적용되는 이동은 카메라 구도에서 제외한다.
      const page=host.closest(".story").getBoundingClientRect(), r=host.getBoundingClientRect();
      layout={w,h,rect:{left:r.left-page.left,top:r.top-page.top,width:r.width,height:r.height}};
      const scale=Math.min(2200/w,1440/h,Math.max(1.15,devicePixelRatio));
      renderer.setSize(Math.round(w*scale),Math.round(h*scale),false);
      if (title) print(window.graduateDeckScenes[0].meta,w/h);
      draw();
    }
    function chapter(i) {
      current=i;
      chapters.forEach((g,j)=>g.visible=i===j);
      start=performance.now(); last=start-16;
      draw();
    }
    document.fonts.ready.then(resize);
    addEventListener("resize",resize);
    document.addEventListener("visibilitychange",draw);
    motion.addEventListener("change",draw);
    canvas.addEventListener("webglcontextlost",()=>canvas.hidden=true);
    canvas.addEventListener("webglcontextrestored",()=>{canvas.hidden=false; draw();});
    return {
      mount(el,i) {
        host=el;
        const page=el.closest(".story");
        title=page.classList.contains("story-title");
        end=page.classList.contains("story-outro");
        progress=0; direction=-1; change=null;
        page.prepend(canvas);
        focus=walk=face=targetYaw=targetTilt=tilt=thrown=0;
        yaw=-.31;
        chapter(i);
        requestAnimationFrame(resize);
      },
      stop() { clearTimeout(idleTimer); cancelAnimationFrame(frame); frame=0; host=null; },
      reveal(open,instant) {
        if ((direction===1)===open && !instant) return;
        direction=open?1:-1;
        change=instant ? null : performance.now()-duration*(open?progress:1-progress);
        if (!open) face=focus=targetYaw=targetTilt=0;
        draw();
      },
      chapter,
      // 변환된 건물의 실제 위치를 먼저 검사한다. 길과 빈 지면은 화면의 좌우를 따른다.
      pathAt(x,y) {
        const ray = new T.Raycaster();
        const r=host.getBoundingClientRect();
        ray.setFromCamera({x:2*(r.left+r.width*x)/innerWidth-1,y:1-2*(r.top+r.height*y)/innerHeight},camera);
        const hit = ray.intersectObjects(buildings,true)[0];
        if (!hit) return x<.5 ? -1 : 1;
        let obj=hit.object;
        while (obj.parent!==chapters[0]) obj=obj.parent;
        return obj===buildings[0] ? -1 : 1;
      },
      choose(side) { face=focus=side; draw(); },
      turn(x,y) {targetYaw=x; targetTilt=y; draw();},
      toss() {thrown=performance.now(); draw();}
    };
  }
  let view, unavailable=false;
  window.PopupBook={
    mount(el,i) {
      if(!T || unavailable) return null;
      try {
        view ||= engine();
        view.mount(el,i);
        return view;
      } catch(error) {
        unavailable=true;
        console.warn("3D 대신 표지 그림을 표시합니다.",error);
        return null;
      }
    },
    stop() {view?.stop();}
  };
})();
