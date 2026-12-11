import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import App from './App';
import './index.css';
// Scoped styles for the Swishy UI player (One Card explainer). Required once,
// at the app root — the component does not import it itself.
import './styles/swishyui.css';

const root = document.getElementById('root');
if (!root) throw new Error('The #root element is missing from index.html');

const clerkPublishableKey = (
  (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined) ?? ''
).trim();

createRoot(root).render(
  <StrictMode>
    {clerkPublishableKey ? (
      <ClerkProvider publishableKey={clerkPublishableKey} afterSignOutUrl="/login">
        <App />
      </ClerkProvider>
    ) : (
      <App />
    )}
  </StrictMode>,
);
