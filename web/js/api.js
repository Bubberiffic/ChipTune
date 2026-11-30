// Talks to the local ChipTune.exe backend (files live next to the exe).
const token = new URLSearchParams(location.search).get('t') || sessionStorage.getItem('mmToken') || '';
if (token) sessionStorage.setItem('mmToken', token);

async function call(method, path, body, type) {
  const headers = { 'X-MM-Token': token };
  if (type) headers['Content-Type'] = type;
  const r = await fetch(path, { method, headers, body });
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
}

export const api = {
  async info() { return call('GET', '/api/info'); },
  async list() { return call('GET', '/api/projects'); },
  async load(name) { return call('GET', '/api/project?name=' + encodeURIComponent(name)); },
  async save(name, data) { return call('POST', '/api/project?name=' + encodeURIComponent(name), JSON.stringify(data), 'application/json'); },
  async exportWav(name, blob) { return call('POST', '/api/export?name=' + encodeURIComponent(name), blob, 'audio/wav'); },
  async openLink(to) { return call('POST', '/api/link?to=' + encodeURIComponent(to)); },
  async reveal(what, name) { return call('POST', '/api/reveal?what=' + what + (name ? '&name=' + encodeURIComponent(name) : '')); },
  async getSettings() { return call('GET', '/api/settings'); },
  async saveSettings(s) { return call('POST', '/api/settings', JSON.stringify(s), 'application/json'); },
  async samples() { return call('GET', '/api/samples'); },
  async sampleData(name) {
    const r = await fetch('/api/sample?name=' + encodeURIComponent(name), { headers: { 'X-MM-Token': token } });
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.arrayBuffer();
  },
  async uploadSample(name, blob) { return call('POST', '/api/sample?name=' + encodeURIComponent(name), blob, 'application/octet-stream'); },
  async soundfonts() { return call('GET', '/api/soundfonts'); },
  async soundfontData(name) {
    const r = await fetch('/api/soundfont?name=' + encodeURIComponent(name), { headers: { 'X-MM-Token': token } });
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.arrayBuffer();
  },
  async uploadSoundfont(name, blob) { return call('POST', '/api/soundfont?name=' + encodeURIComponent(name), blob, 'application/octet-stream'); },
  heartbeat() { fetch('/api/heartbeat', { method: 'POST', headers: { 'X-MM-Token': token } }).catch(() => {}); },
  bye() { try { navigator.sendBeacon('/api/bye?t=' + encodeURIComponent(token)); } catch (e) { /* */ } },
};
