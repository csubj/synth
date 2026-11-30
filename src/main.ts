import { startInstrument } from './app';
import './style.css';

const handles = startInstrument(document);

// Expose the handles for diagnostics (and for browser smoke tests).
(globalThis as { crystalInstrument?: unknown }).crystalInstrument = handles;
