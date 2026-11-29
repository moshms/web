import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Heart,
  ListMusic,
  Maximize2,
  MicVocal,
  Pause,
  Pencil,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";

import { api, type Features, type SubsonicCredentials } from "@/api";
import { useAuth } from "@/auth";
import { AlbumEditDialog } from "@/components/AlbumEditDialog";
import { TrackEditDialog } from "@/components/TrackEditDialog";
import { Artwork } from "@/components/Artwork";
import { FullscreenPlayer, type FullscreenPanel } from "@/components/FullscreenPlayer";
import { Equalizer, QueueRow, formatTime } from "@/components/player-parts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { canLibrary, P } from "@/permissions";
import { usePlayer } from "@/player";
import { useToast } from "@/toast";
import { cn } from "@/lib/utils";

export function Player() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastVolume = useRef(0.8);
  const queue = usePlayer((state) => state.queue);
  const index = usePlayer((state) => state.index);
  const playing = usePlayer((state) => state.playing);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const volume = usePlayer((state) => state.volume);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const setPlaying = usePlayer((state) => state.setPlaying);
  const setCurrentTime = usePlayer((state) => state.setCurrentTime);
  const setDuration = usePlayer((state) => state.setDuration);
  const setVolume = usePlayer((state) => state.setVolume);
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const previous = usePlayer((state) => state.previous);
  const playAt = usePlayer((state) => state.playAt);
  const removeAt = usePlayer((state) => state.removeAt);
  const clearQueue = usePlayer((state) => state.clearQueue);
  const toggleShuffle = usePlayer((state) => state.toggleShuffle);
  const cycleRepeat = usePlayer((state) => state.cycleRepeat);
  const track = queue[index] ?? null;

  const { user } = useAuth();
  const { toast } = useToast();
  const [features, setFeatures] = useState<Features | null>(null);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  // `panel: undefined` opens the fullscreen player on the last used panel.
  const [expanded, setExpanded] = useState<{ panel?: FullscreenPanel | null } | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [trackEditOpen, setTrackEditOpen] = useState(false);
  const [quality, setQuality] = useState(() => localStorage.getItem("mc-quality") ?? "original");
  const [subsonic, setSubsonic] = useState<SubsonicCredentials | null>(null);
  const previousTrackId = useRef<string | null>(null);
  const scrobbledRef = useRef(false);

  const canEditTrack = Boolean(
    features?.tag_editor &&
      track &&
      (canLibrary(user, track.library_id, P.LIBRARY_EDIT_TAGS) ||
        (canLibrary(user, track.library_id, P.LIBRARY_UPLOAD) &&
          track.uploaded_by === user?.id)),
  );
  const canEditAlbum = canEditTrack && Boolean(track?.album_id);
  const isStarred = track ? starred.has(track.id) : false;
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const rangeStyle = { "--range-progress": `${progress}%` } as CSSProperties;
  const volumeStyle = {
    "--range-progress": `${Math.round(volume * 100)}%`,
  } as CSSProperties;

  useEffect(() => {
    api.features().then(setFeatures).catch(() => setFeatures(null));
    api
      .favorites()
      .then((favorites) => setStarred(new Set(favorites.tracks.map((item) => item.id))))
      .catch(() => undefined);
    api
      .subsonicCredentials()
      .then(setSubsonic)
      .catch(() => setSubsonic(null));
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (!track) {
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    const trackChanged = previousTrackId.current !== track.id;
    previousTrackId.current = track.id;
    const position = trackChanged ? 0 : audio.currentTime;
    const wasPlaying = usePlayer.getState().playing;
    if (quality !== "original" && subsonic) {
      const params = new URLSearchParams({
        id: track.id,
        u: subsonic.username,
        p: subsonic.password,
        format: "mp3",
        maxBitRate: quality,
        v: "1.16.1",
        c: "music-cloud-web",
      });
      audio.src = `/rest/stream?${params.toString()}`;
    } else {
      audio.src = api.streamUrl(track.id);
    }
    audio.load();
    const onLoaded = () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      if (position > 0 && Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = Math.min(position, Math.max(0, audio.duration - 0.5));
      }
      if (wasPlaying) {
        void audio.play().catch(() => setPlaying(false));
      }
    };
    audio.addEventListener("loadedmetadata", onLoaded);
  }, [track?.id, quality, subsonic, setPlaying]);

  useEffect(() => {
    scrobbledRef.current = false;
  }, [track?.id]);

  useEffect(() => {
    if (!track || scrobbledRef.current || duration <= 0) {
      return;
    }
    const threshold = Math.min(duration * 0.5, 240);
    if (currentTime >= threshold) {
      scrobbledRef.current = true;
      void api.scrobble(track.id).catch(() => undefined);
    }
  }, [track, currentTime, duration]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (playing) {
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, [playing, setPlaying]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const onTime = () => setCurrentTime(audio.currentTime);
    const onDuration = () =>
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onEnded = () => next();
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onDuration);
    audio.addEventListener("durationchange", onDuration);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onDuration);
      audio.removeEventListener("durationchange", onDuration);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, [next, setCurrentTime, setDuration, setPlaying]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !track) {
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist ?? "",
      album: track.album ?? "",
      artwork: track.album_id
        ? [{ src: api.artworkUrl(track.album_id, 600), sizes: "512x512", type: "image/webp" }]
        : [],
    });
    navigator.mediaSession.setActionHandler("play", () => setPlaying(true));
    navigator.mediaSession.setActionHandler("pause", () => setPlaying(false));
    navigator.mediaSession.setActionHandler("nexttrack", () => next());
    navigator.mediaSession.setActionHandler("previoustrack", () => previous());
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (details.seekTime !== undefined) {
        seek(details.seekTime);
      }
    });
    return () => {
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
      navigator.mediaSession.setActionHandler("nexttrack", null);
      navigator.mediaSession.setActionHandler("previoustrack", null);
      navigator.mediaSession.setActionHandler("seekto", null);
    };
  }, [track, next, previous, setPlaying]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        toggle();
      } else if (event.key === "ArrowRight") {
        next();
      } else if (event.key === "ArrowLeft") {
        previous();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, next, previous]);

  const seek = (value: number) => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    audio.currentTime = value;
    setCurrentTime(value);
  };

  const toggleStar = async () => {
    if (!track) {
      return;
    }
    const nextStarred = !isStarred;
    setStarred((current) => {
      const updated = new Set(current);
      if (nextStarred) {
        updated.add(track.id);
      } else {
        updated.delete(track.id);
      }
      return updated;
    });
    try {
      if (nextStarred) {
        await api.starTrack(track.id);
      } else {
        await api.unstarTrack(track.id);
      }
    } catch {
      setStarred((current) => {
        const updated = new Set(current);
        if (nextStarred) {
          updated.delete(track.id);
        } else {
          updated.add(track.id);
        }
        return updated;
      });
      toast("Не удалось обновить избранное", "error");
    }
  };

  const toggleMute = () => {
    if (volume > 0) {
      lastVolume.current = volume;
      setVolume(0);
    } else {
      setVolume(lastVolume.current || 0.8);
    }
  };

  const closeExpanded = () => setExpanded(null);

  return (
    <>
      <audio ref={audioRef} hidden />

      <footer className="relative z-30 shrink-0 border-t border-border bg-card">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-muted md:hidden">
          <div className="h-full bg-foreground" style={{ width: `${progress}%` }} />
        </div>

        <div className="mx-auto flex h-[72px] max-w-[1400px] items-center gap-2 px-3 md:gap-4 md:px-4">
          <button
            type="button"
            onClick={() => setExpanded({})}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-left transition-colors hover:bg-muted/60 md:w-64 md:flex-none"
          >
            <Artwork
              albumId={track?.album_id}
              title={track?.album ?? "Ничего не играет"}
              className="h-11 w-11 shrink-0 rounded-md md:h-12 md:w-12"
              iconClassName="h-5 w-5"
            />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                {track?.title ?? "Ничего не играет"}
                {track && playing && <Equalizer playing />}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {track?.artist ?? "Выберите трек"}
              </p>
            </div>
          </button>

          <div className="hidden min-w-0 flex-1 flex-col gap-1 md:flex">
            <div className="flex items-center justify-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleShuffle}
                className={cn(shuffle && "bg-muted")}
                aria-label="Перемешать"
                title="Перемешать"
              >
                <Shuffle className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={previous}
                disabled={!track}
                aria-label="Предыдущий трек"
              >
                <SkipBack className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                className="h-9 w-9"
                onClick={() => setPlaying(!playing)}
                disabled={!track}
                aria-label={playing ? "Пауза" : "Играть"}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={next}
                disabled={!track}
                aria-label="Следующий трек"
              >
                <SkipForward className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={cycleRepeat}
                className={cn(repeat !== "off" && "bg-muted")}
                aria-label="Повтор"
                title={repeat === "off" ? "Повтор выключен" : repeat === "all" ? "Повтор всех" : "Повтор одного"}
              >
                {repeat === "one" ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
              </Button>
            </div>
            <div className="flex items-center gap-2 text-[11px] tabular-nums text-muted-foreground">
              <span className="w-9 text-right">{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={Math.min(currentTime, duration || 0)}
                onChange={(event) => seek(Number(event.target.value))}
                disabled={!track || duration === 0}
                className="mc-range"
                style={rangeStyle}
                aria-label="Позиция"
              />
              <span className="w-9">{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 md:hidden">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleStar}
              disabled={!track}
              aria-label={isStarred ? "Убрать из избранного" : "В избранное"}
            >
              <Heart className={cn("h-4 w-4", isStarred && "fill-foreground")} />
            </Button>
            <Button
              size="icon"
              className="h-9 w-9"
              onClick={() => setPlaying(!playing)}
              disabled={!track}
              aria-label={playing ? "Пауза" : "Играть"}
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={next}
              disabled={!track}
              aria-label="Следующий трек"
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </div>

          <div className="hidden items-center gap-0.5 md:flex">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleStar}
              disabled={!track}
              aria-label={isStarred ? "Убрать из избранного" : "В избранное"}
            >
              <Heart className={cn("h-4 w-4", isStarred && "fill-foreground")} />
            </Button>
            {canEditAlbum && track?.album_id && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setEditOpen(true)}
                aria-label="Редактировать альбом"
                title="Редактировать альбом"
              >
                <Pencil className="h-4 w-4" />
              </Button>
            )}
            <div className="mx-1 hidden items-center gap-1.5 lg:flex">
              <button
                type="button"
                onClick={toggleMute}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={volume === 0 ? "Включить звук" : "Выключить звук"}
              >
                {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(event) => setVolume(Number(event.target.value))}
                className="mc-range w-20"
                style={volumeStyle}
                aria-label="Громкость"
              />
            </div>
            <select
              value={quality}
              onChange={(event) => {
                const value = event.target.value;
                setQuality(value);
                localStorage.setItem("mc-quality", value);
              }}
              className="h-8 rounded-md border border-border bg-card px-1.5 text-xs text-muted-foreground"
              aria-label="Качество звука"
              title="Качество звука"
            >
              <option value="original">Оригинал</option>
              <option value="320">MP3 320</option>
              <option value="192">MP3 192</option>
              <option value="128">MP3 128</option>
            </select>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setExpanded({ panel: "lyrics" })}
              disabled={!track}
              aria-label="Текст песни"
              title="Текст песни"
            >
              <MicVocal className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setQueueOpen(true)}
              aria-label="Очередь"
              title="Очередь"
              className="relative"
            >
              <ListMusic className="h-4 w-4" />
              {queue.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[9px] font-semibold text-background">
                  {queue.length}
                </span>
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setExpanded({})}
              aria-label="Развернуть плеер"
              title="Развернуть плеер"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </footer>

      {expanded && (
        <FullscreenPlayer
          audioRef={audioRef}
          initialPanel={expanded.panel}
          isStarred={isStarred}
          canEditTrack={canEditTrack}
          canEditAlbum={canEditAlbum}
          onClose={closeExpanded}
          onSeek={seek}
          onToggleStar={toggleStar}
          onToggleMute={toggleMute}
          onEditTrack={() => setTrackEditOpen(true)}
          onEditAlbum={() => setEditOpen(true)}
        />
      )}

      <Dialog
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        title="Очередь"
        description={`${queue.length} треков`}
        size="md"
        footer={
          queue.length > 0 ? (
            <Button variant="outline" onClick={clearQueue}>
              <Trash2 className="mr-2 h-4 w-4" />
              Очистить очередь
            </Button>
          ) : undefined
        }
      >
        {queue.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Очередь пуста.</p>
        ) : (
          <div className="max-h-[55vh] space-y-0.5 overflow-y-auto pr-1">
            {queue.map((item, position) => (
              <QueueRow
                key={`${item.id}-${position}`}
                track={item}
                active={position === index}
                playing={playing}
                onClick={() => playAt(position)}
                onRemove={() => removeAt(position)}
              />
            ))}
          </div>
        )}
      </Dialog>

      <AlbumEditDialog
        albumId={track?.album_id ?? null}
        open={editOpen}
        features={features}
        onClose={() => setEditOpen(false)}
      />
      <TrackEditDialog
        track={track}
        open={trackEditOpen}
        features={features}
        onClose={() => setTrackEditOpen(false)}
      />
    </>
  );
}

