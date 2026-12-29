export type GameStatus = "idle" | "playing" | "ended";
export type DifficultyBand = "warmup" | "rush" | "panic";
export type MoveDirection = -1 | 1;
export type Grade = "S" | "A" | "B" | "C" | "D";

export interface Passenger {
  id: string;
  originFloor: number;
  destinationFloor: number;
  patienceMs: number;
  maxPatienceMs: number;
  vip: boolean;
  spawnedAtMs: number;
  boardedAtMove?: number;
  boardedAtMs?: number;
}

export interface HistoryEntry {
  type: "spawn" | "move" | "deliver" | "board" | "miss" | "end";
  atMs: number;
  floor: number;
  points?: number;
  message: string;
}

export interface Stop {
  floor: number;
  only?: string;
}

export const TRAVEL_MS = 210;
export const DOOR_MS = 760;
export const MAX_STOPS = 3;

export interface GameState {
  route: Stop[];
  travelMs: number;
  doorMs: number;
  direct: number;
  shared: number;
  routeBonus: number;
  status: GameStatus;
  seed: number;
  rngState: number;
  floors: number;
  currentFloor: number;
  waiting: Passenger[];
  onboard: Passenger[];
  timeRemainingMs: number;
  elapsedMs: number;
  score: number;
  combo: number;
  bestCombo: number;
  feverUntilMs: number;
  delivered: number;
  missed: number;
  moves: number;
  history: HistoryEntry[];
  nextPassengerId: number;
  nextSpawnInMs: number;
}

export interface RankSummary {
  grade: Grade;
  rank: string;
  headline: string;
  efficiency: number;
}

interface DifficultyConfig {
  band: DifficultyBand;
  spawnMinMs: number;
  spawnMaxMs: number;
  burstMin: number;
  burstMax: number;
  patienceMinMs: number;
  patienceMaxMs: number;
  vipChance: number;
}

const RNG_STEP = 0x6d2b79f5;
const MAX_HISTORY = 140;
const MAX_WAITING = 16;
const ONBOARD_CAPACITY = 4;
const FLOOR_COUNT = 9;
const LOBBY_FLOOR = 1;
const GAME_DURATION_MS = 60_000;

function normalizeSeed(seed: number): number {
  const normalized = Math.abs(Math.trunc(seed || 1)) >>> 0;
  return normalized === 0 ? 1 : normalized;
}

function nextRandom(rngState: number): readonly [number, number] {
  const nextState = (rngState + RNG_STEP) >>> 0;
  let value = nextState;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  const ratio = ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  return [nextState, ratio] as const;
}

function clampFloor(floor: number): number {
  return Math.min(FLOOR_COUNT, Math.max(LOBBY_FLOOR, floor));
}

function appendHistory(
  history: HistoryEntry[],
  entries: HistoryEntry[],
): HistoryEntry[] {
  if (entries.length === 0) {
    return history;
  }
  return [...history, ...entries].slice(-MAX_HISTORY);
}

function difficultyForElapsed(elapsedMs: number): DifficultyConfig {
  if (elapsedMs < 15_000) {
    return {
      band: "warmup",
      spawnMinMs: 1_650,
      spawnMaxMs: 2_450,
      burstMin: 1,
      burstMax: 1,
      patienceMinMs: 12_000,
      patienceMaxMs: 16_000,
      vipChance: 0,
    };
  }

  if (elapsedMs < 35_000) {
    return {
      band: "rush",
      spawnMinMs: 1_900,
      spawnMaxMs: 3_100,
      burstMin: 1,
      burstMax: 2,
      patienceMinMs: 12_000,
      patienceMaxMs: 18_000,
      vipChance: elapsedMs >= 25_000 ? 0.12 : 0,
    };
  }

  return {
    band: "panic",
    spawnMinMs: 1_250,
    spawnMaxMs: 2_350,
    burstMin: 1,
    burstMax: 3,
    patienceMinMs: 8_000,
    patienceMaxMs: 13_000,
    vipChance: 0.22,
  };
}

function createEmptyState(seed: number, status: GameStatus): GameState {
  return {
    route: [],
    travelMs: 0,
    doorMs: 0,
    direct: 0,
    shared: 0,
    routeBonus: 0,
    status,
    seed,
    rngState: seed,
    floors: FLOOR_COUNT,
    currentFloor: LOBBY_FLOOR,
    waiting: [],
    onboard: [],
    timeRemainingMs: GAME_DURATION_MS,
    elapsedMs: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    feverUntilMs: 0,
    delivered: 0,
    missed: 0,
    moves: 0,
    history: [],
    nextPassengerId: 1,
    nextSpawnInMs: 3_600,
  };
}

