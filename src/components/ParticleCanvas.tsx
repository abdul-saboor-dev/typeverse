import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../engine/scene';

export interface ParticleCanvasHandle {
  burst: (x: number, y: number, colours: string[]) => void;
  getCanvas: () => HTMLCanvasElement | null;
}

interface Props {
  pollenColour: string;
  reducedMotion: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vr: number;
  life: number;
  maxLife: number;
  colour: string;
  petal: boolean;
}

export const ParticleCanvas = forwardRef<ParticleCanvasHandle, Props>(function ParticleCanvas(
  { pollenColour, reducedMotion },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const pollenRef = useRef<Particle[]>([]);
  const colourRef = useRef(pollenColour);
  colourRef.current = pollenColour;

  useImperativeHandle(ref, () => ({
    burst(x, y, colours) {
      if (reducedMotion) return;
      const next: Particle[] = [];
      for (let i = 0; i < 14; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 25 + Math.random() * 95;
        next.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 45,
          size: 5 + Math.random() * 10,
          rotation: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 5,
          life: 0,
          maxLife: 1.15 + Math.random() * 0.8,
          colour: colours[Math.floor(Math.random() * colours.length)],
          petal: true,
        });
      }
      particlesRef.current = [...particlesRef.current, ...next].slice(-240);
    },
    getCanvas: () => canvasRef.current,
  }), [reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let frame = 0;
    let last = performance.now();
    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    pollenRef.current = Array.from({ length: 54 }, () => ({
      x: Math.random() * STAGE_WIDTH,
      y: Math.random() * STAGE_HEIGHT,
      vx: -7 + Math.random() * 14,
      vy: -11 + Math.random() * 16,
      size: 1.4 + Math.random() * 3.2,
      rotation: Math.random() * Math.PI,
      vr: 0,
      life: Math.random() * 10,
      maxLife: 10,
      colour: pollenColour,
      petal: false,
    }));

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      const scale = Math.min(width / STAGE_WIDTH, height / STAGE_HEIGHT);
      const offsetX = (width - STAGE_WIDTH * scale) / 2;
      const offsetY = (height - STAGE_HEIGHT * scale) / 2;
      context.translate(offsetX, offsetY);
      context.scale(scale, scale);

      if (!reducedMotion && !document.hidden) {
        for (const mote of pollenRef.current) {
          mote.life += dt;
          mote.x += (mote.vx + Math.sin(mote.life * 0.9) * 7) * dt;
          mote.y += mote.vy * dt;
          if (mote.y < -12) mote.y = STAGE_HEIGHT + 12;
          if (mote.x < -12) mote.x = STAGE_WIDTH + 12;
          if (mote.x > STAGE_WIDTH + 12) mote.x = -12;
          context.globalAlpha = 0.34 + Math.sin(mote.life * 1.7) * 0.18;
          context.fillStyle = colourRef.current;
          context.beginPath();
          context.arc(mote.x, mote.y, mote.size, 0, Math.PI * 2);
          context.fill();
        }
      }

      particlesRef.current = particlesRef.current.filter((particle) => particle.life < particle.maxLife);
      for (const particle of particlesRef.current) {
        if (!document.hidden) {
          particle.life += dt;
          particle.vy += 185 * dt;
          particle.vx *= 0.992;
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          particle.rotation += particle.vr * dt;
        }
        const alpha = Math.max(0, 1 - particle.life / particle.maxLife);
        context.save();
        context.translate(particle.x, particle.y);
        context.rotate(particle.rotation);
        context.globalAlpha = alpha;
        context.fillStyle = particle.colour;
        context.beginPath();
        context.ellipse(0, 0, particle.size * 0.58, particle.size, 0, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      context.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [pollenColour, reducedMotion]);

  return <canvas ref={canvasRef} className="particle-canvas" aria-hidden="true" />;
});
