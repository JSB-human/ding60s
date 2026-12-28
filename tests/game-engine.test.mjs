import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceTime,
  createGame,
  dailySeed,
  moveElevator,
  rankForRun,
  startGame,
} from "../app/lib/game-engine.ts";

function snapshot(state) {
  return {
    currentFloor: state.currentFloor,
    waiting: state.waiting.map((passenger) => ({
      from: passenger.originFloor,
      to: passenger.destinationFloor,
      patienceMs: passenger.patienceMs,
      vip: passenger.vip,
    })),
    onboard: state.onboard.map((passenger) => ({
      from: passenger.originFloor,
      to: passenger.destinationFloor,
      vip: passenger.vip,
    })),
    score: state.score,
    combo: state.combo,
    bestCombo: state.bestCombo,
    delivered: state.delivered,
    missed: state.missed,
    moves: state.moves,
    timeRemainingMs: state.timeRemainingMs,
    elapsedMs: state.elapsedMs,
    status: state.status,
  };
}

test("engine is deterministic for the same seed and action sequence", () => {
  const runSequence = () => {
    let state = startGame(20260805);
    state = advanceTime(state, 3_000);
    state = moveElevator(state, 1);
    state = advanceTime(state, 2_500);
    state = moveElevator(state, 1);
    state = moveElevator(state, -1);
    state = advanceTime(state, 7_500);
    return snapshot(state);
  };

  assert.deepEqual(runSequence(), runSequence());
});

test("boundary move at the lobby is ignored", () => {
  const state = startGame(42);
  const next = moveElevator(state, -1);

  assert.equal(next.currentFloor, 1);
  assert.equal(next.moves, 0);
  assert.equal(next.score, state.score);
});

test("moving onto a destination auto drops off and auto boards waiting passengers", () => {
  const base = createGame(7);
  const state = {
    ...base,
    status: "playing",
    currentFloor: 1,
    timeRemainingMs: 50_000,
    waiting: [
      {
        id: "W1",
        originFloor: 2,
        destinationFloor: 4,
        patienceMs: 9_000,
        maxPatienceMs: 9_000,
        vip: false,
        spawnedAtMs: 0,
      },
    ],
    onboard: [
      {
        id: "O1",
        originFloor: 1,
        destinationFloor: 2,
        patienceMs: 8_000,
        maxPatienceMs: 8_000,
        vip: false,
        spawnedAtMs: 0,
      },
    ],
  };

  const next = moveElevator(state, 1);

  assert.equal(next.currentFloor, 2);
  assert.equal(next.delivered, 1);
  assert.ok(next.score > state.score);
  assert.equal(next.onboard.some((passenger) => passenger.id === "W1"), true);
  assert.equal(next.waiting.length, 0);
});

test("waiting passengers expire and count as misses", () => {
  const base = createGame(3);
  const state = {
    ...base,
    status: "playing",
    waiting: [
      {
        id: "W1",
        originFloor: 5,
        destinationFloor: 7,
        patienceMs: 40,
        maxPatienceMs: 500,
        vip: true,
        spawnedAtMs: 0,
      },
    ],
    combo: 4,
    bestCombo: 4,
  };

  const next = advanceTime(state, 120);

  assert.equal(next.waiting.length, 0);
  assert.equal(next.missed, 1);
  assert.equal(next.combo, 0);
});

test("game ends exactly at 60 seconds", () => {
  const state = startGame(88);
  const next = advanceTime(state, 60_000);

  assert.equal(next.status, "ended");
  assert.equal(next.timeRemainingMs, 0);
});

test("daily seed uses the UTC date", () => {
  const sameUtcDateA = new Date("2026-08-05T00:10:00Z");
  const sameUtcDateB = new Date("2026-08-05T23:59:59Z");
  const nextUtcDate = new Date("2026-08-06T00:00:01Z");

  assert.equal(dailySeed(sameUtcDateA), dailySeed(sameUtcDateB));
  assert.notEqual(dailySeed(sameUtcDateA), dailySeed(nextUtcDate));
});

