import { useState } from "react";
import { AudioGeneration } from "@shared/schema";
import { format } from "date-fns";
import { Download, Mic, Trash2, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AudioPlayer } from "./AudioPlayer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useDeleteAudio } from "@/hooks/use-audio";

const LANGUAGE_LABELS: Record<string, { label: string; flag: string }> = {
  ar:      { label: "Egyptian Arabic",   flag: "🇪🇬" },
  "ar-EG": { label: "Egyptian Arabic",   flag: "🇪🇬" },
  "ar-SA": { label: "Saudi Arabic",      flag: "🇸🇦" },
  "ar-AE": { label: "UAE Arabic",        flag: "🇦🇪" },
  "ar-KW": { label: "Kuwaiti Arabic",    flag: "🇰🇼" },
  "ar-SY": { label: "Levantine Arabic",  flag: "🇸🇾" },
  "ar-BH": { label: "Bahraini Arabic",   flag: "🇧🇭" },
  "ar-IQ": { label: "Iraqi Arabic",      flag: "🇮🇶" },
  "ar-JO": { label: "Jordanian Arabic",  flag: "🇯🇴" },
  "ar-LB": { label: "Lebanese Arabic",   flag: "🇱🇧" },
  "ar-LY": { label: "Libyan Arabic",     flag: "🇱🇾" },
  "ar-MA": { label: "Moroccan Arabic",   flag: "🇲🇦" },
  "ar-OM": { label: "Omani Arabic",      flag: "🇴🇲" },
  "ar-QA": { label: "Qatari Arabic",     flag: "🇶🇦" },
  "ar-TN": { label: "Tunisian Arabic",   flag: "🇹🇳" },
  "ar-YE": { label: "Yemeni Arabic",     flag: "🇾🇪" },
  en:      { label: "English",           flag: "🇺🇸" },
};

const VOICE_LABELS: Record<string, string> = {
  "ar-EG-SalmaNeural":           "Salma",
  "ar-EG-SalmaNeural-Nour":      "Nour",
  "ar-EG-SalmaNeural-Hana":      "Hana",
  "ar-EG-ShakirNeural":          "Shakir",
  "ar-EG-ShakirNeural-Omar":     "Omar",
  "ar-EG-ShakirNeural-Youssef":  "Youssef",
  "ar-EG-SalmaNeural-Layla":     "Layla",
  "ar-EG-ShakirNeural-Adam":     "Adam",
  "ar-SA-ZariyahNeural":  "Zariyah",
  "ar-SA-HamedNeural":    "Hamed",
  "ar-AE-FatimaNeural":   "Fatima",
  "ar-AE-HamdanNeural":   "Hamdan",
  "ar-KW-NouraNeural":    "Noura",
  "ar-KW-FahedNeural":    "Fahed",
  "ar-SY-AmanyNeural":    "Amany",
  "ar-SY-LaithNeural":    "Laith",
  "ar-BH-LailaNeural":    "Laila",
  "ar-BH-AliNeural":      "Ali",
  "ar-IQ-RanaNeural":     "Rana",
  "ar-IQ-BasselNeural":   "Bassel",
  "ar-JO-SanaNeural":     "Sana",
  "ar-JO-TaimNeural":     "Taim",
  "ar-LB-LaylaNeural":    "Layla",
  "ar-LB-RamiNeural":     "Rami",
  "ar-LY-ImanNeural":     "Iman",
  "ar-LY-OmarNeural":     "Omar",
  "ar-MA-MounaNeural":    "Mouna",
  "ar-MA-JamalNeural":    "Jamal",
  "ar-OM-AyshaNeural":    "Aysha",
  "ar-OM-AbdullahNeural": "Abdullah",
  "ar-QA-AmalNeural":     "Amal",
  "ar-QA-MoazNeural":     "Moaz",
  "ar-TN-ReemNeural":     "Reem",
  "ar-TN-HediNeural":     "Hedi",
  "ar-YE-MaryamNeural":   "Maryam",
  "ar-YE-SalehNeural":    "Saleh",
  "en-US-JennyNeural":    "Jenny",
  "en-US-GuyNeural":      "Guy",
};

interface AudioHistoryCardProps {
  item: AudioGeneration;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: number) => void;
}

