/* =========================================================
   FlyStretch — 3D scroll experience
   Three.js + GSAP ScrollTrigger + Lenis
   ========================================================= */
import * as THREE from 'three';

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

document.getElementById('year').textContent = new Date().getFullYear();

/* ----------------------------------------------------------
   Loader
---------------------------------------------------------- */
const loaderEl = $('#loader');
const progressEl = $('#loaderProgress');
const hintEl = $('#loaderHint');
let loadProgress = 0;
const setLoader = (v, hint) => {
  loadProgress = Math.max(loadProgress, v);
  progressEl.style.width = loadProgress + '%';
  if (hint) hintEl.textContent = hint;
};
const finishLoader = () => {
  setLoader(100, 'Cleared for takeoff');
  setTimeout(() => {
    loaderEl.classList.add('is-done');
    document.body.classList.remove('is-locked');
    introAnimation();
  }, 450);
};

/* ----------------------------------------------------------
   Smooth scroll (Lenis ↔ GSAP)
---------------------------------------------------------- */
const lenis = new Lenis({
  duration: 1.15,
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
});
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

$$('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    if (id.length > 1) {
      e.preventDefault();
      lenis.scrollTo(id, { offset: 0, duration: 1.4 });
      closeMenu();
    }
  });
});

/* ----------------------------------------------------------
   Three.js scene
---------------------------------------------------------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0b1030, 0.012);

const camera = new THREE.PerspectiveCamera(
  55, window.innerWidth / window.innerHeight, 0.1, 600
);
camera.position.set(0, 1.2, 16);

// scroll-driven targets the render loop eases toward
const camTarget = { x: 0, y: 1.2, z: 16, rx: 0, ry: 0 };
let velocity = 0;

/* ---- Sky gradient dome ---- */
const skyUniforms = {
  uTop:    { value: new THREE.Color(0x05060f) },
  uMid:    { value: new THREE.Color(0x1b2a63) },
  uBottom: { value: new THREE.Color(0xff9a6b) },
  uOffset: { value: 18 },
  uExpo:   { value: 0.7 },
};
const skyGeo = new THREE.SphereGeometry(300, 32, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: skyUniforms,
  vertexShader: `
    varying vec3 vWorld;
    void main(){
      vec4 wp = modelMatrix * vec4(position,1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    varying vec3 vWorld;
    uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom;
    uniform float uOffset; uniform float uExpo;
    void main(){
      float h = normalize(vWorld + vec3(0.0,uOffset,0.0)).y;
      float t = clamp(pow(max(h,0.0), uExpo), 0.0, 1.0);
      vec3 col = mix(uBottom, uMid, smoothstep(0.0,0.55,t));
      col = mix(col, uTop, smoothstep(0.45,1.0,t));
      gl_FragColor = vec4(col,1.0);
    }`,
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

/* ---- Sun (glowing sprite + core) ---- */
function makeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,240,205,1)');
  g.addColorStop(0.25, 'rgba(255,190,120,.9)');
  g.addColorStop(0.55, 'rgba(255,130,90,.35)');
  g.addColorStop(1, 'rgba(255,120,80,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const sunState = { x: 14, y: 7, z: -40, scale: 28 };
const sun = new THREE.Sprite(new THREE.SpriteMaterial({
  map: makeGlowTexture(), transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending,
}));
sun.position.set(sunState.x, sunState.y, sunState.z);
sun.scale.set(sunState.scale, sunState.scale, 1);
scene.add(sun);

const sunCore = new THREE.Mesh(
  new THREE.SphereGeometry(2.4, 32, 32),
  new THREE.MeshBasicMaterial({ color: 0xfff2cf })
);
sunCore.position.copy(sun.position);
scene.add(sunCore);

/* ---- Procedural cloud sprites ---- */
function makeCloudTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  const blobs = [
    [128,140,80],[80,150,55],[175,150,60],[110,110,50],
    [150,105,45],[70,110,38],[190,120,42],[128,90,34],
  ];
  blobs.forEach(([x,y,r]) => {
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(255,255,255,.9)');
    g.addColorStop(.55,'rgba(255,255,255,.35)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const cloudTex = makeCloudTexture();
const cloudGroup = new THREE.Group();
scene.add(cloudGroup);

function random(a,b){ return a + Math.random()*(b-a); }
for (let i=0;i<90;i++){
  const m = new THREE.SpriteMaterial({
    map: cloudTex, transparent: true, opacity: random(.35,.85), depthWrite: false,
  });
  const s = new THREE.Sprite(m);
  s.position.set(random(-120,120), random(-4,30), -random(6,120));
  const sc = random(8,26);
  s.scale.set(sc, sc*0.62, 1);
  s.userData = { speed: random(0.05,0.22), baseX:s.position.x, baseY:s.position.y, phase:random(0,Math.PI*2) };
  cloudGroup.add(s);
}

/* ---- Distant stylised mountain ridges ---- */
function makeRidge(width, height, z, color, opacity) {
  const shape = new THREE.Shape();
  shape.moveTo(-width/2, -4);
  const steps = 14;
  let seed = z;
  for (let i=0;i<=steps;i++){
    const x = -width/2 + (width/steps)*i;
    seed = (seed*9301+49297)%233280; const r1 = seed/233280;
    seed = (seed*9301+49297)%233280; const r2 = seed/233280;
    const y = (Math.sin(i*1.7+r1)*0.5 + Math.sin(i*3.3+r2)*0.3 + r1*0.6)*height + height*0.4;
    shape.lineTo(x, y);
  }
  shape.lineTo(width/2, -4);
  shape.lineTo(-width/2, -4);
  return new THREE.Mesh(new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color, transparent:true, opacity, fog:true }));
}
const ridge1 = makeRidge(220, 16, -70, 0x2a3a7a, .85);
const ridge2 = makeRidge(260, 22, -110, 0x1a2456, .9);
const ridge3 = makeRidge(320, 30, -160, 0x0d1438, .95);
ridge1.position.z = -70; ridge2.position.z = -110; ridge3.position.z = -160;
scene.add(ridge1, ridge2, ridge3);

/* ---- Hero peaks (stylised low-poly) ---- */
const peakGroup = new THREE.Group();
const peakMat = new THREE.MeshStandardMaterial({
  color: 0xeaf1ff, flatShading: true, roughness: .9, metalness: 0,
  emissive: 0x22305f, emissiveIntensity: .25,
});
const peak = new THREE.Mesh(new THREE.ConeGeometry(9, 16, 6), peakMat);
peak.position.set(-7, -2, -22); peak.rotation.y = 0.4;
const peak2 = new THREE.Mesh(new THREE.ConeGeometry(6, 12, 5),
  new THREE.MeshStandardMaterial({ color:0xc7d3f5, flatShading:true, roughness:1, emissive:0x1a2350, emissiveIntensity:.2 }));
peak2.position.set(8, -4, -30);
peakGroup.add(peak, peak2);
scene.add(peakGroup);

/* ---- Lights ---- */
scene.add(new THREE.AmbientLight(0x6680b8, 0.7));
const keyLight = new THREE.DirectionalLight(0xffd9a8, 1.4);
keyLight.position.set(10, 14, 6);
scene.add(keyLight);

/* ---- Particles (floating motes) ---- */
const PCOUNT = 1400;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PCOUNT*3);
for (let i=0;i<PCOUNT;i++){
  pPos[i*3]   = random(-60,60);
  pPos[i*3+1] = random(-10,60);
  pPos[i*3+2] = random(-120,20);
}
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos,3));
const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({
  color: 0xcfe0ff, size: 0.12, transparent:true, opacity:.75,
  depthWrite:false, blending:THREE.AdditiveBlending,
}));
scene.add(particles);

