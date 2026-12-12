/* ═══════════════════════════════════════════════════════════════
   In-Depth Engineering Series - Generic Landing Fallback
   Each course ships its own authentic landing module at
   /courses/<slug>/js/landing.js. This fallback only runs if a
   course does not define its own landing.js.
   ═══════════════════════════════════════════════════════════════ */

window.Landing = (() => {
  function render() {
    if (window.Renderer && typeof window.Renderer.renderHome === 'function') {
      return window.Renderer.renderHome();
    }
    return '<p>Loading curriculum data...</p>';
  }

  function mount() {
    return () => {};
  }

  return { render, mount };
})();
