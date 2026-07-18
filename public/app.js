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
function preview(input, image, zone) {
  const file = input.files[0];
  if (!file) { image.hidden = true; zone.classList.remove('has-file'); return; }
  image.src = URL.createObjectURL(file); image.hidden = false; zone.classList.add('has-file');
  zone.querySelector('b').textContent = file.name;
  zone.querySelector('small').textContent = `${(file.size / 1024 / 1024).toFixed(1)} МБ`;
}
async function prepareImage(file) {
  if (!file || file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 135;
  const ctx = canvas.getContext('2d');
  const scale = Math.max(240 / bitmap.width, 135 / bitmap.height);
  const width = bitmap.width * scale, height = bitmap.height * scale;
  ctx.drawImage(bitmap, (240 - width) / 2, (135 - height) / 2, width, height);
  bitmap.close();
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Не удалось уменьшить изображение')), type, .9));
  return new File([blob], file.name.replace(/\.[^.]+$/, type === 'image/png' ? '.png' : '.jpg'), { type });
}
$('#slot0').onchange = () => preview($('#slot0'), $('#preview0'), $('#drop0'));
$('#slot1').onchange = () => preview($('#slot1'), $('#preview1'), $('#drop1'));
$('#uploadImages').onclick = async () => {
  if (!$('#slot0').files[0] && !$('#slot1').files[0]) return toast('Выберите изображение', true);
  const progress = $('#uploadProgress'); const bar = progress.querySelector('i'); const text = progress.querySelector('span');
  progress.hidden = false; bar.style.width = '8%'; text.textContent = 'Подготовка изображения…'; document.querySelectorAll('button').forEach(b => b.disabled = true);
  try {
    const [file0, file1] = await Promise.all([prepareImage($('#slot0').files[0]), prepareImage($('#slot1').files[0])]);
    const form = new FormData();
    if (file0) form.append('slot0', file0);
    if (file1) form.append('slot1', file1);
    form.append('frameDuration', 560 - Number($('#gifSpeed').value));
    form.append('showAfter', $('#showAfter').checked);
    const xhr = new XMLHttpRequest();
    const done = new Promise((resolve, reject) => {
      xhr.upload.onprogress = e => { if (e.lengthComputable && e.loaded < e.total) { bar.style.width = `${8 + e.loaded/e.total*32}%`; text.textContent = `Отправка файла: ${Math.round(e.loaded/e.total*100)}%`; } };
      xhr.upload.onload = () => { progress.classList.add('processing'); bar.style.width='45%'; text.textContent='Обработка и запись — это может занять несколько минут…'; };
      xhr.onload = () => { try { const data=JSON.parse(xhr.responseText); xhr.status<400&&data.ok?resolve(data):reject(new Error(data.error||'Ошибка загрузки')); } catch { reject(new Error('Некорректный ответ сервера')); } };
      xhr.onerror = () => reject(new Error('Соединение с локальным сервером потеряно'));
    });
    xhr.open('POST','/api/images'); xhr.send(form);
    const data = await done; progress.classList.remove('processing'); bar.style.width='100%'; text.textContent='Готово'; render(data.config);
    toast(data.duplicated ? 'Изображение записано в оба слота' : 'Оба изображения загружены');
  } catch(e) { progress.classList.remove('processing'); bar.style.width='0'; text.textContent=e.message; toast(e.message,true); }
  finally { document.querySelectorAll('button').forEach(b => b.disabled=false); setTimeout(()=>progress.hidden=true,3500); }
};
setInterval(() => $('#clock').textContent = new Date().toLocaleTimeString('ru-RU'),1000); refresh();
