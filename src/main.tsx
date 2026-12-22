import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import './styles/session.css';
import './styles/home.css';
import './styles/learn.css';
import './styles/practice.css';
import './styles/ai.css';
import './styles/me.css';
import './styles/pet-ui.css';
// last: the "크리스마스 에디션" overrides (inert unless <html data-skin="christmas">)
import './styles/skin-christmas.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
