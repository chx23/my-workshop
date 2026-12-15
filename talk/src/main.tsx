import { createRoot } from 'react-dom/client';
import '../../src/platform/theme.css';
import './talk.css';
import './scenes.css';
import { App } from './App.tsx';
import { onTalkPort } from './pilot/game.ts';

const root = createRoot(document.getElementById('root')!);
if (onTalkPort()) root.render(<App />);
else
  // Opening the talk resets the game's saves on this origin: refuse anywhere but the talk's own ports.
  root.render(
    <p style={{ margin: '20vh auto', maxWidth: 720, fontSize: 24, lineHeight: 1.6, color: '#e9eef5' }}>
      汇报页只能在 5300–5309 端口打开（例如 npm run talk）。它启动时会重置这个地址下的游戏存档，不能和平时玩游戏的地址共用。
    </p>,
  );
