/*
 * Master-leht: vasak andmestike loend + parem kuvamisala
 * ja valitud tabeli moodul: filtrid, KPI-d, callout, graafikud, andmetabel.
 * Sõltub core.js-ist, tabelikonfiguratsioonidest ja module.js-ist.
 */
(function (TAI) {
  "use strict";

  var esc = TAI.escapeHtml;
  var MOBILE_QUERY = window.matchMedia("(max-width: 767px)");

  var listEl = document.getElementById("dataset-list");
  var contentEl = document.getElementById("content");
  var aiBoxEl = document.getElementById("ai-box");   // AI-nupud lehe päises (analüüsivad parajasti avatud aruannet)
  var aiOn = !!(TAI.VARIANT && TAI.VARIANT.ai === true);   // js/variant.js: AI-nupud on nähtaval ainult siis, kui see on seal lubatud

  var current = null;     // valitud tabeli kood
  var requestId = 0;       // vanemate päringute tulemused jäetakse kõrvale
  var states = {};         // filtrivalikud tabeli kaupa (säilivad tabelite vahel liikudes)
  var view = null;         // { config, data, source } — praegu kuvatud moodul

  var BASE_TITLE = document.title;
  var REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

  var dateFmt = new Intl.DateTimeFormat("et-EE", { day: "2-digit", month: "2-digit", year: "numeric" });
  var timeFmt = new Intl.DateTimeFormat("et-EE", { hour: "2-digit", minute: "2-digit" });

  // ---- loend ----------------------------------------------------------

  var pendingScroll = false;

  /* Loendirida: pealkiri ja teisel real ainult trendi periood; täielik kirjeldus hiirevihjes ja
     ekraanilugejale (aria-describedby). Allikalinki menüüs pole (allikas on aruande päises ja jaluses). Teisel real enne perioodi
     RTA märk ja programm, kui aruanne on täpselt RTA näitaja või programmi mõõdik (js/rta.js; programmi täisnimi ja mõõdik
     hiirevihjes). Valitud real: laadimise olek. */
  function datasetRow(t) {
    var rta = TAI.rtaOf && TAI.rtaOf(primaryOf(t.code));
    var hint = TAI.describe(t) + (rta ? "\n\n" + rta.hint : "");
    return (
      '<li class="dataset" data-code="' + esc(t.code) + '">' +
        '<button type="button" class="dataset__button" aria-controls="content" title="' + esc(hint) + '" ' +
            'aria-labelledby="ds-title-' + esc(t.code) + '" aria-describedby="ds-desc-' + esc(t.code) + '">' +
          '<span class="dataset__title" id="ds-title-' + esc(t.code) + '">' + esc(t.familyTitle || t.title) + "</span>" +
          '<span class="dataset__desc">' + (rta ? '<span class="rta-pill">RTA</span> ' + esc(rta.short) + ", " : "") +
            '<span class="dataset__years">' + esc(TAI.yearRangeLabel(t)) + "</span></span>" +
          '<span class="visually-hidden" id="ds-desc-' + esc(t.code) + '">' + esc(hint) + "</span>" +
          '<span class="dataset__chevron" aria-hidden="true">›</span>' +
        "</button>" +
        '<div class="dataset__footer">' +
          '<span class="dataset__status" role="status"></span>' +
        "</div>" +
      "</li>"
    );
  }

  /* Vaated: „Üldvaade“ (vaikimisi) ja „Lapsed ja noored“
     (tabelid, mille config.listView === "noored", nt HBSC KU12). Mõlemas allikarühmad. Valik ei jää meelde: alati avaneb Üldvaade;
     otselink teise vaate tabelile lülitab vaate ise (select). */
  var listMode = "yld";
  var toolbarEl = document.getElementById("view-toolbar");
  function modeOf(t) { return t.listView || "yld"; }

  /* Õdetabelid: üks aruanne, mille lõiget vahetab aruande päises lüliti „Lõige:“. Iga lõige on eraldi
     TAI tabel (nt HBSC KU12 sugu ja vanus, KU121 piirkond). config.siblings = [{ code, label }, …] (esimene = peamine, mis on
     loendis), config.familyTitle = loendirea pealkiri. Mitte-peamised õed loendis ei paista. */
  function primaryOf(code) {
    var t = TAI.getTable(code);
    return t && t.siblings ? t.siblings[0].code : code;
  }
  function isSecondarySibling(t) { return !!t.siblings && t.siblings[0].code !== t.code; }

  function siblingSwitchHtml(config) {
    if (!config.siblings) return "";
    return '<div class="sibling-switch" role="group" aria-label="Lõige"><span class="ai-box__label">Lõige:</span>' +
      config.siblings.map(function (s) {
        var on = s.code === config.code;
        return '<button type="button" class="view-toggle' + (on ? " is-active" : "") + '" data-sibling="' + esc(s.code) +
          '" aria-pressed="' + (on ? "true" : "false") + '">' + esc(s.label) + "</button>";
      }).join("") + "</div>";
  }

  /** Praeguse vaate loendi tabelid (ilma mitte-peamiste õdedeta), getTables() järjekorras. */
  function visibleTables() {
    return TAI.getTables().filter(function (t) { return modeOf(t) === listMode && !isSecondarySibling(t); });
  }

  /* Grupid allika järgi (TAI.groupTables, core.js): väike hall pealkirjarida rea kohal; grupita
     tabelid jäävad pealkirjata. Iga grupp on oma <ul>, mis viitab pealkirjale aria-labelledby kaudu. */
  function renderList() {
    if (toolbarEl) {
      Array.prototype.forEach.call(toolbarEl.querySelectorAll(".view-toggle"), function (b) {
        var on = b.getAttribute("data-mode") === listMode;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    listEl.innerHTML = TAI.groupTables(visibleTables()).map(function (g, i) {
      var id = "dataset-group-" + i;
      return (g.name ? '<h2 class="dataset-group-heading" id="' + id + '">' + esc(g.name) + "</h2>" : "") +
        '<ul class="dataset-list"' + (g.name ? ' aria-labelledby="' + id + '"' : "") + ">" +
        g.items.map(datasetRow).join("") + "</ul>";
    }).join("");

    listSignature = listSignatureNow();
    // loend joonistatakse vajadusel uuesti (uus aasta muudab kirjeldust/järjekorda): klikikäsitleja seotakse ainult üks kord
    if (!listEl._clickBound) {
      listEl._clickBound = true;
      listEl.addEventListener("click", function (evt) {
        var btn = evt.target.closest(".dataset__button");
        if (!btn) return;
        var config = TAI.getTable(btn.closest(".dataset").getAttribute("data-code"));
        var target = hashFor(config);
        if (location.hash === target) {
          select(config.code, { scroll: true }); // sama vaade uuesti → laadi uuesti
        } else {
          pendingScroll = true;
          location.hash = target;                // hashchange → select()
        }
      });
    }
    checkLatestYears();
  }

  /* Viimase andmeaasta taustakontroll (19.11.2026, vt core.js TAI.checkLatestYears): loendi tabelite viimane aasta
     küsitakse taustal; kui API-s on uuem aasta, muutub rea kirjeldus ja järjekord (uusim aasta ees) ning loend
     joonistatakse uuesti (refreshListIfChanged: sama käitumine mis tabeli avamisel uue aasta tulles). Kui midagi ei
     muutunud, ei juhtu loendiga midagi. Juba kontrollitud tabeleid uuesti ei küsita. */
  function checkLatestYears() {
    TAI.checkLatestYears(visibleTables());   // vaate vahetusel uue vaate tabelid järjekorras ette
  }

  if (toolbarEl) {
    toolbarEl.addEventListener("click", function (evt) {
      var b = evt.target.closest(".view-toggle");
      if (!b || b.getAttribute("data-mode") === listMode) return;
      listMode = b.getAttribute("data-mode");
      renderList();
      setActiveRow(current);
    });
  }
  TAI.onLatestYear = function () { refreshListIfChanged(); };

  /* Loendi sisu allkiri (tabelite järjekord ja kirjeldused): kui API-st tuli uus aasta, muutub kirjeldus (TAI.describe) ja
     vahel ka järjekord (uusima aasta järgi); siis joonistatakse loend uuesti, aktiivne rida säilib. */
  var listSignature = "";
  function listSignatureNow() {
    return listMode + "\n" + visibleTables().map(function (t) { return t.code + "|" + TAI.describe(t); }).join("\n");
  }
  function refreshListIfChanged() {
    if (listSignatureNow() === listSignature) return;
    renderList();
    setActiveRow(current);
  }

  // ---- aadress: #KOOD?taustatunnus=3&vanus=2&sugu=vordlus ------------

  var PARAM_NAMES = { Taustatunnus: "taustatunnus", "Vanuserühm": "vanus", Sugu: "sugu" };
  var SEX_PARAM = { "1": "mehed", "2": "naised" };

  function parseHash() {
    var raw = location.hash.replace(/^#/, "");
    // Vigane % jada (nt #%E0%A4%A) viskaks URIError'i ja jätaks lehe tühjaks → jääb toorena, kood on siis tundmatu (tühi olek)
    try { raw = decodeURIComponent(raw); } catch (e) { /* kasuta toorest aadressi */ }
    var q = raw.indexOf("?");
    var params = Object.create(null);   // ainult aadressis olevad nimed, mitte objekti päritud omadused
    (q >= 0 ? raw.slice(q + 1) : "").split("&").forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf("=");
      params[eq >= 0 ? pair.slice(0, eq) : pair] = eq >= 0 ? pair.slice(eq + 1) : "";
    });
    return { code: q >= 0 ? raw.slice(0, q) : raw, params: params };
  }

  // Rühmasisesed võrdlused (soo, vanuse): ühised abifunktsioonid on core.js-is (TAI.comparisonsOf), sest valitud lõige (module.js) vajab neid samuti.
  var comparisonsOf = TAI.comparisonsOf;

  /* Aadressi parameetri nimi: muutuja oma `param` (nt HBSC „keel“ pika muutujanime asemel), siis ühine nimi, siis väiketähtedega kood. */
  function paramName(config, code) {
    return config.vars[code].param || PARAM_NAMES[code] || code.toLowerCase();
  }

  /* Vaikimisi: kõik võrdlused väljas, filter muutuja defaultValue-l või koondil; koondita filtril (nt HBSC kodukeel) esimene väärtus. */
  var filterDefault = TAI.filterDefault;

  function defaultState(config) {
    var state = {};
    comparisonsOf(config).forEach(function (c) { state[c.flag] = false; });
    (config.filters || []).forEach(function (v) { state[v] = filterDefault(config.vars[v]); });
    return state;
  }

  /** Aadressi parameetritest olek; tundmatud või vigased väärtused jäetakse vaikimisi. */
  function stateFromParams(config, params) {
    var state = defaultState(config);
    (config.filters || []).forEach(function (code) {
      var val = params[paramName(config, code)];
      if (val == null) return;
      var comp = TAI.comparisonsFor(config, code).filter(function (c) { return c.param === val; })[0];
      if (comp) {
        // korraga üks võrdlus; soo võrdlus on tähtsam, kui aadressis on mitu
        if (comp.kind === "sugu" || !TAI.activeComparison(config, state)) {
          comparisonsOf(config).forEach(function (c) { state[c.flag] = false; });
          state[comp.flag] = true;
          state[code] = filterDefault(config.vars[code]);
        }
      } else if (TAI.isEtuSex(config, code)) {
        if (val === SEX_PARAM["1"]) state.Sugu = "1";
        else if (val === SEX_PARAM["2"]) state.Sugu = "2";
      } else if (config.vars[code].values.indexOf(val) >= 0) {
        state[code] = val;
        // väärtus aadressis = selle filtri võrdlus välja
        TAI.comparisonsFor(config, code).forEach(function (c) { state[c.flag] = false; });
      }
    });
    return state;
  }

  function hashFor(config) {
    var state = states[config.code] || defaultState(config);
    var parts = [];
    (config.filters || []).forEach(function (code) {
      var name = paramName(config, code);
      var comp = TAI.activeComparisonFor(config, state, code);
      if (comp) {
        parts.push(name + "=" + comp.param);
      } else if (TAI.isEtuSex(config, code)) {
        if (SEX_PARAM[state.Sugu]) parts.push(name + "=" + SEX_PARAM[state.Sugu]);
      } else if (state[code] != null && state[code] !== filterDefault(config.vars[code])) {
        // vaikeväärtus (koond või koondita filtri esimene väärtus) aadressi ei lähe: #KU122, mitte #KU122?keel=0
        parts.push(name + "=" + encodeURIComponent(state[code]));
      }
    });
    return "#" + config.code + (parts.length ? "?" + parts.join("&") : "");
  }

  // õe laadimisel/vigade korral näidatakse olekut peamise õe real (ainult see on loendis)
  function rowOf(code) { return listEl.querySelector('.dataset[data-code="' + (code ? primaryOf(code) : code) + '"]'); }

  function setActiveRow(code) {
    var primary = code ? primaryOf(code) : code;   // peamise õe rida esindab kogu peret
    Array.prototype.forEach.call(listEl.querySelectorAll(".dataset"), function (row) {
      var active = row.getAttribute("data-code") === primary;
      row.classList.toggle("is-active", active);
      var btn = row.querySelector(".dataset__button");
      if (active) btn.setAttribute("aria-current", "true"); else btn.removeAttribute("aria-current");
    });
  }

  function setRowStatus(code, kind) {
    var row = rowOf(code);
    if (!row) return;
    var el = row.querySelector(".dataset__status");
    el.classList.toggle("is-error", kind === "error");
    el.innerHTML =
      kind === "loading" ? '<span class="spinner" aria-hidden="true"></span>Laadin…' :
      kind === "error" ? "Laadimine ebaõnnestus" : "";
  }

  // ---- kuvamisala olekud ---------------------------------------------

  function renderEmpty() {
    view = null;
    requestId++;   // pooleli aruande laadimise tulemus jäetakse kõrvale (nt „Tagasi“ avalehele enne laadimise lõppu)
    TAI.getTables().forEach(function (t) { setRowStatus(t.code, null); });
    setAiEnabled(false, "Vali enne andmestik");
    clearAiNotice();
    document.title = BASE_TITLE;
    contentEl.innerHTML =
      '<div class="empty-state">' +
        '<h2>Vali <span class="only-wide">vasakult</span><span class="only-narrow">ülalt</span> andmestik</h2>' +
        "<p>Näidikulaud koondab Eesti olulisemad vaimse heaolu ja tervise avaandmetena avaldatud näitajad " +
        "erinevatest andmebaasidest.</p>" +
        "<p>Avaandmed pärinevad järgmistest andmeallikatest:</p>" +
        // allikate loend tuleb vasaku loendi gruppidest, nii et uus allikas lisandub siia automaatselt
        "<ul>" + TAI.getSources().map(function (s) { return "<li>" + esc(s.name) + "</li>"; }).join("") + "</ul>" +
      "</div>";
  }

  /* Lehe jalus: sama allikate loetelu mis avalehel (TAI.getSources), nimed lingitud allika avalehele. */
  function renderFooter() {
    var footer = document.getElementById("site-footer");
    if (!footer) return;
    // vastutuse klausel on jaluses alati esimene
    footer.innerHTML = '<p class="site-footer__disclaimer"><strong>Andmed pärinevad iga aruande juures viidatud allikatest. Näidikulaua autor ei taga algandmete õigsust, täielikkust ega andmeallikate ühenduste (API) katkematut toimimist. Olulise otsuse tegemisel kontrolli arve algallikast.</strong></p>' +
      "<p>Avaandmed pärinevad järgmistest andmeallikatest: " + TAI.getSources().map(function (s) {
      return s.url ? TAI.externalLink(s.url, s.name) : esc(s.name);
    }).join(", ") + "</p>" + privacyNoteHtml();
  }

  /* Privaatsusteade: mis andmed lehelt kuhu liiguvad. Vaatamiste loendurit lehel ei ole. */
  function privacyNoteHtml() {
    return '<p class="site-footer__privacy"><strong>Privaatsus.</strong> Leht ei loenda külastusi ega kasuta analüütikat. ' +
      "Andmed loetakse otse Tervise Arengu Instituudi, Statistikaameti ja Eurostati andmebaasist (ka need näevad sinu IP-aadressi); " +
      "lehe avamisel küsitakse sealt iga andmestiku viimast aastat ja sinu brauser jätab selle 12 tunniks meelde. " +
      "Lehte majutab GitHub, kes näeb samuti sinu IP-aadressi. Näidikulaud ise isikuandmeid ei salvesta ja küpsiseid ei kasuta.</p>" +
      // eraldi lõik rasvases kirjas: AI-analüüs on eraldiseisev teenus, mitte osa näidikulauast (ainult kui AI-nupud on nähtaval)
      (!aiOn ? "" : '<p class="site-footer__ai"><strong>AI-nupud lehe päises (Claude, ChatGPT, Gemini) kopeerivad avatud aruande andmed ' +
      "(sh valitud filtreid arvestades) koos ettevalmistatud analüüsi prompt'iga sinu lõikelauale ja avavad valitud " +
      "AI-teenuse sinu enda brauseris. Seal kehtivad selle teenuse tingimused vastavalt sinu enda konto võimalustele " +
      "ning saadava analüüsi kvaliteet võib oluliselt sõltuda ka valitud AI-mudelist: paremad mudelid annavad parema " +
      "kvaliteediga analüüsi, tasuta teenus võib anda väga halva tulemuse. AI poolt genereeritud kirjeldav analüüs on " +
      "seega eraldiseisev tegevus, mille tulemuse kvaliteet ega õigsus ei ole seotud siinsete näidikulaudadega ega siin " +
      "kasutatud andmeallikatega. AI-ga loodud sisu eest vastutab selle sisu genereerinud ja seda sisu kasutav isik." +
      "</strong></p>");
  }

  function backLink() {
    return '<a class="back-link" href="#dataset-list">↑ Tagasi andmestike juurde</a>';
  }

  /* Mooduli oma pealkirja kohal olev staatusrida (kulmu asemel): laadimine / õnnestunud / ebaõnnestunud.
     Vana kulmu sisu (nt "Eesti terviseuuring · ETU42") liigub siia viitena samale reale. */
  function statusLineHtml(config, kind, updatedText) {
    var link = TAI.externalLink(config.seriesVar ? TAI.sourceUrl(config) : TAI.pxwebUrl(config), config.eyebrow);
    if (kind === "loading") return '<p class="module__status">Laen andmeid — ' + link + "</p>";
    if (kind === "error") return '<p class="module__status module__status--error">Andmeid ei õnnestunud laadida! — ' + link + "</p>";
    if (kind !== "loaded") return '<p class="module__status"></p>';
    // Valmis väljavõte, mitte päring allikasse: laadimise kellaaeg ei ütleks andmete seisu kohta midagi.
    // Rea sõnastuse koostab aruanne ise (source.statusLine), link tuleb siit.
    if (config.source && config.source.staticData) {
      return '<p class="module__status">' + config.source.statusLine(function (text) {
        return TAI.externalLink(TAI.sourceUrl(config), text);
      }, updatedText) + "</p>";
    }
    var now = new Date();
    var src = config.seriesVar ? TAI.sourceLabel(config) : "TAI";
    return '<p class="module__status">Andmed laaditud ' + esc(src) + " andmebaasist · " +
      esc(dateFmt.format(now) + " " + timeFmt.format(now)) + " — " + link +
      (updatedText ? " · " + esc(updatedText) : "") + "</p>";
  }

  /* Tabeli enda uuendusaeg (API vastuse "updated" väli) — kuvatakse staatusreal, allikaviite järel. */
  function tableUpdatedText(data) {
    var anyReader = data[Object.keys(data)[0]];
    if (anyReader && anyReader.statusNote) return anyReader.statusNote; // valmis väljavõte kirjeldab oma seisu ise
    var updated = anyReader && anyReader.raw.updated ? new Date(anyReader.raw.updated) : null;
    // Statistikaamet annab tühja uuendusaja kohahoidjana 9999-12-31: sellist kuupäeva ei näita
    return updated && !isNaN(updated) && updated.getFullYear() < 9000 ? "Algandmed seisuga " + dateFmt.format(updated) : null;
  }

  /* Filtrimuutusel (reload()) uuendatakse ainult juba ekraanil oleva mooduli staatusrida, mitte kogu päist. */
  function setStatus(config, kind, updatedText) {
    var el = contentEl.querySelector(".module__status");
    if (el) el.outerHTML = statusLineHtml(config, kind, updatedText);
  }

  /* Mooduli ülemine rida: ainult staatusrida (AI-nupud on alates 19.11.2026 lehe päises, vt aiBoxHtml). */
  function topbarHtml(config, statusHtml) {
    return '<div class="module__topbar">' + statusHtml + "</div>";
  }

  /* AI-nupud lehe päises (js/app.js käivitus täidab #ai-box): üks nupukomplekt kogu lehele, mitte igasse aruandesse.
     Nupud analüüsivad parajasti avatud aruannet (view) koos valitud filtritega; kui aruannet pole või andmed puuduvad,
     on nupud keelatud (setAiEnabled). */
  function aiBoxHtml() {
    return '<div class="ai-box__row"><span class="ai-box__label">Analüüsi kuvatud andmeid AI-ga:</span>' +
        TAI.aiTargets.map(function (t) {
          return '<button type="button" class="ai-box__btn" data-ai="' + esc(t.id) + '">' + esc(t.label) + "</button>";
        }).join("") +
      "</div>" +
      '<p class="ai-box__msg" role="status" aria-live="polite"></p>';
  }
  if (aiBoxEl) {
    if (aiOn) aiBoxEl.innerHTML = aiBoxHtml();
    else aiBoxEl.hidden = true;   // avalik koopia: nupukast puudub, element jääb (klõpsukuulaja allpool vajab seda)
  }

  function renderLoading(config) {
    view = null;
    setAiEnabled(false, "Andmed laaditakse");
    clearAiNotice();
    contentEl.setAttribute("aria-busy", "true");
    contentEl.innerHTML =
      backLink() +
      '<header class="module__head">' +
        topbarHtml(config, statusLineHtml(config, "loading")) +
        '<h2 tabindex="-1">' + esc(config.fullTitle) + "</h2>" +
      "</header>" +
      '<div class="skeleton" aria-label="Laadin andmestikku ' + esc(config.title) + '">' +
        '<div class="skeleton__bar skeleton__bar--short"></div>' +
        '<div class="skeleton__bar skeleton__bar--title"></div>' +
        '<div class="skeleton__bar"></div>' +
        '<div class="skeleton__block"></div>' +
      "</div>";
  }

  function renderError(config, err) {
    view = null;
    var info = TAI.describeError(err, config);
    setAiEnabled(false, "Andmeid ei õnnestunud laadida");
    clearAiNotice();
    contentEl.setAttribute("aria-busy", "false");
    contentEl.innerHTML =
      backLink() +
      '<header class="module__head">' +
        topbarHtml(config, statusLineHtml(config, "error")) +
        '<h2 tabindex="-1">' + esc(config.fullTitle) + "</h2>" +
        '<p class="module__subtitle">' + esc(TAI.describe(config)) + "</p>" +
      "</header>" +
      '<div class="error-box" role="alert">' +
        "<h3>" + esc(info.title) + "</h3>" +
        "<p>" + esc(info.text) + "</p>" +
        '<button type="button" class="btn" data-action="retry">Proovi uuesti</button>' +
        (info.offerUpload ?
          '<div class="error-box__upload">' +
            '<label for="upload-file">Või lae andmed failina üles</label>' +
            '<p class="muted">Ava ' + TAI.externalLink(config.seriesVar ? TAI.sourceUrl(config) : TAI.pxwebUrl(config),
              "tabel " + config.code + " " + (config.seriesVar ? TAI.sourceLabel(config) : "TAI") + " andmebaasis") +
              ", vali kõik väärtused ja salvesta vormingus JSON-stat.</p>" +
            '<input type="file" id="upload-file" accept=".json,application/json">' +
          "</div>" : "") +
      "</div>";

    contentEl.querySelector('[data-action="retry"]').addEventListener("click", function () { select(config.code); });
    var input = contentEl.querySelector("#upload-file");
    if (input) {
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) return;
        TAI.readUploadedFile(file, config).then(function (reader) {
          // Üleslaaditud fail sisaldab kogu tabelit → sama lugeja teenindab kõiki vaateid ja filtreid.
          var data = {};
          // lisapäringud teisest tabelist (extraUrl) jäävad välja: üleslaaditud fail ei sisalda nende andmeid
          var fileQueries = config.queries(stateOf(config));
          Object.keys(fileQueries).forEach(function (name) { if (!fileQueries[name].extraUrl) data[name] = reader; });
          setRowStatus(config.code, null);
          renderModule(config, data, { source: "file", fileName: file.name });
        }).catch(function (e) {
          renderError(config, e);
        });
      });
    }
  }

  // ---- moodul ---------------------------------------------------------

  function stateOf(config) {
    if (!states[config.code]) states[config.code] = defaultState(config);
    return states[config.code];
  }

  /*
   * Valitud lõige (asendab varasema reegli „näita ainult siis, kui filter erineb vaikeväärtusest“):
   * KPI kastis ning iga joonise ja andmetabeli pealkirja all on alati näha, milliste valikute (ka vaikevalik) alusel numbrid
   * kuvatakse. Selle koostavad TAI.sliceParts/trendSlice/breakdownSlice (module.js); vana ülemine rida „Valitud lõige — …“ kadus.
   */
  var SEX_OPTIONS = TAI.SEX_OPTIONS;

  /*
   * Filtrid: kõik lõiked, sh Sugu, on rippmenüüd, igal aruandel oma (config.filters järjekorras).
   * Kaks rida: pealmises rippmenüüd, igaühe all selle filtri võrdlusnupp või -nupud (nt Sugu all
   * "Sooline võrdlus"), kui aruanne seda võrdlust toetab; korraga on sees üks võrdlus. Kui võrdlus on sees, näitab selle filtri menüü
   * võrdluse rida (nt "Mehed vrdl Naised"); mõne väärtuse valimine lülitab võrdluse välja, nupp ja menüü on alati kooskõlas.
   */
  function renderFilters(config, state) {
    var html = '<div class="filter-block"><div class="filters" role="group" aria-label="Filtrid">';
    (config.filters || []).forEach(function (code) {
      var v = config.vars[code];
      var id = "filter-" + code;
      var active = TAI.activeComparisonFor(config, state, code);
      var comparing = !!active;
      // optionLabels (valikuline): rippmenüü sildid hierarhia-taandega (nt „– Kardioloog“); mujal kasutatakse puhtaid labels'eid
      var optionLabels = v.optionLabels || v.labels;
      var options = TAI.isEtuSex(config, code) ? SEX_OPTIONS : v.values.map(function (val, i) { return [val, optionLabels[i]]; });
      html += '<div class="field"><label for="' + esc(id) + '">' + esc(v.label) + "</label>" +
        '<select id="' + esc(id) + '" data-filter="' + esc(code) + '">' +
        options.map(function (o) {
          return '<option value="' + esc(o[0]) + '"' + (!comparing && state[code] === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>";
        }).join("") +
        (comparing ? '<option value="compare" selected disabled>' + esc(active.label) + "</option>" : "") +
        "</select>" +
        TAI.comparisonsFor(config, code).map(function (c) {
          return '<button type="button" class="compare-btn" id="' + c.buttonId + '" data-action="toggle-compare" data-compare="' + c.flag +
            '" aria-pressed="' + (state[c.flag] ? "true" : "false") + '">' + esc(c.buttonLabel) + "</button>";
        }).join("") +
        "</div>";
    });
    return html + "</div></div>";
  }

  /* Filtriploki uuesti joonistamine kohapeal (nupp ja Sugu menüü peavad olema kooskõlas); fookus jääb samale elemendile. */
  function refreshFilters() {
    var block = contentEl.querySelector(".filter-block");
    if (!block || !view) return;
    var activeId = block.contains(document.activeElement) ? document.activeElement.id : "";
    block.outerHTML = renderFilters(view.config, stateOf(view.config));
    if (activeId) {
      var el = document.getElementById(activeId);
      if (el) el.focus({ preventScroll: true });
    }
  }

  /* Mooduli karkass: eyebrow, pealkiri, alapealkiri, meta, filtrid, sisu, jalus. */
  function renderModule(config, data, source) {
    var state = stateOf(config);
    view = { config: config, data: data, source: source };

    var meta = [];
    if (source.source === "file") meta.push("Allikas: fail " + source.fileName);
    var footnotes = typeof config.footnotes === "function" ? config.footnotes(data) : config.footnotes;

    document.title = config.title + " · " + BASE_TITLE;
    contentEl.setAttribute("aria-busy", "false");
    contentEl.innerHTML =
      backLink() +
      '<article class="module"' + (source.source === "file" ? ' data-source="file"' : "") + ">" +   // AI juhis (ai-prompt.js) nimetab siis allikaks faili
        '<header class="module__head">' +
          topbarHtml(config, statusLineHtml(config, source.source === "api" ? "loaded" : "none", tableUpdatedText(data))) +
          '<h2 tabindex="-1">' + esc(config.fullTitle) + "</h2>" +
          '<p class="module__subtitle">' + esc(TAI.describe(config)) + "</p>" +
          (meta.length ? '<ul class="module__meta">' + meta.map(function (m) { return '<li class="pill">' + esc(m) + "</li>"; }).join("") + "</ul>" : "") +
        "</header>" +
        siblingSwitchHtml(config) +
        renderFilters(config, state) +
        '<div class="module__body" aria-live="polite"></div>' +
        '<footer class="module__footnotes">' +
          footnotes.map(function (f) { return "<p>" + esc(f) + "</p>"; }).join("") +
          "<p>Allikas: " + esc(config.seriesVar ? TAI.sourceLongLabel(config) : "Tervise Arengu Instituut") + ", " +
            TAI.externalLink(config.seriesVar ? TAI.sourceUrl(config) : TAI.pxwebUrl(config),
              (config.source && config.source.linkText) || "tabel " + config.code) + ".</p>" +
        "</footer>" +
      "</article>";

    renderBody();
  }

  /* Legendi värvilapid: värv tuleb data-swatch atribuudist CSSOM-iga (CSP ei luba style="…" atribuuti HTML-is). */
  function applySwatches(root) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-swatch]"), function (s) {
      s.style.background = s.getAttribute("data-swatch");
    });
  }

  function renderBody() {
    if (!view) return;
    var body = contentEl.querySelector(".module__body");
    if (!body) return;
    clearAiNotice();   // lõikelaual on nüüd teise lõike andmed: teade ja käsitsi kopeerimise tekst ei kehti enam
    var config = view.config;
    var model = TAI.buildModel(config, view.data, stateOf(config));
    // numbriteta lõikes pole AI-l midagi analüüsida (ta võiks hakata ise numbreid pakkuma); aruandel ilma AI-juhiseta (config.ai) nuppe ei ole
    setAiEnabled(TAI.aiAvailable(config) && !model.notice,
      !TAI.aiAvailable(config) ? "Sellel aruandel AI-analüüsi ei ole" : "Selles lõikes andmeid ei ole");
    // Toetamata filtrikombinatsioon: ainult teade, mitte tühjad kaardid ega liidetud hinnang (lõige näitab, mida valiti).
    if (model.notice) {
      body.innerHTML = TAI.sliceHtml(TAI.sliceParts(config, stateOf(config)).join(" · ")) + '<p class="callout">' + esc(model.notice) + "</p>";
      body.classList.remove("is-loading");
      body.removeAttribute("aria-busy");
      body._model = null;
      return;
    }

    var callout = TAI.calloutText(model);
    var html = TAI.renderKpis(model);   // valitud lõige on KPI kastis (module.js)
    if (callout) html += '<p class="callout">' + esc(callout) + "</p>";

    var measureLabel = config.seriesVar ? TAI.measureLabelOf(config, stateOf(config)) : config.indicator.label;
    var unitTxt = config.seriesVar ? TAI.unitText(config, stateOf(config)) : "%";
    var yearOf = function (y) { return config.seriesVar ? TAI.yearLabel(config, y) : y; };
    var trendNote = typeof config.trendNote === "function" ? config.trendNote() : config.trendNote;   // võib sõltuda andmetest

    if (model.trend) {
      html += '<section class="chart-section" aria-labelledby="h-trend">' +
        '<h3 id="h-trend">Trend aastate lõikes</h3>' + TAI.sliceHtml(TAI.trendSlice(model)) +
        '<p class="chart-note">' + esc(measureLabel) + (unitTxt ? " (" + esc(unitTxt) + ")" : "") + ", " +
          esc(config.years.map(yearOf).join(", ")) + "</p>" +
        // üldmudelil võib trendil olla lisajoon (nt EL-27 keskmine, config.decorateModel), seega legend trendi järgi
        TAI.renderLegend(config.seriesVar && model.trend ? model.trend : model.series) +
        '<div class="chart-holder"><svg class="chart" id="chart-trend" role="group" aria-label="Trendijoonis"></svg>' +
        '<div class="tooltip" aria-hidden="true"></div></div>' +
        (trendNote ? '<p class="chart-note chart-note--after">' + esc(trendNote) + "</p>" : "") +
        "</section>";
    }
    if (model.breakdown) {
      var b = model.breakdown;
      html += '<section class="chart-section" aria-labelledby="h-breakdown">' +
        '<h3 id="h-breakdown">' + esc(b.title) + "</h3>" + TAI.sliceHtml(TAI.breakdownSlice(model)) +
        // aasta ja lõige on juba lõike real; siin ainult mõõdik ja ühik (või aruande oma märkus)
        '<p class="chart-note">' + (b.note ? esc(b.note) : esc(measureLabel) +
          (unitTxt ? " (" + esc(unitTxt) + ")" : "") + (b.totals ? ". Katkendjoon näitab koondväärtust." : "")) + "</p>" +
        TAI.renderLegend(model.series) +
        '<div class="chart-holder"><svg class="chart" id="chart-breakdown" role="group" aria-label="Tulpdiagramm"></svg>' +
        '<div class="tooltip" aria-hidden="true"></div></div>' +
        (b.expandable ? '<button type="button" class="btn btn--ghost" data-action="toggle-expand">' +
          (b.expanded ? "Näita vähem" : "Näita kõiki (" + b.totalCount + ")") + "</button>" : "") +
        "</section>";
    }
    html += '<details class="data-details"><summary>Näita andmeid tabelina</summary>' + TAI.renderDataTables(model) + "</details>";
    if (model.sourceNote) html += '<p class="chart-note chart-note--after">' + esc(model.sourceNote) + "</p>";

    body.innerHTML = html;
    applySwatches(body);
    body.classList.remove("is-loading");
    body.removeAttribute("aria-busy");
    body._model = model;
    drawCharts();
  }

  var lastChartWidth = 0;

  function drawCharts() {
    var body = contentEl.querySelector(".module__body");
    if (!body || !body._model) return;
    var model = body._model;
    var trendSvg = body.querySelector("#chart-trend");
    var barSvg = body.querySelector("#chart-breakdown");
    var holder = body.querySelector(".chart-holder");
    if (!holder) return;
    var width = Math.floor(holder.clientWidth);
    lastChartWidth = width;
    if (trendSvg) {
      TAI.drawTrendChart(trendSvg, model, width);
      attachTooltipOnce(trendSvg);
    }
    if (barSvg) {
      TAI.drawBarChart(barSvg, model, width);
      attachTooltipOnce(barSvg);
    }
  }

  // ümberjoonistamisel (resize) sama SVG element jääb alles → kuulajaid mitte dubleerida
  function attachTooltipOnce(svg) {
    if (svg._hasTooltip) return;
    TAI.attachTooltip(svg, svg.nextElementSibling);
    svg._hasTooltip = true;
  }

  // filtrid: muutmine laadib andmed kohe (API) või arvutab failist uuesti
  contentEl.addEventListener("change", function (evt) {
    if (!view) return;
    var t = evt.target;
    var state = stateOf(view.config);
    if (t.matches("select[data-filter]")) {
      state[t.getAttribute("data-filter")] = t.value;
      // väärtuse valimine menüüst lülitab selle filtri võrdluse välja; menüü kaotab seejärel võrdluse rea
      var comp = TAI.activeComparisonFor(view.config, state, t.getAttribute("data-filter"));
      if (comp) {
        state[comp.flag] = false;
        refreshFilters();
      }
    } else {
      return;
    }
    // aadress kajastab vaadet; replaceState ei tekita hashchange'i ega uut ajaloo kirjet
    history.replaceState(null, "", hashFor(view.config));
    reload();
  });

  // "Näita kõiki" / "Näita vähem" (riikide vms kompaktse breakdown-loendi laiendus) — andmed on
  // juba laaditud (API vastuses on kõik väärtused korraga), nii et ei ole vaja uuesti pärida.
  contentEl.addEventListener("click", function (evt) {
    var btn = evt.target.closest('[data-action="toggle-expand"]');
    if (!btn || !view) return;
    var body = contentEl.querySelector(".module__body");
    var flag = body && body._model && body._model.breakdown && body._model.breakdown.expandFlag;
    if (!flag) return;
    var state = stateOf(view.config);
    state[flag] = !state[flag];
    renderBody();
  });

  // Õdetabeli lõike vahetus: ühised filtrid, mille väärtus sobib ka õele, võetakse kaasa.
  contentEl.addEventListener("click", function (evt) {
    var b = evt.target.closest("[data-sibling]");
    if (!b || !view) return;
    var target = TAI.getTable(b.getAttribute("data-sibling"));
    if (!target || target === view.config) return;
    var from = stateOf(view.config), to = stateOf(target);
    (target.filters || []).forEach(function (code) {
      var v = target.vars[code];
      if (from[code] != null && v && v.values.indexOf(from[code]) >= 0) to[code] = from[code];
    });
    location.hash = hashFor(target);   // hashchange → select()
  });

  // "Võrdlus" nupud: võrdlus sisse/välja. Sisse: selle filtri väärtus läheb koondile ja teine võrdlus lülitub välja (üks korraga);
  // välja: filter tagasi koondile ("Kokku").
  contentEl.addEventListener("click", function (evt) {
    var btn = evt.target.closest('[data-action="toggle-compare"]');
    if (!btn || !view) return;
    var config = view.config;
    var state = stateOf(config);
    var comp = comparisonsOf(config).filter(function (c) { return c.flag === btn.getAttribute("data-compare"); })[0];
    if (!comp) return;
    var turnOn = !state[comp.flag];
    comparisonsOf(config).forEach(function (c) { state[c.flag] = false; });
    state[comp.flag] = turnOn;
    var fv = config.vars[comp.filter];
    state[comp.filter] = filterDefault(fv);   // koond; koondita filter (HBSC KU122/123): esimene rühm; või muutuja defaultValue (PKH4 0–14)
    history.replaceState(null, "", hashFor(config));
    refreshFilters();
    reload();
  });

  async function reload() {
    var config = view.config;
    if (view.source.source === "file") { renderBody(); return; }

    var body = contentEl.querySelector(".module__body");
    var myRequest = ++requestId;
    body.classList.add("is-loading");
    body.setAttribute("aria-busy", "true");
    setRowStatus(config.code, "loading");
    setStatus(config, "loading");
    try {
      var data = await TAI.loadTable(config, stateOf(config));
      if (myRequest !== requestId || !view || view.config !== config) return;
      view.data = data;
      setRowStatus(config.code, null);
      renderBody();
      setStatus(config, "loaded", tableUpdatedText(data));
      refreshListIfChanged();
    } catch (err) {
      if (myRequest !== requestId) return;
      console.error(err);
      setRowStatus(config.code, "error");
      renderError(config, err);
    }
  }

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var holder = contentEl.querySelector(".chart-holder");
      if (holder && Math.floor(holder.clientWidth) !== lastChartWidth) drawCharts();
    }, 150);
  });

  // ---- valimine -------------------------------------------------------

  /*
   * config.prepare() (valikuline, tagastab lubaduse): aruanne, mille aastad ja vaikevalikud tulevad andmefailidest
   * (Tervisekassa meta-fail), laeb need enne, kui olek ja filtrid luuakse. Tulemus jäetakse meelde (config._prepared),
   * ebaõnnestumisel proovitakse järgmisel avamisel uuesti.
   */
  function ensureReady(config) {
    if (!config.prepare || config._prepared) return Promise.resolve();
    return config.prepare().then(function () { config._prepared = true; });
  }

  async function select(code, opts) {
    opts = opts || {};
    var config = TAI.getTable(code);
    if (!config) { current = null; setActiveRow(null); renderEmpty(); return; }

    // otselink teise vaate tabelile (nt #KU12 Üldvaates): lülita loend selle vaatesse, et aktiivne rida oleks nähtav
    if (modeOf(TAI.getTable(primaryOf(code))) !== listMode) {
      listMode = modeOf(TAI.getTable(primaryOf(code)));
      renderList();
    }

    current = code;
    var myRequest = ++requestId;
    setActiveRow(code);
    TAI.getTables().forEach(function (t) { if (t.code !== code) setRowStatus(t.code, null); });
    setRowStatus(code, "loading");
    renderLoading(config);
    if (opts.scroll) scrollToContent();

    try {
      await ensureReady(config);   // aruanne, mis vajab enne olekut oma andmete kirjeldust (nt Tervisekassa aastad)
      var data = await TAI.loadTable(config, stateOf(config));
      if (myRequest !== requestId) return;
      setRowStatus(code, null);
      renderModule(config, data, { source: "api" });
      refreshListIfChanged();
      if (opts.scroll) { scrollToContent(); focusHeading(); }
    } catch (err) {
      if (myRequest !== requestId) return;
      console.error(err);
      setRowStatus(code, "error");
      renderError(config, err);
      // sisu vahetus katkestab laadimise ajal alanud sujuva kerimise → keri uuesti
      if (opts.scroll) scrollToContent();
    }
  }

  function scrollBehavior() { return REDUCED_MOTION.matches ? "auto" : "smooth"; }

  /* Uue aruande avamisel algab see ülevalt. Kitsas ekraanil on loend aruande kohal, seega
     keritakse alati; laial ekraanil ainult siis, kui leht on kerinud aruande algusest mööda (nt lugenud pikka
     aruannet ja valib kleepuvast loendist teise), muidu algaks uus aruanne keskelt. */
  /* Sujuv kerimine; kui see ei hakka üldse liikuma (nt mõnes iframe'is, kus brauser animatsiooni ei käivita), hüpatakse kohale.
     Kui leht on hakanud liikuma (animatsioon või kasutaja ise), ei sekkuta. */
  function smoothScrollTo(el) {
    var startY = window.scrollY;
    el.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    setTimeout(function () {
      if (window.scrollY === startY && Math.abs(el.getBoundingClientRect().top) > 2) {
        el.scrollIntoView({ behavior: "instant", block: "start" });
      }
    }, 400);
  }

  function scrollToContent() {
    if (MOBILE_QUERY.matches) {
      smoothScrollTo(contentEl);
    } else if (contentEl.getBoundingClientRect().top < 0) {
      // laial ekraanil kohe (mitte sujuvalt): sisu vahetub ja kasvab kerimise ajal, sujuv kerimine katkeks
      contentEl.scrollIntoView({ behavior: "instant", block: "start" });
    }
  }

  function focusHeading() {
    if (!MOBILE_QUERY.matches) return;
    var h = contentEl.querySelector(".module__head h2");
    if (h) h.focus({ preventScroll: true });
  }

  function onHashChange() {
    var parsed = parseHash();
    var config = TAI.getTable(parsed.code);
    var scroll = pendingScroll;
    pendingScroll = false;
    if (!config) {
      if (current) { current = null; setActiveRow(null); renderEmpty(); }
      return;
    }
    // olek luuakse alles pärast prepare()-i (aastad ja vaikevalikud tulevad andmetest); ebaõnnestumisel jätkub tavapäraselt,
    // select() näitab siis selge veateate
    if (config.prepare && !config._prepared && !config._prepareSkip) {
      pendingScroll = scroll;
      ensureReady(config).then(onHashChange, function () { config._prepareSkip = true; onHashChange(); });
      return;
    }
    config._prepareSkip = false;
    var before = JSON.stringify(states[config.code] || null);
    states[config.code] = stateFromParams(config, parsed.params);
    var filtersChanged = before !== JSON.stringify(states[config.code]);

    if (config.code !== current || scroll) {
      select(config.code, { scroll: scroll });
    } else if (filtersChanged) {
      // sama tabel, teised filtrid (nt brauseri „tagasi“ või käsitsi muudetud aadress)
      if (view && view.config === config) { renderModule(config, view.data, view.source); if (view.source.source !== "file") reload(); }
      else select(config.code);
    }
  }

  // ---- käivitus -------------------------------------------------------

  // „↑ Tagasi andmestike juurde“: keri loendini, aadressi (valitud tabelit) mitte muuta
  contentEl.addEventListener("click", function (evt) {
    var link = evt.target.closest(".back-link");
    if (!link) return;
    evt.preventDefault();
    smoothScrollTo(listEl);
    var activeBtn = listEl.querySelector(".dataset.is-active .dataset__button");
    if (activeBtn) activeBtn.focus({ preventScroll: true });
  });

  // ---- AI-analüüsi nupud (juhis: js/ai-prompt.js) ----------------------------
  // Oma mudelit ega API-kutset pole: tekst läheb lõikelauale ja teenus avaneb külastaja enda kontol.

  // execCommand("copy") ei küsi brauseri lõikelaua-luba (Clipboard API küsib näiteks file:// alt avades)
  function copyViaTextarea(str) {
    var ta = document.createElement("textarea");
    ta.value = str;
    ta.setAttribute("readonly", "");
    // 16 px: iOS ei suumi lehte; setSelectionRange: iOS-is select() üksi ei vali kirjutuskaitstud teksti
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, str.length);
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // Alati ekraani vasakus servas (AI-aken avaneb paremale), et aken seda ei kataks
  function showAiToast(text) {
    var el = document.getElementById("ai-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ai-toast";
      el.className = "ai-toast";
      el.setAttribute("role", "status");
      el.innerHTML = '<p class="ai-toast__text"></p><button type="button" class="ai-toast__close">Selge</button>';
      el.querySelector("button").addEventListener("click", function () { el.hidden = true; });
      document.body.appendChild(el);
    }
    el.querySelector("p").textContent = text;
    el.hidden = false;
  }

  /*
   * Teise saidi lehele ei saa meie lehelt midagi kuvada. Chrome/Edge „Document Picture-in-Picture“ annab aga
   * alati peal ujuva väikese akna meie enda HTML-iga, mis jääb AI akna peale. Muudes brauserites (või kui avamine
   * ebaõnnestub, nt iframe'is) kuvatakse sama teade vasakus alanurgas.
   */
  function showAiNotice(text, aiWindow) {
    var dpip = window.documentPictureInPicture;
    if (!dpip || !dpip.requestWindow) { showAiToast(text); return; }
    dpip.requestWindow({ width: 380, height: 200 }).then(function (pip) {
      var d = pip.document;
      // Stiil CSSOM-iga (mitte <style> ega style="…"), et range CSP seda ei blokeeriks; värvid ja mõõdud samad mis varem
      d.head.innerHTML = '<meta charset="utf-8"><title>Juhis</title>';
      d.body.innerHTML = '<p></p><button type="button">Sulge</button>';
      d.body.style.cssText = "margin:0;padding:16px;font:500 16px/1.4 Roboto,system-ui,sans-serif;color:#0e0f21;background:#E4ECFF;border-left:6px solid #3866E6;box-sizing:border-box;height:100vh";
      d.body.querySelector("p").style.cssText = "margin:0 0 12px";
      d.body.querySelector("button").style.cssText = "font:inherit;font-size:14px;cursor:pointer;padding:5px 18px;border:0;border-radius:999px;background:#181E54;color:#fff";
      d.body.querySelector("p").textContent = text;
      d.body.querySelector("button").addEventListener("click", function () {
        // Sulgemisel läheb fookus näidikulaua aknale ja AI-aken jääks selle taha: toome AI-akna tagasi ette
        pip.addEventListener("pagehide", function () { try { if (aiWindow && !aiWindow.closed) aiWindow.focus(); } catch (e) { /* teine päritolu */ } });
        try { if (aiWindow && !aiWindow.closed) aiWindow.focus(); } catch (e) { /* teine päritolu */ }
        pip.close();
      });
    }).catch(function () { showAiToast(text); });
  }

  // Puuteekraaniga seadmel (telefon, tahvel) pole Ctrl+V-d ja aken ei avane kõrvale, vaid uuel vahelehel või rakenduses
  function isTouchDevice() { return window.matchMedia("(pointer: coarse)").matches; }

  function aiCopiedText() {
    return "Näidikulaua andmed on kopeeritud lõikelauale. " + (isTouchDevice()
      ? "Hoia AI vestlusaknas sõrme tekstikastil, vali „Kleebi“ ja saada."
      : "Vajuta AI vestlusaknas Ctrl+V, et sisestada need analüüsiks, ja seejärel Enter.");
  }

  function aiManualCopyText() {
    return "Automaatne kopeerimine ei õnnestunud. Kopeeri tekst siit käsitsi " + (isTouchDevice()
      ? "(hoia sõrme tekstil, vali kõik ja kopeeri)"
      : "(Ctrl+A, Ctrl+C)") + " ja kleebi avanenud vestlusaknasse:";
  }

  /* Avab akna ja katkestab kohe selle viite meie aknale (window.opener = null), et AI-teenuse leht ei saaks
     näidikulaua akent juhtida. "noopener" features-stringis ei sobi: siis tagastab window.open alati null
     ja allolev varuhaar arvaks, et aken blokeeriti. */
  function openDetached(url, name, features) {
    var win = features ? window.open(url, name, features) : window.open(url, name);
    if (win) { try { win.opener = null; } catch (e) { /* ei õnnestunud — aken avaneb siiski */ } }
    return win;
  }

  function openAiService(url) {
    if (isTouchDevice()) return openDetached(url, "tai-ai-analysis");
    var w = Math.round(screen.availWidth * 0.5), h = screen.availHeight - 40;
    var left = (screen.availLeft || 0) + screen.availWidth - w, top = screen.availTop || 0;
    return openDetached(url, "tai-ai-analysis", "popup=yes,width=" + w + ",height=" + h + ",left=" + left + ",top=" + top);
  }

  /* Nupud on lehe päises ja kehtivad avatud aruandele: keelatud, kui aruannet pole, see laeb või lõikes andmeid ei ole. */
  function setAiEnabled(on, reason) {
    if (!aiBoxEl) return;
    aiBoxEl.querySelectorAll("button[data-ai]").forEach(function (b) {
      b.disabled = !on;
      if (on) b.removeAttribute("title"); else b.title = reason || "";
    });
  }

  function clearAiNotice() {
    var box = aiBoxEl;
    if (box) {
      var msg = box.querySelector(".ai-box__msg");
      if (msg) msg.textContent = "";
      var ta = box.querySelector(".ai-box__text");
      if (ta) ta.parentNode.removeChild(ta);
    }
    var toast = document.getElementById("ai-toast");
    if (toast) toast.hidden = true;
    var dpip = window.documentPictureInPicture;
    if (dpip && dpip.window) { try { dpip.window.close(); } catch (e) { /* juba suletud */ } }
  }

  // „Avaleht“ päises: näita avaleht (tühi olek) uuesti laadimata; Ctrl/Shift/keskmise klõpsuga avaneb leht tavaliselt
  // (href="./"). Brauseri „Tagasi“ viib eelmise aruande juurde (hashchange → select()).
  var homeLink = document.getElementById("home-link");
  if (homeLink) {
    homeLink.addEventListener("click", function (evt) {
      if (evt.button !== 0 || evt.ctrlKey || evt.shiftKey || evt.altKey || evt.metaKey) return;
      evt.preventDefault();
      if (location.hash) history.pushState(null, "", location.pathname + location.search);
      requestId++;   // pooleli aruande laadimise tulemus jäetakse kõrvale
      TAI.getTables().forEach(function (t) { setRowStatus(t.code, null); });
      current = null; setActiveRow(null); renderEmpty();
      window.scrollTo(0, 0);
    });
  }

  // Kleepuv riba (arvutivaates, proov): kui leht on päisest mööda kerinud, jääb päis kompaktse ribana ekraani ülaserva.
  // #site-top hoiab päise koha (kõrgus CSSOM-iga), et sisu ei hüppaks; telefonivaates (MOBILE_QUERY) riba ei kinnitu.
  var siteTop = document.getElementById("site-top");
  var barH = 0;   // päise kõrgus laiendatud kujul
  function setStuck(on) {
    if (on) { siteTop.style.height = siteTop.offsetHeight + "px"; siteTop.classList.add("is-stuck"); }
    else { siteTop.classList.remove("is-stuck"); siteTop.style.height = ""; }
  }
  function updateStickyBar() {
    if (!siteTop) return;
    var stuck = siteTop.classList.contains("is-stuck");
    if (MOBILE_QUERY.matches) { if (stuck) setStuck(false); return; }
    if (!stuck) barH = siteTop.offsetHeight;
    var want = window.scrollY > barH;
    if (want !== stuck) setStuck(want);
  }
  window.addEventListener("scroll", updateStickyBar, { passive: true });
  window.addEventListener("resize", function () { if (siteTop) setStuck(false); updateStickyBar(); });

  aiBoxEl.addEventListener("click", function (evt) {
    var btn = evt.target.closest("button[data-ai]");
    if (!btn || !view) return;
    var target = TAI.aiTargets.filter(function (t) { return t.id === btn.getAttribute("data-ai"); })[0];
    if (!target) return;
    var box = aiBoxEl;
    var msg = box.querySelector(".ai-box__msg");
    var prompt = TAI.buildAiPrompt(view.config, contentEl);

    // Järjekord on oluline: (1) kopeeri enne uut akent, sest pärast seda pole leht fookuses ja brauser küsiks luba;
    // (2) ava AI-aken enne teate akent, sest teate akna loomine kulutab kasutaja klõpsu ja brauser blokeeriks avamise.
    var copied = copyViaTextarea(prompt);
    btn.focus({ preventScroll: true });
    var existing = box.querySelector(".ai-box__text");
    // Kopeerimise õnnestumise teade on ainult ujuvas aknas või alanurgas (mitte topelt).
    // Nupukasti jääb tekst ainult siis, kui kopeerimine ebaõnnestus, sest see juhendab sealset tekstikasti.
    if (copied) {
      msg.textContent = "";
      if (existing) existing.parentNode.removeChild(existing);
    } else {
      msg.textContent = aiManualCopyText();
      window.scrollTo(0, 0);   // teade ja käsitsi kopeerimise kast on päises: kleepuv riba neid ei mahuta
      if (!existing) {
        existing = document.createElement("textarea");
        existing.className = "ai-box__text";
        existing.readOnly = true;
        existing.rows = 8;
        existing.setAttribute("aria-label", "Analüüsi juhis käsitsi kopeerimiseks");
        box.appendChild(existing);
      }
      existing.value = prompt;
    }

    var opened = openAiService(target.url);
    if (!opened) opened = openDetached(target.url, "_blank");
    showAiNotice(copied ? aiCopiedText() : msg.textContent, opened);
  });

  // printimine: andmetabel avatakse, pärast taastatakse kasutaja valik
  var reopened = [];
  window.addEventListener("beforeprint", function () {
    reopened = Array.prototype.filter.call(contentEl.querySelectorAll("details.data-details"), function (d) { return !d.open; });
    reopened.forEach(function (d) { d.open = true; });
  });
  window.addEventListener("afterprint", function () {
    reopened.forEach(function (d) { d.open = false; });
    reopened = [];
  });

  renderList();
  renderFooter();
  window.addEventListener("hashchange", onHashChange);
  if (TAI.getTable(parseHash().code)) {
    onHashChange();
  } else {
    renderEmpty();
  }
})(window.TAI);
