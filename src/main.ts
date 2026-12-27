const lab = import.meta.env.DEV ? new URLSearchParams(location.search).get('lab') : null;
if (lab) void (await import('./lab/lab')).runLab(lab);
else {
  const start = import('./app').then((m) => m.openApp(document.body));
  if (import.meta.env.DEV) start.then((app) => Object.assign(window, { app, ready: true }), (e: Error) => { Object.assign(window, { failed: e.stack ?? String(e) }); throw e; });
}
