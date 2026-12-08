/* Architecture & Algorithm Selection Blueprint alias */
window.Blueprint = { open: () => window.App?.navigateToSandbox?.() || window.App?.navigate?.(typeof window.courseUrl === 'function' ? window.courseUrl('/sandbox/') : '/sandbox/') };
