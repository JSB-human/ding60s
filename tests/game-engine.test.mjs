import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceTime,
  nextDrop,
  scheduleStop,
  routeForecast,
  cancelStop,
  TRAVEL_MS,
  DOOR_MS,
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

test("planned stops beat both express sweeps and stopping at every floor", () => {
  const scores = [0, 0, 0];
  for (let seed = 1; seed <= 24; seed++) {
    for (let mode = 0; mode < 3; mode++) {
      let game = startGame(seed);
      let direction = 1;
      while (game.status === "playing") {
        if (!game.route.length) {
          const floor = game.currentFloor;
          if (floor === 9) direction = -1;
          if (floor === 1) direction = 1;
          const choices = game.onboard.length
            ? game.onboard.map(p => p.destinationFloor)
            : game.waiting.map(p => p.originFloor);
          const target = mode === 0 ? (direction === 1 ? 9 : 1)
            : mode === 1 ? floor + direction
            : choices.sort((a,b) => Math.abs(a-floor)-Math.abs(b-floor))[0];
          if (target) game = scheduleStop(game, target);
        }
        game = advanceTime(game, 150);
      }
      scores[mode] += game.score;
    }
  }
  assert.ok(scores[2] > scores[1] * 1.1 && scores[1] > scores[0]);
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

test("passing a floor does not open doors, even on a spawn tick", () => {
  const initial = startGame(42);
  const game = {...initial, nextSpawnInMs:TRAVEL_MS, onboard:[{...initial.onboard[0],destinationFloor:2}]};
  const pass = advanceTime(scheduleStop(game, 3), TRAVEL_MS);
  assert.equal(pass.currentFloor,2);
  assert.equal(pass.delivered,0);
  assert.equal(pass.onboard.length,1);
  const arrived = advanceTime(scheduleStop(pass,2), TRAVEL_MS);
  assert.equal(arrived.doorMs, DOOR_MS);
  assert.equal(advanceTime(arrived, DOOR_MS + TRAVEL_MS - 1).delivered,0);
  assert.equal(advanceTime(arrived, DOOR_MS + TRAVEL_MS).delivered,1);
});

test("route cap, cancellation and selective pickup", () => {
  const initial = startGame(1);
  const waiting = initial.onboard.map(p=>({...p,originFloor:1}));
  const game = {...initial,waiting,onboard:[]};
  let route = scheduleStop(game,1,waiting[1].id);
  route = scheduleStop(scheduleStop(route,7),9);
  assert.equal(scheduleStop(route,6),route);
  assert.deepEqual(cancelStop(route,1).route.map(s=>s.floor),[1,9]);
  const picked = advanceTime(route,1);
  assert.deepEqual(picked.onboard.map(p=>p.id),[waiting[1].id]);
  assert.equal(picked.waiting.length,2);
});

test("nonstop and shared rewards stack, detours forfeit the direct bonus", () => {
  const initial = startGame(9);
  const onboard = initial.onboard.slice(0,2).map(p=>({...p,destinationFloor:3}));
  const game = {...initial,onboard};
  const direct = advanceTime(scheduleStop(game,3), 2*TRAVEL_MS);
  assert.equal(direct.routeBonus,320);
  const detour = advanceTime(scheduleStop(scheduleStop(game,4),3), 4*TRAVEL_MS+DOOR_MS);
  assert.equal(detour.routeBonus,160);
  assert.equal(detour.direct,0);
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
  assert.equal(moveElevator(five,1).score - five.score, Math.round((normal - 80) * 1.5) + 80);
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

test("arrival estimates include earlier stops, warn on misses, and update after cancellation", () => {
  const initial = startGame(71);
  const guest = {...initial.onboard[0], originFloor: 4, patienceMs: 1100};
  const game = {...initial, waiting: [guest], onboard: []};
  const route = scheduleStop(scheduleStop(game, 3), 4, guest.id);
  const moving = advanceTime(route, 100);
  assert.deepEqual(routeForecast(moving), [
    {eta: 320, warning: null}, {eta: 1290, warning: "지각"},
  ]);
  const direct = cancelStop(moving,0);
  assert.equal(routeForecast(direct)[0].warning,null);
  assert.equal(advanceTime(direct,630).onboard[0].id,guest.id);
});

test("can recover an onboard drop after cancelling at a pass-through floor", () => {
  const game = startGame(10);
  const onboard = [{...game.onboard[0],destinationFloor:2}];
  const pass = advanceTime(scheduleStop({...game,onboard},7),TRAVEL_MS);
  const parked = cancelStop(pass,0);
  assert.equal(advanceTime(scheduleStop(parked,2),10).delivered,1);
});

test("opening plan groups destinations and recommends from the final stop", () => {
  const game = startGame(777);
  const initial = {...game, onboard: game.onboard.map((p,i) => ({...p, destinationFloor:[3,8,6][i]}))};
  assert.equal(nextDrop(initial), 3);
  const first = scheduleStop(initial, 8);
  assert.equal(nextDrop(first), 6);
  const planned = scheduleStop(scheduleStop(first, 6), 3);
  assert.equal(nextDrop(planned), undefined);
  assert.equal(initial.route.length, 0);
  assert.equal(advanceTime(planned, 6000).delivered, 3);
});
