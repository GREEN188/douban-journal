// A local file can have its own storage area. Carry only the palette across the two reports.
function journalTheme(link) {
  const themes = [['lime','青柠蜜桃'],['petal','花信奶黄'],['sky','薄荷晴空'],
                  ['island','晴日小岛'],['latte','海盐拿铁']];
  const key = 'douban-theme:' + new URL('.', location.href).pathname;
  const control = document.createElement('label');
  control.className = 'journal-theme';
  const menu = document.createElement('select');
  menu.setAttribute('aria-label','手账配色');
  menu.title = '手账配色';
  for (const [id, name] of themes) menu.add(new Option(name, id));
  control.append(menu);
  const target = link.getAttribute('href');
  function apply(value) {
    const id = themes.some(([k]) => k === value) ? value : themes[0][0];
    document.documentElement.dataset.theme = menu.value = id;
    link.href = target + '#theme=' + id;
  }
  function choose(value) {
    apply(value);
    try { localStorage.setItem(key, menu.value); } catch { /* The menu also works without storage. */ }
  }
  function restore() {
    let value;
    try { value = localStorage.getItem(key); } catch {}
    apply(value);
  }
  if (location.hash.startsWith('#theme=')) {
    choose(location.hash.slice(7));
    try { history.replaceState(null, '', location.href.split('#')[0]); } catch {}
  } else restore();
  menu.onchange = () => choose(menu.value);
  addEventListener('pageshow', event => { if (event.persisted) restore(); });
  addEventListener('storage', event => { if (event.key === key) apply(event.newValue); });
  return control;
}
