// İçeriği data/ klasöründeki JSON dosyalarından okuyup sayfaya yerleştirir.

const GENRES = {
  siir: "Şiir",
  oyku: "Öykü",
  deneme: "Deneme",
  cocuk: "Çocuk",
  gezi: "Gezi-gözlem",
  derleme: "Derleme",
  soylesi: "Söyleşi",
};

const SLIDE_SECONDS = 7;

// data/site.json → imzali_kitap: true ise kitaplarda "İmzalı iste" bağlantısı görünür (2026-12-08'den beri kapalı; README).
let signedBooks = false;

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} okunamadı (${response.status})`);
  return response.json();
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    // Boş alt metni (süs görseli) korunur; diğer boş değerler atlanır.
    if (value === undefined || value === null || value === false || (value === "" && key !== "alt")) continue;
    if (key === "text") node.textContent = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of [].concat(children)) {
    if (child) node.append(child);
  }
  return node;
}

/* Türkçe heceleme: uzun sözcüklere hece sınırlarında görünmez yumuşak tire (U+00AD) koyar.
   Tarayıcı sözcüğü yalnız satır sonuna sığmazsa ve yalnız bu noktalardan böler ("Afyon-karahisar" gibi);
   rastgele harften kesmez. Kural: ünlüden önceki ünsüz yeni heceyi başlatır; yan yana iki ünlü ayrılır.
   Satır başında/sonunda tek harf kalmasın diye ilk ve son iki harfte bölünmez. */
const VOWELS = "aeıioöuüâîûAEIİOÖUÜÂÎÛ";
const isVowel = (ch) => VOWELS.includes(ch);
const SOFT_HYPHEN = String.fromCharCode(0xad);
function hyphenateWord(word) {
  if (word.length < 7) return word;
  let out = word[0];
  let seenVowel = isVowel(word[0]);
  for (let i = 1; i < word.length; i++) {
    const ch = word[i];
    const next = word[i + 1];
    // ünsüz + ünlü yeni hece başlatır (öncesinde en az bir ünlü olmalı: "Trabzon" T-r'den bölünmez)
    const startsSyllable = seenVowel && !isVowel(ch) && next !== undefined && isVowel(next);
    const vowelPair = isVowel(ch) && isVowel(word[i - 1]);
    if ((startsSyllable || vowelPair) && i >= 2 && word.length - i >= 2) out += SOFT_HYPHEN;
    out += ch;
    if (isVowel(ch)) seenVowel = true;
  }
  return out;
}
const LETTERS = /[A-Za-zÇĞİÖŞÜÂÎÛçğıöşüâîû]+/g;

/* Yalnız kutuya sığmayan sözcükler hecelenir; sığan sözcük hiç bölünmez ("Tünelleri" bütün kalır).
   Ölçüm yazının kendi yazı tipiyle yapılır; ekran boyu değişince yeniden hesaplanır. */
const fitNodes = new Map();
const measureCtx = document.createElement("canvas").getContext("2d");
function fitText(node, text) {
  fitNodes.set(node, text);
  const style = getComputedStyle(node);
  measureCtx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const max = node.clientWidth * 0.98;
  node.textContent = !max ? text : text.replace(/\S+/g, (token) =>
    measureCtx.measureText(token).width > max ? token.replace(LETTERS, hyphenateWord) : token);
}
function refitAll() {
  for (const [node, text] of fitNodes) {
    if (node.isConnected) fitText(node, text);
    else fitNodes.delete(node);
  }
}
let refitTimer;
window.addEventListener("resize", () => { clearTimeout(refitTimer); refitTimer = setTimeout(refitAll, 150); });
document.fonts?.ready.then(refitAll);
/* Liste sayfaya eklendikten sonra çağrılır: [data-fit] ögelerini sığdırır. */
function fitWithin(root) {
  for (const node of root.querySelectorAll("[data-fit]")) fitText(node, node.dataset.fit);
}

function coverOf(work, alt) {
  return work.kapak
    ? el("img", { src: work.kapak, alt: alt ?? `${work.baslik} kitabının kapağı`, loading: "lazy" })
    : el("div", { class: "cover-fallback", "aria-hidden": "true", text: work.baslik });
}

/* Ana sayfa vitrini: kendiliğinden kayar; üzerine gelince, odaklanınca ya da durdurulunca bekler. */
async function initShowcase() {
  const root = document.querySelector("[data-showcase]");
  if (!root) return;
  const { slaytlar } = await loadJson("data/vitrin.json");
  const track = root.querySelector(".slides");
  const dots = root.querySelector(".dots");
  const toggle = root.querySelector("[data-toggle]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const slides = slaytlar.map((s, i) => {
    let media;
    if (s.gorseller.length > 1) {
      media = el("div", { class: "fan" }, s.gorseller.map((src) => el("img", { src, alt: "" })));
    } else if (s.kemer) {
      media = el("div", { class: "arch-frame single" }, el("div", { class: "arch", style: "height:100%" }, el("img", { src: s.gorseller[0], alt: "" })));
    } else {
      media = el("img", { class: "cover-img", src: s.gorseller[0], alt: `${s.baslik} kitabının kapağı` });
    }
    return el("article", { class: "slide", "aria-roledescription": "slayt", "aria-label": `${i + 1} / ${slaytlar.length}: ${s.baslik}` }, [
      el("div", {}, [
        el("p", { class: "slide-label", text: s.etiket }),
        // Başlık etiketi değil: sayfanın ana başlığı (h1) banttan sonra geliyor; slayt adı aria-label'da.
        el("p", { class: "slide-title", text: s.baslik }),
        el("p", { class: "slide-sub", text: s.altbaslik }),
        el("p", { class: "slide-text", text: s.metin }),
        el("a", { class: "button", href: s.dugme.adres, text: s.dugme.metin }),
      ]),
      el("div", { class: "slide-media" }, media),
    ]);
  });
  track.replaceChildren(...slides);

  const dotButtons = slides.map((_, i) =>
    el("button", { type: "button", "aria-label": `${i + 1}. slayta git` })
  );
  dots.replaceChildren(...dotButtons);

  let current = 0;
  let timer = null;
  let paused = reduceMotion;

  function show(index) {
    current = (index + slides.length) % slides.length;
    slides.forEach((s, i) => {
      s.classList.toggle("is-active", i === current);
      s.toggleAttribute("inert", i !== current);
    });
    dotButtons.forEach((d, i) => d.setAttribute("aria-current", i === current ? "true" : "false"));
  }
  function stop() { clearInterval(timer); timer = null; }
  function start() {
    stop();
    if (!paused && slides.length > 1) timer = setInterval(() => show(current + 1), SLIDE_SECONDS * 1000);
  }
  function setPaused(value) {
    paused = value;
    toggle.setAttribute("aria-label", paused ? "Kaydırmayı başlat" : "Kaydırmayı durdur");
    toggle.textContent = paused ? "▶" : "❚❚";
    paused ? stop() : start();
  }

  dotButtons.forEach((d, i) => d.addEventListener("click", () => { show(i); start(); }));
  root.querySelector("[data-prev]").addEventListener("click", () => { show(current - 1); start(); });
  root.querySelector("[data-next]").addEventListener("click", () => { show(current + 1); start(); });
  toggle.addEventListener("click", () => setPaused(!paused));
  root.addEventListener("mouseenter", stop);
  root.addEventListener("mouseleave", start);
  root.addEventListener("focusin", stop);
  root.addEventListener("focusout", start);

  show(0);
  setPaused(paused);
}

/* Ana sayfa kitaplığı: en yeni kitaplar */
async function initShelf() {
  const list = document.querySelector("[data-shelf]");
  if (!list) return;
  const { eserler } = await loadJson("data/eserler.json");
  // data-shelf="0" → kapağı olan bütün kitaplar
  const count = Number(list.dataset.shelf) || Infinity;
  for (const work of eserler.filter((w) => w.kapak).slice(0, count)) {
    list.append(
      el("li", { class: "book" }, el("a", { href: `eserler.html#${work.id}` }, [
        coverOf(work),
        el("h3", { text: work.baslik, "data-fit": work.baslik }),
        el("p", { text: [GENRES[work.tur], work.yil].filter(Boolean).join(", ") }),
      ]))
    );
  }
  fitWithin(list);
  initShelfScroll(list);
}

