"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  advanceTime,
  calculateEfficiency,
  createGame,
  dailySeed,
  FLOOR_COUNT,
  MISSIONS,
  ONBOARD_CAPACITY,
  rankForRun,
  startGame,
  type GameState,
  type Passenger,
} from "./lib/game-engine";
import { Resident, RoomView } from "./Residents";
import { useLift } from "./useLift";
import "./game.css";

const STORAGE_KEY = "ding60:progress:v1";
const STORAGE_VERSION = 1;
const SWIPE_THRESHOLD = 28;


const FLOOR_LABELS: Record<number, string> = {
  1: "로비",
  2: "카페",
  3: "스튜디오",
  4: "오피스",
  5: "라운지",
  6: "정원",
  7: "회의실",
  8: "갤러리",
  9: "루프탑",
};

const ROOMS = [
  null,
  <g key="bell"><path d="M6 29a14 14 0 0 1 28 0ZM3 33h34M20 15V9m-4 0h8" fill="#ffbd32"/></g>,
  <g key="cup"><path d="M28 16h5a5 5 0 0 1 0 10h-5M4 34h31M13 10l2-5m6 5 2-5"/><path d="M5 15h24q0 17-12 17T5 15Z" fill="#ff9073"/></g>,
  <g key="camera"><path d="M3 13h8l4-6h10l4 6h8v20H3Z" fill="#a79bde"/><circle cx="20" cy="22" r="7" fill="white"/></g>,
  <g key="office"><rect x="3" y="6" width="34" height="22" rx="3" fill="#81ccea"/><path d="M20 28v6m-9 0h18M10 16l4-4m0 9 9-9"/></g>,
  <g key="sofa"><rect x="7" y="9" width="26" height="18" rx="6" fill="#ff9980"/><path d="M3 30V19h7v5h20v-5h7v11ZM8 30v4m24-4v4" fill="#ff9980"/></g>,
  <g key="pot"><path d="M20 23Q1 23 4 8Q18 8 20 23Q19 4 35 4Q36 21 20 23Z" fill="#51c9a4"/><path d="M10 23h20l-3 13H13Z" fill="#fc8555"/></g>,
  <g key="talk"><path d="M3 7h34v20H20l-9 7v-7H3Z" fill="#87dcb5"/><path d="M10 17h2m7 0h2m7 0h2"/></g>,
  <g key="art"><path d="M3 6h34v28H3Z" fill="#9eddfa"/><circle cx="26" cy="14" r="4" fill="#ffda45"/><path d="m3 29 11-12 9 10 6-4 8 8v3H3Z" fill="#80c38b"/></g>,
  <g key="sun"><circle cx="20" cy="20" r="10" fill="#ffce38"/><path d="M20 2v4m0 28v4M2 20h4m28 0h4M7 7l3 3m20 20 3 3M7 33l3-3m20-20 3-3"/></g>,
];

const TUTORIAL_STEPS = [
  {
    title: "가고 싶은 층을 누르세요",
    body: "층이나 아래 목적층을 탭하세요. 위아래 버튼을 꾹 누르거나 건물을 쓸어도 이동해요.",
  },
  {
    title: "승하차는 자동",
    body: "가운데 버튼을 누르면 가장 급한 손님에게 가요. 네 자리가 차면 먼저 손님을 내려주세요.",
  },
  {
    title: "5콤보마다 피버!",
    body: "6초간 하차 점수가 1.5배! 대기 막대가 사라지면 손님이 떠나고 콤보와 피버가 끝나요.",
  },
] as const;

interface PersistedProgress {
  version: number;
  bestScore: number;
  bestCombo: number;
  runs: number;
  tutorialSeen: boolean;
  audioEnabled: boolean;
  lastPlayedDate: string;
  streak: number;
}

const DEFAULT_PROGRESS: PersistedProgress = {
  version: STORAGE_VERSION,
  bestScore: 0,
  bestCombo: 0,
  runs: 0,
  tutorialSeen: false,
  audioEnabled: true,
  lastPlayedDate: "",
  streak: 0,
};

function utcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function previousUtcDateKey(date = new Date()): string {
  const previous = new Date(date);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return utcDateKey(previous);
}

