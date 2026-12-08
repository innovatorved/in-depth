/* SM-2 Spaced Repetition engine alias (integrated with window.DashboardController) */
window.SRS = { open: () => window.App?.navigateToDashboard?.('srs') || window.App?.navigate?.(typeof window.courseUrl === 'function' ? window.courseUrl('/dashboard/srs/') : '/dashboard/srs/') };
