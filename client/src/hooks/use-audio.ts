import { useState, useCallback, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";
import type { GenerateAudioRequest } from "@shared/schema";
import type { audioGenerations } from "@shared/schema";

export type AudioGeneration = typeof audioGenerations.$inferSelect;

export interface GenerationProgress {
  pct: number;
  step: string;
  message: string;
}

// How far the bar is allowed to creep (via slow fill) past each step's real
// checkpoint while waiting for the next real server event.  These act as soft
// ceilings so the bar never overshoots the upcoming real value.
const CREEP_CEILING: Record<string, number> = {
  starting:        38,
  loading_model:   58,
  analyzing_voice: 72,
  synthesizing:    88,
  finalizing:      96,
  saving:          99,
  done:           100,
};

// Slow creep rate: percent per second while waiting between checkpoints.
const CREEP_RATE_PER_SEC = 2.5;
// Fast catch-up rate: fraction of remaining gap closed per second.
const CATCHUP_FRACTION_PER_SEC = 6;

export function useAudioHistory() {
  return useQuery({
    queryKey: [api.audio.list.path],
    queryFn: async () => {
      const res = await fetch(api.audio.list.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch audio history");
      return api.audio.list.responses[200].parse(await res.json());
    },
  });
}

export function useGenerateAudio() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [isPending, setIsPending] = useState(false);
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const [displayPct, setDisplayPct] = useState(0);
  const [lastGenerated, setLastGenerated] = useState<AudioGeneration | null>(null);

  // Refs used inside the RAF loop so closures always see fresh values.
  const displayPctRef = useRef(0);
  const targetPctRef  = useRef(0);
  const currentStepRef = useRef("starting");
  const isPendingRef  = useRef(false);
  const rafRef        = useRef<number | null>(null);
  const lastTimeRef   = useRef<number | null>(null);
  const clearTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingInvalidationRef = useRef(false);

  // Sync isPendingRef whenever isPending changes.
  useEffect(() => {
    isPendingRef.current = isPending;
  }, [isPending]);

  // Cancel RAF and pending timeout on unmount to prevent state updates on
  // an unmounted component. Flush any deferred history invalidation.
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (clearTimeoutRef.current !== null) clearTimeout(clearTimeoutRef.current);
      if (pendingInvalidationRef.current) {
        queryClient.invalidateQueries({ queryKey: [api.audio.list.path] });
        pendingInvalidationRef.current = false;
      }
    };
  }, [queryClient]);

  // RAF animation loop — runs while generation is pending.
  const startRaf = useCallback(() => {
    if (rafRef.current !== null) return;

    const tick = (now: number) => {
      const dt = lastTimeRef.current !== null ? (now - lastTimeRef.current) / 1000 : 0;
      lastTimeRef.current = now;

      const current = displayPctRef.current;
      const target  = targetPctRef.current;
      const step    = currentStepRef.current;
      const ceiling = Math.min(CREEP_CEILING[step] ?? target, 99.9);

      let next = current;

      if (current < target) {
        // Catch up to the real checkpoint quickly.
        const delta = (target - current) * CATCHUP_FRACTION_PER_SEC * dt;
        next = Math.min(target, current + Math.max(delta, 0.1));
      } else if (isPendingRef.current && current < ceiling) {
        // Slowly creep toward the ceiling while waiting for the next event.
        next = Math.min(ceiling, current + CREEP_RATE_PER_SEC * dt);
      }

      if (next !== current) {
        displayPctRef.current = next;
        setDisplayPct(Math.round(next * 10) / 10);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    lastTimeRef.current = null;
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTimeRef.current = null;
  }, []);

  const generate = useCallback(
    async (
      data: GenerateAudioRequest,
      callbacks?: { onSuccess?: (generation: AudioGeneration) => void }
    ) => {
      if (clearTimeoutRef.current !== null) {
        clearTimeout(clearTimeoutRef.current);
        clearTimeoutRef.current = null;
      }
      stopRaf();

      const validated = api.audio.generateStream.input.parse(data);
      setIsPending(true);
      isPendingRef.current = true;

      // Reset smooth display to 0 before starting.
      displayPctRef.current = 0;
      targetPctRef.current  = 0;
      currentStepRef.current = "starting";
      setDisplayPct(0);

      setProgress({ pct: 0, step: "starting", message: "Starting generation…" });
      startRaf();

      try {
        const res = await fetch(api.audio.generateStream.path, {
          method: api.audio.generateStream.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validated),
          credentials: "include",
        });

        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({ message: "Request failed" }));
          throw new Error(body.message || "Failed to generate audio");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let generation: AudioGeneration | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";

          for (const part of parts) {
            const lines = part.split("\n");
            let eventName = "message";
            let dataLine = "";
            for (const line of lines) {
              if (line.startsWith("event: ")) eventName = line.slice(7).trim();
              if (line.startsWith("data: ")) dataLine = line.slice(6).trim();
            }
            if (!dataLine) continue;

            try {
              const payload = JSON.parse(dataLine);
              if (eventName === "progress") {
                // Clamp and update smooth animation target — never go backwards.
                const newPct = Math.min(100, Math.max(0, payload.pct as number));
                targetPctRef.current = Math.max(targetPctRef.current, newPct);
                currentStepRef.current = payload.step as string;
                setProgress({ pct: newPct, step: payload.step, message: payload.message });
              } else if (eventName === "done") {
                generation = payload as AudioGeneration;
                targetPctRef.current = 100;
                currentStepRef.current = "done";
                setProgress({ pct: 100, step: "done", message: "Complete!" });
                setLastGenerated(payload as AudioGeneration);
              } else if (eventName === "error") {
                throw new Error(payload.message || "TTS generation failed");
              }
            } catch (parseErr) {
              if (parseErr instanceof SyntaxError) continue;
              throw parseErr;
            }
          }
        }

        if (!generation) {
          throw new Error("No result received from server");
        }

        // Defer history refresh until the inline preview is dismissed so the
        // new audio doesn't appear in both places at once.
        pendingInvalidationRef.current = true;
        toast({
          title: "Audio Generated",
          description: "Your text has been successfully converted to speech.",
        });
        callbacks?.onSuccess?.(generation);
        return generation;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to generate audio";
        toast({ title: "Generation Failed", description: message, variant: "destructive" });
        throw err;
      } finally {
        isPendingRef.current = false;
        setIsPending(false);
        // Let the bar finish animating to its final position, then clean up.
        clearTimeoutRef.current = setTimeout(() => {
          stopRaf();
          setProgress(null);
          displayPctRef.current = 0;
          targetPctRef.current = 0;
          setDisplayPct(0);
          clearTimeoutRef.current = null;
        }, 2000);
      }
    },
    [queryClient, toast, startRaf, stopRaf]
  );

  const clearLastGenerated = useCallback(() => {
    setLastGenerated(null);
    if (pendingInvalidationRef.current) {
      queryClient.invalidateQueries({ queryKey: [api.audio.list.path] });
      pendingInvalidationRef.current = false;
    }
  }, [queryClient]);

  return { generate, isPending, progress, displayPct, lastGenerated, clearLastGenerated };
}

