import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Check, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { cx } from './ui';

export type AvatarPreset = {
  id: string;
  label: string;
  gradient: string;
  ring: string;
  renderArt: () => ReactNode;
};

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'preset:aurora-dove',
    label: 'Obsidian Dove',
    gradient: 'from-zinc-700 via-zinc-900 to-black',
    ring: 'rgba(255,255,255,0.75)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[62%] w-[62%]" aria-hidden>
        <path
          d="M12 31C14 21 22 14 35 12C33 21 26 28 16 32L12 31Z"
          fill="#ffffff"
          opacity="0.95"
        />
        <path
          d="M18 33C24 30 30 26 35 21C33 28 27 33 18 34Z"
          fill="#d4d4d8"
          opacity="0.85"
        />
        <circle cx="31" cy="17" r="1.4" fill="#09090b" />
      </svg>
    ),
  },
  {
    id: 'preset:solar-fox',
    label: 'Solar Fox',
    gradient: 'from-amber-400 via-orange-500 to-rose-600',
    ring: 'rgba(251,191,36,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path d="M12 13L18 22L12 26Z" fill="#fff7ed" />
        <path d="M36 13L30 22L36 26Z" fill="#fff7ed" />
        <path d="M12 23C12 17 36 17 36 23L24 36Z" fill="#ffffff" />
        <circle cx="19.5" cy="24" r="1.6" fill="#18181b" />
        <circle cx="28.5" cy="24" r="1.6" fill="#18181b" />
        <circle cx="24" cy="31" r="2" fill="#18181b" />
      </svg>
    ),
  },
  {
    id: 'preset:cyber-owl',
    label: 'Night Owl',
    gradient: 'from-indigo-500 via-violet-600 to-slate-900',
    ring: 'rgba(167,139,250,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path d="M13 15C16 12 32 12 35 15L36 30C36 35 12 35 12 30Z" fill="#ede9fe" />
        <circle cx="19" cy="23" r="4.5" fill="#1e1b4b" />
        <circle cx="29" cy="23" r="4.5" fill="#1e1b4b" />
        <circle cx="19" cy="23" r="2" fill="#38bdf8" />
        <circle cx="29" cy="23" r="2" fill="#38bdf8" />
        <path d="M22 27L26 27L24 31Z" fill="#f59e0b" />
      </svg>
    ),
  },
  {
    id: 'preset:zen-wave',
    label: 'Ocean Wave',
    gradient: 'from-cyan-400 via-teal-500 to-emerald-700',
    ring: 'rgba(45,212,191,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path
          d="M9 26C13 20 19 20 23 25C27 30 34 29 39 22"
          fill="none"
          stroke="#ffffff"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M11 33C16 28 21 29 25 32C29 35 34 34 38 30"
          fill="none"
          stroke="#ccfbf1"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="31" cy="15" r="3.2" fill="#ffffff" opacity="0.92" />
      </svg>
    ),
  },
  {
    id: 'preset:crimson-phoenix',
    label: 'Phoenix',
    gradient: 'from-rose-500 via-red-600 to-amber-600',
    ring: 'rgba(251,113,133,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path
          d="M24 10C28 16 32 19 32 25C32 31 28 36 24 37C20 36 16 31 16 25C16 19 20 16 24 10Z"
          fill="#ffffff"
        />
        <path
          d="M24 18C26 22 27 25 27 28C27 31 25.5 33 24 34C22.5 33 21 31 21 28C21 25 22 22 24 18Z"
          fill="#fb7185"
        />
      </svg>
    ),
  },
  {
    id: 'preset:cobalt-astronaut',
    label: 'Astronaut',
    gradient: 'from-sky-400 via-blue-600 to-indigo-900',
    ring: 'rgba(56,189,248,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <circle cx="24" cy="24" r="12" fill="#f8fafc" />
        <rect x="15" y="18" width="18" height="11" rx="5.5" fill="#0f172a" />
        <path
          d="M18.5 21.5C20 20 22 19.5 24 19.5"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="28.5" cy="23.5" r="1.4" fill="#38bdf8" />
      </svg>
    ),
  },
  {
    id: 'preset:violet-lotus',
    label: 'Mindful Lotus',
    gradient: 'from-fuchsia-500 via-purple-600 to-indigo-800',
    ring: 'rgba(232,121,249,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path d="M24 12C28 18 28 27 24 33C20 27 20 18 24 12Z" fill="#ffffff" />
        <path d="M13 20C18 20 22 25 23 32C17 31 13 26 13 20Z" fill="#f5d0fe" />
        <path d="M35 20C30 20 26 25 25 32C31 31 35 26 35 20Z" fill="#f5d0fe" />
      </svg>
    ),
  },
  {
    id: 'preset:obsidian-panther',
    label: 'Onyx Panther',
    gradient: 'from-neutral-600 via-zinc-800 to-neutral-950',
    ring: 'rgba(228,228,231,0.8)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path d="M13 13L19 18L29 18L35 13L34 27L24 35L14 27Z" fill="#f4f4f5" />
        <path d="M17 22L22 24L18 25.5Z" fill="#09090b" />
        <path d="M31 22L26 24L30 25.5Z" fill="#09090b" />
        <path d="M22 29H26L24 31.5Z" fill="#09090b" />
      </svg>
    ),
  },
  {
    id: 'preset:mint-sprout',
    label: 'Growth Sprout',
    gradient: 'from-emerald-400 via-green-500 to-teal-700',
    ring: 'rgba(52,211,153,0.85)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[68%] w-[68%]" aria-hidden>
        <path d="M24 35V21" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
        <path d="M24 23C24 16 30 13 35 14C34 20 29 24 24 23Z" fill="#ffffff" />
        <path d="M24 26C24 20 18 17 13 18C14 24 19 27 24 26Z" fill="#d1fae5" />
      </svg>
    ),
  },
  {
    id: 'preset:gold-crown',
    label: 'Zenith Crown',
    gradient: 'from-yellow-300 via-amber-500 to-yellow-800',
    ring: 'rgba(250,204,21,0.9)',
    renderArt: () => (
      <svg viewBox="0 0 48 48" className="h-[66%] w-[66%]" aria-hidden>
        <path
          d="M11 31L13 17L20 23L24 14L28 23L35 17L37 31Z"
          fill="#ffffff"
          strokeLinejoin="round"
        />
        <rect x="12" y="33" width="24" height="3.2" rx="1.6" fill="#fef08a" />
      </svg>
    ),
  },
];

