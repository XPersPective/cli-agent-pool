function node(tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

function field(text, control) {
  const label = node('label', text);
  label.className = 'setting-field';
  label.append(control);
  return label;
}

function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Seçilen dosya okunamadı.'));
    reader.readAsDataURL(file);
  });
}

export async function mountWebTransfer(container, { getInfo, save, currentWorkspace = () => '' }) {
  if (!container) return;
  const status = node('p');
  status.setAttribute('role', 'status');
  container.append(status);
  try {
    const info = await getInfo();
    const providers = info.providers;
    const provider = node('select');
    const open = node('a', 'Web sitesini aç');
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    for (const item of providers) {
      const option = node('option', item.label);
      option.value = item.id;
      provider.append(option);
    }
    const updateProvider = () => {
      const url = providers.find(item => item.id === provider.value)?.url;
      if (url) open.href = url;
      else open.removeAttribute('href');
      open.hidden = !url;
    };
    provider.addEventListener('change', updateProvider);
    updateProvider();

    const prompt = node('textarea');
    prompt.rows = 3;
    const copy = node('button', 'İstemi kopyala');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      if (!prompt.value.trim()) { prompt.focus(); return; }
      try {
        await navigator.clipboard.writeText(prompt.value);
        status.textContent = 'İstem kopyalandı. Sağlayıcının sitesine yapıştırın.';
      } catch {
        prompt.focus();
        prompt.select();
        status.textContent = 'İstem seçildi. Cihazınızın kopyalama komutunu kullanın.';
      }
    });

    const workspace = node('input');
    const updateWorkspace = () => { workspace.placeholder = currentWorkspace() || 'Bilgisayardaki proje klasörünün tam yolu'; };
    container.closest('details')?.addEventListener('toggle', updateWorkspace);
    updateWorkspace();
    const name = node('input');
    name.maxLength = 160;
    name.placeholder = 'Metin için varsayılan: yanit.md';
    const output = node('textarea');
    output.rows = 4;
    const file = node('input');
    file.type = 'file';
    file.accept = info.extensions.join(',');
    const submit = node('button', 'Yeni proje dosyası olarak kaydet');
    submit.type = 'button';
    submit.addEventListener('click', async () => {
      const picked = file.files?.[0];
      const base = workspace.value.trim() || currentWorkspace();
      status.textContent = '';
      try {
        if (!base) throw new Error('Önce hedef proje klasörünü belirleyin.');
        if (picked && output.value.trim()) throw new Error('Bir dosya veya yapıştırılmış metin seçin.');
        if (!picked && !output.value.trim()) throw new Error('Sonucu yapıştırın veya indirdiğiniz dosyayı seçin.');
        if (picked && picked.size > info.maxBytes) throw new Error('Dosya 32 MiB sınırını aşıyor.');
        submit.disabled = true;
        const result = await save({
          provider: provider.value,
          workspace: base,
          name: name.value.trim() || picked?.name || 'yanit.md',
          ...(picked ? { base64: await fileBase64(picked) } : { text: output.value }),
        });
        status.textContent = `Kaydedildi: ${result.path}`;
        output.value = '';
        file.value = '';
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
    });

    container.replaceChildren(
      node('p', 'Yalnızca ücretsiz kullanım istiyorsanız sağlayıcının sitesinde ücretsiz hesabı veya modu seçin. Çıktıyı buraya yapıştırın veya indirdiğiniz dosyayı seçin.'),
      field('Web sağlayıcısı', provider), open,
      field('İstem', prompt), copy,
      field('Hedef proje klasörü', workspace), field('Dosya adı', name),
      field('Web çıktısı', output), field('İndirilen dosya (32 MiB)', file), submit, status,
    );
  } catch (error) { status.textContent = error.message; }
}
