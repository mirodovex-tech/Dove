import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Feather } from 'lucide-react';
import { DoveCardList } from '../components/DoveCards';
import { Alert, Button, ErrorAlert, PageHeader } from '../components/ui';
import { useVoice } from '../context/VoiceContext';
import { ApiError, api } from '../lib/api';
import { useAiStatus } from '../lib/hooks';
import type { ChatResponse } from '../lib/types';

export default function CoachPage() {
  const navigate = useNavigate();
  const voice = useVoice();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const [review, setReview] = useState<ChatResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.chat(
        'Give me an honest check-in on my habits over the past 14 days.',
        [],
        'check_in',
      );
      setReview(res);
      if (voice.autoSpeak) voice.speakReply('coach-checkin', res);
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Check-in with Dove"
        subtitle="A warm, honest review of your recent habit progress."
      />

      {!ai.loading && !aiReady && (
        <Alert tone="info" title="AI is not set up on the server yet">
          Dove needs an API key in the backend settings.
        </Alert>
      )}

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <p className="max-w-md text-sm text-zinc-400">
          Dove reviews your habit names, schedules, streaks, and recent check-ins to celebrate wins
          and suggest small next steps.
        </p>
        <Button onClick={() => void run()} loading={busy} disabled={!aiReady}>
          <Feather className="h-4 w-4" aria-hidden />
          {review ? 'Refresh check-in' : 'Start check-in'}
        </Button>
      </section>

      <ErrorAlert error={error} />

      {busy && !review && (
        <p className="text-center text-sm text-zinc-500" role="status">
          Dove is reading your progress…
        </p>
      )}

      {review && (
        <DoveCardList
          reply={review}
          replyId="coach-checkin"
          showQuickReplies
          onQuickReply={(text) => navigate(`/chat?prompt=${encodeURIComponent(text)}`)}
        />
      )}
    </div>
  );
}
