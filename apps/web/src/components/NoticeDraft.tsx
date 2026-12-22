import type { NoticeDraft } from "@/lib/use-notice-draft";

export function NoticeFields({ id, notice }: { id: string; notice: NoticeDraft }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={notice.on}
          onChange={(e) => notice.setOn(e.target.checked)}
        />
        Publish a notice on the public site
      </label>
      {notice.on && (
        <>
          <label htmlFor={id} className="sr-only">
            Notice
          </label>
          <textarea
            id={id}
            rows={2}
            maxLength={500}
            className="rounded-lg border border-input bg-background p-2 text-base md:text-sm"
            value={notice.value}
            onChange={(e) => notice.setValue(e.target.value)}
          />
        </>
      )}
    </div>
  );
}
