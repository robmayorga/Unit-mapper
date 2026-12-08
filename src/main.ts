import './style.css';
import { startApp } from './app';

const root = document.getElementById('app');
if (!root) throw new Error('Missing app root');
void startApp();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => reg.update());
  });
}