setLoader(35, 'Shaping the mountains');

/* ----------------------------------------------------------
   Scroll-driven master timeline
---------------------------------------------------------- */
ScrollTrigger.create({
  trigger: document.body, start: 'top top', end: 'bottom bottom',
  onUpdate: (self) => { velocity = Math.min(Math.abs(self.getVelocity()) * 0.0006, 1); },
});

const master = gsap.timeline({
  scrollTrigger: {
    trigger: '#content', start: 'top top', end: 'bottom bottom',
    scrub: prefersReduced ? false : 1.2, invalidateOnRefresh: true,
  },
});

master
  // HERO -> ASCEND
  .to(camTarget, { z: -18, y: 4, rx: -0.05, duration: 1, ease: 'none' }, 0)
  .to(peakGroup.position, { y: 3, duration: 1, ease: 'none' }, 0)
  .to(peakGroup.rotation, { y: 0.25, duration: 1, ease: 'none' }, 0)
  // ASCEND -> JOURNEY (through clouds)
  .to(camTarget, { z: -48, y: 9, rx: 0.02, duration: 1.1, ease: 'none' }, 1)
  .to(skyUniforms.uTop.value, { r:0.05, g:0.12, b:0.32, duration:1.1, ease:'none' }, 1)
  .to(skyUniforms.uBottom.value, { r:0.35, g:0.55, b:0.95, duration:1.1, ease:'none' }, 1)
  .to(scene.fog, { density: 0.006, duration:1.1, ease:'none' }, 1)
  .to(sunState, { x:-4, y:14, z:-55, scale:36, duration:1.1, ease:'none' }, 1)
  // ABOVE CLOUDS -> ROUTINES
  .to(camTarget, { z: -78, y: 14, rx: -0.02, duration: 1.2, ease: 'none' }, 2.1)
  .to(skyUniforms.uTop.value, { r:0.02, g:0.05, b:0.18, duration:1.2, ease:'none' }, 2.1)
  .to(skyUniforms.uMid.value, { r:0.10, g:0.22, b:0.55, duration:1.2, ease:'none' }, 2.1)
  .to(skyUniforms.uBottom.value, { r:0.20, g:0.40, b:0.80, duration:1.2, ease:'none' }, 2.1)
  .to(scene.fog, { density: 0.0035, duration:1.2, ease:'none' }, 2.1)
  .to(sunState, { x:-18, y:20, z:-90, scale:46, duration:1.2, ease:'none' }, 2.1)
  // ROUTINES -> END (golden horizon)
  .to(camTarget, { z: -120, y: 20, rx: 0.0, duration: 1.4, ease: 'none' }, 3.3)
  .to(skyUniforms.uTop.value, { r:0.10, g:0.08, b:0.28, duration:1.4, ease:'none' }, 3.3)
  .to(skyUniforms.uMid.value, { r:0.55, g:0.35, b:0.55, duration:1.4, ease:'none' }, 3.3)
  .to(skyUniforms.uBottom.value, { r:1.0, g:0.65, b:0.45, duration:1.4, ease:'none' }, 3.3)
  .to(scene.fog, { density: 0.0028, duration:1.4, ease:'none' }, 3.3)
  .to(sunState, { x:0, y:6, z:-120, scale:60, duration:1.4, ease:'none' }, 3.3);

