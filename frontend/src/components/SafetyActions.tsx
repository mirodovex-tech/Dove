import { useState, type FormEvent } from 'react';
import { Ban, Flag, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { sanitizePlainText } from '../lib/sanitize';
import { Button, cx } from './ui';

type ReportReason =
  | 'harassment'
  | 'hate_speech'
  | 'illegal_content'
  | 'spam'
  | 'misinformation'
  | 'copyright'
  | 'other';

const REASON_LABELS: Record<ReportReason, string> = {
  harassment: 'Harassment or bullying',
  hate_speech: 'Hate speech or threats',
  illegal_content: 'Illegal or dangerous content',
  spam: 'Spam or deceptive content',
  misinformation: 'Harmful misinformation',
  copyright: 'Copyright / DMCA concern',
  other: 'Other safety concern',
};

export function SafetyActionMenu({
  targetType,
  targetId,
  reportedUserId,
  authorLabel,
  contentSnapshot,
  onBlocked,
  compact = false,
  className,
}: {
  targetType: 'ai_message' | 'card' | 'persona_post' | 'workout' | 'user' | 'other';
  targetId: string;
  reportedUserId?: string;
  authorLabel?: string;
  contentSnapshot?: string;
  onBlocked?: (targetId: string) => void;
  compact?: boolean;
  className?: string;
}) {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>('harassment');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const submitReport = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await api.reportContent({
        targetType,
        targetId,
        reportedUserId,
        reason,
        details: sanitizePlainText(details) || undefined,
        contentSnapshot: contentSnapshot ? sanitizePlainText(contentSnapshot).slice(0, 900) : undefined,
      });
      toast.show('Report submitted for safety review. Thank you.', 'success');
      setModalOpen(false);
      setDetails('');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlock = async () => {
    const blockId = reportedUserId ?? targetId;
    if (blocking) return;
    setBlocking(true);
    try {
      await api.blockUser({
        blockedTargetId: blockId,
        blockedLabel: authorLabel ?? blockId,
        reason: 'User-initiated block',
      });
      toast.show(`Blocked ${authorLabel ?? 'content source'}. Manage blocked accounts in Settings.`, 'info');
      onBlocked?.(blockId);
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBlocking(false);
    }
  };

  return (
    <>
      <div className={cx('inline-flex items-center gap-1.5', className)}>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          aria-label={`Report content${authorLabel ? ` from ${authorLabel}` : ''}`}
          title="Report Content"
          className={cx(
            'inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white/80 text-zinc-700 transition hover:border-zinc-500 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:text-white',
            compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs',
          )}
        >
          <Flag className="h-3 w-3" aria-hidden />
          <span>Report</span>
        </button>

        {(reportedUserId || onBlocked) && (
          <button
            type="button"
            onClick={() => void handleBlock()}
            disabled={blocking}
            aria-label={`Block ${authorLabel ?? 'user'}`}
            title={`Block ${authorLabel ?? 'user'}`}
            className={cx(
              'inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white/80 text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/40 dark:hover:text-white',
              compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs',
            )}
          >
            <Ban className="h-3 w-3" aria-hidden />
            <span>Block</span>
          </button>
        )}
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`report-title-${targetId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#101016] dark:text-zinc-100">
            <div className="flex items-center justify-between gap-2">
              <h2 id={`report-title-${targetId}`} className="text-base font-semibold">
                Report Content
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close report dialog"
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
              Help keep Dove safe by reporting harassment, hate speech, copyright issues, or illegal
              content.
            </p>

            <form onSubmit={submitReport} className="mt-4 space-y-3">
              <div>
                <label className="label" htmlFor={`report-reason-${targetId}`}>
                  Reason
                </label>
                <select
                  id={`report-reason-${targetId}`}
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value as ReportReason)}
                >
                  {Object.entries(REASON_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor={`report-details-${targetId}`}>
                  Additional details (optional)
                </label>
                <textarea
                  id={`report-details-${targetId}`}
                  className="input min-h-24 resize-y"
                  maxLength={1200}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Describe why this content violates safety or community policies…"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={submitting}>
                  Submit Report
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
