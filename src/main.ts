import './style.css';
import { renderJobs } from './pages/jobs';
import { renderLedger } from './pages/ledger';
import { renderThatch } from './pages/thatch';
import { renderWeather } from './pages/weather';
import { initScene } from './scene3d';
import { canvas, registerPage, switchTab } from './ui';

initScene(canvas);

registerPage('jobs', renderJobs);
registerPage('thatch', renderThatch);
registerPage('weather', renderWeather);
registerPage('ledger', renderLedger);

document.querySelectorAll('#tabs .tab').forEach((t) => {
  t.addEventListener('click', () => {
    const id = (t as HTMLElement).dataset.tab;
    if (id) switchTab(id);
  });
});

switchTab('jobs');
