// display font switch for comparison: ?font=butterfly|henny|chewy (default Fredoka)
const f = new URLSearchParams(location.search).get('font'); if (f) document.documentElement.dataset.font = f;
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
if (!import.meta.env.VITE_LITE) import('./fonts.css');

createRoot(document.getElementById('root')!).render(<App />);
