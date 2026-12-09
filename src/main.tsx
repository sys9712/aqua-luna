/**
 * React 渲染行程進入點（main.tsx）
 *
 * 用途說明：
 * - 依據 Electron 主行程開啟視窗時傳入的 URL Hash（`#/studio`、`#/bubble`、
 *   `#/countdown`、`#/region`、`#/floating-bar`）分發至對應的獨立視窗元件。
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { BubblePage } from './pages/BubblePage';
import { CountdownPage } from './pages/CountdownPage';
import { FloatingBarPage } from './pages/FloatingBarPage';
import { RegionSelectorPage } from './pages/RegionSelectorPage';
import { StudioPage } from './pages/StudioPage';

function RootRouter(): React.ReactElement {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();

  switch (hash) {
    case 'bubble':
      return <BubblePage />;
    case 'countdown':
      return <CountdownPage />;
    case 'region':
      return <RegionSelectorPage />;
    case 'floating-bar':
      return <FloatingBarPage />;
    default:
      return <StudioPage />;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootRouter />
  </React.StrictMode>
);
