import { useCallback, useEffect, useRef, useState } from "react";
import { FLOOR_COUNT, moveElevator, type GameState, type MoveDirection } from "./lib/game-engine";

const STEP_MS = 165;

export function useLift(game: GameState, setGame: React.Dispatch<React.SetStateAction<GameState>>, paused: boolean) {
  const [target, setTarget] = useState<number | null>(null);
  const ready = useRef(0);
  const manual = useRef(false);
  const holdTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const floor = game.currentFloor;
  const running = !paused && game.status === "playing";

  const release = useCallback(() => {
    window.clearTimeout(holdTimer.current);
    if (held.current) setTarget(null);
    held.current = false;
  }, []);

  useEffect(() => {
    window.addEventListener("blur", release);
    return () => {
      window.clearTimeout(holdTimer.current);
      window.removeEventListener("blur", release);
    };
  }, [release, running]);

  const resetLift = useCallback(() => {
    release();
    setTarget(null);
    manual.current = false;
    ready.current = 0;
  }, [release]);

  const selectFloor = useCallback((value: number) => {
    manual.current = false;
    const destination = Math.max(1, Math.min(FLOOR_COUNT, value));
    setTarget(destination === floor ? null : destination);
  }, [floor]);

  // A tap takes over from automatic travel. Further taps extend the route.
  const move = useCallback((direction: MoveDirection) => {
    if (!running) return;
    const buffered = manual.current;
    manual.current = true;
    setTarget(previous => {
      const base = buffered && previous !== null ? previous : floor;
      const destination = Math.max(1, Math.min(FLOOR_COUNT, base + direction));
      return destination === floor ? null : destination;
    });
  }, [floor, running]);

  useEffect(() => {
    if (!running || target === null || target === floor) return;
    const direction = target > floor ? 1 : -1;
    const timer = window.setTimeout(() => {
      ready.current = performance.now() + STEP_MS;
      setGame(current => moveElevator(current, direction));
      if (floor + direction === target) setTarget(null);
    }, Math.max(0, ready.current - performance.now()));
    return () => window.clearTimeout(timer);
  }, [floor, running, target, setGame]);

  function directionButton(direction: MoveDirection) {
    return {
      onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        move(direction);
        window.clearTimeout(holdTimer.current);
        holdTimer.current = window.setTimeout(() => {
          held.current = true;
          manual.current = false;
          setTarget(direction > 0 ? FLOOR_COUNT : 1);
        }, 320);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
      onClick: (event: React.MouseEvent) => { if (event.detail === 0) move(direction); },
    };
  }

  return {target, selectFloor, move, directionButton, resetLift, release};
}