/* Kitap şeridi: telefonda parmakla, bilgisayarda ‹ › düğmeleriyle kayar; sayfa her açılışta en baştan başlar. */
function initShelfScroll(list) {
  const prev = document.querySelector("[data-shelf-prev]");
  const next = document.querySelector("[data-shelf-next]");
  if (!prev || !next) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function updateButtons() {
    const max = list.scrollWidth - list.clientWidth - 2;
    prev.disabled = list.scrollLeft <= 2;
    next.disabled = list.scrollLeft >= max;
  }
  function step(direction) {
    list.scrollBy({ left: direction * list.clientWidth * 0.85, behavior: reduceMotion ? "auto" : "smooth" });
  }
  function toStart() {
    list.scrollLeft = 0;
    updateButtons();
  }

  prev.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  list.addEventListener("scroll", updateButtons, { passive: true });
  window.addEventListener("resize", updateButtons);
  // Yenilemede ve geri dönüşte tarayıcı eski konumu hatırlamasın.
  window.addEventListener("pageshow", toStart);
  toStart();
}

function renderWorks(works, list, genre) {
  list.replaceChildren();
  const shown = genre === "hepsi" ? works : works.filter((w) => w.tur === genre);
  for (const work of shown) {
    const meta = el("p", { class: "work-meta" }, [
      el("span", { class: "genre", text: GENRES[work.tur] }),
      document.createTextNode([work.yil, work.yayinevi].filter(Boolean).map((t) => `, ${t}`).join("")),
    ]);
    const seriesLabel = work.seri_etiket || "Serideki kitaplar";
    const series = work.seri
      ? el("div", { class: "series-box" }, [
          el("p", { class: "series-label", text: seriesLabel }),
          el("ul", { class: "series", "aria-label": seriesLabel }, work.seri.map((b) =>
            el("li", {}, [el("img", { src: b.kapak, alt: "", loading: "lazy" }), el("span", { text: b.baslik, "data-fit": b.baslik })])
          )),
          // Çeviri kaydı gibi kaynaklı not (eserler.json → seri_not; yazarın gönderdiği metin)
          work.seri_not ? el("div", { class: "series-note" }, [
            el("p", { class: "series-note-title", text: work.seri_not.baslik }),
            el("p", { text: work.seri_not.metin }),
            el("p", {}, [
              document.createTextNode("Resmî kaynak: "),
              el("a", { href: work.seri_not.url, rel: "noopener", target: "_blank" }, [
                document.createTextNode(work.seri_not.kaynak),
                el("span", { class: "sr-only", text: " (PDF, yeni sekmede açılır)" }),
              ]),
            ]),
          ]) : null,
        ])
      : null;
    const stores = (work.satin_alma || []).map((s) =>
      el("a", { class: "store", href: s.url, rel: "noopener", target: "_blank", text: s.magaza, "aria-label": `${work.baslik}, ${s.magaza} mağazasında satın al` })
    );
    const signed = signedBooks
      ? el("a", { class: "store signed", href: `iletisim.html?konu=imzali&kitap=${encodeURIComponent(work.baslik)}#form`, text: "İmzalı iste" })
      : null;
    const buy = stores.length || signed
      ? el("div", { class: "buy" }, [stores.length ? el("span", { class: "buy-label", text: "Satın al:" }) : null, ...stores, signed])
      : null;
    list.append(
      el("li", { class: "work", id: work.id }, [
        coverOf(work),
        el("div", {}, [
          el("h3", { text: work.baslik, "data-fit": work.baslik }),
          meta,
          work.aciklama ? el("p", { class: "work-desc", text: work.aciklama }) : null,
          series,
          buy,
        ]),
      ])
    );
  }
  fitWithin(list);
}

async function initWorks() {
  const list = document.querySelector("[data-works]");
  const filters = document.querySelector("[data-filters]");
  if (!list) return;
  const [{ eserler }, site] = await Promise.all([loadJson("data/eserler.json"), loadJson("data/site.json")]);
  signedBooks = Boolean(site.imzali_kitap);
  const genres =["hepsi", ...Object.keys(GENRES).filter((g) => eserler.some((w) => w.tur === g))];
  const buttons = {};

  for (const genre of genres) {
    const button = el("button", { type: "button", "aria-pressed": genre === "hepsi" ? "true" : "false", text: genre === "hepsi" ? "Tümü" : GENRES[genre] });
    button.addEventListener("click", () => {
      filters.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      button.setAttribute("aria-pressed", "true");
      renderWorks(eserler, list, genre);
    });
    buttons[genre] = button;
    filters.append(el("li", {}, button));
  }
  renderWorks(eserler, list, "hepsi");

  if (location.hash && !location.hash.startsWith("#tur-")) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  filterFromHash(buttons, filters);
}

