import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
// The Swishy scenes bring their own scoped styles; imported once, here.
import './styles/swishyui.css';
import './styles/tokens.css';

// Support old recovery emails without retaining the credential in router history.
const recoveryUrl = new URL(window.location.href);
if (
  ['/', '/reset-password'].includes(recoveryUrl.pathname) &&
  recoveryUrl.searchParams.has('resetToken')
) {
  const token = recoveryUrl.searchParams.get('resetToken') ?? '';
  recoveryUrl.pathname = '/reset-password';
  recoveryUrl.searchParams.delete('resetToken');
  recoveryUrl.hash = new URLSearchParams({ token }).toString();
  window.history.replaceState(
    window.history.state,
    '',
    recoveryUrl.pathname + recoveryUrl.search + recoveryUrl.hash,
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
