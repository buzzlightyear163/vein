import './style.css';
import { CONFIG } from './config.js';
for (const el of document.querySelectorAll('[data-buy]')) el.href = CONFIG.ca ? `https://pump.fun/coin/${CONFIG.ca}` : 'https://pump.fun';
