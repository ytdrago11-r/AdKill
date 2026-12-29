function showMinimalToast(label, canUndo = false) {
  let toast = document.getElementById('ninja-skip-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'ninja-skip-toast';
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '76px',
      right: '24px',
      background: 'rgba(9, 11, 16, 0.92)',
      backdropFilter: 'blur(12px)',
      color: '#f8fafc',
      border: '1px solid rgba(56, 189, 248, 0.35)',
      padding: '7px 14px',
      borderRadius: '999px',
      fontSize: '12px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Inter", sans-serif',
      fontWeight: '500',
      zIndex: '2147483647',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      transition: 'opacity 0.2s ease'
    });
    document.body.appendChild(toast);
  }

  toast.replaceChildren();

  const dot = document.createElement('span');
  dot.style.color = '#38bdf8';
  dot.textContent = '●';

  const text = document.createElement('span');
  text.textContent = `Skipped ${label}`;

  toast.appendChild(dot);
  toast.appendChild(text);

  if (canUndo) {
    const undoBtn = document.createElement('button');
    undoBtn.textContent = 'Undo';
    Object.assign(undoBtn.style, {
      background: 'rgba(56, 189, 248, 0.2)',
      border: 'none',
      color: '#38bdf8',
      padding: '2px 8px',
      borderRadius: '999px',
      fontSize: '11px',
      fontWeight: '600',
      cursor: 'pointer'
    });
    undoBtn.onclick = undoLastSkip;
    toast.appendChild(undoBtn);
  }

  toast.style.pointerEvents = canUndo ? 'auto' : 'none';
  toast.style.opacity = '1';
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.pointerEvents = 'none';
  }, 3200);
}