function rollRange(
  rngState: number,
  min: number,
  max: number,
): readonly [number, number] {
  const [nextState, ratio] = nextRandom(rngState);
  const value = Math.floor(ratio * (max - min + 1)) + min;
  return [nextState, value] as const;
}

function rollSpawnDelay(
  rngState: number,
  config: DifficultyConfig,
): readonly [number, number] {
  return rollRange(rngState, config.spawnMinMs, config.spawnMaxMs);
}

function createPassenger(
  rngState: number,
  nextPassengerId: number,
  originFloor: number,
  elapsedMs: number,
  config: DifficultyConfig,
  allowVip: boolean,
): readonly [number, number, Passenger] {
  let currentSeed = rngState;
  let destination = originFloor;

  while (destination === originFloor) {
    const rolledFloor = rollRange(currentSeed, LOBBY_FLOOR, FLOOR_COUNT);
    currentSeed = rolledFloor[0];
    destination = rolledFloor[1];
  }

  const patienceRoll = rollRange(
    currentSeed,
    config.patienceMinMs,
    config.patienceMaxMs,
  );
  currentSeed = patienceRoll[0];

  const vipRoll = nextRandom(currentSeed);
  currentSeed = vipRoll[0];
  const vip = allowVip && vipRoll[1] < config.vipChance;
  const patienceMs = vip
    ? Math.max(6_000, patienceRoll[1] - 2_000)
    : patienceRoll[1];

  return [
    currentSeed,
    nextPassengerId + 1,
    {
      id: `P${nextPassengerId}`,
      originFloor,
      destinationFloor: destination,
      patienceMs,
      maxPatienceMs: patienceMs,
      vip,
      spawnedAtMs: elapsedMs,
    },
  ] as const;
}

function spawnPassengers(state: GameState): GameState {
  const config = difficultyForElapsed(state.elapsedMs);
  const nextState: GameState = {
    ...state,
    waiting: [...state.waiting],
    history: [...state.history],
  };

  if (nextState.waiting.length >= MAX_WAITING) {
    const delayedSpawn = rollSpawnDelay(nextState.rngState, config);
    nextState.rngState = delayedSpawn[0];
    nextState.nextSpawnInMs = delayedSpawn[1] + 600;
    return nextState;
  }

  const burstRoll = rollRange(nextState.rngState, config.burstMin, config.burstMax);
  nextState.rngState = burstRoll[0];
  const burst = Math.min(burstRoll[1], MAX_WAITING - nextState.waiting.length);
  const entries: HistoryEntry[] = [];

  for (let index = 0; index < burst; index += 1) {
    const originRoll = rollRange(nextState.rngState, LOBBY_FLOOR, FLOOR_COUNT);
    nextState.rngState = originRoll[0];

    const passengerSeed = createPassenger(
      nextState.rngState,
      nextState.nextPassengerId,
      originRoll[1],
      nextState.elapsedMs,
      config,
      nextState.elapsedMs >= 25_000,
    );
    nextState.rngState = passengerSeed[0];
    nextState.nextPassengerId = passengerSeed[1];
    nextState.waiting.push(passengerSeed[2]);
    entries.push({
      type: "spawn",
      atMs: nextState.elapsedMs,
      floor: passengerSeed[2].originFloor,
      message: passengerSeed[2].vip
        ? `VIP 호출: ${passengerSeed[2].originFloor}층 -> ${passengerSeed[2].destinationFloor}층`
        : `승객 호출: ${passengerSeed[2].originFloor}층 -> ${passengerSeed[2].destinationFloor}층`,
    });
  }

  const nextDelay = rollSpawnDelay(nextState.rngState, config);
  nextState.rngState = nextDelay[0];
  nextState.nextSpawnInMs = nextDelay[1];
  nextState.history = appendHistory(nextState.history, entries);
  return nextState;
}

function calculateDeliveryPoints(state: GameState, passenger: Passenger): number {
  const timeBonus = Math.round(state.timeRemainingMs / 1_000);
  const comboBonus = Math.min(state.combo, 8) * 12;
  const vipBonus = passenger.vip ? 180 : 0;
  const efficiencyBonus = Math.round(calculateEfficiency(state.delivered + 1, state.moves) * 24);
  const base = 110 + timeBonus + comboBonus + vipBonus + efficiencyBonus;
  return state.elapsedMs < state.feverUntilMs ? Math.round(base * 1.5) : base;
}

