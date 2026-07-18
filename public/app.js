const $ = (s) => document.querySelector(s);
const state = { effects: [], config: null };
const fixedPaletteEffects = new Set([0, 3, 4, 11, 12, 17, 18]);

function toast(message, error = false) {
  const el = $('#toast'); el.textContent = message; el.className = error ? 'show error' : 'show';
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.className = '', 3000);
}
async function request(path, options) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await res.json(); if (!res.ok || !data.ok) throw new Error(data.error || 'Ошибка запроса'); return data;
}
function hex(rgb) { return '#' + ['red','green','blue'].map(k => (rgb?.[k] ?? 255).toString(16).padStart(2,'0')).join(''); }
function rgb(value) { return { red:parseInt(value.slice(1,3),16), green:parseInt(value.slice(3,5),16), blue:parseInt(value.slice(5,7),16) }; }
function updateColorAvailability() {
  const effect = +$('#effect').value;
  const rainbow = $('#rainbow').checked;
  const unavailable = fixedPaletteEffects.has(effect) || rainbow;
  $('#color').disabled = unavailable;
  $('#colorLabel').classList.toggle('disabled', unavailable);
  $('#colorHint').hidden = !unavailable;
  $('#colorHint').textContent = rainbow
    ? 'В радужном режиме клавиатура использует встроенную палитру.'
    : effect === 0
      ? 'Подсветка выключена — выбор цвета не используется.'
      : 'У этого эффекта встроенная палитра — прошивка клавиатуры игнорирует выбранный цвет.';
}
function render(config) {
  state.config = config; const u = config.underglow;
  const uiSpeed = 9 - u.speed;
  $('#effect').value = u.effect; $('#brightness').value = u.brightness; $('#speed').value = uiSpeed;
  $('#rainbow').checked = Boolean(u.rainbow);
  $('#color').value = hex(u.hue); document.querySelector(`input[name=direction][value="${u.orientation}"]`).checked = true;
  $('#currentEffect').textContent = state.effects[u.effect] || `Эффект ${u.effect}`;
  const tempo = uiSpeed >= 7 ? 'быстро' : uiSpeed <= 2 ? 'медленно' : 'средне';
  const brightness = u.brightness >= 7 ? 'яркая' : u.brightness <= 2 ? 'тусклая' : 'средняя';
  $('#currentMeta').textContent = `Яркость ${brightness} · Скорость ${tempo} · ${u.rainbow ? 'Радужный режим' : $('#color').value.toUpperCase()}`;
  $('#glow').style.background = u.brightness ? (u.rainbow ? 'conic-gradient(#ff4d4d,#ffe34d,#55ff88,#52d9ff,#9c5cff,#ff4d9d,#ff4d4d)' : $('#color').value) : '#252a34';
  $('#glow').style.boxShadow = u.brightness ? `0 0 ${20+u.brightness*5}px ${u.rainbow?'#73dcff88':$('#color').value+'88'}` : 'none';
  updateColorAvailability();
}
async function refresh() {
  try {
    const data = await request('/api/status'); state.effects = data.effects;
    if (!$('#effect').options.length) data.effects.forEach((name,i) => $('#effect').add(new Option(`${String(i).padStart(2,'0')} · ${name}`,i)));
    $('#device').classList.add('online'); $('#device span').textContent = data.info.product || 'GMK87 подключена'; render(data.config);
  } catch (e) { $('#device').classList.remove('online'); $('#device span').textContent = 'Клавиатура недоступна'; toast(e.message,true); }
}
async function busy(action, success) {
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  try { const data = await action(); if (data.config) render(data.config); toast(success); }
  catch(e) { toast(e.message,true); }
  finally { document.querySelectorAll('button').forEach(b => b.disabled = false); }
}
$('#apply').onclick = () => busy(() => request('/api/lighting',{method:'POST',body:JSON.stringify({underglow:{effect:+$('#effect').value,brightness:+$('#brightness').value,speed:9-Number($('#speed').value),orientation:+document.querySelector('input[name=direction]:checked').value,rainbow:+$('#rainbow').checked,hue:rgb($('#color').value)}})}),'Настройки применены');
document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => busy(() => request(`/api/preset/${b.dataset.preset}`,{method:'POST'}),`Профиль «${b.querySelector('b').textContent}» включён`));
$('#syncTime').onclick = () => busy(() => request('/api/time',{method:'POST'}),'Часы синхронизированы');
$('#refresh').onclick = refresh;
$('#effect').onchange = updateColorAvailability;
$('#rainbow').onchange = updateColorAvailability;
setInterval(() => $('#clock').textContent = new Date().toLocaleTimeString('ru-RU'),1000); refresh();
