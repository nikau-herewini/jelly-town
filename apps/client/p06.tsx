import { createRoot } from 'react-dom/client';
import { App } from './App';

declare const __P06_OFFICIAL_HREF__: string;

const root = document.getElementById('root');
if (root) createRoot(root).render(<App officialHref={__P06_OFFICIAL_HREF__} />);