export const MISSIONS = [
  { stat: "bestCombo", label: "연속 하차", goal: 5, reward: 150 },
  { stat: "delivered", label: "누적 운송", goal: 15, reward: 300 },
  { stat: "bestCombo", label: "연속 하차", goal: 20, reward: 500 },
] as const;

function resolveFloorStop(state: GameState, only?: string): GameState {
  const nextState: GameState = {
    ...state,
    waiting: [...state.waiting],
    onboard: [...state.onboard],
    history: [...state.history],
  };
  const entries: HistoryEntry[] = [];

  const remainingOnboard: Passenger[] = [];
  for (const passenger of nextState.onboard) {
    if (passenger.destinationFloor !== nextState.currentFloor) {
      remainingOnboard.push(passenger);
      continue;
    }

    const missions = MISSIONS.filter(({ stat, goal }) => stat === "delivered"
      ? nextState.delivered + 1 === goal
      : nextState.bestCombo < goal && nextState.combo + 1 === goal);
    const bonus = missions.reduce((sum, mission) => sum + mission.reward, 0);
    const direct = passenger.boardedAtMove !== undefined &&
      nextState.moves - passenger.boardedAtMove === Math.abs(passenger.destinationFloor - passenger.originFloor);
    const grouped = nextState.delivered > state.delivered;
    const extra = (direct ? 80 : 0) + (grouped ? 160 : 0);
    if (direct) nextState.direct++;
    if (grouped) nextState.shared++;
    nextState.routeBonus += extra;
    const points = bonus + extra + calculateDeliveryPoints(nextState, passenger);
    nextState.delivered += 1;
    nextState.combo += 1;
    if (nextState.combo % 5 === 0) nextState.feverUntilMs = nextState.elapsedMs + 6000;
    nextState.bestCombo = Math.max(nextState.bestCombo, nextState.combo);
    nextState.score += points;
    entries.push({
      type: "deliver",
      atMs: nextState.elapsedMs,
      floor: nextState.currentFloor,
      points,
      message: bonus ? `미션 성공 +${bonus}` :
        grouped ? "동반 하차" : direct ? "직행" : passenger.vip
        ? `VIP 하차 완료 +${points}`
        : `승객 하차 완료 +${points}`,
    });
  }
  nextState.onboard = remainingOnboard;

  const waitingHere = nextState.waiting
    .filter((passenger) => passenger.originFloor === nextState.currentFloor && (!only || passenger.id === only))
    .sort((left, right) => {
      if (left.vip !== right.vip) {
        return left.vip ? -1 : 1;
      }
      return left.patienceMs - right.patienceMs;
    });

  const boardedIds = new Set<string>();
  for (const passenger of waitingHere) {
    if (nextState.onboard.length >= ONBOARD_CAPACITY) {
      break;
    }
    nextState.onboard.push({...passenger, boardedAtMove: nextState.moves, boardedAtMs: nextState.elapsedMs});
    boardedIds.add(passenger.id);
    entries.push({
      type: "board",
      atMs: nextState.elapsedMs,
      floor: nextState.currentFloor,
      message: passenger.vip
        ? `VIP 탑승: ${passenger.destinationFloor}층`
        : `탑승: ${passenger.destinationFloor}층`,
    });
  }

  if (boardedIds.size > 0) {
    nextState.waiting = nextState.waiting.filter(
      (passenger) => !boardedIds.has(passenger.id),
    );
  }

  nextState.history = appendHistory(nextState.history, entries);
  return nextState;
}

function expireWaitingPassengers(state: GameState): GameState {
  const kept: Passenger[] = [];
  const missed: Passenger[] = [];

  for (const passenger of state.waiting) {
    if (passenger.patienceMs <= 0) {
      missed.push(passenger);
    } else {
      kept.push(passenger);
    }
  }

  if (missed.length === 0) {
    return state;
  }

  const penalty = missed.reduce(
    (total, passenger) => total + (passenger.vip ? 50 : 28),
    0,
  );

  return {
    ...state,
    waiting: kept,
    missed: state.missed + missed.length,
    combo: 0,
    feverUntilMs: 0,
    score: Math.max(0, state.score - penalty),
    history: appendHistory(
      state.history,
      missed.map((passenger) => ({
        type: "miss" as const,
        atMs: state.elapsedMs,
        floor: passenger.originFloor,
        message: passenger.vip
          ? `VIP 이탈: ${passenger.originFloor}층`
          : `승객 이탈: ${passenger.originFloor}층`,
      })),
    ),
  };
}

