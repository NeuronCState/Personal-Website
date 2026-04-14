// globals-fix.js
// This runs first to ensure all legacy global declarations are captured
// We expose window globally for all subsequent imports
import * as _modules from './modules-alias.js';
