import { createRng } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type SnakeDir = 'up' | 'down' | 'left' | 'right';
export type SnakeMode = 'tron' | 'arena';

export interface GridPoint {
  x: number;
  y: number;
}

export interface SnakeEntity {
  playerId: string;
  slotIndex: number;
  body: GridPoint[]; // head is index 0
  prevHead: GridPoint;
  dir: SnakeDir;
  pendingDir: SnakeDir;
  dirQueue: SnakeDir[]; // 2-step turn buffer so rapid U-turns never drop inputs
  alive: boolean;
  diedAtTick: number | null;
  score: number;
  growPending: number;
}

export interface SnakeBattleState {
  mode: SnakeMode;
  targetScore: number;
  cols: number;
  rows: number;
  tick: number;
  tickMs: number;
  countdownEnd: number;
  started: boolean;
  snakes: Record<string, SnakeEntity>;
  food: GridPoint[];
  lastEvents: Array<{ type: 'crash' | 'eat'; x: number; y: number; slotIndex: number; tick: number }>;
  winnerId: string | null;
  winReason?: 'score' | 'survival' | 'draw' | 'score_draw' | null;
  isDraw: boolean;
}

export interface WireSnakeEntity extends Omit<SnakeEntity, 'body'> {
  body?: GridPoint[];
  bodyPacked?: number[]; // compact flat [x0, y0, x1, y1, ...] wire encoding
}

export interface WireSnakeBattleState extends Omit<SnakeBattleState, 'snakes'> {
  snakes: Record<string, WireSnakeEntity>;
}

export function packSnakeStateForWire(state: SnakeBattleState): WireSnakeBattleState {
  const snakes: Record<string, WireSnakeEntity> = {};
  for (const [id, s] of Object.entries(state.snakes)) {
    const bodyPacked = new Array<number>(s.body.length * 2);
    for (let i = 0; i < s.body.length; i++) {
      bodyPacked[i * 2] = s.body[i].x;
      bodyPacked[i * 2 + 1] = s.body[i].y;
    }
    const { body: _ignored, ...rest } = s;
    snakes[id] = { ...rest, bodyPacked };
  }
  return { ...state, snakes };
}

export function unpackSnakeStateFromWire(raw: unknown): SnakeBattleState {
  const st = raw as WireSnakeBattleState;
  if (!st || !st.snakes) return raw as SnakeBattleState;
  const snakes: Record<string, SnakeEntity> = {};
  for (const [id, s] of Object.entries(st.snakes)) {
    if (Array.isArray(s.body)) {
      snakes[id] = s as SnakeEntity;
    } else if (Array.isArray(s.bodyPacked)) {
      const body: GridPoint[] = [];
      for (let i = 0; i + 1 < s.bodyPacked.length; i += 2) {
        body.push({ x: s.bodyPacked[i], y: s.bodyPacked[i + 1] });
      }
      const { bodyPacked: _ignored, ...rest } = s;
      snakes[id] = { ...rest, body };
    } else {
      snakes[id] = { ...(s as SnakeEntity), body: [] };
    }
  }
  return { ...st, snakes };
}

const OPPOSITE: Record<SnakeDir, SnakeDir> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const DIR_VEC: Record<SnakeDir, GridPoint> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const ALL_DIRS: SnakeDir[] = ['up', 'right', 'down', 'left'];

export function isOppositeDir(a: SnakeDir, b: SnakeDir): boolean {
  return OPPOSITE[a] === b;
}

