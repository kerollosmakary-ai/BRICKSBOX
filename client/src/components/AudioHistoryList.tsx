import { useState } from "react";
import { useAudioHistory, useDeleteAllAudio, useDeleteSelectedAudio } from "@/hooks/use-audio";
import { AudioHistoryCard } from "./AudioHistoryCard";
import { motion, AnimatePresence } from "framer-motion";
import { Waves, Loader2, Trash2, CheckSquare, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
    },
  },
};

const itemAnim = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 24 } },
};

export function AudioHistoryList() {
  const { data: history, isLoading, error } = useAudioHistory();
  const deleteAll = useDeleteAllAudio();
  const deleteSelected = useDeleteSelectedAudio();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteSelectedDialogOpen, setDeleteSelectedDialogOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  function toggleSelectMode() {
    setSelectionMode((prev) => !prev);
    setSelectedIds(new Set());
  }

  function toggleSelectItem(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    if (!history) return;
    if (selectedIds.size === history.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(history.map((item) => item.id)));
    }
  }

  function handleDeleteSelected() {
    deleteSelected.mutate(Array.from(selectedIds), {
      onSuccess: () => {
        setSelectedIds(new Set());
        setSelectionMode(false);
        setDeleteSelectedDialogOpen(false);
      },
    });
  }

  if (isLoading) {
    return (
      <div className="h-full min-h-0 flex flex-col items-center justify-center p-6 glass-card rounded-2xl text-muted-foreground gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-primary/60" />
        <p className="text-xs font-medium">Loading history...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full min-h-0 flex flex-col items-center justify-center p-6 glass-card rounded-2xl text-destructive text-xs text-center">
        Failed to load audio history. Please try again later.
      </div>
    );
  }

  if (!history || history.length === 0) {
    return (
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="h-full min-h-0 flex flex-col items-center justify-center p-6 text-center border border-dashed border-border/80 rounded-2xl bg-secondary/15 glass-card"
      >
        <div className="w-12 h-12 rounded-full bg-background/80 flex items-center justify-center shadow-sm mb-3">
          <Waves className="w-5 h-5 text-primary/60" />
        </div>
        <h3 className="text-sm font-semibold text-foreground mb-1">No audio generated yet</h3>
        <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
          Type or import your text and press Generate to create neural speech audio.
        </p>
      </motion.div>
    );
  }

  const allSelected = selectedIds.size === history.length;
  const someSelected = selectedIds.size > 0 && !allSelected;

  return (
    <div className="h-full min-h-0 flex flex-col glass-card rounded-2xl p-3.5 sm:p-4 gap-3 overflow-hidden shadow-sm relative">
      <div className="flex items-center justify-between shrink-0">
        <h2 className="text-sm font-display font-semibold text-foreground flex items-center gap-1.5">
          <Waves className="w-4 h-4 text-primary" />
          Library
        </h2>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-muted-foreground bg-secondary/80 px-2 py-0.5 rounded-full">
            {history.length}
          </span>

          {/* Select / Cancel select mode button */}
          <Button
            variant="ghost"
            size="sm"
            data-testid="button-toggle-select-mode"
            className={`h-7 px-2 text-xs gap-1 ${selectionMode ? "text-primary hover:text-primary hover:bg-primary/10" : "text-muted-foreground"}`}
            onClick={toggleSelectMode}
          >
            {selectionMode ? (
              <>
                <X className="w-3 h-3" />
                Cancel
              </>
            ) : (
              <>
                <CheckSquare className="w-3 h-3" />
                Select
              </>
            )}
          </Button>

          {/* Clear all button */}
          {!selectionMode && (
            <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                  data-testid="button-clear-all-history"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear all
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear all history?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete all {history.length} audio generation{history.length === 1 ? "" : "s"} and remove the audio files from disk. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel data-testid="button-cancel-clear-all">Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    data-testid="button-confirm-clear-all"
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => {
                      deleteAll.mutate();
                      setDialogOpen(false);
                    }}
                    disabled={deleteAll.isPending}
                  >
                    {deleteAll.isPending ? "Clearing..." : "Clear all"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {/* Select-all bar — only visible in selection mode */}
      <AnimatePresence>
        {selectionMode && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="shrink-0 flex items-center gap-2 px-3 py-1.5 bg-secondary/60 border border-border/60 rounded-lg text-xs"
          >
            <Checkbox
              data-testid="checkbox-select-all"
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={toggleSelectAll}
              aria-label="Select all"
            />
            <span className="text-xs text-muted-foreground">
              {selectedIds.size === 0
                ? "Select items to delete"
                : `${selectedIds.size} of ${history.length} selected`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scrollable list bounded inside pane */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
        <motion.div 
          variants={container}
          initial="hidden"
          animate="show"
          className="flex flex-col gap-2.5"
        >
          <AnimatePresence>
            {history.map((item) => (
              <motion.div key={item.id} variants={itemAnim} layout>
                <AudioHistoryCard
                  item={item}
                  selectionMode={selectionMode}
                  isSelected={selectedIds.has(item.id)}
                  onToggleSelect={toggleSelectItem}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Sticky footer toolbar — appears when items are selected */}
      <AnimatePresence>
        {selectionMode && selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className="absolute bottom-3 left-3 right-3 z-50 flex items-center justify-between gap-2 px-3 py-2 bg-background/95 backdrop-blur border border-border shadow-lg rounded-xl"
            data-testid="toolbar-selection"
          >
            <span className="text-xs font-medium text-foreground">
              {selectedIds.size} selected
            </span>

            <div className="flex items-center gap-1.5">
              <AlertDialog open={deleteSelectedDialogOpen} onOpenChange={setDeleteSelectedDialogOpen}>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="destructive"
                    size="sm"
                    data-testid="button-delete-selected"
                    className="h-7 px-2.5 text-xs gap-1"
                    disabled={deleteSelected.isPending}
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete ({selectedIds.size})
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {selectedIds.size} item{selectedIds.size === 1 ? "" : "s"}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will permanently remove {selectedIds.size === 1 ? "this audio generation" : `these ${selectedIds.size} audio generations`} and their files from disk. This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel data-testid="button-cancel-delete-selected">Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      data-testid="button-confirm-delete-selected"
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={handleDeleteSelected}
                      disabled={deleteSelected.isPending}
                    >
                      {deleteSelected.isPending ? "Deleting..." : `Delete ${selectedIds.size} item${selectedIds.size === 1 ? "" : "s"}`}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <Button
                variant="ghost"
                size="sm"
                data-testid="button-cancel-selection"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => {
                  setSelectedIds(new Set());
                  setSelectionMode(false);
                }}
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
