import { createRoot } from 'react-dom/client';
import '../../src/platform/theme.css';
import './talk.css';
import './scenes.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(<App />);