/* Biyografi › Fotoğraflar: kare ızgara (küçükler images/galeri/k/); tıklanınca büyük görüntüleyici,
   oklarla ya da kaydırarak sonraki fotoğrafa geçilir. */
async function initGallery() {
  const lists = document.querySelectorAll("[data-gallery]");
  for (const list of lists) {
    const { galeri } = await loadJson(list.dataset.gallery);
    if (!galeri.length) {
      list.replaceWith(el("p", { class: "empty", text: "Görseller yakında eklenecek." }));
      continue;
    }
    const lightbox = initLightbox();
    const photos = galeri.map((item, i) => ({
      full: item.gorsel,
      thumb: item.gorsel.replace("images/galeri/", "images/galeri/k/"),
      alt: item.alt || item.baslik,
      label: `${item.baslik} · ${i + 1} / ${galeri.length}`,
    }));
    photos.forEach((p, i) => {
      const button = el("button", { type: "button", class: "photo", "aria-label": `Büyüt: ${p.alt}` },
        el("img", { src: p.thumb, alt: p.alt, loading: "lazy" }));
      // "odak": kare kırpmada görünür kalacak nokta (CSS object-position), ör. "50% 85%"
      if (galeri[i].odak) button.firstChild.style.objectPosition = galeri[i].odak;
      button.addEventListener("click", () => lightbox.open(photos, i, button));
      list.append(el("li", {}, el("figure", {}, [button, el("figcaption", { text: galeri[i].baslik })])));
    });
  }
}

/* Mektep/proje videoları (Turan, 2026-12-13): sitenin kendi dosyası, kapak görseli + oynatıcı düğmeleri;
   kendiliğinden başlamaz, sayfa açılırken indirilmez (preload="none"). Dikey (telefon) videolar için 9:16 kutu. */
function videoBlock(videos) {
  if (!videos?.length) return null;
  const title = videos.length > 1 ? "Videolar" : "Video";
  return el("section", { class: "videos" }, [
    el("h4", { text: title }),
    el("ul", { class: "video-list" }, videos.map((v) => el("li", {}, el("figure", {}, [
      el("video", { src: v.dosya, poster: v.kapak, controls: true, preload: "none", playsinline: true, "aria-label": v.baslik }),
      el("figcaption", { text: v.baslik }),
    ])))),
  ]);
}

/* Atölyeler sayfası: yazarlık mektepleri (data/atolyeler.json), yeniden eskiye (Turan, 2026-12-14; json eskiden yeniye tutulur).
   Her mektepte kapak + küçük fotoğraflar; tıklanınca büyük görüntüleyici açılır. */
const WORKSHOP_IMAGES = "images/atolyeler/";