function advancePatience(state: GameState, deltaMs: number): GameState {
  if (deltaMs <= 0 || state.waiting.length === 0) {
    return state;
  }

  return {
    ...state,
    waiting: state.waiting.map((passenger) => ({
      ...passenger,
      patienceMs: passenger.patienceMs - deltaMs,
    })),
  };
}

function finishGame(state: GameState): GameState {
  if (state.status === "ended") {
    return state;
  }

  return {
    ...state,
    status: "ended",
    timeRemainingMs: 0,
    history: appendHistory(state.history, [
      {
        type: "end",
        atMs: GAME_DURATION_MS,
        floor: state.currentFloor,
        message: "60초 종료",
      },
    ]),
  };
}

export function calculateEfficiency(delivered: number, moves: number): number {
  if (delivered <= 0 || moves <= 0) {
    return 0;
  }
  return Number((delivered / moves).toFixed(2));
}

export function createGame(seed: number = dailySeed()): GameState {
  return createEmptyState(normalizeSeed(seed), "idle");
}

export function startGame(seed: number = dailySeed()): GameState {
  const normalizedSeed = normalizeSeed(seed);
  const nextState = createEmptyState(normalizedSeed, "playing");
  const openingConfig = difficultyForElapsed(0);
  const history: HistoryEntry[] = [];

  for (let index = 0; index < 3; index += 1) {
    const created = createPassenger(
      nextState.rngState,
      nextState.nextPassengerId,
      LOBBY_FLOOR,
      0,
      openingConfig,
      false,
    );
    nextState.rngState = created[0];
    nextState.nextPassengerId = created[1];
    nextState.waiting.push(created[2]);
    history.push({
      type: "spawn",
      atMs: 0,
      floor: LOBBY_FLOOR,
      message: `로비 대기: ${created[2].destinationFloor}층`,
    });
  }

  const openingDelay = rollSpawnDelay(nextState.rngState, openingConfig);
  nextState.rngState = openingDelay[0];
  nextState.nextSpawnInMs = openingDelay[1];
  nextState.history = appendHistory(nextState.history, history);
  return resolveFloorStop(nextState);
}

// Calling a floor and choosing a specific guest are distinct orders.
export function scheduleStop(state: GameState, floor: number, only?: string): GameState {
  if (state.status !== "playing" || !Number.isInteger(floor) || clampFloor(floor) !== floor) return state;
  if (only && !state.waiting.some(p => p.id === only && p.originFloor === floor)) return state;
  const index = state.route.findIndex(stop => stop.floor === floor);
  if (index >= 0) {
    const route = [...state.route];
    route[index] = { floor, only };
    return { ...state, route };
  }
  if (state.route.length >= MAX_STOPS) return state;
  if (!state.route.length && floor === state.currentFloor &&
      !state.waiting.some(p => p.originFloor === floor) &&
      !state.onboard.some(p => p.destinationFloor === floor)) return state;
  return { ...state, route: [...state.route, { floor, only }] };
}

export function cancelStop(state: GameState, index: number): GameState {
  if (index < 0 || index >= state.route.length || state.status !== "playing") return state;
  const route = state.route.filter((_, i) => i !== index);
  return { ...state, route, travelMs: index === 0 ? 0 : state.travelMs };
}

// Suggest a drop from the end of the queue without replacing selective pickups.
export function nextDrop(state: GameState) {
  const from = state.route.at(-1)?.floor ?? state.currentFloor;
  let nearest: number | undefined;
  for (const { destinationFloor: floor } of state.onboard) {
    if (state.route.some(stop => stop.floor === floor)) continue;
    if (!nearest || Math.abs(floor - from) < Math.abs(nearest - from)) nearest = floor;
  }
  return nearest;
}

// Each estimate includes the unfinished journey and all earlier door cycles.
export function routeForecast(state: GameState) {
  let elapsed = state.doorMs - state.travelMs;
  let floor = state.currentFloor;
  return state.route.map(stop => {
    elapsed += Math.abs(stop.floor - floor) * TRAVEL_MS;
    const eta = elapsed;
    floor = stop.floor;
    elapsed += DOOR_MS;
    const late = state.waiting.some(p => p.originFloor === floor &&
      (!stop.only || stop.only === p.id) && p.patienceMs <= eta);
    const gone = !!stop.only && !state.waiting.some(p => p.id === stop.only);
    return { eta, warning: eta >= state.timeRemainingMs ? "시간 초과" : gone ? "떠남" : late ? "지각" : null };
  });
}

function arrive(state: GameState): GameState {
  const [stop, ...route] = state.route;
  return resolveFloorStop({ ...state, route, doorMs: DOOR_MS, travelMs: 0 }, stop.only);
}

