export interface SimConfig {
  gridWidth: number;
  gridHeight: number;
  antCount: number;
  antSpeed: number;
  sensorDistance: number;
  sensorAngle: number;
  turnSpeed: number;
  wanderStrength: number;
  depositStrength: number;
  evaporationRate: number;
  diffusionRate: number;
  nestRadius: number;
}

export const DEFAULT_CONFIG: SimConfig = {
  gridWidth: 240,
  gridHeight: 160,
  antCount: 600,
  antSpeed: 1.2,
  sensorDistance: 8,
  sensorAngle: Math.PI / 4,
  turnSpeed: 0.4,
  wanderStrength: 0.25,
  depositStrength: 4,
  evaporationRate: 0.008,
  diffusionRate: 0.15,
  nestRadius: 6,
};

interface Ant {
  x: number;
  y: number;
  angle: number;
  hasFood: boolean;
  lifetime: number;
}

interface FoodSource {
  cx: number;
  cy: number;
  radius: number;
}

export class Simulation {
  config: SimConfig;
  ants: Ant[];
  foodPheromone: Float32Array;
  homePheromone: Float32Array;
  food: Float32Array;
  foodSources: FoodSource[];
  nestX: number;
  nestY: number;
  foodCollected: number;
  tickCount: number;

  private _diffBufA: Float32Array;
  private _diffBufB: Float32Array;

  constructor(config: Partial<SimConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    const { gridWidth: w, gridHeight: h } = this.config;
    const size = w * h;

    this.nestX = w / 2;
    this.nestY = h / 2;
    this.foodCollected = 0;
    this.tickCount = 0;

    this.foodPheromone = new Float32Array(size);
    this.homePheromone = new Float32Array(size);
    this.food = new Float32Array(size);
    this._diffBufA = new Float32Array(size);
    this._diffBufB = new Float32Array(size);

    this.ants = [];
    this.foodSources = [];
    this.init();
  }

  private init() {
    const { antCount, nestRadius } = this.config;
    this.ants = [];
    for (let i = 0; i < antCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * nestRadius * 0.8;
      this.ants.push({
        x: this.nestX + Math.cos(a) * r,
        y: this.nestY + Math.sin(a) * r,
        angle: Math.random() * Math.PI * 2,
        hasFood: false,
        lifetime: 0,
      });
    }
    this.placeFoodSources();
  }

  private placeFoodSources() {
    const { gridWidth: w, gridHeight: h } = this.config;
    const margin = 15;
    const sources: FoodSource[] = [
      { cx: w * 0.14, cy: h * 0.2, radius: 10 },
      { cx: w * 0.82, cy: h * 0.25, radius: 12 },
      { cx: w * 0.2, cy: h * 0.78, radius: 9 },
      { cx: w * 0.78, cy: h * 0.8, radius: 13 },
      { cx: w * 0.5, cy: h * 0.12, radius: 8 },
      { cx: w * 0.88, cy: h * 0.55, radius: 7 },
      { cx: w * 0.1, cy: h * 0.5, radius: 11 },
    ];

    this.foodSources = [];
    for (const src of sources) {
      const cx = Math.max(margin, Math.min(w - margin, Math.round(src.cx)));
      const cy = Math.max(margin, Math.min(h - margin, Math.round(src.cy)));
      this.foodSources.push({ cx, cy, radius: src.radius });
      this.fillFoodCircle(cx, cy, src.radius);
    }
  }