setLoader(55, 'Painting the sky');

/* ----------------------------------------------------------
   Mouse parallax
---------------------------------------------------------- */
const mouse = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / window.innerWidth - 0.5);
  mouse.y = (e.clientY / window.innerHeight - 0.5);
}, { passive: true });

/* ----------------------------------------------------------
   Reveal on scroll + count-up
---------------------------------------------------------- */
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    if (en.isIntersecting) {
      en.target.classList.add('is-in');
      if (en.target.dataset.count !== undefined) animateCount(en.target);
    }
  });
}, { threshold: 0.18 });
$$('.reveal').forEach((el) => io.observe(el));
$$('[data-count]').forEach((el) => io.observe(el));

function animateCount(el){
  if (el.__counted) return; el.__counted = true;
  const end = parseInt(el.dataset.count, 10);
  const obj = { v: 0 };
  gsap.to(obj, {
    v: end, duration: 1.6, ease: 'power2.out',
    onUpdate: () => { el.textContent = Math.round(obj.v).toLocaleString(); },
  });
}

/* ----------------------------------------------------------
   Video play-on-view
---------------------------------------------------------- */
const videos = $$('.cinema__video');
const videoObserver = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    const v = en.target;
    if (en.isIntersecting) v.play().catch(()=>{});
    else v.pause();
  });
}, { threshold: 0.25 });
videos.forEach((v) => {
  v.addEventListener('loadeddata', () => setLoader(Math.min(95, loadProgress + 12), 'Loading aerial footage'));
  videoObserver.observe(v);
});

/* ----------------------------------------------------------
   Section dots + progress bar
---------------------------------------------------------- */
const sections = $$('[data-section]');
const dotsWrap = $('#dots');
sections.forEach((sec) => {
  const li = document.createElement('li');
  li.innerHTML = `<span>${sec.dataset.title}</span><a href="#${sec.id}"></a>`;
  li.addEventListener('click', () => lenis.scrollTo(sec, { duration: 1.4 }));
  dotsWrap.appendChild(li);
});
const dotEls = $$('.dots li');
sections.forEach((sec, i) => {
  ScrollTrigger.create({
    trigger: sec, start: 'top 60%', end: 'bottom 40%',
    onToggle: (self) => {
      if (self.isActive) {
        dotEls.forEach(d => d.classList.remove('is-active'));
        if (dotEls[i]) dotEls[i].classList.add('is-active');
      }
    },
  });
});

const progressBar = $('#progressBar');
ScrollTrigger.create({
  start: 0, end: 'max',
  onUpdate: (self) => { progressBar.style.width = (self.progress * 100) + '%'; },
});

const scrollHint = $('#scrollHint');
ScrollTrigger.create({
  trigger: '#top', start: 'top top', end: 'bottom 80%',
  onToggle: (self) => { scrollHint.style.opacity = self.isActive ? 1 : 0; },
});

/* ----------------------------------------------------------
   Card 3D tilt
---------------------------------------------------------- */
$$('.card').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - .5;
    const py = (e.clientY - r.top) / r.height - .5;
    gsap.to(card, {
      rotateY: px * 10, rotateX: -py * 10, y: -8, duration: .4,
      transformPerspective: 900, transformOrigin: 'center',
    });
  });
  card.addEventListener('pointerleave', () => {
    gsap.to(card, { rotateY: 0, rotateX: 0, y: 0, duration: .6, ease: 'power3.out' });
  });
});