function safeProgress(value: unknown): PersistedProgress {
  if (!value || typeof value !== "object") {
    return DEFAULT_PROGRESS;
  }

  const candidate = value as Partial<PersistedProgress>;
  if (
    candidate.version !== STORAGE_VERSION ||
    typeof candidate.bestScore !== "number" ||
    typeof candidate.bestCombo !== "number" ||
    typeof candidate.runs !== "number" ||
    typeof candidate.tutorialSeen !== "boolean" ||
    typeof candidate.audioEnabled !== "boolean" ||
    typeof candidate.lastPlayedDate !== "string" ||
    typeof candidate.streak !== "number"
  ) {
    return DEFAULT_PROGRESS;
  }

  return {
    version: STORAGE_VERSION,
    bestScore: Math.max(0, Math.floor(candidate.bestScore)),
    bestCombo: Math.max(0, Math.floor(candidate.bestCombo)),
    runs: Math.max(0, Math.floor(candidate.runs)),
    tutorialSeen: candidate.tutorialSeen,
    audioEnabled: candidate.audioEnabled,
    lastPlayedDate: candidate.lastPlayedDate,
    streak: Math.max(0, Math.floor(candidate.streak)),
  };
}

function loadProgress(): PersistedProgress {
  if (typeof window === "undefined") {
    return DEFAULT_PROGRESS;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? safeProgress(JSON.parse(raw)) : DEFAULT_PROGRESS;
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function saveProgress(progress: PersistedProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // The game stays playable when storage is unavailable.
  }
}

function formatTime(milliseconds: number): string {
  return `${Math.max(0, milliseconds / 1_000).toFixed(1)}초`;
}

function formatEfficiency(value: number): string {
  return `${value.toFixed(2)}명/이동`;
}

function seedLabel(seed: number): string {
  return `#${seed.toString(36).toUpperCase()}`;
}

function passengerTone(passenger: Passenger): string {
  if (passenger.vip) {
    return "is-vip";
  }
  const ratio = passenger.patienceMs / passenger.maxPatienceMs;
  if (ratio <= 0.3) {
    return "is-critical";
  }
  if (ratio <= 0.6) {
    return "is-warm";
  }
  return "is-calm";
}

function passengerLabel(passenger: Passenger): string {
  return `${passenger.vip ? "★" : ""}${passenger.destinationFloor}F`;
}

function shareText(game: GameState, seed: number): string {
  const rank = rankForRun(game);
  return [
    `딩! 60초 — ${rank.grade} ${rank.rank}`,
    `점수 ${game.score} · 운송 ${game.delivered}명 · 최고 콤보 ${game.bestCombo}`,
    `오늘의 도전 ${seedLabel(seed)}`,
    "빌딩의 아침을 구하라.",
  ].join("\n");
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function makeResultCard(game: GameState, seed: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1_200;
    canvas.height = 630;
    const context = canvas.getContext("2d");
    if (!context) {
      reject(new Error("Canvas is unavailable"));
      return;
    }

    const rank = rankForRun(game);
    const gradient = context.createLinearGradient(0, 0, 1_200, 630);
    gradient.addColorStop(0, "#fff4cd");
    gradient.addColorStop(1, "#ffc867");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1_200, 630);

    context.fillStyle = "rgba(48,36,55,0.12)";
    for (let floor = 0; floor < 9; floor += 1) {
      context.fillRect(720, 60 + floor * 58, 390, 42);
    }

    context.strokeStyle = "#c4342e";
    context.lineWidth = 12;
    context.lineCap = "round";
    context.beginPath();
    const moves = game.history.filter((entry) => entry.type === "move").slice(-24);
    if (moves.length === 0) {
      context.moveTo(900, 520);
      context.lineTo(900, 100);
    } else {
      moves.forEach((entry, index) => {
        const x = 760 + (index / Math.max(1, moves.length - 1)) * 310;
        const y = 550 - ((entry.floor - 1) / 8) * 450;
        if (index === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      });
    }
    context.stroke();

    context.fillStyle = "#302437";
    context.font = "800 34px system-ui, sans-serif";
    context.fillText("오늘의 운행 성적표", 70, 82);
    context.fillStyle = "#302437";
    context.font = "900 86px system-ui, sans-serif";
    context.fillText("딩! 60초", 64, 180);
    context.fillStyle = "#c4342e";
    context.font = "900 62px system-ui, sans-serif";
    context.fillText(`${rank.grade} · ${game.score}점`, 70, 280);
    context.fillStyle = "#302437";
    context.font = "700 34px system-ui, sans-serif";
    context.fillText(rank.rank, 72, 338);
    context.fillStyle = "#302437";
    context.font = "600 28px system-ui, sans-serif";
    context.fillText(`운송 ${game.delivered}명`, 72, 420);
    context.fillText(`최고 콤보 ${game.bestCombo}`, 72, 468);
    context.fillText(`오늘의 도전 ${seedLabel(seed)}`, 72, 516);
    context.fillStyle = "#c4342e";
    context.font = "800 26px system-ui, sans-serif";
    context.fillText("빌딩의 아침을 구하라", 72, 572);

    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Result card could not be created"));
      }
    }, "image/png");
  });
}