export function createSnakeBattleState(
  mode: SnakeMode,
  targetScore: number,
  seed: string | number,
  playerIds: Array<{ id: string; slotIndex: number }>,
  now = Date.now()
): SnakeBattleState {
  const count = playerIds.length;
  // Spacious Tron maps (1v1 to 8p) and slightly expanded Arena maps for comfortable food chasing
  const gridSize =
    mode === 'tron'
      ? count <= 2
        ? 44
        : count <= 4
          ? 48
          : 54
      : count <= 4
        ? 32
        : 38;
  const cols = gridSize;
  const rows = gridSize;

  // Staggered lanes so opposing snakes NEVER spawn directly head-on on the same row/column
  const margin = Math.max(5, Math.floor(cols * 0.14));
  const laneA = Math.floor(rows * 0.3);
  const laneB = Math.floor(rows * 0.7);
  const laneC = Math.floor(rows * 0.56);
  const laneD = Math.floor(rows * 0.44);

  const spawnTemplates: Array<{ x: number; y: number; dir: SnakeDir }> = [
    { x: margin, y: laneA, dir: 'right' },
    { x: cols - 1 - margin, y: laneB, dir: 'left' },
    { x: laneB, y: margin, dir: 'down' },
    { x: laneA, y: rows - 1 - margin, dir: 'up' },
    { x: margin, y: laneC, dir: 'right' },
    { x: cols - 1 - margin, y: laneD, dir: 'left' },
    { x: laneD, y: margin, dir: 'down' },
    { x: laneC, y: rows - 1 - margin, dir: 'up' },
  ];

  const snakes: Record<string, SnakeEntity> = {};
  playerIds.forEach((p, i) => {
    const sp = spawnTemplates[i % spawnTemplates.length];
    const vec = DIR_VEC[sp.dir];
    const body: GridPoint[] = [
      { x: sp.x, y: sp.y },
      { x: sp.x - vec.x, y: sp.y - vec.y },
      { x: sp.x - vec.x * 2, y: sp.y - vec.y * 2 },
    ];
    snakes[p.id] = {
      playerId: p.id,
      slotIndex: p.slotIndex,
      body,
      prevHead: { ...body[0] },
      dir: sp.dir,
      pendingDir: sp.dir,
      dirQueue: [],
      alive: true,
      diedAtTick: null,
      score: 0,
      growPending: 0,
    };
  });

  const rng = createRng(seed);
  const food: GridPoint[] = [];
  if (mode === 'arena') {
    const foodCount = Math.max(3, Math.min(6, Math.ceil(count / 2) + 2));
    for (let i = 0; i < foodCount; i++) {
      const pt = spawnFoodPoint(cols, rows, snakes, food, rng);
      if (pt) food.push(pt);
    }
  }

  return {
    mode,
    targetScore,
    cols,
    rows,
    tick: 0,
    tickMs: mode === 'tron' ? 95 : 120,
    countdownEnd: now + 3000,
    started: false,
    snakes,
    food,
    lastEvents: [],
    winnerId: null,
    winReason: null,
    isDraw: false,
  };
}

function buildOccupiedSet(snakes: Record<string, SnakeEntity>): Set<number> {
  const set = new Set<number>();
  for (const s of Object.values(snakes)) {
    if (!s.alive) continue;
    for (const seg of s.body) {
      set.add(seg.y * 1000 + seg.x);
    }
  }
  return set;
}

function spawnFoodPoint(
  cols: number,
  rows: number,
  snakes: Record<string, SnakeEntity>,
  existingFood: GridPoint[],
  rng: () => number
): GridPoint | null {
  const occupied = buildOccupiedSet(snakes);
  for (const f of existingFood) occupied.add(f.y * 1000 + f.x);

  for (let tries = 0; tries < 120; tries++) {
    const x = 1 + Math.floor(rng() * (cols - 2));
    const y = 1 + Math.floor(rng() * (rows - 2));
    if (!occupied.has(y * 1000 + x)) {
      return { x, y };
    }
  }
  return null;
}