async function initWorkshops() {
  const root = document.querySelector("[data-workshops]");
  if (!root) return;
  const { mektepler } = await loadJson(root.dataset.workshops);
  const press = await loadPress();
  const index = document.querySelector("[data-school-index]");
  const lightbox = initLightbox();

  for (const school of [...mektepler].reverse()) {
    index?.append(el("li", {}, el("a", { href: `#${school.id}` }, [
      el("span", { class: "when" }, [school.donem, school.vurgu ? el("span", { class: "badge", text: school.vurgu }) : null]),
      el("span", { text: school.ad }),
    ])));

    const photos = school.fotograflar.map((p, i) => ({
      full: WORKSHOP_IMAGES + p.dosya,
      thumb: WORKSHOP_IMAGES + p.dosya.replace("/", "/k/"),
      alt: p.alt,
      label: `${school.ad} · ${i + 1} / ${school.fotograflar.length}`,
    }));
    const photoButton = (p, i, cls) =>
      el("button", { type: "button", class: cls, "aria-label": `Büyüt: ${p.alt}` },
        el("img", { src: i === 0 ? p.full : p.thumb, alt: p.alt, loading: "lazy" }));
    const buttons = photos.map((p, i) => photoButton(p, i, i === 0 ? "photo cover" : "photo"));
    buttons.forEach((b, i) => b.addEventListener("click", () => lightbox.open(photos, i, b)));

    const facts = [
      ["Yer", school.yer],
      ["Destek", school.destek],
      school.kitap ? ["Kitap", el("a", { href: `eserler.html#${school.kitap.id}`, text: school.kitap.baslik })] : null,
      school.secki ? ["Seçki", externalLink(school.secki.url, school.secki.baslik)] : null,
      school.odul ? ["Ödül", school.odul] : null,
    ].filter(Boolean);

    const notes = school.notlar.map((n) => el("div", { class: "note" }, [
      el("h4", { text: n.etiket }),
      ...n.paragraflar.map((t) => el("p", { text: t })),
      n.alinti ? el("blockquote", { class: "verse" }, [el("p", { text: n.alinti }), el("cite", { text: "Mehtap Altan" })]) : null,
    ]));
    // İlk not metin sütununda açık. "acik" işaretli notlar (ör. "Projeye dair özel bir not") iki sütunun altında, boydan boya
    // ayrı bir şeritte durur; geniş ekranda metni iki sütuna bölünür (fotoğrafların altı boş kalmasın). Diğerleri "devamı" altında katlanır.
    notes.forEach((n, i) => { if (i > 0 && school.notlar[i].acik) n.classList.add("note-wide"); });
    const shown = [notes[0]];
    const wide = notes.filter((n) => n.classList.contains("note-wide"));
    const folded = notes.filter((n) => !shown.includes(n) && !wide.includes(n));
    const rest = folded.length
      ? el("details", { class: "more-notes" }, [el("summary", { text: `Atölye günlüğünün devamı (${folded.length} not)` }), ...folded])
      : null;

    root.append(el("article", { class: "school", id: school.id, "aria-labelledby": `${school.id}-ad` }, [
      el("div", { class: "school-cols" }, [
      el("div", { class: "school-text" }, [
        el("p", { class: "school-when" }, [school.donem, school.vurgu ? el("span", { class: "badge", text: school.vurgu }) : null]),
        el("h3", { id: `${school.id}-ad`, text: school.ad }),
        el("dl", { class: "school-facts" }, facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", {}, v)])),
        ...shown,
        rest,
      ]),
      el("div", { class: "school-photos" }, [buttons[0], el("div", { class: "thumbs" }, buttons.slice(1))]),
      ]),
      ...wide,
      // Video varsa en altta: Basında iki sütun, video üçüncü sütunda ortalı (Turan, 2026-12-13).
      school.videolar?.length
        ? el("div", { class: "press-video" }, [relatedPress(press, "atolye", school.id, "press-wide"), videoBlock(school.videolar)])
        : relatedPress(press, "atolye", school.id, "press-wide"),
    ]));
  }
  balanceSchools();
  document.fonts?.ready.then(balanceSchools); // yazı tipi gelince metin boyu değişir
  addEventListener("resize", balanceSchools);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

/* Geniş ekranda metin sütunu fotoğraflardan belirgin uzunsa küçük fotoğrafları büyüt (4 → 3 → 2 sütun),
   böylece fotoğrafların altında büyük boşluk kalmaz. Boylar CSS en-boy oranlarından gelir; görsel yüklenmesini beklemez. */
function balanceSchools() {
  const wideScreen = matchMedia("(min-width: 60rem)").matches;
  for (const school of document.querySelectorAll(".school")) {
    const thumbs = school.querySelector(".thumbs");
    thumbs.classList.remove("cols-3", "cols-2");
    school.querySelector(".cover")?.style.removeProperty("aspect-ratio");
    if (!wideScreen) continue;
    const text = school.querySelector(".school-text");
    const photos = school.querySelector(".school-photos");
    const gap = () => text.offsetHeight - photos.offsetHeight;
    if (gap() <= 0) continue;
    // Sütun sayılarını sırayla dene; fotoğrafları metinden uzun yapmadan farkı en küçültüleni seç.
    // Yalnız fotoğraf sayısına tam bölünen sütun sayıları: son satırda boş kare kalmasın.
    let best = { cls: "", gap: gap() };
    const count = thumbs.children.length;
    for (const cls of ["cols-3", "cols-2"].filter((c) => count % Number(c.slice(-1)) === 0)) {
      thumbs.classList.remove("cols-3", "cols-2");
      thumbs.classList.add(cls);
      if (gap() >= -40 && gap() < best.gap) best = { cls, gap: gap() };
    }
    thumbs.classList.remove("cols-3", "cols-2");
    if (best.cls) thumbs.classList.add(best.cls);
    // Kalan farkı kapak fotoğrafı kapatır: boyu uzar (en çok genişliğinin 1,1 katı), iki sütun aynı yerde biter.
    // Yapışkan (sticky) sütun kullanılmaz: fark küçükken kaydırmada sarsıntı gibi görünüyordu (Soma, 12.12).
    if (gap() > 0) {
      const cover = school.querySelector(".cover");
      const width = cover.offsetWidth;
      const height = Math.min(cover.offsetHeight + gap(), width * 1.1);
      cover.style.aspectRatio = `${width} / ${Math.round(height)}`;
    }
  }
}

/* Yazılar sayfası: dergi ve gazete yazıları (data/yazilar.json), yıllara göre, yeniden eskiye (en yeni en üstte). */
const WRITING_TYPES = {
  kose: "Köşe yazısı",
  oyku: "Öykü",
  siir: "Şiir",
  deneme: "Deneme",
  soylesi: "Söyleşi",
  yazi: "Yazı",
};
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

// "2021-07-16" → "16 Temmuz"; "2018-02" (yalnız sayı ayı) → "Şubat"
function writingDate(date) {
  const [, month, day] = date.split("-");
  return [day ? Number(day) : null, MONTHS[Number(month) - 1]].filter(Boolean).join(" ");
}

function renderWritings(writings, root, type) {
  const shown = type === "hepsi" ? writings : writings.filter((w) => w.tur === type);
  const years = [...new Set(shown.map((w) => w.tarih.slice(0, 4)))];
  root.replaceChildren(...years.map((year) =>
    el("section", { class: "year-group", "aria-labelledby": `yil-${year}` }, [
      el("h2", { id: `yil-${year}`, text: year }),
      el("ul", { class: "writing-list" }, shown.filter((w) => w.tarih.startsWith(year)).map((w) =>
        el("li", {}, [
          el("p", { class: "writing-date", text: writingDate(w.tarih) }),
          el("div", {}, [
            el("a", { href: w.url, rel: "noopener", target: "_blank" }, [
              document.createTextNode(w.baslik),
              el("span", { class: "sr-only", text: " (yeni sekmede açılır)" }),
            ]),
            el("p", { class: "writing-meta" }, [
              document.createTextNode([w.yayin, w.sayi].filter(Boolean).join(", ")),
              w.tur ? el("span", { class: "genre", text: ` · ${WRITING_TYPES[w.tur]}` }) : null,
            ]),
          ]),
        ])
      )),
    ])
  ));
}

async function initWritings() {
  const root = document.querySelector("[data-writings]");
  if (!root) return;
  const filters = document.querySelector("[data-writing-filters]");
  const { yazilar } = await loadJson(root.dataset.writings);
  const writings = [...yazilar].sort((a, b) => b.tarih.localeCompare(a.tarih));
  const types = ["hepsi", ...Object.keys(WRITING_TYPES).filter((t) => writings.some((w) => w.tur === t))];
  const buttons = {};

  for (const type of types) {
    const button = el("button", { type: "button", "aria-pressed": type === "hepsi" ? "true" : "false", text: type === "hepsi" ? "Tümü" : WRITING_TYPES[type] });
    button.addEventListener("click", () => {
      filters.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      button.setAttribute("aria-pressed", "true");
      renderWritings(writings, root, type);
    });
    buttons[type] = button;
    filters.append(el("li", {}, button));
  }
  renderWritings(writings, root, "hepsi");
  filterFromHash(buttons, filters);
}

/* Ana sayfa › Yazılar kartı: en son yazının adı ve dergisi data/yazilar.json'dan gelir. */
async function initLatestWriting() {
  const title = document.querySelector("[data-latest-writing]");
  if (!title) return;
  const { yazilar } = await loadJson("data/yazilar.json");
  if (!yazilar.length) return;
  const latest = [...yazilar].sort((a, b) => b.tarih.localeCompare(a.tarih))[0];
  title.textContent = `Son yazı: ${latest.baslik}`;
  // Son yazının "kapak" alanı varsa (derginin o sayısının kapağı) çizimin yerine o görünür.
  if (latest.kapak) {
    const media = title.closest(".explore-card").querySelector(".explore-media");
    media.className = "explore-media cover";
    media.replaceChildren(el("img", { src: latest.kapak, alt: `${latest.yayin} ${latest.sayi || ""} kapağı`.replace("  ", " "), loading: "lazy" }));
  }
  document.querySelector("[data-latest-writing-meta]").textContent =
    `${[latest.yayin, latest.sayi].filter(Boolean).join(", ")} · Toplam ${yazilar.length} yazı`;
}

/* Basında sayfası (basin.html; 2026-12-12'ye kadar Biyografi'nin bir bölümüydü): hakkında çıkan haber, söyleşi ve portreler (data/basin.json), yeniden eskiye.
   Kupürü olan kaydın yanında küçük kare gazete sayfası durur; tıklanınca büyük görüntüleyici açılır. */
const PRESS_TYPES = { soylesi: "Söyleşi", portre: "Portre", inceleme: "Kitap incelemesi", odul: "Ödül", program: "Televizyon", haber: "Haber", tanitim: "Kitap tanıtımı" };
const PRESS_IMAGES = "images/basin/";

function externalLink(href, text, cls) {
  return el("a", { class: cls, href, rel: "noopener", target: "_blank" }, [
    document.createTextNode(text),
    el("span", { class: "sr-only", text: " (yeni sekmede açılır)" }),
  ]);
}

const pressDate = (p) => (p.tarih ? `${writingDate(p.tarih)} ${p.tarih.slice(0, 4)}` : "Tarihsiz");

// Atölyeler ve Projeler sayfaları için basın kayıtları + yazarın o mektep/projeyle ilgili kendi yazıları (yazilar.json, "kendi").
// Dosya okunamazsa liste boş kalır, sayfa yine açılır.
async function loadPress() {
  try {
    const [{ basin }, { yazilar }] = await Promise.all([loadJson("data/basin.json"), loadJson("data/yazilar.json")]);
    return [...basin, ...yazilar.filter((y) => y.atolye || y.proje).map((y) => ({ ...y, kendi: true }))];
  } catch { return []; }
}

/* Bir mektebin ("atolye") ya da projenin ("proje") metninin altındaki kısa "Basında" listesi, eskiden yeniye. */
function relatedPress(press, field, id, extraClass = "") {
  const items = press.filter((p) => p[field] === id && p.url)
    .sort((a, b) => (a.tarih || "9").localeCompare(b.tarih || "9"));
  if (!items.length) return null;
  return el("div", { class: `note related-press ${extraClass}`.trim() }, [
    el("h4", { text: "Basında" }),
    el("ul", {}, items.map((p) => el("li", {}, [
      externalLink(p.url, p.baslik),
      el("span", { class: "writing-meta", text: ` · ${[p.yayin, p.sayfa].filter(Boolean).join(", ")}${p.tarih ? ", " + pressDate(p) : ""}${p.kendi ? " (Mehtap Altan’ın yazısı)" : ""}` }),
    ]))),
  ]);
}

async function initPress() {
  const list = document.querySelector("[data-press]");
  if (!list) return;
  const { basin } = await loadJson(list.dataset.press);
  // Tarihi bilinmeyen kayıtlar en sona; bağlantısı olmayan kayıt düz künye olarak görünür.
  const items = [...basin].sort((a, b) => (b.tarih || "").localeCompare(a.tarih || ""));
  const dateOf = pressDate;

  const withClip = items.filter((p) => p.kupur);
  const lightbox = withClip.length ? initLightbox() : null;
  const pages = withClip.map((p) => ({
    full: PRESS_IMAGES + p.kupur,
    alt: p.kupur_alt,
    label: `${p.yayin}, ${dateOf(p)}`,
  }));

  for (const p of items) {
    const meta = [p.yayin, p.sayfa, p.yazar].filter(Boolean).join(", ") + (p.url?.includes(".pdf") ? " · PDF" : "");
    let thumb = null;
    if (p.kupur) {
      const i = withClip.indexOf(p);
      thumb = el("button", { type: "button", class: "clipping-thumb", "aria-label": `Görseli büyüt: ${p.kupur_alt}` },
        el("img", { src: PRESS_IMAGES + "k/" + p.kupur, alt: "", loading: "lazy", width: "88", height: "88" }));
      thumb.addEventListener("click", () => lightbox.open(pages, i, thumb));
    }
    list.append(el("li", { class: thumb ? "has-clipping" : null }, [
      el("p", { class: "writing-date", text: dateOf(p) }),
      el("div", {}, [
        p.url ? externalLink(p.url, p.baslik) : el("p", { class: "press-title", text: p.baslik }),
        el("p", { class: "writing-meta" }, [
          document.createTextNode(meta),
          el("span", { class: "genre", text: ` · ${PRESS_TYPES[p.tur]}` }),
        ]),
        p.ek ? el("p", { class: "writing-meta" }, externalLink(p.ek.url, p.ek.metin, "press-extra")) : null,
      ]),
      thumb,
    ]));
  }
}

/* Projeler sayfası: gezi-gözlem projeleri (data/projeler.json), yeniden eskiye (Turan, 2026-12-14; json eskiden yeniye tutulur).
   Anlatım ya da fotoğraf henüz yoksa yerine "eklenecek" notu görünür.
   Fotoğraflar images/projeler/<id>/, küçükleri images/projeler/<id>/k/ (atölyelerdeki düzen). */
const PROJECT_IMAGES = "images/projeler/";

async function initProjects() {
  const root = document.querySelector("[data-projects]");
  if (!root) return;
  const { projeler } = await loadJson(root.dataset.projects);
  const press = await loadPress();
  const index = document.querySelector("[data-project-index]");
  const lightbox = document.querySelector(".lightbox") ? initLightbox() : null;

  for (const project of [...projeler].reverse()) {
    index?.append(el("li", {}, el("a", { href: `#${project.id}` }, [
      el("span", { class: "when", text: project.tur }),
      el("span", { text: project.ad }),
    ])));

    const facts = [
      ["Yer", project.yer],
      ["Yürüten", project.yurutme],
      ["Dönem", project.donem || el("span", { class: "empty", text: "eklenecek" })],
      ["Kitap", el("a", { href: `eserler.html#${project.kitap.id}`, text: project.kitap.baslik })],
    ];
    const story = project.anlatim.length
      ? project.anlatim.map((t) => el("p", { text: t }))
      : [el("p", { class: "empty", text: "Projenin kısa anlatımı eklenecek." })];

    const photos = project.fotograflar.map((p, i) => ({
      full: PROJECT_IMAGES + p.dosya,
      thumb: PROJECT_IMAGES + p.dosya.replace("/", "/k/"),
      alt: p.alt,
      label: `${project.ad} · ${i + 1} / ${project.fotograflar.length}`,
    }));
    let gallery;
    if (photos.length && lightbox) {
      const buttons = photos.map((p, i) =>
        el("button", { type: "button", class: i === 0 ? "photo cover" : "photo", "aria-label": `Büyüt: ${p.alt}` },
          el("img", { src: i === 0 ? p.full : p.thumb, alt: p.alt, loading: "lazy" })));
      buttons.forEach((b, i) => b.addEventListener("click", () => lightbox.open(photos, i, b)));
      gallery = [buttons[0], el("div", { class: "thumbs" }, buttons.slice(1))];
    } else {
      gallery = [el("div", { class: "photo-placeholder" }, el("p", { text: "Saha fotoğrafları eklenecek" }))];
    }

    root.append(el("article", { class: "school project", id: project.id, "aria-labelledby": `${project.id}-ad` }, [el("div", { class: "school-cols" }, [
      el("div", { class: "school-text" }, [
        el("p", { class: "school-when", text: project.tur }),
        el("h3", { id: `${project.id}-ad`, text: project.ad }),
        el("dl", { class: "school-facts" }, facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", {}, v)])),
        el("div", { class: "note" }, story),
        relatedPress(press, "proje", project.id),
        el("a", { class: "project-book", href: `eserler.html#${project.kitap.id}` }, [
          el("img", { src: project.kitap.kapak, alt: "", loading: "lazy" }),
          el("span", {}, [el("small", { text: "Projeden doğan kitap" }), document.createTextNode(project.kitap.baslik)]),
        ]),
      ]),
      el("div", { class: "school-photos" }, gallery),
    ]), videoBlock(project.videolar)]));
  }
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

// Sayfadaki tek görüntüleyici; birden çok bölüm (Basında + Fotoğraflar) aynı örneği paylaşır.
let lightboxInstance = null;

function initLightbox() {
  if (lightboxInstance) return lightboxInstance;
  const dialog = document.querySelector(".lightbox");
  const img = dialog.querySelector("img");
  const caption = dialog.querySelector("figcaption");
  let list = [];
  let current = 0;
  let opener = null;

  function show(i) {
    current = (i + list.length) % list.length;
    img.src = list[current].full;
    img.alt = list[current].alt;
    caption.textContent = `${list[current].alt} — ${list[current].label}`;
  }
  dialog.querySelector("[data-lb-prev]").addEventListener("click", () => show(current - 1));
  dialog.querySelector("[data-lb-next]").addEventListener("click", () => show(current + 1));
  dialog.querySelector("[data-lb-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") show(current - 1);
    if (e.key === "ArrowRight") show(current + 1);
  });
  // Fotoğrafın dışına (karanlık alana) tıklanınca kapanır.
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => opener?.focus());

  // Dokunmatik ekranda sağa/sola kaydırınca önceki/sonraki fotoğraf.
  let touchX = null;
  dialog.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  dialog.addEventListener("touchend", (e) => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
  });

  lightboxInstance = {
    open(photos, i, button) {
      list = photos;
      opener = button;
      show(i);
      dialog.showModal();
    },
  };
  return lightboxInstance;
}

