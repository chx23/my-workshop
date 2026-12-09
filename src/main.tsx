import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './platform/theme.css';
import { App } from './App.tsx';
import { loadWorkspace } from './platform/storage.ts';

// Apply persisted theme synchronously before first paint to prevent light/dark flash on reload.
const initialTheme = loadWorkspace().theme;
document.documentElement.dataset.theme = initialTheme;
const metaTheme = document.querySelector('meta[name="theme-color"]');
if (metaTheme) {
  metaTheme.setAttribute('content', initialTheme === 'dark' ? '#0F1419' : '#F7F8FA');
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found in document.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
