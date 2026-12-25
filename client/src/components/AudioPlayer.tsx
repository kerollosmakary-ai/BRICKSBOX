import { useEffect, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";

interface AudioPlayerProps {
  src: string;
  testId?: string;
  autoPlay?: boolean;
  variant?: "default" | "accent";
  className?: string;
}

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ src, testId, autoPlay = false, variant = "default", className = "" }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => { if (!isDragging) setCurrentTime(audio.currentTime); };
    const onMeta = () => setDuration(audio.duration || 0);
    const onEnd = () => { setIsPlaying(false); setCurrentTime(0); };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("durationchange", onMeta);
    audio.addEventListener("ended", onEnd);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("durationchange", onMeta);
      audio.removeEventListener("ended", onEnd);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, [isDragging]);

  function togglePlay(e: React.MouseEvent) {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }

  function seekFromEvent(clientX: number) {
    const audio = audioRef.current;
    const bar = barRef.current;
    if (!audio || !bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const next = ratio * duration;
    audio.currentTime = next;
    setCurrentTime(next);
  }

  function handleBarPointerDown(e: React.PointerEvent) {
    e.stopPropagation();
    setIsDragging(true);
    seekFromEvent(e.clientX);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function handleBarPointerMove(e: React.PointerEvent) {
    if (!isDragging) return;
    seekFromEvent(e.clientX);
  }

  function handleBarPointerUp(e: React.PointerEvent) {
    setIsDragging(false);
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  const pct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const isAccent = variant === "accent";

  return (
    <div
      data-testid={testId}
      onClick={(e) => e.stopPropagation()}
      className={[
        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
        isAccent
          ? "bg-emerald-500/10 dark:bg-emerald-400/10 border border-emerald-500/20 dark:border-emerald-400/20"
          : "bg-muted/60 border border-border/60",
        className,
      ].join(" ")}
    >
      <audio ref={audioRef} src={src} autoPlay={autoPlay} preload="metadata" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? "Pause" : "Play"}
        data-testid={testId ? `${testId}-toggle` : undefined}
        className={[
          "h-11 w-11 shrink-0 rounded-full inline-flex items-center justify-center transition-all active:scale-95",
          isAccent
            ? "bg-emerald-500 text-white hover:bg-emerald-600 dark:bg-emerald-400 dark:text-emerald-950 dark:hover:bg-emerald-300"
            : "bg-primary text-primary-foreground hover:opacity-90",
        ].join(" ")}
      >
        {isPlaying
          ? <Pause className="w-4 h-4" fill="currentColor" />
          : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
      </button>

      <div
        ref={barRef}
        onPointerDown={handleBarPointerDown}
        onPointerMove={handleBarPointerMove}
        onPointerUp={handleBarPointerUp}
        onPointerCancel={handleBarPointerUp}
        className="flex-1 h-1.5 rounded-full bg-border/80 dark:bg-border relative cursor-pointer group touch-none"
      >
        <div
          className={[
            "absolute inset-y-0 left-0 rounded-full transition-[width] duration-100",
            isAccent ? "bg-emerald-500 dark:bg-emerald-400" : "bg-foreground/80",
          ].join(" ")}
          style={{ width: `${pct}%` }}
        />
        <div
          className={[
            "absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full shadow opacity-0 group-hover:opacity-100 transition-opacity",
            isAccent ? "bg-emerald-500 dark:bg-emerald-400" : "bg-foreground",
          ].join(" ")}
          style={{ left: `${pct}%` }}
        />
      </div>

      <span className={[
        "text-[11px] tabular-nums shrink-0 font-medium",
        isAccent ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
      ].join(" ")}>
        {formatTime(currentTime)} / {formatTime(duration)}
      </span>
    </div>
  );
}