// Sosyal medya simgeleri (24×24, çizgi biçiminde)
const ICONS = {
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/>',
  facebook: '<path fill="currentColor" stroke="none" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21z"/>',
  // X (Twitter) logosu: düz çarpı gibi görünmesin diye gerçek logonun biçimi (yazarın isteği, 2026-12-15)
  x: '<path fill="currentColor" stroke="none" transform="translate(4 4) scale(.667)" d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.4l-5.8-7.59-6.64 7.59H.47l8.6-9.83L0 1.15h7.6l5.24 6.93zM17.61 20.64h2.04L6.49 3.24H4.3z"/>',
};

function socialIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || "";
  return svg;
}

async function initSite() {
  const site = await loadJson("data/site.json");
  document.querySelectorAll("[data-social]").forEach((list) => {
    // Adresi henüz girilmemiş hesap gösterilmez.
    for (const link of site.sosyal.filter((s) => s.url)) {
      const a = el("a", { class: "social-link", href: link.url, rel: "noopener", target: "_blank", "aria-label": link.ad, title: link.ad });
      a.append(socialIcon(link.ikon));
      list.append(el("li", {}, a));
    }
  });
  document.querySelectorAll("[data-bio]").forEach((box) => {
    site.biyografi.forEach((paragraph, i) => {
      box.append(el("p", { text: paragraph }));
      // Köşe yazarlığı paragrafının altına Litros Sanat arşivi (Yazılar sekmesi kaldırılınca, 2026-12-13)
      const archive = site.kose_arsivi;
      if (archive && archive.paragraf === i) {
        box.append(el("p", { class: "bio-archive" },
          el("a", { href: archive.url, target: "_blank", rel: "noopener", text: `${archive.ad} ↗` })));
      }
    });
  });
  document.querySelectorAll("[data-journey]").forEach((box) => {
    for (const paragraph of site.yolculuk || []) box.append(el("p", { text: paragraph }));
  });
  initContactForm(site.form_anahtari);
}

