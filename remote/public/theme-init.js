(() => {
  let saved = null;
  try { saved = localStorage.getItem('remote-color-scheme'); } catch { /* storage blocked */ }
  const value = (saved === 'dark' || saved === 'light' || saved === 'light dark') ? saved : 'dark';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = value;
})();