export function setSnakeDirection(
  state: SnakeBattleState,
  playerId: string,
  dir: SnakeDir
): SnakeBattleState {
  const snake = state.snakes[playerId];
  if (!snake || !snake.alive) return state;

  const queue = [...(snake.dirQueue ?? [])];
  const lastPlanned = queue.length > 0 ? queue[queue.length - 1] : snake.dir;
  if (dir === lastPlanned || isOppositeDir(lastPlanned, dir)) {
    return state;
  }

  if (queue.length < 2) {
    queue.push(dir);
  } else {
    queue[1] = dir;
  }

  return {
    ...state,
    snakes: {
      ...state.snakes,
      [playerId]: {
        ...snake,
        dirQueue: queue,
        pendingDir: queue[0],
      },
    },
  };
}

export function stepSnakeTick(
  state: SnakeBattleState,
  now = Date.now(),
  rng: () => number = Math.random
): SnakeBattleState {
  if (state.winnerId || state.isDraw) return state;
  if (now < state.countdownEnd) {
    return state;
  }

  const nextTick = state.tick + 1;
  const nextSnakes: Record<string, SnakeEntity> = {};
  const aliveIds: string[] = [];

  for (const [id, s] of Object.entries(state.snakes)) {
    nextSnakes[id] = {
      ...s,
      body: s.body.map((pt) => ({ ...pt })),
      prevHead: { ...s.body[0] },
      dirQueue: [...(s.dirQueue ?? [])],
    };
    if (s.alive) aliveIds.push(id);
  }

  // Compute next heads (pop 1 turn from 2-step dirQueue if present)
  const nextHeads: Record<string, GridPoint> = {};
  for (const id of aliveIds) {
    const s = nextSnakes[id];
    let desired = s.dirQueue.length > 0 ? s.dirQueue.shift()! : s.pendingDir;
    const dir = isOppositeDir(s.dir, desired) ? s.dir : desired;
    s.dir = dir;
    s.pendingDir = s.dirQueue[0] ?? dir;
    const v = DIR_VEC[dir];
    nextHeads[id] = { x: s.body[0].x + v.x, y: s.body[0].y + v.y };
  }

  // Check food eating (arena mode)
  const food = state.food.map((f) => ({ ...f }));
  const events: SnakeBattleState['lastEvents'] = [];

  // Pre-build body occupancy (excluding moving tail if not growing in arena mode)
  const bodyOccupancy = new Set<number>();
  for (const id of aliveIds) {
    const s = nextSnakes[id];
    const willEat =
      state.mode === 'arena' &&
      food.some((f) => f.x === nextHeads[id].x && f.y === nextHeads[id].y);
    const keepTail = state.mode === 'tron' || s.growPending > 0 || willEat;
    const limit = keepTail ? s.body.length : Math.max(1, s.body.length - 1);
    for (let i = 0; i < limit; i++) {
      bodyOccupancy.add(s.body[i].y * 1000 + s.body[i].x);
    }
  }

  // Check head-to-head collisions
  const headCounts = new Map<number, string[]>();
  for (const id of aliveIds) {
    const nh = nextHeads[id];
    const key = nh.y * 1000 + nh.x;
    const arr = headCounts.get(key) ?? [];
    arr.push(id);
    headCounts.set(key, arr);
  }

  const crashed = new Set<string>();
  for (const id of aliveIds) {
    const nh = nextHeads[id];
    const key = nh.y * 1000 + nh.x;
    if (nh.x < 0 || nh.x >= state.cols || nh.y < 0 || nh.y >= state.rows) {
      crashed.add(id);
      continue;
    }
    if (bodyOccupancy.has(key)) {
      crashed.add(id);
      continue;
    }
    const sharing = headCounts.get(key);
    if (sharing && sharing.length > 1) {
      crashed.add(id);
    }
  }

  // Apply movement or crash
  const scoreWinners: string[] = [];
  for (const id of aliveIds) {
    const s = nextSnakes[id];
    if (crashed.has(id)) {
      s.alive = false;
      s.diedAtTick = nextTick;
      events.push({
        type: 'crash',
        x: s.body[0].x,
        y: s.body[0].y,
        slotIndex: s.slotIndex,
        tick: nextTick,
      });
      continue;
    }

    const nh = nextHeads[id];
    s.body.unshift(nh);

    if (state.mode === 'tron') {
      // Infinite trail in Tron Classic!
      s.score = s.body.length - 3;
    } else {
      const fIdx = food.findIndex((f) => f.x === nh.x && f.y === nh.y);
      if (fIdx !== -1) {
        s.score += 1;
        s.growPending += 2;
        food.splice(fIdx, 1);
        events.push({
          type: 'eat',
          x: nh.x,
          y: nh.y,
          slotIndex: s.slotIndex,
          tick: nextTick,
        });
        const replacement = spawnFoodPoint(state.cols, state.rows, nextSnakes, food, rng);
        if (replacement) food.push(replacement);
        if (s.score >= state.targetScore) {
          scoreWinners.push(id);
        }
      }
      if (s.growPending > 0) {
        s.growPending -= 1;
      } else {
        s.body.pop();
      }
    }
  }

  const remainingAlive = Object.values(nextSnakes).filter((s) => s.alive);
  let winnerId: string | null = null;
  let winReason: SnakeBattleState['winReason'] = null;
  let isDraw = false;

  if (scoreWinners.length === 1) {
    winnerId = scoreWinners[0];
    winReason = 'score';
  } else if (scoreWinners.length > 1) {
    isDraw = true;
    winReason = 'score_draw';
  } else if (remainingAlive.length === 1 && Object.keys(nextSnakes).length > 1) {
    winnerId = remainingAlive[0].playerId;
    winReason = 'survival';
  } else if (remainingAlive.length === 0) {
    isDraw = true;
    winReason = 'draw';
  }

  return {
    ...state,
    tick: nextTick,
    started: true,
    snakes: nextSnakes,
    food,
    lastEvents: events,
    winnerId,
    winReason,
    isDraw,
  };
}