/* İletişim formu: mesajı Web3Forms aracılığıyla yazarın e-postasına iletir.
   Yazarın adresi sayfada ve depoda yer almaz; yalnız Web3Forms anahtarı (data/site.json → form_anahtari) durur.
   Anahtar boşken form hiçbir yere gönderim yapmaz. */
const FORM_ENDPOINT = "https://api.web3forms.com/submit";

function initContactForm(accessKey) {
  const form = document.querySelector("[data-contact-form]");
  if (!form) return;
  const status = form.querySelector(".form-status");
  const button = form.querySelector('button[type="submit"]');

  const topic = form.konu;
  // Başka sayfadan gelen bağlantı konuyu seçebilir: iletisim.html?konu=proje
  const wanted = new URLSearchParams(location.search).get("konu");
  if (wanted && [...topic.options].some((o) => o.value === wanted)) topic.value = wanted;

  function say(text, kind) {
    status.textContent = text;
    status.dataset.kind = kind;
  }

  // Her zorunlu alanın altında yazılı uyarı (yalnız renk yetmez); ekran okuyucu alanla birlikte okur.
  const MESSAGES = {
    name: () => "Adınızı ve soyadınızı yazın.",
    email: (f) => (f.value ? "E-posta adresini ad@ornek.com biçiminde yazın." : "E-posta adresinizi yazın."),
    message: () => "Mesajınızı yazın.",
  };
  const fields = [...form.querySelectorAll("[required]")];
  for (const field of fields) {
    const error = el("p", { class: "field-error", id: `${field.id}-hata`, hidden: true });
    field.after(error);
    field.addEventListener("input", () => { if (field.getAttribute("aria-invalid")) check(field); });
  }
  function check(field) {
    const error = document.getElementById(`${field.id}-hata`);
    const ok = field.checkValidity();
    if (ok) {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
      error.hidden = true;
    } else {
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", error.id);
      error.textContent = MESSAGES[field.name](field);
      error.hidden = false;
    }
    return ok;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    // Hatalı alanların altına ne yapılacağını yaz, ilkine odaklan.
    const invalid = fields.filter((field) => !check(field));
    if (invalid.length) {
      invalid[0].focus();
      say(invalid.length === 1 ? "Bir alan eksik ya da hatalı; alanın altındaki uyarıya bakın." : `${invalid.length} alan eksik ya da hatalı; alanların altındaki uyarılara bakın.`, "error");
      return;
    }
    if (form.botcheck.checked) return;

    if (!accessKey) {
      say("Form henüz etkin değil, mesajınız gönderilmedi. Şimdilik Instagram'dan yazabilirsiniz.", "error");
      return;
    }

    const data = Object.fromEntries(new FormData(form));
    const topicLabel = topic.options[topic.selectedIndex].text;
    const payload = {
      access_key: accessKey,
      subject: `mehtapaltan.com: ${topicLabel}`,
      from_name: "mehtapaltan.com iletişim formu",
      name: data.name,
      email: data.email,
      konu: topicLabel,
      kurum: data.kurum || "-",
      message: data.message,
      botcheck: false,
    };

    button.disabled = true;
    say("Gönderiliyor…", "pending");
    try {
      const response = await fetch(FORM_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || response.status);
      form.reset();
      say("Mesajınız iletildi. Teşekkürler, en kısa sürede dönüş yapılacak.", "success");
    } catch (error) {
      console.error(error);
      say("Mesaj gönderilemedi. Bağlantınızı kontrol edip yeniden deneyin ya da Instagram'dan yazın.", "error");
    } finally {
      button.disabled = false;
    }
  });
}

