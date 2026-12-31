import type { DragEvent } from "react";
import { useRef, useState } from "react";

const hasFiles = (event: DragEvent) =>
  event.dataTransfer.types.includes("Files");

/** Takes files dropped anywhere on an element, whatever is inside it. */
export function useFileDrop(onFiles: (files: File[]) => void, enabled = true) {
  // Moving between things inside it leaves one after entering the next.
  const depth = useRef(0);
  const [isOver, setIsOver] = useState(false);

  const enter = (by: 1 | -1) => (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth.current = Math.max(0, depth.current + by);
    setIsOver(depth.current > 0);
  };

  return {
    isOver,
    dropProps: enabled
      ? {
          onDragEnterCapture: enter(1),
          onDragLeaveCapture: enter(-1),
          onDragOverCapture: (event: DragEvent) => {
            if (hasFiles(event)) event.preventDefault();
          },
          // Before the editor gets it.
          onDropCapture: (event: DragEvent) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            depth.current = 0;
            setIsOver(false);
            onFiles(Array.from(event.dataTransfer.files));
          },
        }
      : {},
  };
}