function initialsFromName(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?'
  );
}

const AVATAR_SIZE_CLASSES = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-12 w-12 text-sm',
  lg: 'h-16 w-16 text-lg',
};

export function ProfileAvatar({
  name,
  avatarId,
  size = 'sm',
  animated = true,
  className,
}: {
  name: string;
  avatarId?: string | null;
  size?: keyof typeof AVATAR_SIZE_CLASSES;
  animated?: boolean;
  className?: string;
}) {
  const isImage = Boolean(avatarId && avatarId.startsWith('data:image/'));
  const preset = avatarId ? AVATAR_PRESETS.find((item) => item.id === avatarId) : undefined;

  return (
    <span
      className={cx(
        'group/avatar relative inline-flex shrink-0 items-center justify-center rounded-full select-none',
        AVATAR_SIZE_CLASSES[size],
        className,
      )}
    >
      {animated && (
        <span
          className="avatar-animated-ring"
          style={
            preset
              ? { borderTopColor: preset.ring, borderRightColor: 'rgba(255,255,255,0.22)' }
              : undefined
          }
          aria-hidden
        />
      )}
      <span
        className={cx(
          'relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-zinc-200 shadow-xs transition-transform duration-300 group-hover/avatar:scale-105 dark:border-white/20 dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.8)]',
          preset ? `bg-gradient-to-br ${preset.gradient}` : 'bg-[#151717] dark:bg-white/[0.12]',
        )}
      >
        {isImage && avatarId ? (
          <img src={avatarId} alt={`${name} avatar`} className="h-full w-full object-cover" />
        ) : preset ? (
          <>
            <span className={cx('flex h-full w-full items-center justify-center', animated && 'avatar-animated-icon')}>
              {preset.renderArt()}
            </span>
            {animated && <span className="avatar-gleam-sweep" aria-hidden />}
          </>
        ) : (
          <span className="font-semibold text-white">{initialsFromName(name)}</span>
        )}
      </span>
    </span>
  );
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format'));
    el.src = rawUrl;
  });

  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  let dataUrl = canvas.toDataURL('image/webp', 0.82);
  if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 85_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  }
  if (dataUrl.length > 88_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.6);
  }
  return dataUrl;
}

export function ProfileAvatarPicker({
  name,
  value,
  saving = false,
  onSelect,
}: {
  name: string;
  value: string | null;
  saving?: boolean;
  onSelect: (nextAvatarId: string | null) => void | Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please pick a PNG, JPEG, or WebP image.');
      return;
    }
    setUploadError(null);
    setProcessing(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      await onSelect(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not process image');
    } finally {
      setProcessing(false);
    }
  };

  const isCustomUpload = Boolean(value && value.startsWith('data:image/'));
  const activePreset = AVATAR_PRESETS.find((p) => p.id === value);

  return (
    <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <ProfileAvatar name={name} avatarId={value} size="lg" animated />
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-white">Profile picture</p>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                <Sparkles className="h-2.5 w-2.5" aria-hidden />
                {isCustomUpload ? 'Custom photo' : activePreset ? activePreset.label : 'Initials'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Pick an animated studio avatar or upload your own photo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={saving || processing}
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-secondary btn-sm"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden />
            {processing ? 'Processing…' : 'Upload photo'}
          </button>
          {value !== null && (
            <button
              type="button"
              disabled={saving || processing}
              onClick={() => onSelect(null)}
              className="btn btn-ghost btn-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Initials
            </button>
          )}
        </div>
      </div>

      {uploadError && (
        <p className="text-xs text-zinc-300" role="alert">
          {uploadError}
        </p>
      )}

      <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-10">
        {AVATAR_PRESETS.map((preset) => {
          const selected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={saving || processing}
              onClick={() => onSelect(preset.id)}
              title={preset.label}
              aria-label={`Select ${preset.label} avatar`}
              aria-pressed={selected}
              className={cx(
                'group relative flex flex-col items-center justify-center rounded-xl border p-1.5 transition duration-200 hover:-translate-y-0.5 active:scale-95',
                selected
                  ? 'border-white bg-white/[0.1] shadow-[0_0_20px_-4px_rgba(255,255,255,0.45)]'
                  : 'border-white/[0.08] bg-[#08080b] hover:border-white/25 hover:bg-white/[0.05]',
              )}
            >
              <ProfileAvatar name={name} avatarId={preset.id} size="sm" animated={selected} />
              {selected && (
                <span
                  className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-zinc-950 shadow"
                  aria-hidden
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