function showError(error) {
  console.error(error);
  document.querySelector("main")?.append(el("p", { class: "empty wrap", text: "İçerik yüklenemedi. Sayfayı yenileyin." }));
}

/* Üst menü alt başlıkları (yazarın isteği, 2026-12-12). Yeni mektep/proje eklenince buraya da eklenir.
   Geniş ekranda fare üzerine gelince açılır; ok düğmesi klavye ve dokunmatik içindir. Ana başlıklar yine sayfaya gider. */
const NAV_MENUS = {
  "eserler.html": [
    ["Şiir", "eserler.html#tur-siir"], ["Öykü", "eserler.html#tur-oyku"], ["Deneme", "eserler.html#tur-deneme"],
    ["Çocuk", "eserler.html#tur-cocuk"], ["Gezi-gözlem", "eserler.html#tur-gezi"], ["Derleme", "eserler.html#tur-derleme"],
    ["Söyleşi", "eserler.html#tur-soylesi"],
  ],
  "atolyeler.html": [
    ["Atölye talebi", "atolyeler.html#talep"], ["Çalışma biçimleri", "atolyeler.html#calisma-bicimleri"],
    { baslik: "Yazarlık mektepleri" },
    ["Saruhanlı Uç Beyi", "atolyeler.html#saruhanli"], ["Şehzadeler Saruhan Bey", "atolyeler.html#sehzadeler"],
    ["Soma Zeher Ali", "atolyeler.html#soma"], ["Sındırgı Makbule Efe", "atolyeler.html#sindirgi"],
    ["Akhisar Şeyh İsa", "atolyeler.html#akhisar"],
  ],
  "projeler.html": [
    ["Saruhanlı’nın Gizemli Öyküsü", "projeler.html#saruhanli"], ["İzmir / Antik Duvak Smyrna", "projeler.html#izmir"],
    ["Sındırgı / Doğal Şehrin Hikâyesi", "projeler.html#sindirgi"],
  ],
  "biyografi.html": [
    ["Biyografi", "biyografi.html"], ["Edebî yolculuğum", "biyografi.html#yolculuk"], ["Fotoğraflar", "biyografi.html#fotograflar"],
  ],
};

function initNav() {
  const items = [...document.querySelectorAll(".site-nav > ul > li")];
  const close = (li) => {
    li.classList.remove("open");
    li.querySelector(".submenu-toggle")?.setAttribute("aria-expanded", "false");
  };
  for (const li of items) {
    const link = li.querySelector("a");
    const entries = NAV_MENUS[link.getAttribute("href")];
    if (!entries) continue;
    const id = `alt-${link.getAttribute("href").replace(".html", "")}`;
    const toggle = el("button", { type: "button", class: "submenu-toggle", "aria-expanded": "false", "aria-controls": id,
      "aria-label": `${link.textContent} alt başlıkları` });
    const list = el("ul", { class: "submenu", id }, entries.map((e) => e.baslik
      ? el("li", { class: "submenu-label", text: e.baslik })
      : el("li", {}, el("a", { href: e[1], text: e[0] }))));
    li.classList.add("has-submenu");
    li.append(toggle, list);
    toggle.addEventListener("click", () => {
      const willOpen = !li.classList.contains("open");
      items.forEach(close);
      if (willOpen) { li.classList.add("open"); toggle.setAttribute("aria-expanded", "true"); }
    });
    list.addEventListener("click", (event) => { if (event.target.closest("a")) close(li); });
    li.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && li.classList.contains("open")) { close(li); toggle.focus(); }
    });
    li.addEventListener("focusout", (event) => { if (!li.contains(event.relatedTarget)) close(li); });
  }
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".has-submenu")) items.forEach(close);
  });
}

/* Eserler/Yazılar: "#tur-siir" gibi adresle gelinirse o tür süzgeci seçilir (menüden gelişler). */
function filterFromHash(buttons, scrollTarget) {
  const apply = () => {
    const key = location.hash.startsWith("#tur-") ? location.hash.slice(5) : null;
    if (!key && location.hash.length > 1) {
      // Aramadan bir kayda gelindi ama süzgeç onu gizliyorsa: Tümü'ne dön, kayda git.
      const id = decodeURIComponent(location.hash.slice(1));
      // Liste yeniden çizildiği için yumuşak kaydırma yarıda kesiliyordu: bir kare bekle, anında kaydır.
      if (!document.getElementById(id) && buttons.hepsi) {
        buttons.hepsi.click();
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "instant" }));
      }
      return;
    }
    if (!key || !buttons[key]) return;
    buttons[key].click();
    requestAnimationFrame(() => scrollTarget.scrollIntoView({ behavior: "instant" }));
  };
  apply();
  addEventListener("hashchange", apply);
}