let sharedAudio: AudioContext | undefined;

function playTone(kind: "start" | "move" | "deliver" | "miss" | "end") {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) {
    return;
  }
  if (!sharedAudio || sharedAudio.state === "closed") sharedAudio = new AudioContextClass();
  const context = sharedAudio;
  if (context.state === "suspended") void context.resume().catch(() => {});
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const frequency = {
    start: 440,
    move: 280,
    deliver: 720,
    miss: 150,
    end: 520,
  }[kind];
  oscillator.frequency.setValueAtTime(frequency, context.currentTime);
  oscillator.type = kind === "miss" ? "sawtooth" : "sine";
  gain.gain.setValueAtTime(0.001, context.currentTime);
  gain.gain.linearRampToValueAtTime(0.08, context.currentTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.16);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.18);
  if (kind === "deliver") {
    const bell = context.createOscillator();
    const tail = context.createGain();
    const now = context.currentTime;
    bell.frequency.value = 1444;
    tail.gain.setValueAtTime(0.035, now);
    tail.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    bell.connect(tail).connect(context.destination);
    bell.start(now);
    bell.stop(now + 0.43);
  }

}

export function Game() {
  const todaySeed = useMemo(() => dailySeed(), []);
  const floors = useMemo(
    () => Array.from({ length: FLOOR_COUNT }, (_, index) => FLOOR_COUNT - index),
    [],
  );
  const [game, setGame] = useState<GameState>(() => createGame(todaySeed));
  const [progress, setProgress] = useState<PersistedProgress>(DEFAULT_PROGRESS);
  const [paused, setPaused] = useState(false);
  const [tutorialStep, setTutorialStep] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState(
    "오늘의 60초 도전을 시작해 보세요.",
  );
  const [toast, setToast] = useState("");
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const {target, selectFloor, move, directionButton, resetLift, release} = useLift(game, setGame, paused);
  const urgent = game.onboard.length < ONBOARD_CAPACITY
    ? game.waiting.reduce<Passenger | undefined>((best, p) =>
        !best || p.patienceMs < best.patienceMs ? p : best, undefined)
    : undefined;
  const fever = Math.max(0, game.feverUntilMs - game.elapsedMs);
  const mission = MISSIONS.find(({stat, goal}) => game[stat] < goal);
  const swiped = useRef(false);
  const pointerStartY = useRef<number | null>(null);

  const gameRootRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const toastTimer = useRef<number | null>(null);
  const lastTick = useRef<number | null>(null);
  const runSaved = useRef(false);
  const previousStats = useRef({ delivered: 0, missed: 0, floor: 1 });

  useEffect(() => {
    const syncFullscreenState = () => {
      setIsFullscreen(document.fullscreenElement === gameRootRef.current);
    };

    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () => document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);

  const rank = useMemo(() => rankForRun(game), [game]);
  const efficiency = useMemo(
    () => calculateEfficiency(game.delivered, game.moves),
    [game.delivered, game.moves],
  );
  const waitingByFloor = useMemo(() => {
    const grouped = new Map<number, Passenger[]>();
    for (const passenger of game.waiting) {
      const group = grouped.get(passenger.originFloor) ?? [];
      group.push(passenger);
      grouped.set(passenger.originFloor, group);
    }
    return grouped;
  }, [game.waiting]);
  const recentHistory = useMemo(() => game.history.slice(-7).reverse(), [game.history]);
  const feedback = recentHistory.filter(e => game.elapsedMs - e.atMs < 1050 &&
    (e.type === "deliver" || e.type === "miss"));
  const reward = feedback.find(e => e.message.startsWith("미션")) ?? feedback[0];
  const fare = feedback.filter(e => e.atMs === reward?.atMs && e.floor === reward.floor)
    .reduce((sum, e) => sum + (e.points ?? 0), 0);
  const modalOpen =
    tutorialStep !== null ||
    game.status === "ended" ||
    (paused && game.status === "playing");

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setProgress(loadProgress());
        setFullscreenAvailable(!!document.fullscreenEnabled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (game.status !== "playing" || paused) {
      lastTick.current = null;
      return;
    }

    lastTick.current = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const previous = lastTick.current ?? now;
      const delta = Math.floor(now - previous);
      lastTick.current = previous + delta;
      setGame(current => advanceTime(current, delta));
    }, 100);

    return () => window.clearInterval(interval);
  }, [game.status, paused]);

  useEffect(() => {
    const previous = previousStats.current;
    if (game.delivered > previous.delivered) {
      setAnnouncement(
        `${game.delivered - previous.delivered}명 하차 완료. 콤보 ${game.combo}, 점수 ${game.score}.`,
      );
      if (progress.audioEnabled) {
        playTone("deliver");
      }
    } else if (game.missed > previous.missed) {
      setAnnouncement("기다리던 손님이 떠났습니다. 콤보가 초기화됩니다.");
      if (progress.audioEnabled) {
        playTone("miss");
      }
    } else if (game.currentFloor !== previous.floor && game.status === "playing") {
      setAnnouncement(`${game.currentFloor}층 도착. 탑승 ${game.onboard.length}명.`);
      if (progress.audioEnabled) {
        playTone("move");
      }
    }
    previousStats.current = {
      delivered: game.delivered,
      missed: game.missed,
      floor: game.currentFloor,
    };
  }, [game, progress.audioEnabled]);

  useEffect(() => {
    if (game.status !== "ended" || runSaved.current) {
      return;
    }
    runSaved.current = true;
    const today = utcDateKey();
    const yesterday = previousUtcDateKey();
    setProgress((current) => {
      const next: PersistedProgress = {
        ...current,
        bestScore: Math.max(current.bestScore, game.score),
        bestCombo: Math.max(current.bestCombo, game.bestCombo),
        runs: current.runs + 1,
        lastPlayedDate: today,
        streak:
          current.lastPlayedDate === today
            ? current.streak
            : current.lastPlayedDate === yesterday
              ? current.streak + 1
              : 1,
      };
      saveProgress(next);
      return next;
    });
    setPaused(false);
    setAnnouncement(`${rank.grade}등급 ${rank.rank}. ${rank.headline}`);
    if (progress.audioEnabled) {
      playTone("end");
    }
  }, [game, progress.audioEnabled, rank]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && game.status === "playing") {
        release();
        setPaused(true);
        setAnnouncement("화면이 가려져 게임을 자동으로 멈췄습니다.");
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [game.status, release]);

  const togglePause = useCallback(() => {
    if (game.status !== "playing" || tutorialStep !== null) {
      return;
    }
    release();
    setPaused((current) => !current);
  }, [game.status, tutorialStep, release]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^[1-9]$/.test(event.key) && !paused && game.status === "playing") {
        selectFloor(Number(event.key));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        move(1);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        move(-1);
      } else if (!event.repeat && event.key.toLowerCase() === "p") {
        event.preventDefault();
        togglePause();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [move, togglePause, paused, game.status, selectFloor]);

  useEffect(() => {
    if (!modalOpen) {
      return;
    }

    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      const firstButton = dialog?.querySelector<HTMLElement>("button:not([disabled])");
      (firstButton ?? dialog)?.focus({preventScroll:true});
    });

    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !dialogRef.current) {
        return;
      }
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", trapFocus);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", trapFocus);
      previousFocus.current?.focus({preventScroll:true});
    };
  }, [modalOpen, game.status, paused, tutorialStep]);

  const requestMobileFullscreen = useCallback(() => {
    const target = gameRootRef.current;

    if (!target || document.fullscreenElement || !target.requestFullscreen) {
      return;
    }

    void target.requestFullscreen({ navigationUI: "hide" }).catch(() => {
      // iOS browsers without element fullscreen still use the 100dvh game layout.
    });
  }, []);

  const exitGameFullscreen = useCallback(() => {
    if (!document.fullscreenElement || !document.exitFullscreen) {
      return;
    }

    void document.exitFullscreen().catch(() => {
      // The browser can deny exit while transitioning; system controls remain available.
    });
  }, []);

  const beginRun = useCallback(() => {
    const needsTutorial = !progress.tutorialSeen;
    resetLift();
    runSaved.current = false;
    previousStats.current = { delivered: 0, missed: 0, floor: 1 };
    setGame(startGame(todaySeed));
    setPaused(needsTutorial);
    setTutorialStep(needsTutorial ? 0 : null);
    setAnnouncement("로비 승객 탑승 완료. 60초 운행을 시작합니다.");
    if (progress.audioEnabled) {
      playTone("start");
    }
  }, [progress.audioEnabled, progress.tutorialSeen, todaySeed, resetLift]);

  const finishTutorial = useCallback(() => {
    setProgress((current) => {
      const next = { ...current, tutorialSeen: true };
      saveProgress(next);
      return next;
    });
    setTutorialStep(null);
    setPaused(false);
    setAnnouncement("운행 시작. 승객의 목적층을 확인하세요.");
  }, []);

  const advanceTutorial = useCallback(() => {
    if (tutorialStep === null || tutorialStep === TUTORIAL_STEPS.length - 1) finishTutorial();
    else setTutorialStep(tutorialStep + 1);
  }, [finishTutorial, tutorialStep]);

  const toggleAudio = useCallback(() => {
    setProgress((current) => {
      const next = { ...current, audioEnabled: !current.audioEnabled };
      saveProgress(next);
      return next;
    });
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
    }
    setToast(message);
    toastTimer.current = window.setTimeout(() => {
      setToast("");
      toastTimer.current = null;
    }, 2_200);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    },
    [],
  );

  const handleShare = useCallback(async () => {
    const text = shareText(game, todaySeed);
    try {
      const blob = await makeResultCard(game, todaySeed);
      const file = new File([blob], "ding-60-result.png", { type: "image/png" });
      if (
        navigator.share &&
        navigator.canShare?.({ files: [file] })
      ) {
        await navigator.share({
          title: "딩! 60초",
          text,
          url: window.location.href,
          files: [file],
        });
        showToast("결과 카드를 공유했습니다.");
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: "딩! 60초", text, url: window.location.href });
        showToast("기록을 공유했습니다.");
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
    }
    await copyText(`${text}\n${window.location.href}`);
    showToast("공유 문구를 복사했습니다.");
  }, [game, showToast, todaySeed]);

  const downloadResult = useCallback(async () => {
    const blob = await makeResultCard(game, todaySeed);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ding-60-result.png";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    showToast("결과 카드를 저장했습니다.");
  }, [game, showToast, todaySeed]);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    swiped.current = false;
    pointerStartY.current = event.clientY;
  }, []);

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const start = pointerStartY.current;
      pointerStartY.current = null;
      if (start === null) {
        return;
      }
      const delta = event.clientY - start;
      if (Math.abs(delta) >= SWIPE_THRESHOLD) {
        swiped.current = true;
        const rowHeight = event.currentTarget.clientHeight / FLOOR_COUNT;
        const steps = Math.max(1, Math.round(Math.abs(delta) / rowHeight));
        selectFloor(game.currentFloor - Math.sign(delta) * steps);
      }
    },
    [game.currentFloor, selectFloor],
  );

  return (
    <main className={`ding-shell is-${game.status}`} ref={gameRootRef}>
      <div className="town" aria-hidden="true" />

      <div
        aria-hidden={modalOpen ? true : undefined}
        className="ding-grid"
        inert={modalOpen ? true : undefined}
      >
        <section className="ding-cabinet">
          <header className="ding-topbar">
            <div className="ding-brand">딩! 60초</div>
            <div className="ding-utility">
              {isFullscreen ? (
                <button
                  aria-label="전체화면 종료"
                  className="ding-icon-button"
                  onClick={exitGameFullscreen}
                  type="button"
                >
                  <span aria-hidden="true">↙</span>
                </button>
              ) : null}
              <button
                aria-label={progress.audioEnabled ? "소리 끄기" : "소리 켜기"}
                aria-pressed={progress.audioEnabled}
                className="ding-icon-button"
                onClick={toggleAudio}
                type="button"
              >
                <span aria-hidden="true">{progress.audioEnabled ? "♪" : "×"}</span>
              </button>
              {game.status !== "idle" && <button
                aria-label={paused && tutorialStep === null ? "운행 재개" : "일시정지"}
                className="ding-icon-button"
                disabled={game.status !== "playing"}
                onClick={togglePause}
                type="button"
              >
                <span aria-hidden="true">{paused && tutorialStep === null ? "▶" : "Ⅱ"}</span>
              </button>}
            </div>
          </header>

          {game.status === "idle" ? (
            <section className="lobby">
              <div className="lettering">
                <p>빌딩의 아침을 구하라</p>
                <h1>딩! <em>60초</em></h1>
              </div>
              <div className="porter" role="img" aria-label="빨간 엘리베이터에서 손을 흔드는 고양이 안내원" />
              <div className="welcome">
                <p>9층까지 오르내리며 60초 동안<br />손님을 목적층에 데려다주세요!</p>
                <button className="ding-play-button" onClick={beginRun}>
                  <span aria-hidden="true">▶</span> 오늘의 60초 시작
                </button>
                <p className="records">최고 {progress.bestScore.toLocaleString()}점　·　최고 콤보 {progress.bestCombo}　·　연속 {progress.streak}일</p>
              </div>
            </section>
          ) : (
          <div className="ding-screen" data-fever={fever > 0}>
            <div className="ding-hud" aria-label="운행 현황">
              <div
                className="ding-timer"
                aria-label={`남은 시간 ${formatTime(game.timeRemainingMs)}`}
                data-urgent={game.timeRemainingMs <= 10_000}
              >
                <span>남은 시간</span>
                <strong>{Math.max(0, game.timeRemainingMs / 1_000).toFixed(1)}</strong>
                <small>초</small>
                <progress
                  aria-label="남은 시간"
                  className="ding-time-bar"
                  max={60_000}
                  value={game.timeRemainingMs}
                />
              </div>
              <div className="ding-score-box">
                <span>점수</span>
                <strong key={game.score}>{game.score.toLocaleString()}</strong>
              </div>
              <div className="ding-combo-box" data-active={game.combo > 1}>
                <span>콤보</span>
                <strong key={game.combo}>×{game.combo}</strong>
              </div>
            </div>

            <div className="ding-mission-strip">
              <strong>{fever > 0 ? "피버 ×1.5 · " + Math.ceil(fever/1000) + "초" : mission ? mission.label + " " + game[mission.stat] + "/" + mission.goal + "  +" + mission.reward : "미션 완료!"}</strong>
              <span>운송 {game.delivered}</span>
              <span>대기 {game.waiting.length}</span>
              <span>놓침 {game.missed}</span>
            </div>

            <div
              aria-label={`현재 ${game.currentFloor}층. 대기 ${game.waiting.length}명, 탑승 ${game.onboard.length}명.`}
              className="ding-building"
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={() => { pointerStartY.current = null; }}
              role="region"
            >
              <div className="lift" data-floor={game.currentFloor} aria-hidden="true" style={{transform: "translateY(" + (9 - game.currentFloor) * 100 + "%)"}}>
                <div><Resident id="porter" /><b>{game.currentFloor}F</b></div>
              </div>
              {floors.map((floor) => {
                const waiting = waitingByFloor.get(floor) ?? [];
                const active = floor === game.currentFloor;
                const drops = game.onboard.filter(p => p.destinationFloor === floor).length;
                return (
                  <div className="ding-floor" data-active={active} key={floor}
                    data-drop={drops > 0} data-room={floor} data-busy={waiting.length > 0}
                    data-target={target === floor}>
                    <button className="floor-hit" disabled={game.status !== "playing"}
                      aria-label={floor + "층 이동, 대기 " + waiting.length + "명"}
                      onClick={event => { if (!event.detail || !swiped.current) selectFloor(floor); }} />
                    {reward?.floor === floor && <b className="fare" key={game.delivered + game.missed}>
                      {reward.type === "miss" ? "콤보 종료" : (reward.message.startsWith("미션") ? "미션 성공! " : "") + "+" + fare + "점"}
                    </b>}
                    <div className="ding-floor-label">
                      <span className="ding-floor-number">{floor}</span>

                      <span className="ding-floor-name">{FLOOR_LABELS[floor]}</span>
                    </div>

                    <div className="ding-waiting-zone">
                      <svg className="room" aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">{ROOMS[floor]}</svg>
                      {!waiting.length && <RoomView floor={floor} />}
                      {waiting.slice(0, 3).map((passenger) => (
                        <span
                          aria-label={`${floor}층 대기 승객, 목적지 ${passenger.destinationFloor}층${passenger.vip ? ", VIP" : ""}`}
                          className={`ding-passenger ${passengerTone(passenger)}`}
                          key={passenger.id}
                        >
                          <Resident id={passenger.id} vip={passenger.vip} />
                          <strong>{passengerLabel(passenger)}</strong>
                          <i className="patience" style={{width: (100 * passenger.patienceMs / passenger.maxPatienceMs) + "%"}} />
                        </span>
                      ))}
                      {waiting.length > 3 ? (
                        <span className="ding-passenger-more">+{waiting.length - 3}</span>
                      ) : null}
                    </div>

                    <div className="ding-shaft">
                      {target === floor ? "도착지" : drops > 0 ? "하차 " + drops : ""}
                    </div>
                  </div>
                );
              })}

            </div>

            <div className="ding-seat-dock" aria-label="엘리베이터 탑승 현황">
              <span className="ding-seat-label">
                목적층
              </span>
              {Array.from({ length: ONBOARD_CAPACITY }, (_, index) => {
                const passenger = game.onboard[index];
                return (
                  <button disabled={!passenger} onClick={() => passenger && selectFloor(passenger.destinationFloor)}
                    aria-label={passenger ? `목적지 ${passenger.destinationFloor}층 승객` : "빈 좌석"}
                    data-selected={target === passenger?.destinationFloor}
                    className={`ding-seat ${passenger ? "is-filled" : ""} ${passenger?.vip ? "is-vip" : ""}`}
                    key={index}
                  >
                    {passenger ? (
                      <>
                        <Resident id={passenger.id} vip={passenger.vip} />
                        <strong>{passengerLabel(passenger)}</strong>
                      </>
                    ) : (
                      <span aria-hidden="true">+</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="ding-controls" aria-label="엘리베이터 조작">
              <button
                aria-label="엘리베이터를 한 층 위로 이동"
                className="ding-move-button is-up"
                disabled={
                  game.status !== "playing" ||
                  paused ||
                  game.currentFloor === FLOOR_COUNT
                }
                {...directionButton(1)}
                type="button"
              >
                <span aria-hidden="true" className="ding-arrow">▲</span>
                <span>위로</span>
              </button>

              <button className="pickup" disabled={!urgent} onClick={() => urgent && selectFloor(urgent.originFloor)}
                data-urgent={!!urgent && urgent.patienceMs < 4000}>
                {urgent ? <><span>손님 태우기</span><b>{urgent.originFloor}층</b></> :
                  <><span>{game.onboard.length === 4 ? "만석" : "현재 층"}</span><b>{game.currentFloor}F</b></>}
              </button>


              <button
                aria-label="엘리베이터를 한 층 아래로 이동"
                className="ding-move-button is-down"
                disabled={game.status !== "playing" || paused || game.currentFloor === 1}
                {...directionButton(-1)}
                type="button"
              >
                <span aria-hidden="true" className="ding-arrow">▼</span>
                <span>아래로</span>
              </button>
            </div>

            <p className="ding-control-hint">
              층 선택 1–9 · 일시정지 P · 스와이프 · 방향키 · 버튼 모두 지원
            </p>

            <div className="goals">
              <h2>오늘의 미션</h2>
              {MISSIONS.map(m => <div key={m.goal} data-done={game[m.stat] >= m.goal}>
                {m.label} {Math.min(game[m.stat], m.goal)}/{m.goal}
                <b>{game[m.stat] >= m.goal ? "✓ " : ""}+{m.reward}</b>
              </div>)}
            </div>
          </div>
          )}
        </section>
      </div>

      {paused && game.status === "playing" && tutorialStep === null ? (
        <div className="ding-overlay">
          <section
            aria-modal="true"
            className="ding-dialog"
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
          >
            <span aria-hidden="true" className="ding-dialog-symbol">Ⅱ</span>
            <p className="ding-dialog-kicker">잠시 쉬는 중</p>
            <h2>운행 일시정지</h2>
            <p>5콤보마다 6초간 하차 점수 1.5배!<br />화면을 벗어나면 자동으로 멈춰요.</p>
            <button
              className="ding-dialog-button is-primary"
              onClick={togglePause}
              type="button"
            >
              ▶ 운행 재개
            </button>
            <button className="ding-dialog-button" onClick={() => setTutorialStep(0)}>운행 방법 다시 보기</button>
            <button className="ding-dialog-button" onClick={beginRun}>기록을 버리고 다시 시작</button>
            {fullscreenAvailable && !isFullscreen && (
              <button className="ding-dialog-button" onClick={requestMobileFullscreen}>전체화면 켜기</button>
            )}
            {isFullscreen ? (
              <button className="ding-dialog-button" onClick={exitGameFullscreen} type="button">
                전체화면 종료
              </button>
            ) : null}
          </section>
        </div>
      ) : null}

      {tutorialStep !== null ? (
        <div className="ding-overlay">
          <section
            aria-modal="true"
            className="ding-dialog ding-tutorial-dialog"
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
          >
            <div className="ding-step-meter" aria-hidden="true">
              {TUTORIAL_STEPS.map((_, index) => (
                <span data-active={index <= tutorialStep} key={index} />
              ))}
            </div>
            <p className="ding-dialog-kicker">운행 방법 · {tutorialStep + 1}/3</p>
            <span aria-hidden="true" className="ding-tutorial-icon">
              <Resident id={["porter", "P1", "P3"][tutorialStep]} vip={tutorialStep === 2} />
            </span>
            <h2>{TUTORIAL_STEPS[tutorialStep].title}</h2>
            <p>{TUTORIAL_STEPS[tutorialStep].body}</p>
            <div className="ding-dialog-actions">
              <button
                className="ding-dialog-button is-primary"
                onClick={advanceTutorial}
                type="button"
              >
                {tutorialStep === TUTORIAL_STEPS.length - 1 ? "운행 시작 ▶" : "다음 ▶"}
              </button>
              <button
                className="ding-dialog-button"
                onClick={finishTutorial}
                type="button"
              >
                {game.elapsedMs > 0 ? "운행 재개" : "바로 시작"}
              </button>
              {isFullscreen ? (
                <button className="ding-dialog-button" onClick={exitGameFullscreen} type="button">
                  전체화면 종료
                </button>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {game.status === "ended" ? (
        <div className="ding-overlay">
          <section
            aria-modal="true"
            className="ding-dialog ding-dialog-result"
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
          >
            <div aria-hidden="true" className="ding-result-burst">{MISSIONS.map(m => <span key={m.goal} data-earned={game[m.stat] >= m.goal}>★</span>)}</div>
            <p className="ding-dialog-kicker">오늘의 운행 성적표</p>
            <div className="ding-grade">{rank.grade}</div>
            <h2>{rank.rank}</h2>
            <p>미션 {MISSIONS.filter(m => game[m.stat] >= m.goal).length}/3 · 놓친 승객 {game.missed}명 · 최고 {progress.bestScore.toLocaleString()}점</p>
            <div className="ding-result-grid">
              <div>
                <span>점수</span>
                <strong>{game.score.toLocaleString()}</strong>
              </div>
              <div>
                <span>운송</span>
                <strong>{game.delivered}</strong>
              </div>
              <div>
                <span>최고 콤보</span>
                <strong>x{game.bestCombo}</strong>
              </div>
              <div>
                <span>이동 효율</span>
                <strong>{formatEfficiency(efficiency)}</strong>
              </div>
            </div>
            <p className="tip">{game.missed ? "가운데 버튼을 누르면 가장 급한 손님에게 가요." : efficiency < 0.24 ? "S등급은 이동 효율 0.24 이상이 필요해요." : rank.headline}</p>
            <div className="ding-dialog-actions">
              <button
                className="ding-dialog-button is-primary"
                onClick={beginRun}
                type="button"
              >
                ↻ 한 번 더 운행하기
              </button>
              <button className="ding-dialog-button" onClick={() => setGame(createGame(todaySeed))}>로비로</button>
              <button className="ding-dialog-button" onClick={handleShare} type="button">
                결과 공유
              </button>
              <button className="ding-dialog-button" onClick={downloadResult} type="button">
                PNG 저장
              </button>
              {isFullscreen ? (
                <button className="ding-dialog-button" onClick={exitGameFullscreen} type="button">
                  전체화면 종료
                </button>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {toast ? (
        <div className="ding-toast" role="status">
          {toast}
        </div>
      ) : null}
    </main>
  );
}