export function AudioHistoryCard({
  item,
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
}: AudioHistoryCardProps) {
  const date = item.createdAt ? new Date(item.createdAt) : new Date();
  const langInfo = LANGUAGE_LABELS[item.language ?? "ar"] ?? LANGUAGE_LABELS["ar"];
  const isArabic = (item.language ?? "ar").startsWith("ar");
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const deleteAudio = useDeleteAudio();

  const voiceLabel = item.voiceName ? VOICE_LABELS[item.voiceName] ?? null : null;
  const engineLabel = item.voiceName ? "edge-tts" : "XTTS v2";

  function handleDownload(fmt: "wav" | "mp3") {
    const url = `/api/audio/${item.id}/download?format=${fmt}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = `tts-${item.id}.${fmt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handleDelete() {
    deleteAudio.mutate(item.id);
    setShowDeleteDialog(false);
  }

  function handleCardClick() {
    if (selectionMode && onToggleSelect) {
      onToggleSelect(item.id);
    }
  }

  return (
    <>
      <div
        data-testid={`card-audio-${item.id}`}
        onClick={handleCardClick}
        className={`group bg-card border rounded-2xl p-5 card-lift flex flex-col gap-3.5
          ${selectionMode
            ? isSelected
              ? "border-primary/60 shadow-md ring-2 ring-primary/20 cursor-pointer"
              : "border-border/60 cursor-pointer"
            : "border-border/60"
          }`}
      >
        {/* Header row: metadata + actions */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {selectionMode && (
              <Checkbox
                data-testid={`checkbox-select-${item.id}`}
                checked={isSelected}
                onCheckedChange={() => onToggleSelect?.(item.id)}
                onClick={(e) => e.stopPropagation()}
                className="shrink-0"
                aria-label={`Select audio ${item.id}`}
              />
            )}
            <span
              className="text-xs text-muted-foreground truncate flex items-center gap-1.5 min-w-0"
              data-testid={`text-metadata-${item.id}`}
            >
              <span className="text-sm leading-none shrink-0">{langInfo.flag}</span>
              <span className="truncate">
                {langInfo.label}
                {voiceLabel && (
                  <span
                    className="text-muted-foreground/70"
                    data-testid={`badge-voice-${item.id}`}
                  > · {voiceLabel}</span>
                )}
                {item.voiceCloned && (
                  <span className="inline-flex items-center gap-0.5 ms-1 text-primary/80">
                    · <Mic className="w-2.5 h-2.5 inline" /> cloned
                  </span>
                )}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[10px] uppercase tracking-wide font-medium px-1.5 py-0.5 rounded-md border ${
                engineLabel === "XTTS v2"
                  ? "text-violet-700 dark:text-violet-300 border-violet-300/50 dark:border-violet-700/50 bg-violet-50/50 dark:bg-violet-950/30"
                  : "text-sky-700 dark:text-sky-300 border-sky-300/50 dark:border-sky-700/50 bg-sky-50/50 dark:bg-sky-950/30"
              }`}
              data-testid={`badge-engine-${item.id}`}
            >
              {engineLabel}
            </span>
            <span className="hidden sm:inline text-[11px] text-muted-foreground tabular-nums">
              {format(date, "MMM d")}
            </span>

            {!selectionMode && (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      data-testid={`button-download-${item.id}`}
                      className="h-10 w-10 rounded-full text-muted-foreground hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                      title="Download"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <ChevronDown className="w-2.5 h-2.5 ml-0.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-36">
                    <DropdownMenuItem
                      data-testid={`button-download-wav-${item.id}`}
                      onClick={() => handleDownload("wav")}
                      className="cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 mr-2" />
                      Download WAV
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      data-testid={`button-download-mp3-${item.id}`}
                      onClick={() => handleDownload("mp3")}
                      className="cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 mr-2" />
                      Download MP3
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  variant="ghost"
                  size="icon"
                  data-testid={`button-delete-${item.id}`}
                  className="h-10 w-10 rounded-full text-muted-foreground hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                  title="Delete"
                  onClick={() => setShowDeleteDialog(true)}
                  disabled={deleteAudio.isPending}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Quote */}
        <p
          dir={isArabic ? "rtl" : "ltr"}
          className="text-sm text-foreground/80 leading-relaxed line-clamp-2"
        >
          "{item.text}"
        </p>

        {/* Player */}
        <AudioPlayer
          src={item.audioUrl}
          testId={`audio-player-${item.id}`}
        />
      </div>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete audio generation?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the audio file and its history entry. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid={`button-delete-cancel-${item.id}`}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid={`button-delete-confirm-${item.id}`}
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