/* ----------------------------------------------------------
   Mobile menu
---------------------------------------------------------- */
const burger = $('#burger');
const links = $('.nav__links');
function closeMenu(){ burger.classList.remove('is-open'); links.classList.remove('is-open'); }
burger.addEventListener('click', () => {
  burger.classList.toggle('is-open');
  links.classList.toggle('is-open');
});

/* ----------------------------------------------------------
   Intro animation
---------------------------------------------------------- */
function introAnimation(){
  if (prefersReduced) {
    $$('.reveal').forEach(el => el.classList.add('is-in'));
    return;
  }
  const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
  tl.from('.nav', { y: -40, opacity: 0, duration: .9 }, 0)
    .from('.hero__title .line>span', { yPercent: 120, duration: 1.1, stagger: .12 }, .2)
    .from('.hero .eyebrow', { y: 20, opacity: 0, duration: .8 }, .4)
    .from('.hero__sub', { y: 24, opacity: 0, duration: .8 }, .6)
    .from('.hero__actions .btn', { y: 24, opacity: 0, duration: .7, stagger: .1 }, .85)
    .from('.hero__stats > div', { y: 24, opacity: 0, duration: .7, stagger: .1 }, 1)
    .from('.dots', { x: 20, opacity: 0, duration: .8 }, 1.1)
    .from('.scrollhint', { y: 20, opacity: 0, duration: .8 }, 1.2);
}

/* ----------------------------------------------------------
   Render loop
---------------------------------------------------------- */
const clock = new THREE.Clock();
function render(){
  const t = clock.getElapsedTime();
  const shake = velocity;
  velocity *= 0.92; // decay

  // ease camera toward scroll target + mouse/velocity offset
  camera.position.x += (mouse.x * 1.2 + shake * 0.4 - camera.position.x) * 0.06;
  camera.position.y += (camTarget.y + mouse.y * 0.8 - camera.position.y) * 0.06;
  camera.position.z += (camTarget.z - camera.position.z) * 0.08;
  camera.rotation.x += (camTarget.rx - camera.rotation.x) * 0.08;
  camera.rotation.z = -mouse.x * 0.02 + shake * 0.03;
  camera.lookAt(mouse.x * 2, camTarget.y * 0.6 + 2, camera.position.z - 12);

  // drift clouds
  cloudGroup.children.forEach((c) => {
    c.position.x = c.userData.baseX + Math.sin(t * c.userData.speed + c.userData.phase) * 4;
    c.position.y = c.userData.baseY + Math.cos(t * c.userData.speed * 0.7 + c.userData.phase) * 1.2;
    c.material.opacity = Math.min(1, (0.45 + Math.sin(t * 0.4 + c.userData.phase) * 0.25) * (shake > 0.6 ? 0.6 : 1.15));
  });

  // particles
  particles.rotation.y = t * 0.01;
  particles.position.y = Math.sin(t * 0.15) * 1.5;

  // sun follow scroll state + gentle pulse
  sun.position.set(sunState.x, sunState.y, sunState.z);
  sunCore.position.copy(sun.position);
  const pulse = 1 + Math.sin(t * 0.8) * 0.025;
  sun.scale.set(sunState.scale * pulse, sunState.scale * pulse, 1);
  sunCore.scale.setScalar(pulse);
  sun.material.opacity = 0.9 + Math.sin(t * 0.6) * 0.07;

  // peaks gentle breathing
  peak.rotation.y = 0.4 + Math.sin(t * 0.2) * 0.05;
  peak2.rotation.y = -0.3 + Math.cos(t * 0.18) * 0.05;

  renderer.render(scene, camera);
  requestAnimationFrame(render);
}

setLoader(75, 'Warming the engines');

/* ----------------------------------------------------------
   Resize
---------------------------------------------------------- */
function resize(){
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}
window.addEventListener('resize', resize);

/* ----------------------------------------------------------
   Boot: preload imagery, then hide loader
---------------------------------------------------------- */
const imageUrls = [
  './media/hero-sky.jpg', './media/peak.jpg', './media/clouds.jpg', './media/horizon.jpg',
  './exercises/shoulder-rolls.webp', './exercises/chest-open.webp', './exercises/spinal-twist.webp',
  './exercises/hamstring.webp', './exercises/neck-stretch.webp', './exercises/wrist-stretch.webp',
];
let loaded = 0;
const total = imageUrls.length;
imageUrls.forEach((src) => {
  const im = new Image();
  im.onload = im.onerror = () => {
    loaded++;
    setLoader(75 + (loaded / total) * 20, 'Loading imagery');
    if (loaded === total) finishLoader();
  };
  im.src = src;
});
setTimeout(finishLoader, 6000); // safety

setLoader(90, 'Final checks');
render();
ScrollTrigger.refresh();
