/* =====================================================================
   Aktualizacje: raz dziennie pyta GitHub o najnowszy release i pokazuje baner nad nagłówkiem
   ===================================================================== */
(function () {
  // Przy wydaniu: podnieś VERSION, zbuduj plik i dodaj na GitHubie release z tagiem „v<VERSION>” i załączonym narzedzia.html.
  const VERSION = "1.2";
  const REPO = "MarcinPrzeszlo/narzedzia";   // „właściciel/repo”; puste = bez sprawdzania
  const STORAGE_KEY = "narzedzia:update";
  const DAY = 24 * 60 * 60 * 1000;

  if (!REPO) return;

  // „v1.10.2” > „1.9” — porównanie liczb po kolei, brakujące części to 0.
  function isNewer(tag, current) {
    const a = String(tag).replace(/^v/i, "").split(".").map(Number);
    const b = String(current).replace(/^v/i, "").split(".").map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] || 0, y = b[i] || 0;
      if (x !== y) return x > y;
    }
    return false;
  }
  console.assert(isNewer("v1.2", "1.1") && isNewer("1.10", "1.9") && !isNewer("v1.1.0", "1.1") && !isNewer("1.0", "1.1"), "isNewer");

  function load() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) { return {}; }
  }
  function save(state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  async function latestRelease(state) {
    if (state.release && Date.now() - state.checked < DAY) return state.release;
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(res.status);
    const r = await res.json();
    const asset = (r.assets || []).find(a => /\.html?$/i.test(a.name));
    state.release = { tag: r.tag_name, url: asset ? asset.browser_download_url : r.html_url, page: r.html_url, notes: r.body || "" };
    state.checked = Date.now();
    save(state);
    return state.release;
  }

  function show(release, state) {
    const banner = document.getElementById("updateBanner");
    banner.querySelector("[data-version]").textContent = `${release.tag} (masz v${VERSION})`;
    banner.querySelector("[data-download]").href = release.url;
    banner.querySelector("[data-page]").href = release.page;
    const notes = banner.querySelector("[data-notes]");
    notes.hidden = !release.notes.trim();
    // Tekst, nie HTML — treść z sieci; bez znaczników Markdown (**, `, nagłówki #), listy zostają.
    notes.querySelector("pre").textContent = release.notes.replace(/\*\*|`/g, "").replace(/^#+\s*/gm, "");
    banner.querySelector("[data-skip]").addEventListener("click", () => {
      state.skipped = release.tag;
      save(state);
      banner.hidden = true;
    });
    banner.querySelector("[data-close]").addEventListener("click", () => { banner.hidden = true; });
    banner.hidden = false;
  }

  const state = load();
  latestRelease(state)
    .then(release => {
      if (isNewer(release.tag, VERSION) && release.tag !== state.skipped) show(release, state);
    })
    .catch(() => {});   // brak internetu albo limit API: spróbuje przy następnym otwarciu
})();