  private fillFoodCircle(cx: number, cy: number, radius: number) {
    const { gridWidth: w, gridHeight: h } = this.config;
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const gx = Math.round(cx + dx);
        const gy = Math.round(cy + dy);
        if (gx >= 0 && gx < w && gy >= 0 && gy < h) {
          this.food[gy * w + gx] = 200;
        }
      }
    }
  }

  reset() {
    const size = this.config.gridWidth * this.config.gridHeight;
    this.foodPheromone.fill(0);
    this.homePheromone.fill(0);
    this.food.fill(0);
    this.foodCollected = 0;
    this.tickCount = 0;
    this.init();
  }

  setAntCount(count: number) {
    const diff = count - this.ants.length;
    if (diff > 0) {
      const { nestRadius } = this.config;
      for (let i = 0; i < diff; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * nestRadius * 0.8;
        this.ants.push({
          x: this.nestX + Math.cos(a) * r,
          y: this.nestY + Math.sin(a) * r,
          angle: Math.random() * Math.PI * 2,
          hasFood: false,
          lifetime: 0,
        });
      }
    } else if (diff < 0) {
      this.ants.length = count;
    }
    this.config.antCount = count;
  }

  private sample(grid: Float32Array, x: number, y: number): number {
    const gx = Math.round(x);
    const gy = Math.round(y);
    const { gridWidth: w, gridHeight: h } = this.config;
    if (gx < 0 || gx >= w || gy < 0 || gy >= h) return 0;
    return grid[gy * w + gx];
  }

  private deposit(grid: Float32Array, x: number, y: number, amount: number) {
    const gx = Math.round(x);
    const gy = Math.round(y);
    const { gridWidth: w, gridHeight: h } = this.config;
    if (gx < 0 || gx >= w || gy < 0 || gy >= h) return;
    const idx = gy * w + gx;
    grid[idx] = Math.min(grid[idx] + amount, 255);
  }

  private updateAnts() {
    const {
      gridWidth: w,
      gridHeight: h,
      antSpeed,
      sensorDistance,
      sensorAngle,
      turnSpeed,
      wanderStrength,
      depositStrength,
      nestRadius,
    } = this.config;
    const nestR2 = nestRadius * nestRadius;

    for (let i = 0; i < this.ants.length; i++) {
      const ant = this.ants[i];
      ant.lifetime++;

      // Choose which pheromone to follow
      const trailGrid = ant.hasFood ? this.homePheromone : this.foodPheromone;

      // Sense at three points
      const lx = ant.x + Math.cos(ant.angle - sensorAngle) * sensorDistance;
      const ly = ant.y + Math.sin(ant.angle - sensorAngle) * sensorDistance;
      const cx = ant.x + Math.cos(ant.angle) * sensorDistance;
      const cy = ant.y + Math.sin(ant.angle) * sensorDistance;
      const rx = ant.x + Math.cos(ant.angle + sensorAngle) * sensorDistance;
      const ry = ant.y + Math.sin(ant.angle + sensorAngle) * sensorDistance;

      const left = this.sample(trailGrid, lx, ly);
      const center = this.sample(trailGrid, cx, cy);
      const right = this.sample(trailGrid, rx, ry);

      // Steer toward strongest signal
      if (center >= left && center >= right) {
        // keep going straight
      } else if (left > right) {
        ant.angle -= turnSpeed;
      } else if (right > left) {
        ant.angle += turnSpeed;
      } else {
        // equal left/right, random
        ant.angle += (Math.random() - 0.5) * turnSpeed;
      }

      // Random wander
      ant.angle += (Math.random() - 0.5) * wanderStrength;

      // Move
      let nx = ant.x + Math.cos(ant.angle) * antSpeed;
      let ny = ant.y + Math.sin(ant.angle) * antSpeed;

      // Bounce off walls
      if (nx < 1 || nx >= w - 1) {
        ant.angle = Math.PI - ant.angle;
        nx = Math.max(1, Math.min(w - 2, nx));
      }
      if (ny < 1 || ny >= h - 1) {
        ant.angle = -ant.angle;
        ny = Math.max(1, Math.min(h - 2, ny));
      }

      ant.x = nx;
      ant.y = ny;

      // Deposit pheromone (searching ants leave home trail, returning ants leave food trail)
      if (ant.hasFood) {
        this.deposit(this.foodPheromone, ant.x, ant.y, depositStrength);
      } else {
        this.deposit(this.homePheromone, ant.x, ant.y, depositStrength);
      }

      // Interact with food and nest
      const gx = Math.round(ant.x);
      const gy = Math.round(ant.y);

      if (!ant.hasFood) {
        if (gx >= 0 && gx < w && gy >= 0 && gy < h) {
          const idx = gy * w + gx;
          if (this.food[idx] > 0) {
            this.food[idx] = Math.max(0, this.food[idx] - 1);
            ant.hasFood = true;
            ant.angle += Math.PI;
          }
        }
      } else {
        const dx = ant.x - this.nestX;
        const dy = ant.y - this.nestY;
        if (dx * dx + dy * dy < nestR2) {
          ant.hasFood = false;
          this.foodCollected++;
          ant.angle += Math.PI;
        }
      }
    }
  }

  private diffuseGrid(src: Float32Array) {
    const { gridWidth: w, gridHeight: h, evaporationRate, diffusionRate } = this.config;
    const dst = this._diffBufA;
    const decay = 1 - evaporationRate;
    const keep = 1 - diffusionRate;

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const avg =
          (src[idx - w - 1] +
            src[idx - w] +
            src[idx - w + 1] +
            src[idx - 1] +
            src[idx] +
            src[idx + 1] +
            src[idx + w - 1] +
            src[idx + w] +
            src[idx + w + 1]) /
          9;
        dst[idx] = (src[idx] * keep + avg * diffusionRate) * decay;
      }
    }

    // Copy edges (simple: just decay)
    for (let x = 0; x < w; x++) {
      dst[x] = src[x] * decay;
      dst[(h - 1) * w + x] = src[(h - 1) * w + x] * decay;
    }
    for (let y = 0; y < h; y++) {
      dst[y * w] = src[y * w] * decay;
      dst[y * w + w - 1] = src[y * w + w - 1] * decay;
    }

    src.set(dst);
  }

  tick() {
    this.updateAnts();
    this.diffuseGrid(this.foodPheromone);
    this.diffuseGrid(this.homePheromone);
    this.tickCount++;
  }
}
