import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { JOBS, STEPS, type Job } from './data';

interface Landmark { x: number; y: number; visibility: number }
interface LandmarkFrame { t: number; usable: boolean; landmarks: Landmark[] }
interface AnimFrame {
  time: number;
  hips_position: number[];
  bones: Record<string, number[]>;
  spine_flexion_deg?: number;
  knee_arm_gap_m?: number;
  contact_active?: boolean;
  contact_load_ratio?: number;
}
interface Anim { fps: number; duration_sec: number; frames: AnimFrame[] }
interface Block {
  id: string; name: string; asanaName: string; keyposeCount: number;
  durationSec: number; note: string; spineFlexionScale: number | null; createdAt: string;
}

const CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32], [0, 11], [0, 12],
];
const BLOCK_KEY = 'yoga-mochi-blocks';

function nearest<T extends { t?: number; time?: number }>(frames: T[], time: number): T | undefined {
  if (!frames.length) return undefined;
  let best = frames[0];
  for (const f of frames) {
    const ft = f.t ?? f.time ?? 0;
    const bt = best.t ?? best.time ?? 0;
    if (Math.abs(ft - time) < Math.abs(bt - time)) best = f;
  }
  return best;
}

function Skeleton({ frame }: { frame?: LandmarkFrame }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    if (!frame?.landmarks.length) return;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#22ff66';
    ctx.shadowColor = '#22ff66';
    ctx.shadowBlur = 6;
    for (const [a, b] of CONNECTIONS) {
      const pa = frame.landmarks[a];
      const pb = frame.landmarks[b];
      if (!pa || !pb) continue;
      ctx.beginPath();
      ctx.moveTo(pa.x * w, pa.y * h);
      ctx.lineTo(pb.x * w, pb.y * h);
      ctx.stroke();
    }
    for (const p of frame.landmarks) {
      ctx.beginPath();
      ctx.fillStyle = p.visibility < 0.5 ? '#ff4444' : '#eaffea';
      ctx.arc(p.x * w, p.y * h, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [frame]);
  return <canvas ref={ref} width={540} height={960} className="skeleton" />;
}

function SodiViewer({ anim, time, spineScale }: { anim?: Anim; time: number; spineScale: number }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<{ bones: Map<string, THREE.Object3D>; hips?: THREE.Object3D }>({ bones: new Map() });
  const propsRef = useRef({ anim, time, spineScale });
  propsRef.current = { anim, time, spineScale };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(2.4, 1.25, 3.2);
    camera.lookAt(0, 0.75, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x223322, 2.2));
    const dir = new THREE.DirectionalLight(0xffffff, 2.5);
    dir.position.set(2, 4, 3);
    scene.add(dir);
    const mat = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 48),
      new THREE.MeshStandardMaterial({ color: 0x123d24, roughness: 1 }),
    );
    mat.rotation.x = -Math.PI / 2;
    scene.add(mat);

    let dragging = false;
    let lastX = 0;
    let angle = Math.atan2(camera.position.x, camera.position.z);
    const radius = Math.hypot(camera.position.x, camera.position.z);
    const el = renderer.domElement;
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      angle -= (e.clientX - lastX) * 0.01;
      lastX = e.clientX;
      camera.position.x = Math.sin(angle) * radius;
      camera.position.z = Math.cos(angle) * radius;
      camera.lookAt(0, 0.75, 0);
    };
    const up = () => { dragging = false; };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    new GLTFLoader().load('/models/sodi.glb', (gltf) => {
      scene.add(gltf.scene);
      const bones = new Map<string, THREE.Object3D>();
      gltf.scene.traverse((obj) => {
        if (obj.name) bones.set(obj.name.replace(/:/g, ''), obj);
      });
      stateRef.current = { bones, hips: bones.get('mixamorigHips') };
    });

    const resize = () => {
      const w = mount.clientWidth || 400;
      const h = mount.clientHeight || 520;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0;
    const q1 = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const extra = new THREE.Quaternion();
    const axisX = new THREE.Vector3(1, 0, 0);
    const spineWeights: Record<string, number> = {
      mixamorigSpine: 0.25, mixamorigSpine1: 0.35, mixamorigSpine2: 0.4,
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const { anim: a, time: t, spineScale: scale } = propsRef.current;
      const { bones, hips } = stateRef.current;
      if (a?.frames.length && bones.size) {
        const frames = a.frames;
        const clamped = Math.min(t, frames[frames.length - 1].time);
        let i = frames.findIndex((f) => f.time >= clamped);
        if (i < 0) i = frames.length - 1;
        const f1 = frames[i];
        const f0 = frames[Math.max(0, i - 1)];
        const span = f1.time - f0.time;
        const alpha = span > 0 ? (clamped - f0.time) / span : 0;
        for (const [name, quat] of Object.entries(f1.bones)) {
          const node = bones.get(name.replace(/:/g, ''));
          if (!node) continue;
          const prev = f0.bones[name] ?? quat;
          q1.fromArray(prev);
          q2.fromArray(quat);
          q1.slerp(q2, alpha);
          const weight = spineWeights[name.replace(/:/g, '')];
          const flexion = f1.spine_flexion_deg ?? 0;
          if (weight && flexion) {
            const extraDeg = (scale - 1) * flexion * weight;
            extra.setFromAxisAngle(axisX, THREE.MathUtils.degToRad(extraDeg));
            q1.multiply(extra);
          }
          node.quaternion.copy(q1);
        }
        if (hips) {
          hips.position.set(
            THREE.MathUtils.lerp(f0.hips_position[0], f1.hips_position[0], alpha),
            THREE.MathUtils.lerp(f0.hips_position[1], f1.hips_position[1], alpha),
            THREE.MathUtils.lerp(f0.hips_position[2], f1.hips_position[2], alpha),
          );
        }
      }
      renderer.render(scene, camera);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="sodi" title="드래그 회전" />;
}

export default function App() {
  const [job, setJob] = useState<Job>(JOBS[0]);
  const [step, setStep] = useState(6);
  const [time, setTime] = useState(17.83);
  const [playing, setPlaying] = useState(false);
  const [frames, setFrames] = useState<LandmarkFrame[]>([]);
  const [anim, setAnim] = useState<Anim>();
  const [spineScale, setSpineScale] = useState(1);
  const [blocks, setBlocks] = useState<Block[]>(() => {
    try { return JSON.parse(localStorage.getItem(BLOCK_KEY) ?? '[]') as Block[]; } catch { return []; }
  });
  const [blockName, setBlockName] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setFrames([]);
    setAnim(undefined);
    fetch(job.landmarks).then((r) => r.json()).then((d) => setFrames(d.frames)).catch(() => setFrames([]));
    fetch(job.anim).then((r) => r.json()).then(setAnim).catch(() => setAnim(undefined));
    setTime(job.id === 'bakasana' ? 17.83 : 0.5);
    setPlaying(false);
  }, [job]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (Math.abs(video.currentTime - time) > 0.35) video.currentTime = time;
  }, [time, job]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setTime((t) => {
        const next = t + dt;
        if (next >= job.usableEnd) { setPlaying(false); return job.usableEnd; }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, job]);

  const frame = nearest(frames, time);
  const animFrame = anim ? nearest(anim.frames, time) : undefined;
  const lowCount = frame?.landmarks.filter((p) => p.visibility < 0.5).length ?? 0;
  const contactRatio = animFrame?.contact_load_ratio ?? 0;

  const saveBlock = () => {
    const name = blockName.trim() || `${job.title} 블록`;
    const block: Block = {
      id: crypto.randomUUID(),
      name: name.slice(0, 60),
      asanaName: job.title,
      keyposeCount: job.keyposes.length,
      durationSec: Math.round(job.usableEnd),
      note: '',
      spineFlexionScale: job.id === 'bakasana' ? spineScale : null,
      createdAt: new Date().toISOString(),
    };
    const next = [block, ...blocks];
    setBlocks(next);
    localStorage.setItem(BLOCK_KEY, JSON.stringify(next));
    setBlockName('');
  };
  const deleteBlock = (id: string) => {
    const next = blocks.filter((b) => b.id !== id);
    setBlocks(next);
    localStorage.setItem(BLOCK_KEY, JSON.stringify(next));
  };

  return (
    <main>
      <header>
        <div>
          <h1>{job.title.toUpperCase()}</h1>
          <span className="pill"><i /> AI DETECTION ACTIVE</span>
        </div>
        <nav className="jobs">
          {JOBS.map((j) => (
            <button key={j.id} className={j.id === job.id ? 'active' : ''} onClick={() => setJob(j)}>
              {j.title}<small>{j.subtitle}</small>
            </button>
          ))}
        </nav>
      </header>

      <nav className="steps">
        {STEPS.map((s, i) => (
          <button key={s} className={i === step ? 'active' : ''} onClick={() => setStep(i)}>
            {i + 1}. {s}
          </button>
        ))}
      </nav>

      <section className="stage">
        <aside className="panel">
          <h2>{STEPS[step]}</h2>
          {step === 0 && <><p>원본 영상 {job.duration}초, 유효 구간 0~{job.usableEnd}초.</p><p>인물 선택과 구간 지정은 추출 단계에서 적용됨.</p></>}
          {step === 1 && <><p>MediaPipe Pose Landmarker full, 12fps.</p><p>검출: {job.detection}</p></>}
          {step === 2 && <><p>결측 보간 → median3 → Gaussian 스무딩.</p><p>현재 프레임 낮은 visibility 관절: {lowCount}개 (빨간 점)</p></>}
          {step === 3 && job.keyposes.map((k) => (
            <button key={k.t} className="row" onClick={() => setTime(k.t)}>
              {k.t.toFixed(2)}s · {k.type === 'hold' ? '유지' : '전환'} · {k.label}
            </button>
          ))}
          {step === 4 && job.judgments.map((j) => (
            <button key={j.t} className="judgment" onClick={() => setTime(j.t)}>
              <strong>{j.t.toFixed(2)}s {j.title}</strong><span>{j.body}</span>
            </button>
          ))}
          {step >= 5 && <>
            <p>Sodi가 영상 시간을 따라 움직입니다. 드래그하면 카메라 회전.</p>
            {job.id === 'warrior3' && <p className="warn">2.5초 이후 변환 불가 — 마지막 변환 프레임 고정.</p>}
            {animFrame?.spine_flexion_deg !== undefined &&
              <p>척추 굴곡 추정: {animFrame.spine_flexion_deg.toFixed(1)}°</p>}
            {animFrame?.contact_active !== undefined && (
              <div className="gauge">
                <span>무릎-위팔 접촉 부하 (추정 지수)</span>
                <div><i style={{ width: `${Math.min(100, contactRatio * 500)}%` }} /></div>
                <strong>체중의 약 {(contactRatio * 100).toFixed(1)}%</strong>
                <small>간격 {((animFrame.knee_arm_gap_m ?? 0) * 100).toFixed(1)}cm · {animFrame.contact_active ? '접촉 중' : '접촉 없음'}</small>
              </div>
            )}
          </>}
          {job.notes.map((n) => <p key={n} className="note">{n}</p>)}
        </aside>

        <div className="viewer">
          <div className="videoWrap">
            <span className="tag">원본 영상</span>
            <video ref={videoRef} src={job.video} muted playsInline preload="auto" />
            <Skeleton frame={frame} />
          </div>
          {(step >= 5) && (
            <div className="videoWrap dark">
              <span className="tag">3D · Sodi 따라가기</span>
              <SodiViewer anim={anim} time={time} spineScale={spineScale} />
            </div>
          )}
        </div>

        <aside className="panel">
          <h2>지표</h2>
          <p className="metric">{time.toFixed(2)}<small> / {job.usableEnd}s</small></p>
          <p>검출 {job.detection}</p>
          <p>키포즈 {job.keyposes.length}개</p>
          {step === 6 && (
            <>
              <label>등 굴곡 배율 ×{spineScale.toFixed(2)}
                <input type="range" min={0} max={1.8} step={0.05} value={spineScale}
                  onChange={(e) => setSpineScale(Number(e.target.value))} />
              </label>
              <input value={blockName} onChange={(e) => setBlockName(e.target.value)}
                placeholder="블록 이름" maxLength={60} />
              <button className="primary" onClick={saveBlock}>블록으로 저장</button>
              {blocks.map((b) => (
                <div key={b.id} className="block">
                  <span>{b.name}<small>{b.asanaName} · 키포즈 {b.keyposeCount} · {b.durationSec}s
                    {b.spineFlexionScale !== null && ` · 등 굴곡 ×${b.spineFlexionScale.toFixed(2)}`}</small></span>
                  <button onClick={() => deleteBlock(b.id)}>삭제</button>
                </div>
              ))}
            </>
          )}
        </aside>
      </section>

      <footer>
        <button className="play" onClick={() => setPlaying(!playing)}>{playing ? '일시정지' : '재생'}</button>
        <div className="timeline">
          <input type="range" min={0} max={job.usableEnd} step={0.01} value={time}
            onChange={(e) => { setPlaying(false); setTime(Number(e.target.value)); }} />
          {job.keyposes.map((k) => (
            <button key={k.t} title={`${k.t}s ${k.label}`}
              className={`marker ${k.type}`}
              style={{ left: `${(k.t / job.usableEnd) * 100}%` }}
              onClick={() => setTime(k.t)} />
          ))}
        </div>
        <span>{time.toFixed(1)} / {job.usableEnd}s</span>
      </footer>
    </main>
  );
}