function floodFillArea(
  start: GridPoint,
  cols: number,
  rows: number,
  blocked: Set<number>,
  maxNodes = 160
): number {
  if (start.x < 0 || start.x >= cols || start.y < 0 || start.y >= rows) return 0;
  const startKey = start.y * 1000 + start.x;
  if (blocked.has(startKey)) return 0;

  const visited = new Set<number>([startKey]);
  const queue: GridPoint[] = [start];
  let count = 0;

  while (queue.length > 0 && count < maxNodes) {
    const pt = queue.shift()!;
    count++;
    for (const d of ALL_DIRS) {
      const nx = pt.x + DIR_VEC[d].x;
      const ny = pt.y + DIR_VEC[d].y;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const key = ny * 1000 + nx;
      if (!blocked.has(key) && !visited.has(key)) {
        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return count;
}

function voronoiAdvantage(
  myStart: GridPoint,
  oppHeads: GridPoint[],
  cols: number,
  rows: number,
  blocked: Set<number>,
  maxDepth = 16
): number {
  const myDist = new Map<number, number>();
  const oppDist = new Map<number, number>();

  const bfs = (starts: GridPoint[], out: Map<number, number>) => {
    const q: Array<{ x: number; y: number; d: number }> = [];
    for (const st of starts) {
      const k = st.y * 1000 + st.x;
      if (st.x < 0 || st.x >= cols || st.y < 0 || st.y >= rows || blocked.has(k)) continue;
      out.set(k, 0);
      q.push({ x: st.x, y: st.y, d: 0 });
    }
    while (q.length > 0) {
      const cur = q.shift()!;
      if (cur.d >= maxDepth) continue;
      for (const dir of ALL_DIRS) {
        const nx = cur.x + DIR_VEC[dir].x;
        const ny = cur.y + DIR_VEC[dir].y;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const k = ny * 1000 + nx;
        if (blocked.has(k) || out.has(k)) continue;
        out.set(k, cur.d + 1);
        q.push({ x: nx, y: ny, d: cur.d + 1 });
      }
    }
  };

  bfs([myStart], myDist);
  bfs(oppHeads, oppDist);

  let myCells = 0;
  let oppCells = 0;
  for (const [k, d] of myDist.entries()) {
    const od = oppDist.get(k);
    if (od === undefined || d < od) myCells++;
  }
  for (const [k, d] of oppDist.entries()) {
    const md = myDist.get(k);
    if (md === undefined || d < md) oppCells++;
  }
  return myCells - oppCells * 0.7;
}

export function pickSnakeAIDir(
  state: SnakeBattleState,
  botId: string,
  difficulty: AIDifficulty,
  rng: () => number = Math.random
): SnakeDir {
  const snake = state.snakes[botId];
  if (!snake || !snake.alive) return 'right';

  const occupied = buildOccupiedSet(state.snakes);
  const head = snake.body[0];
  const validDirs = ALL_DIRS.filter((d) => !isOppositeDir(snake.dir, d));

  const safeDirs = validDirs.filter((d) => {
    const nx = head.x + DIR_VEC[d].x;
    const ny = head.y + DIR_VEC[d].y;
    return nx >= 0 && nx < state.cols && ny >= 0 && ny < state.rows && !occupied.has(ny * 1000 + nx);
  });

  if (safeDirs.length === 0) return snake.dir;
  if (safeDirs.length === 1) return safeDirs[0];

  // Easy: mostly keeps straight if safe, slow reactions, random safe turn
  if (difficulty === 'easy') {
    if (safeDirs.includes(snake.dir) && rng() < 0.75) {
      return snake.dir;
    }
    return safeDirs[Math.floor(rng() * safeDirs.length)];
  }

  // Medium: Flood fill open space + food seeking in Arena mode
  if (difficulty === 'medium') {
    let bestDir = safeDirs[0];
    let bestScore = -Infinity;
    for (const d of safeDirs) {
      const nx = head.x + DIR_VEC[d].x;
      const ny = head.y + DIR_VEC[d].y;
      const space = floodFillArea({ x: nx, y: ny }, state.cols, state.rows, occupied, 90);
      let foodBonus = 0;
      if (state.mode === 'arena' && state.food.length > 0) {
        const minDist = Math.min(...state.food.map((f) => Math.abs(f.x - nx) + Math.abs(f.y - ny)));
        foodBonus = Math.max(0, 20 - minDist * 1.4);
      }
      const straightBonus = d === snake.dir ? 2 : 0;
      const score = space + foodBonus + straightBonus + rng() * 1.5;
      if (score > bestScore) {
        bestScore = score;
        bestDir = d;
      }
    }
    return bestDir;
  }

  // Hard: Flood Fill + Voronoi territory control to actively cut off and trap opponents!
  const oppHeads = Object.values(state.snakes)
    .filter((s) => s.alive && s.playerId !== botId)
    .map((s) => s.body[0]);

  let bestDir = safeDirs[0];
  let bestScore = -Infinity;

  for (const d of safeDirs) {
    const nx = head.x + DIR_VEC[d].x;
    const ny = head.y + DIR_VEC[d].y;
    const nextPt = { x: nx, y: ny };

    // Avoid stepping adjacent to opponent head if equal risk
    const headRisk = oppHeads.some((oh) => Math.abs(oh.x - nx) + Math.abs(oh.y - ny) === 1)
      ? -35
      : 0;

    const area = floodFillArea(nextPt, state.cols, state.rows, occupied, 150);
    const voronoi = voronoiAdvantage(nextPt, oppHeads, state.cols, state.rows, occupied, 15);

    let foodBonus = 0;
    if (state.mode === 'arena' && state.food.length > 0) {
      const minDist = Math.min(...state.food.map((f) => Math.abs(f.x - nx) + Math.abs(f.y - ny)));
      foodBonus = Math.max(0, 32 - minDist * 2.2);
    }

    const totalScore = area * 1.4 + voronoi * 2.1 + foodBonus + headRisk;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestDir = d;
    }
  }
  return bestDir;
}
