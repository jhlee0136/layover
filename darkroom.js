// 필름 한 롤: 24장을 다 찍을 때까지 사진을 보여 주지 않고 폰 안에 모아 둔다.
// 사진은 이 폰의 IndexedDB에만 있다. iPhone에서도 안전하도록 Blob 대신 바이트로 넣는다.
export const ROLL = 24;

const wrap = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
let opening;
const open = () => (opening ??= new Promise((ok, no) => {
  const req = indexedDB.open('layover', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('photos'); req.result.createObjectStore('thumbs'); };
  req.onsuccess = () => {
    req.result.onclose = () => { opening = null; }; // iPhone은 쉬는 동안 연결을 끊기도 한다
    ok(req.result);
  };
  req.onerror = () => no(req.error);
}).catch((e) => { opening = null; throw e; }));

async function run(kind, work) {
  const start = async () => (await open()).transaction(['photos', 'thumbs'], kind);
  const tx = await start().catch(() => { opening = null; return start(); }); // 끊긴 연결이면 다시 연다
  const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); });
  const result = await Promise.all([work(tx.objectStore('photos'), tx.objectStore('thumbs')), done]);
  return result[0];
}

const image = (buf) => new Blob([buf], { type: 'image/jpeg' });
export const roll = {
  keys: () => run('readonly', (photos) => wrap(photos.getAllKeys())),
  async add(key, file, thumb) {
    const [full, small] = await Promise.all([file.arrayBuffer(), thumb.arrayBuffer()]);
    await run('readwrite', (photos, thumbs) => Promise.all([wrap(photos.put({ name: file.name, full }, key)), wrap(thumbs.put(small, key))]));
  },
  thumb: async (key) => image(await run('readonly', (_, thumbs) => wrap(thumbs.get(key)))),
  async file(key) {
    const { name, full } = await run('readonly', (photos) => wrap(photos.get(key)));
    return new File([full], name, { type: 'image/jpeg' });
  },
  clear: () => run('readwrite', (photos, thumbs) => Promise.all([wrap(photos.clear()), wrap(thumbs.clear())])),
};