test("simple sweep strategies do not automatically receive an S grade", () => {
  const simulate = (seed, strategy) => {
    let state = startGame(seed);
    let direction = 1;

    for (let elapsed = 0; elapsed < 60_000; elapsed += 220) {
      state = advanceTime(state, 220);
      if (state.status !== "playing") {
        break;
      }

      if (strategy === "nearest") {
        let target;
        if (state.onboard.length > 0) {
          target = state.onboard
            .toSorted(
              (left, right) =>
                Math.abs(left.destinationFloor - state.currentFloor) -
                Math.abs(right.destinationFloor - state.currentFloor),
            )[0].destinationFloor;
        } else if (state.waiting.length > 0) {
          target = state.waiting.toSorted(
            (left, right) => left.patienceMs - right.patienceMs,
          )[0].originFloor;
        } else {
          target = state.currentFloor < 9 ? state.currentFloor + 1 : state.currentFloor - 1;
        }
        if (target === state.currentFloor) {
          target = state.currentFloor < 9 ? state.currentFloor + 1 : state.currentFloor - 1;
        }
        direction = target > state.currentFloor ? 1 : -1;
      } else {
        if (state.currentFloor === 9) {
          direction = -1;
        } else if (state.currentFloor === 1) {
          direction = 1;
        }
      }

      state = moveElevator(state, direction);
    }

    return rankForRun(state).grade;
  };

  for (const strategy of ["nearest", "zigzag"]) {
    let sGrades = 0;
    for (let seed = 1; seed <= 100; seed += 1) {
      if (simulate(seed, strategy) === "S") {
        sGrades += 1;
      }
    }
    assert.ok(
      sGrades < 10,
      `${strategy} should not produce automatic S grades; received ${sGrades}/100`,
    );
  }
});
test("rank thresholds map to readable grades", () => {
  assert.deepEqual(rankForRun({
    score: 16_000,
    delivered: 14,
    missed: 0,
    bestCombo: 7,
    moves: 11,
  }).grade, "S");

  assert.deepEqual(rankForRun({
    score: 8_600,
    delivered: 7,
    missed: 1,
    bestCombo: 3,
    moves: 8,
  }).grade, "B");

  assert.deepEqual(rankForRun({
    score: 120,
    delivered: 2,
    missed: 4,
    bestCombo: 1,
    moves: 9,
  }).grade, "D");
});

test("combo reward pays once even after a broken streak", () => {
  const game = startGame(1);
  const rider = {...game.onboard[0], destinationFloor: 2};
  const ride = bestCombo => moveElevator({...game, onboard:[rider], combo:4, bestCombo}, 1);
  assert.equal(ride(4).score - ride(5).score, 150);
});

test("calls on the parked floor board immediately", () => {
  const game = startGame(42);
  const first = advanceTime(game, game.nextSpawnInMs);
  const origin = first.history.find(e => e.atMs > 0).floor;
  const parked = advanceTime({...game, currentFloor:origin, onboard:[]}, game.nextSpawnInMs);
  assert.equal(parked.onboard.length, 1);
  assert.equal(parked.waiting.length, 0);
});

test("one stop can earn both transport and combo rewards", () => {
  const game = startGame(1);
  const rider = {...game.onboard[0], destinationFloor: 2};
  const ride = bestCombo => moveElevator({...game, delivered:14, onboard:[rider], combo:4, bestCombo}, 1);
  assert.equal(ride(4).history.at(-1).message, "미션 성공 +450");
  assert.equal(ride(5).history.at(-1).message, "미션 성공 +300");
});

test("five consecutive deliveries start six seconds of fever on following fares", () => {
  const game = startGame(1);
  const ride = {...game, onboard: game.onboard.slice(0,2).map((r,i) => ({...r,destinationFloor: i+2})), bestCombo:4,combo:4};
  const five = moveElevator(ride,1);
  assert.equal(five.feverUntilMs, 6000);
  const normal = moveElevator({...five,feverUntilMs:0},1).score - five.score;
  assert.equal(moveElevator(five,1).score - five.score, Math.round(normal * 1.5));
  assert.equal(moveElevator({...five,elapsedMs:6000},1).score - five.score,normal);
  const miss = advanceTime({...five,waiting:[{...game.onboard[2],patienceMs:1}]},1);
  assert.equal(miss.feverUntilMs,0);
  assert.equal(miss.combo,0);
});

test("S requires efficient routing even during fever", () => {
  const stats = {score:16000,delivered:24,bestCombo:24,missed:0};
  assert.equal(rankForRun({...stats,moves:100}).grade,"S");
  assert.equal(rankForRun({...stats,moves:120}).grade,"A");
});
