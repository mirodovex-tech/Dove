import { DoveFace } from '@/components/dove/DoveFace';
export { default as SettingsPage } from './SettingsPage';

export function NotFoundPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-cream px-5 text-center">
      <div>
        <DoveFace
          size={120}
          mood="inquisitive"
          speech="This page is not a thing."
          loadFonts={false}
        />
        <h1 className="mt-6 text-2xl font-extrabold tracking-tight">Nothing here</h1>
        <p className="mt-1.5 text-sm text-muted">The link is wrong, or the page moved.</p>
        <a
          href="/"
          className="mt-6 inline-block rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sage"
        >
          Back home
        </a>
      </div>
    </div>
  );
}
