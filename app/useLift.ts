import { useCallback } from "react";
import { cancelStop, FLOOR_COUNT, scheduleStop, type GameState, type MoveDirection } from "./lib/game-engine";

export function useLift(game: GameState, setGame: React.Dispatch<React.SetStateAction<GameState>>, paused: boolean) {
  const selectFloor = useCallback((value: number, only?: string) => {
    if (paused) return;
    setGame(current => scheduleStop(current, Math.max(1, Math.min(FLOOR_COUNT, value)), only));
  }, [paused, setGame]);

  const move = useCallback((direction: MoveDirection) => {
    if (!paused) setGame(current => scheduleStop(current, (current.route.at(-1)?.floor ?? current.currentFloor) + direction));
  }, [paused, setGame]);

  const cancel = useCallback((index: number) => {
    if (!paused) setGame(current => cancelStop(current, index));
  }, [paused, setGame]);

  return {target: game.route[0]?.floor, selectFloor, move, cancel};
}
