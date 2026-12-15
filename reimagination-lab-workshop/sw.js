/* Reimagination Lab workshop: the saved copy for a facilitator's device.

   What this is: a small script the browser keeps for this one page. It saves the page, its
   pictures, its fonts and the shared kit on the device, so the deck still opens and plays
   when the internet drops. Only the facilitator's views ask for it. Phones never do.

   The rules it follows:
   1. The page itself always comes from the network when there is one, and never from the
      browser's own short-lived copy. The saved page is used only when the network fails, or
      when it takes longer than WAIT_MS and a saved page exists.
   2. Pictures and fonts come from the saved copy first. Every picture's address ends in a short
      code made from its contents, so a picture that changes is fetched fresh.
   3. Requests to the pt worker are never touched. Nothing a person types is saved here.
   4. Each version of the page has its own VERSION. A new version throws the old copy away.
   5. If the page is taken down (the network answers 404 or 410), the saved copy is deleted too.

   To switch it off for everyone: publish this file with OFF set to true. Each device removes
   its copy the next time it opens the page. One person can remove theirs by adding ?nosw to
   the page's address.

   This file is made by the same build as the page. VERSION changes whenever the page or a
   picture changes. */
var VERSION = "893b9c8196", OFF = false, WAIT_MS = 4000, SHARE_MS = 30000;
var CACHE = "rlw-" + VERSION, SCOPE = self.registration.scope, HERE = self.location.origin, going = {};

self.addEventListener("install", function () { self.skipWaiting(); });

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("rlw-") === 0 && (OFF || k !== CACHE); }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return OFF ? self.registration.unregister() : self.clients.claim(); }));
});

/* which kind of file an address is: the page, a picture, the shared kit, a font, or none of ours */
function kindOf(u) {
  var p = u.origin + u.pathname;
  if (u.origin === HERE) {
    if (p === SCOPE || p === SCOPE + "index.html") return "page";
    if (p.indexOf(SCOPE + "img/") === 0) return "pic";
    if (u.pathname.indexOf("/pt/assets/") === 0) return "kit";
    return "";
  }
  return u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com" ? "font" : "";
}
/* the name a file is saved under. A picture keeps the short code on its address (img/dawn.jpg?h=1a2b3c4d): the code
   is made from the picture's contents, so a changed picture is a new name and the old one is never shown for it. */
function keyOf(u, kind) { return kind === "page" ? SCOPE : kind === "font" ? u.href : kind === "pic" ? u.origin + u.pathname + u.search : u.origin + u.pathname; }

/* Fetch one address and keep it.
   The page and the kit are asked for with cache "no-store": the browser's own ten-minute copy is skipped, so what is
   shown and what is kept is what the server has now. Each time the page is opened it gets its own fresh try, and a
   request that is stuck never holds up the next one.
   Pictures and fonts may come from the browser's own copy (a picture's address changes when the picture does), and two
   askers for the same one share a download, unless it has been going for longer than SHARE_MS and is probably stuck. */
function keep(c, key, req, kind) {
  var share = kind === "pic" || kind === "font", g = share ? going[key] : null;
  if (!g || Date.now() - g.at > SHARE_MS) {
    g = { at: Date.now() };
    g.p = (share ? fetch(req) : fetch(req, { cache: "no-store" })).then(function (r) {
      if (going[key] === g) delete going[key];
      if (r && (r.status === 404 || r.status === 410) && key === SCOPE) return caches.delete(CACHE).then(function () { return r; }, function () { return r; });
      if (r && r.ok) return c.put(key, r.clone()).then(function () { return r; }, function () { return r; });
      return r;
    }, function (err) { if (going[key] === g) delete going[key]; throw err; });
    if (share) going[key] = g;
  }
  return g.p.then(function (r) { return r.clone(); });
}
function netFirst(req, key, kind) {
  return caches.open(CACHE).then(function (c) {
    return c.match(key).then(function (saved) {
      var net = keep(c, key, req, kind);
      if (!saved) return net;
      var slow = new Promise(function (done) { setTimeout(function () { done(null); }, WAIT_MS); });
      return Promise.race([net, slow]).then(function (r) { return r && (r.ok || r.status === 404 || r.status === 410) ? r : saved; }, function () { return saved; });
    });
  });
}
function savedFirst(req, key, kind) {
  return caches.open(CACHE).then(function (c) {
    return c.match(key).then(function (saved) {
      if (!saved) return keep(c, key, req, kind);
      if (kind === "font") keep(c, key, req, kind).catch(function () {});
      return saved;
    });
  });
}

self.addEventListener("fetch", function (e) {
  try {
    var req = e.request;
    if (OFF || req.method !== "GET") return;
    var u = new URL(req.url), kind = kindOf(u);
    if (!kind) return;
    var key = keyOf(u, kind);
    if (kind === "page" || kind === "kit") e.respondWith(netFirst(req, key, kind));
    else e.respondWith(savedFirst(req, key, kind));
  } catch (err) {}
});

/* the page sends the list of what a whole session needs; anything missing is fetched and kept, three at a time */
self.addEventListener("message", function (e) {
  var d = e.data || {}, from = e.source;
  if (OFF || !d.save || !d.save.length) return;
  e.waitUntil(caches.open(CACHE).then(function (c) {
    var list = [], i = 0;
    d.save.slice(0, 300).forEach(function (s) { try { var u = new URL(s, SCOPE), k = kindOf(u); if (k && k !== "font") list.push({ key: keyOf(u, k), kind: k }); } catch (err) {} });
    function one() {
      if (i >= list.length) return Promise.resolve();
      var it = list[i++];
      return c.match(it.key).then(function (hit) { return hit || keep(c, it.key, new Request(it.key), it.kind); }).then(function () {}, function () {}).then(one);
    }
    return Promise.all([one(), one(), one()]).then(function () {
      return Promise.all(list.map(function (it) { return c.match(it.key); }));
    }).then(function (hits) {
      var n = hits.filter(Boolean).length;
      try { if (from) from.postMessage({ saved: n, of: list.length, version: VERSION }); } catch (err) {}
    });
  }));
});
