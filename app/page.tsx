import { dailySeed } from "./lib/game-engine";
import { Game } from "./Game";

export default function Page() {
  return <Game todaySeed={dailySeed()} />;
}