export function usePreviewVoice() {
  const { toast } = useToast();
  const [isPreviewing, setIsPreviewing] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const preview = useCallback(
    async (voiceName: string) => {
      if (isPreviewing) {
        audioRef.current?.pause();
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        setIsPreviewing(false);
        return;
      }

      setIsPreviewing(true);
      try {
        const res = await fetch(api.audio.preview.path, {
          method: api.audio.preview.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voiceName }),
          credentials: "include",
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({ message: "Preview failed" }));
          throw new Error(body.message || "Failed to generate preview");
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;

        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          setIsPreviewing(false);
          URL.revokeObjectURL(url);
          blobUrlRef.current = null;
        };
        audio.onerror = () => {
          setIsPreviewing(false);
          URL.revokeObjectURL(url);
          blobUrlRef.current = null;
        };
        await audio.play();
      } catch (err) {
        setIsPreviewing(false);
        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current);
          blobUrlRef.current = null;
        }
        const message = err instanceof Error ? err.message : "Preview failed";
        toast({ title: "Preview Failed", description: message, variant: "destructive" });
      }
    },
    [isPreviewing, toast]
  );

  return { preview, isPreviewing };
}

export function useUploadVoice() {
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("voiceFile", file);
      const res = await fetch(api.audio.uploadVoice.path, {
        method: api.audio.uploadVoice.method,
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Upload failed" }));
        throw new Error(body.message || "Failed to upload voice file");
      }
      return api.audio.uploadVoice.responses[200].parse(await res.json());
    },
    onError: (error: Error) => {
      toast({
        title: "Upload Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function useDeleteSelectedAudio() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (ids: number[]) => {
      const res = await fetch(api.audio.deleteSelected.path, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Delete failed" }));
        throw new Error(body.message || "Failed to delete selected audio");
      }
      return res.json() as Promise<{ deleted: number }>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.audio.list.path] });
      toast({
        title: "Deleted",
        description: `Removed ${data.deleted} audio generation${data.deleted === 1 ? "" : "s"}.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function useDeleteAllAudio() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async () => {
      const res = await fetch(api.audio.deleteAll.path, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Delete failed" }));
        throw new Error(body.message || "Failed to clear history");
      }
      return res.json() as Promise<{ deleted: number }>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.audio.list.path] });
      toast({
        title: "History Cleared",
        description: `Removed ${data.deleted} audio generation${data.deleted === 1 ? "" : "s"}.`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Clear Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}

export function useDeleteAudio() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/audio/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Delete failed" }));
        throw new Error(body.message || "Failed to delete audio");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.audio.list.path] });
      toast({
        title: "Deleted",
        description: "Audio generation has been removed.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
}
