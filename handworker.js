// handworker.js - finds hands in camera pictures, away from the game so it does not slow it down. The pictures are only looked at here:
// this worker may talk to nothing but the game's own site, so neither they nor any statistics of the library leave the device.
const own = self.location.origin, get = self.fetch.bind(self);
self.fetch = (r, o) => { const u = new URL(typeof r === 'string' ? r : r.url || String(r), self.location.href); return u.origin === own || u.protocol === 'blob:' || u.protocol === 'data:' ? get(r, o) : Promise.resolve(new Response('{}', { status: 200 })); };
let L = null, last = 0;

async function start(base) {
  const say = (text) => self.postMessage({ say: text }); say('Loading the hand tracking'); const M = await import(new URL('vision_bundle.mjs', base).href), r = await get(new URL('hand_landmarker.task', base).href); if (!r.ok) throw new Error(`model ${r.status}`);
  const all = +r.headers.get('content-length') || 7819105, parts = []; let n = 0; const R = r.body.getReader(); for (;;) { const { done, value } = await R.read(); if (done) break; parts.push(value); n += value.length; say(`Loading the hand tracking, ${Math.min(99, Math.round(n / all * 100))}%`); }
  const model = new Uint8Array(n); n = 0; for (const p of parts) { model.set(p, n); n += p.length; } say('Starting the hand tracking'); const files = { wasmLoaderPath: new URL('vision_wasm_module_internal.js', base).href, wasmBinaryPath: new URL('vision_wasm_module_internal.wasm', base).href };
  const make = (delegate) => M.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  let how = 'GPU'; try { L = await make('GPU'); } catch (e) { how = 'CPU'; console.warn('hands: no graphics chip', e && e.message); L = await make('CPU'); } self.postMessage({ ready: how });
}

self.onmessage = async (e) => {
  const d = e.data; if (d.start) { try { await start(d.start); } catch (x) { self.postMessage({ fail: String((x && x.message) || x) }); } return; } if (d.stop) { if (L) L.close(); L = null; self.close(); return; } if (!d.pic) return; if (!L) { d.pic.close(); return; }
  const t0 = performance.now(), t = last = Math.max(last + 1, Math.round(d.t)); let r = null; try { r = L.detectForVideo(d.pic, t); } catch (x) { console.warn('hands', x && x.message); } const w = d.pic.width, h = d.pic.height; d.pic.close(); const H = [];
  if (r) r.landmarks.forEach((P, i) => { const k = (r.handedness || r.handednesses)[i][0], a = new Float32Array(63), b = new Float32Array(63); P.forEach((p, j) => { a[j * 3] = p.x; a[j * 3 + 1] = p.y; a[j * 3 + 2] = p.z; }); r.worldLandmarks[i].forEach((p, j) => { b[j * 3] = p.x; b[j * 3 + 1] = p.y; b[j * 3 + 2] = p.z; }); H.push({ side: k.categoryName === 'Left' ? 'L' : 'R', sure: k.score, a, b }); }); self.postMessage({ H, t: d.t, ms: performance.now() - t0, w, h });
};