/* Site içi arama (Turan, 2026-12-12): menünün sağında büyüteç; veriler yalnız ilk açılışta yüklenir.
   Dış hizmet yok. Türkçe harf ve şapkalar yok sayılır ("sehzadeler" → Şehzadeler, "imgenar" → İmgenâr). */
const fold = (s) => (s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[̀-ͯ]/g, "");

async function buildSearchIndex() {
  // Yazılar sekmesi kaldırıldı (yazarın isteği, 2026-12-13): yazılar aramada da listelenmez.
  const [eserler, atolyeler, projeler, basin, site] = await Promise.all(
    ["eserler", "atolyeler", "projeler", "basin", "site"].map((n) => loadJson(`data/${n}.json`)));
  const year = (d) => (d || "").slice(0, 4);
  const items = [];
  const add = (group, title, meta, url, body, external = false) =>
    items.push({ group, title, meta, url, external, head: fold(title), body: fold([title, meta, body].join(" ")) });

  for (const w of eserler.eserler) {
    add("Eserler", w.baslik, [GENRES[w.tur], w.yil, w.yayinevi].filter(Boolean).join(", "), `eserler.html#${w.id}`,
      [w.aciklama, ...(w.seri || []).map((s) => s.baslik), w.seri_not?.metin].join(" "));
  }
  for (const m of atolyeler.mektepler) {
    add("Yazarlık mektepleri", m.ad, [m.donem, m.yer].filter(Boolean).join(" · "), `atolyeler.html#${m.id}`,
      [m.destek, m.secki?.baslik, ...m.notlar.flatMap((n) => [n.etiket, ...n.paragraflar])].join(" "));
  }
  for (const p of projeler.projeler) {
    add("Projeler", p.ad, [p.donem, p.yer].filter(Boolean).join(" · "), `projeler.html#${p.id}`,
      [p.yurutme, p.kitap?.baslik, ...(p.anlatim || [])].join(" "));
  }
  for (const b of basin.basin) {
    add("Basında", b.baslik, [b.yayin, year(b.tarih)].filter(Boolean).join(", "), b.url || "basin.html",
      [PRESS_TYPES[b.tur], b.sayfa, b.yazar].join(" "), Boolean(b.url));
  }
  add("Sayfalar", "Biyografi", "Mehtap Altan’ın hayatı ve edebî yolculuğu", "biyografi.html", [...site.biyografi, ...site.yolculuk].join(" "));
  add("Sayfalar", "Atölye talebi", "Okul, belediye ve kurumlar için", "atolyeler.html#talep", "atölye yazarlık okulu başvuru davet");
  add("Sayfalar", "İletişim", "İletişim formu", "iletisim.html", "mesaj söyleşi davet okuma günü");
  return items;
}

function initSearch() {
  const header = document.querySelector(".site-header");
  const navList = document.querySelector(".site-nav > ul");
  if (!header || !navList) return;
  const svg = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const toggle = el("button", { type: "button", class: "search-toggle", "aria-expanded": "false", "aria-controls": "site-search", "aria-label": "Sitede ara" });
  toggle.innerHTML = svg;
  navList.append(el("li", { class: "nav-search" }, toggle));

  const input = el("input", { type: "search", id: "site-search-input", placeholder: "Kitap, yazı, mektep, dergi adı…", autocomplete: "off", spellcheck: "false" });
  const closeBtn = el("button", { type: "button", class: "search-close", "aria-label": "Aramayı kapat", text: "✕" });
  const status = el("p", { class: "search-status", role: "status", "aria-live": "polite" });
  const results = el("div", { class: "search-results" });
  const panel = el("div", { class: "search-panel", id: "site-search", hidden: true }, [
    el("form", { role: "search", class: "search-form" }, [
      el("label", { for: "site-search-input", class: "sr-only", text: "Sitede ara" }), input, closeBtn,
    ]),
    status, results,
  ]);
  header.append(panel);

  let index = null;
  const open = async () => {
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    input.focus();
    if (!index) {
      status.textContent = "Yükleniyor…";
      try { index = await buildSearchIndex(); status.textContent = ""; run(); }
      catch (error) { console.error(error); status.textContent = "Arama şu an yüklenemedi."; }
    }
  };
  const close = (returnFocus = true) => {
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (returnFocus) toggle.focus();
  };

  function run() {
    if (!index) return;
    const words = fold(input.value).split(/\s+/).filter(Boolean);
    if (!words.length || input.value.trim().length < 2) { results.replaceChildren(); status.textContent = ""; return; }
    const hits = index
      .filter((it) => words.every((w) => it.body.includes(w)))
      .map((it) => ({ it, score: words.filter((w) => it.head.includes(w)).length * 10 + (it.head.startsWith(words[0]) ? 5 : 0) }))
      .sort((a, b) => b.score - a.score);
    status.textContent = hits.length ? `${hits.length} sonuç` : "Sonuç bulunamadı. Başka bir sözcük deneyin.";
    const groups = [...new Set(hits.map((h) => h.it.group))];
    results.replaceChildren(...groups.map((g) => {
      const inGroup = hits.filter((h) => h.it.group === g);
      return el("section", { class: "search-group" }, [
        el("h2", { text: g }),
        el("ul", {}, inGroup.slice(0, 6).map(({ it }) => el("li", {}, el("a", it.external
          ? { href: it.url, rel: "noopener", target: "_blank" } : { href: it.url }, [
          el("span", { class: "search-title", text: it.title }),
          it.meta ? el("span", { class: "search-meta", text: it.meta }) : null,
          it.external ? el("span", { class: "sr-only", text: " (yeni sekmede açılır)" }) : null,
        ])))),
        inGroup.length > 6 ? el("p", { class: "search-more", text: `ve ${inGroup.length - 6} sonuç daha; aramayı daraltın.` }) : null,
      ]);
    }));
  }

  toggle.addEventListener("click", () => (panel.hidden ? open() : close()));
  closeBtn.addEventListener("click", () => close());
  input.addEventListener("input", run);
  panel.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    results.querySelector("a")?.click();
  });
  panel.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
  results.addEventListener("click", (event) => { if (event.target.closest("a")) close(false); });
  document.addEventListener("click", (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) close(false);
  });
}

initNav();
initSearch();
Promise.all([initSite(), initShowcase(), initShelf(), initWorks(), initGallery(), initWorkshops(), initWritings(), initProjects(), initPress(), initLatestWriting()]).catch(showError);
