"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Simulation, DEFAULT_CONFIG } from "~/lib/simulation";

const SCALE = 4;

export default function SimulationView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Simulation | null>(null);
  const animRef = useRef<number>(0);
  const runningRef = useRef(true);
  const speedRef = useRef(2);

  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(2);
  const [antCount, setAntCount] = useState(DEFAULT_CONFIG.antCount);
  const [foodCollected, setFoodCollected] = useState(0);
  const [showPheromones, setShowPheromones] = useState(true);
  const [tick, setTick] = useState(0);

  const canvasWidth = DEFAULT_CONFIG.gridWidth * SCALE;
  const canvasHeight = DEFAULT_CONFIG.gridHeight * SCALE;

  const render = useCallback((ctx: CanvasRenderingContext2D, sim: Simulation) => {
    const { gridWidth: w, gridHeight: h } = sim.config;

    const imgData = ctx.createImageData(w, h);
    const pixels = imgData.data;

    for (let i = 0; i < w * h; i++) {
      const pi = i * 4;
      const foodP = sim.foodPheromone[i];
      const homeP = sim.homePheromone[i];
      const foodAmt = sim.food[i];

      if (showPheromones) {
        const fg = Math.min(foodP * 1.8, 200);
        const hb = Math.min(homeP * 1.5, 180);
        pixels[pi] = Math.min(10 + fg * 0.15 + foodAmt * 0.3, 255);
        pixels[pi + 1] = Math.min(10 + fg * 0.7 + foodAmt * 0.5, 255);
        pixels[pi + 2] = Math.min(14 + hb * 0.8, 255);
      } else {
        pixels[pi] = 10;
        pixels[pi + 1] = 10;
        pixels[pi + 2] = 14;
      }

      if (foodAmt > 50) {
        pixels[pi] = 60;
        pixels[pi + 1] = Math.min(180 + foodAmt * 0.3, 255);
        pixels[pi + 2] = 20;
      }

      pixels[pi + 3] = 255;
    }

    // Nest glow
    const nr = sim.config.nestRadius + 2;
    for (let dy = -nr; dy <= nr; dy++) {
      for (let dx = -nr; dx <= nr; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > nr) continue;
        const gx = Math.round(sim.nestX + dx);
        const gy = Math.round(sim.nestY + dy);
        if (gx < 0 || gx >= w || gy < 0 || gy >= h) continue;
        const pi = (gy * w + gx) * 4;
        const t = 1 - dist / nr;
        pixels[pi] = Math.min(pixels[pi] + 180 * t, 255);
        pixels[pi + 1] = Math.min(pixels[pi + 1] + 110 * t, 255);
        pixels[pi + 2] = Math.min(pixels[pi + 2] + 40 * t, 255);
      }
    }

    // Draw ants as bright pixels
    for (const ant of sim.ants) {
      const gx = Math.round(ant.x);
      const gy = Math.round(ant.y);
      if (gx < 0 || gx >= w || gy < 0 || gy >= h) continue;
      const pi = (gy * w + gx) * 4;
      if (ant.hasFood) {
        pixels[pi] = 100;
        pixels[pi + 1] = 255;
        pixels[pi + 2] = 100;
      } else {
        pixels[pi] = 220;
        pixels[pi + 1] = 220;
        pixels[pi + 2] = 230;
      }
    }

    // Render scaled
    const offscreen = new OffscreenCanvas(w, h);
    const offCtx = offscreen.getContext("2d")!;
    offCtx.putImageData(imgData, 0, 0);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offscreen, 0, 0, canvasWidth, canvasHeight);
  }, [canvasWidth, canvasHeight, showPheromones]);

  useEffect(() => {
    const sim = new Simulation();
    simRef.current = sim;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let lastTime = 0;
    const targetInterval = 1000 / 60;

    const loop = (timestamp: number) => {
      const delta = timestamp - lastTime;

      if (delta >= targetInterval) {
        lastTime = timestamp - (delta % targetInterval);

        if (runningRef.current) {
          const steps = speedRef.current;
          for (let s = 0; s < steps; s++) {
            sim.tick();
          }
          setFoodCollected(sim.foodCollected);
          setTick(sim.tickCount);
        }

        render(ctx, sim);
      }

      animRef.current = requestAnimationFrame(loop);
    };

    animRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animRef.current);
    };
  }, [render]);

  const toggleRunning = useCallback(() => {
    setRunning((prev) => {
      const next = !prev;
      runningRef.current = next;
      return next;
    });
  }, []);

  const handleReset = useCallback(() => {
    simRef.current?.reset();
    setFoodCollected(0);
    setTick(0);
  }, []);

  const handleSpeedChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    setSpeed(val);
    speedRef.current = val;
  }, []);

  const handleAntCountChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    setAntCount(val);
    simRef.current?.setAntCount(val);
  }, []);

  return (
    <div className="flex flex-col items-center gap-6 p-4">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
          Ant Colony Simulation
        </h1>
        <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-xs text-zinc-400">
          emergent behavior
        </span>
      </div>

      <canvas
        ref={canvasRef}
        width={canvasWidth}
        height={canvasHeight}
        className="rounded-lg border border-zinc-800 shadow-2xl shadow-black/50"
        style={{ imageRendering: "pixelated" }}
      />

      <div className="flex flex-wrap items-center justify-center gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={toggleRunning}
            className="rounded-md bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
          >
            {running ? "⏸ Pause" : "▶ Play"}
          </button>
          <button
            onClick={handleReset}
            className="rounded-md bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
          >
            ↺ Reset
          </button>
          <button
            onClick={() => setShowPheromones((p) => !p)}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              showPheromones
                ? "bg-emerald-900/60 text-emerald-300 hover:bg-emerald-900/80"
                : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700"
            }`}
          >
            {showPheromones ? "◉ Trails" : "○ Trails"}
          </button>
        </div>

        <div className="flex items-center gap-3 rounded-md bg-zinc-800/60 px-4 py-2">
          <label className="text-xs text-zinc-400">Speed</label>
          <input
            type="range"
            min={1}
            max={8}
            value={speed}
            onChange={handleSpeedChange}
            className="h-1.5 w-24 cursor-pointer appearance-none rounded-full bg-zinc-700 accent-emerald-500"
          />
          <span className="w-5 text-right text-xs tabular-nums text-zinc-300">{speed}×</span>
        </div>

        <div className="flex items-center gap-3 rounded-md bg-zinc-800/60 px-4 py-2">
          <label className="text-xs text-zinc-400">Ants</label>
          <input
            type="range"
            min={50}
            max={2000}
            step={50}
            value={antCount}
            onChange={handleAntCountChange}
            className="h-1.5 w-24 cursor-pointer appearance-none rounded-full bg-zinc-700 accent-emerald-500"
          />
          <span className="w-12 text-right text-xs tabular-nums text-zinc-300">{antCount}</span>
        </div>
      </div>

      <div className="flex gap-6 text-xs text-zinc-500">
        <span>
          🍃 Food collected:{" "}
          <span className="font-medium text-emerald-400">{foodCollected}</span>
        </span>
        <span>
          🐜 Ants: <span className="font-medium text-zinc-300">{antCount}</span>
        </span>
        <span>
          ⏱ Ticks: <span className="font-medium text-zinc-300">{tick}</span>
        </span>
      </div>

      <div className="flex gap-4 text-[10px] text-zinc-600">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> Food pheromone
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-blue-500" /> Home pheromone
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-amber-400" /> Nest
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-lime-400" /> Food
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-zinc-300" /> Searching ant
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-2 rounded-full bg-green-400" /> Carrying ant
        </span>
      </div>
    </div>
  );
}