export function moveElevator(
  state: GameState,
  direction: MoveDirection,
  stop = true,
): GameState {
  if (state.status !== "playing") {
    return state;
  }

  const nextFloor = clampFloor(state.currentFloor + direction);
  if (nextFloor === state.currentFloor) {
    return state;
  }

  const moved: GameState = {
    ...state,
    currentFloor: nextFloor,
    moves: state.moves + 1,
    history: appendHistory(state.history, [
      {
        type: "move",
        atMs: state.elapsedMs,
        floor: nextFloor,
        message: `${nextFloor}층 도착`,
      },
    ]),
  };

  return stop ? resolveFloorStop(moved) : moved;
}

export function advanceTime(state: GameState, deltaMs: number): GameState {
  if (state.status !== "playing" || deltaMs <= 0) {
    return state;
  }

  let nextState: GameState = {
    ...state,
    waiting: state.waiting.map((passenger) => ({ ...passenger })),
    onboard: state.onboard.map((passenger) => ({ ...passenger })),
    history: [...state.history],
  };
  let remainingMs = Math.floor(deltaMs);

  while (remainingMs > 0 && nextState.timeRemainingMs > 0) {
    if (nextState.route.length && !nextState.doorMs && nextState.route[0].floor === nextState.currentFloor) {
      nextState = arrive(nextState);
    }
    const traveling = !nextState.doorMs && nextState.route.length > 0;
    const stepMs = Math.min(
      nextState.doorMs || (traveling ? TRAVEL_MS - nextState.travelMs : Infinity),
      remainingMs,
      Math.max(1, nextState.nextSpawnInMs),
      nextState.timeRemainingMs,
    );

    if (traveling) nextState.travelMs += stepMs;
    nextState.doorMs = Math.max(0, nextState.doorMs - stepMs);
    nextState = advancePatience(nextState, stepMs);
    nextState.elapsedMs += stepMs;
    nextState.timeRemainingMs = Math.max(0, nextState.timeRemainingMs - stepMs);
    nextState.nextSpawnInMs = Math.max(0, nextState.nextSpawnInMs - stepMs);
    nextState = expireWaitingPassengers(nextState);
    remainingMs -= stepMs;

    if (nextState.timeRemainingMs <= 0) {
      break;
    }

    if (nextState.nextSpawnInMs === 0) {
      nextState = spawnPassengers(nextState);
    }
    if (traveling && nextState.travelMs === TRAVEL_MS) {
      const floor = nextState.route[0].floor;
      nextState = moveElevator(nextState, floor > nextState.currentFloor ? 1 : -1, false);
      nextState.travelMs = 0;
      if (nextState.currentFloor === floor) nextState = arrive(nextState);
    }
  }

  return nextState.timeRemainingMs <= 0 ? finishGame(nextState) : nextState;
}

export function dailySeed(date: Date = new Date()): number {
  const isoDate = [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");

  let hash = 2_166_136_261;
  for (const character of isoDate) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16_777_619);
  }

  return normalizeSeed(hash >>> 0);
}

export function rankForRun(
  stats: Pick<GameState, "score" | "delivered" | "missed" | "bestCombo" | "moves">,
): RankSummary {
  const efficiency = calculateEfficiency(stats.delivered, stats.moves);
  const composite = stats.score
    + stats.delivered * 42
    + stats.bestCombo * 24
    - stats.missed * 32
    + Math.round(efficiency * 80);

  if (composite >= 15_000 && efficiency >= 0.24) {
    return {
      grade: "S",
      rank: "전설의 안내원",
      headline: "빌딩의 아침을 혼자 살려냈습니다.",
      efficiency,
    };
  }
  if (composite >= 12_500) {
    return {
      grade: "A",
      rank: "출근길 해결사",
      headline: "혼잡한 출근 시간을 깔끔하게 정리했습니다.",
      efficiency,
    };
  }
  if (composite >= 9_000) {
    return {
      grade: "B",
      rank: "엘리베이터 매니저",
      headline: "승객 흐름을 안정적으로 관리했습니다.",
      efficiency,
    };
  }
  if (composite >= 4_000) {
    return {
      grade: "C",
      rank: "빌딩 수습 기사",
      headline: "조금 더 빠른 판단이 필요합니다.",
      efficiency,
    };
  }
  return {
    grade: "D",
    rank: "로비 견습생",
    headline: "로비는 지켰지만 아직 갈 길이 남았습니다.",
    efficiency,
  };
}

export {
  FLOOR_COUNT,
  GAME_DURATION_MS,
  LOBBY_FLOOR,
  ONBOARD_CAPACITY,
};
