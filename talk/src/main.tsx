import { TALK_ORIGIN } from './config.ts';
import { createRoot } from 'react-dom/client';
import '../../src/platform/theme.css';
import './talk.css';
import './scenes.css';
import { App } from './App.tsx';
import { onTalkOrigin } from './pilot/game.ts';

const root = createRoot(document.getElementById('root')!);
if (onTalkOrigin()) root.render(<App />);
else
  // Opening the talk resets the game's saves on this origin: refuse anywhere but the talk's own origins.
  root.render(
    <p style={{ margin: '20vh auto', maxWidth: 720, fontSize: 24, lineHeight: 1.6, color: '#e9eef5' }}>
      请访问 {TALK_ORIGIN}/ 或运行 npm run talk 在本机 5300–5309 端口打开。为保护游戏存档，此地址已停用演示。
    </p>,
  );
