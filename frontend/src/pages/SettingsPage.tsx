import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, LogOut, SlidersHorizontal } from 'lucide-react';
import { Button, ErrorAlert, PageHeader } from '../components/ui';
import { useAuth, useUser } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { browserTimezone } from '../lib/dates';
import { useAiStatus } from '../lib/hooks';

export default function SettingsPage() {
  const user = useUser();
  const { updateUser, logout } = useAuth();
  const toast = useToast();
  const ai = useAiStatus();

  const [name, setName] = useState(user.name);
  const [timezone, setTimezone] = useState(user.timezone);
  const [weekStartsOn, setWeekStartsOn] = useState(user.weekStartsOn);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<ApiError | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<ApiError | null>(null);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    try {
      const result = await api.updateProfile({
        name: name.trim(),
        timezone: timezone.trim(),
        weekStartsOn,
      });
      updateUser(result.user);
      toast.show('Profile saved', 'success');
    } catch (caught) {
      setProfileError(caught as ApiError);
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      setPasswordError(new ApiError(400, 'VALIDATION_ERROR', 'The new passwords do not match.'));
      return;
    }

    setSavingPassword(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      toast.show('Password changed. Sign in again with your new password.', 'success');
      // Changing the password ends every session, including this one.
      await logout();
    } catch (caught) {
      setPasswordError(caught as ApiError);
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="Your profile, password and what is connected." />

      <section className="card p-4 sm:p-5">
        <h2 className="mb-4 text-sm font-semibold text-stone-900">Profile</h2>
        <form onSubmit={saveProfile} className="space-y-4">
          <div>
            <label className="label" htmlFor="profile-name">
              Name
            </label>
            <input
              id="profile-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="profile-email">
              Email
            </label>
            <input id="profile-email" className="input" value={user.email} disabled />
          </div>

          <div>
            <label className="label" htmlFor="profile-timezone">
              Timezone
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="profile-timezone"
                className="input flex-1"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                placeholder="Africa/Lusaka"
                required
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => setTimezone(browserTimezone())}
              >
                Use this device's
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-stone-500">
              Decides when a new day starts for your check-ins.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="profile-week">
              Weeks start on
            </label>
            <select
              id="profile-week"
              className="input sm:w-56"
              value={weekStartsOn}
              onChange={(event) => setWeekStartsOn(Number(event.target.value))}
            >
              <option value={1}>Monday</option>
              <option value={0}>Sunday</option>
            </select>
          </div>

          <ErrorAlert error={profileError} />

          <div className="flex justify-end">
            <Button type="submit" loading={savingProfile}>
              Save profile
            </Button>
          </div>
        </form>
      </section>

      <section className="card p-4 sm:p-5">
        <h2 className="mb-4 text-sm font-semibold text-stone-900">Password</h2>
        <form onSubmit={changePassword} className="space-y-4">
          <div>
            <label className="label" htmlFor="current-password">
              Current password
            </label>
            <input
              id="current-password"
              type="password"
              className="input"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new-password">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                className="input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                placeholder="At least 8 characters"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="confirm-password">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
          </div>

          <p className="text-xs text-stone-500">
            Changing your password signs you out on every device.
          </p>

          <ErrorAlert error={passwordError} />

          <div className="flex justify-end">
            <Button type="submit" loading={savingPassword}>
              Change password
            </Button>
          </div>
        </form>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Subscription plan</h2>
          <p className="text-sm text-stone-500">
            Current tier:{' '}
            <span className="font-medium text-stone-800 capitalize">{user.subscriptionTier}</span>{' '}
            {user.subscriptionTier === 'free'
              ? '($0/month · up to 5 active habits)'
              : user.subscriptionTier === 'plus'
                ? '($9/month · unlimited habits)'
                : '($29/month · unlimited habits + 100-Customer Test)'}
          </p>
        </div>
        <Link to="/plans" className="btn btn-secondary">
          Manage plans
        </Link>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Onboarding profile & dreams</h2>
          <p className="text-sm text-stone-500">
            Update your background, skills, or spoken dream to refresh your Dove schedule.
          </p>
        </div>
        <Link to="/onboarding" className="btn btn-secondary">
          Update profile & dreams
        </Link>
      </section>

      <section className="card flex items-center gap-3 p-4 sm:p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-stone-100 text-stone-700">
          <SlidersHorizontal className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-stone-900">Assistant Engine</h2>
          <p className="text-sm text-stone-500">
            {ai.loading
              ? 'Checking…'
              : ai.error
                ? `Could not verify status (${ai.error.message})`
                : ai.data?.configured
                  ? `Active (${ai.data.model})`
                  : 'Not configured on the server'}
          </p>
        </div>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">API documentation</h2>
          <p className="text-sm text-stone-500">Browse and try every endpoint.</p>
        </div>
        <a href="/docs" target="_blank" rel="noreferrer" className="btn btn-secondary">
          Open docs
          <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      </section>

      <div className="flex justify-end">
        <Button variant="secondary" onClick={() => void logout()}>
          <LogOut className="h-4 w-4" aria-hidden />
          Sign out
        </Button>
      </div>
    </div>
  );
}
