export default {
  base: './', // so dist/ works from any folder on a web server
  server: { port: 5173, strictPort: true },
  build: {
    chunkSizeWarningLimit: 800, // three.js alone is ~600 kB
    rolldownOptions: { input: ['index.html', 'boq.html'] }, // two pages: 3D viewer and BOQ
  },
};
