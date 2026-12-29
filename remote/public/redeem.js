(() => {
  const input = document.querySelector('input[name="code"]');
  const msg = document.getElementById('msg');
  const code = input?.value || '';
  if (!code) return;
  fetch('/r/redeem', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ code }),
  }).then(res => {
    if (res.ok) {
      location.replace('/');
    } else if (msg) {
      msg.textContent = 'Eşleştirme kodu geçersiz veya süresi dolmuş. Bilgisayardan yeni QR oluşturun.';
    }
  }).catch(() => {
    if (msg) msg.textContent = 'Sunucuya ulaşılamadı. Aşağıdaki düğmeye dokunarak tekrar deneyin.';
  });
})();
