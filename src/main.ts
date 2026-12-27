const lab = new URLSearchParams(location.search).get('lab');
if (lab && import.meta.env.DEV) void (await import('./lab/lab')).runLab(lab);
else { const app = await (await import('./app')).openApp(document.body); if (import.meta.env.DEV) Object.assign(window, { app, ready: true }); }
