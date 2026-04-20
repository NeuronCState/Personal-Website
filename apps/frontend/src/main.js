// Vite entry point — imports all app modules
import '../js/main.js';
import '../js/modern.js';
import '../js/motion.js';
import '../js/pages.js';
import '../js/blog.js';
import '../js/graphql-client.js';
import '../js/zectrix.js';

// GPU renderer: WebGPU + WebGL fallback + render loop (Vite-managed)
import './gpu/bridge.js';
