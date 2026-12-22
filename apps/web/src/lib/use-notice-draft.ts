import type { ScheduleView } from "@football/schemas";
import { useState } from "react";
import { isLiveDay } from "@/lib/schedule";

export type NoticeDraft = ReturnType<typeof useNoticeDraft>;

/**
 * A notice drafted from the change (I2): on by default during the tournament's days, and
 * editable. Until edited it follows the change (a new time, another pitch).
 */
export function useNoticeDraft(view: ScheduleView, draft: string) {
  const [on, setOn] = useState(() => isLiveDay(view));
  const [edited, setEdited] = useState<string | null>(null);
  const value = edited ?? draft;
  return {
    on,
    setOn,
    value,
    setValue: setEdited,
    text: on ? value.trim() || undefined : undefined,
  };
}
