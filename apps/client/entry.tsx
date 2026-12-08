import { createRoot } from 'react-dom/client';
import { App } from './App';

declare const __JELLY_TOWN_PRODUCTION__: boolean;
declare const __JELLY_TOWN_OFFICIAL_HREF__: string;

const root = document.getElementById('root');
if (root) createRoot(root).render(
  <App production={__JELLY_TOWN_PRODUCTION__} officialHref={__JELLY_TOWN_OFFICIAL_HREF__} />,
);
