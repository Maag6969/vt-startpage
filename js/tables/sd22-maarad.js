/*
 * Enesetappude määrad SD21 aruande kõrvale: TAI tabel SD22 (surmad 100 000 elaniku kohta, 2005–2025).
 * Kaks lisakaarti arvu kõrval: standarditud määr ja üldkordaja; vanuserühma valikul selle rühma määr.
 * Võrdlusel (sugu, noorte vanuserühmad) on määrad iga rühma kaardi all. Lehel määrasid ei arvutata:
 * näidatakse TAI avaldatud väärtused, arvutatakse ainult muutus eelmise aastaga.
 *
 * API kontrollitud 30.11.2026: SD22 Vanuserühm „0“ = suremuse üldkordaja, „22“ = standarditud suremuskordaja,
 * „1“–„21“ vanuserühmad; koondrühmi 0–17 ja 85+ ei ole. „Surma põhjus“ kood 92 on enesetapp nagu SD21-s.
 */
(function (TAI) {
  "use strict";

  var URL = "https://statistika.tai.ee/api/v1/et/Andmebaas/01Rahvastik/04Surmad/SD22.px";
  var CAUSE = "92", CRUDE = "0", STANDARD = "22", TOTAL_AGE = "0";

  /* SD21 vanuserühma kood → SD22 kood (null = SD22-s sellist rühma pole: 0–17, 85 ja vanemad, vanus teadmata). */
  function sd22Age(code) {
    var n = Number(code);
    if (n >= 1 && n <= 3) return String(n);          // 0, 1–9, 10–14
    if (n >= 5 && n <= 18) return String(n - 1);     // 15–19 … 80–84
    if (n >= 20 && n <= 23) return String(n - 2);    // 85–89 … 100 ja vanemad
    return null;
  }

  var format1 = new Intl.NumberFormat("et-EE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  /* Lisapäring: valitud (või võrreldavad) sood ja vanuserühmad, kõik aastad. */
  function rateQuery(config, state) {
    var active = TAI.activeComparison(config, state);
    var sexes = active && active.filter === "Sugu" ? active.values : [state.Sugu || "0"];
    var chosen = active && active.filter === "Vanuserühm" ? active.values : [state["Vanuserühm"] || TOTAL_AGE];
    var ages = [];
    chosen.forEach(function (c) {
      var list = c === TOTAL_AGE ? [CRUDE, STANDARD] : [sd22Age(c)];
      list.forEach(function (a) { if (a !== null && ages.indexOf(a) < 0) ages.push(a); });
    });
    if (!ages.length) ages = [CRUDE];   // valitud rühmal määra pole: kaart ütleb seda, päring peab olema korrektne
    function items(code, values) { return { code: code, selection: { filter: "item", values: values } }; }
    return {
      extraUrl: URL,
      body: {
        query: [
          { code: "Aasta", selection: { filter: "all", values: ["*"] } },
          items("Surma põhjus", [CAUSE]), items("Sugu", sexes), items("Vanuserühm", ages)
        ],
        response: { format: "json-stat2" }
      }
    };
  }

  function rateAt(reader, year, sex, age) {
    if (!reader || !year || age === null) return null;
    var v = reader.get({ Aasta: year, "Surma põhjus": CAUSE, Sugu: sex, "Vanuserühm": age });
    return v === undefined ? null : v;
  }

  /* Üks lisakaart; `age` on SD22 kood või null, `noAge` ütleb siis, miks väärtust pole. */
  function card(reader, label, year, prevYear, sex, age, noAge) {
    var value = rateAt(reader, year, sex, age);
    var previous = rateAt(reader, prevYear, sex, age);
    return {
      cardLabel: label, label: label, year: year, prevYear: prevYear, value: value,
      valueText: value === null ? null : format1.format(value),
      delta: TAI.delta(value, previous, "", 1),
      valence: "neutral",
      missingText: !reader ? "Määra ei õnnestunud laadida" : age === null ? noAge : "Määra pole avaldatud"
    };
  }

  function decorateModel(model, data) {
    if (!model.kpis.length) return;
    var state = model.state, reader = data.rate || null;
    var year = model.kpis[0].year, prevYear = model.kpis[0].prevYear;
    var sex = state.Sugu || "0", ageChoice = state["Vanuserühm"] || TOTAL_AGE;

    if (model.comparison) {
      model.kpis.forEach(function (k, i) {
        var s = model.series[i];
        var kSex = s.cmpVar === "Sugu" ? s.cmpCode : sex;
        var kAge = s.cmpVar === "Vanuserühm" ? s.cmpCode : ageChoice;
        function text(age) {
          var v = rateAt(reader, k.year, kSex, age);
          return v === null ? "pole avaldatud" : format1.format(v);
        }
        k.cardLabel = k.cardLabel + " · enesetappude arv";   // suur number on arv, määr on selle all
        if (!reader) k.note = "Määra ei õnnestunud laadida";
        else if (kAge === TOTAL_AGE) k.note = "Standarditud määr 100 000 kohta: " + text(STANDARD) + " · üldkordaja: " + text(CRUDE);
        else k.note = "Määr 100 000 kohta: " + text(sd22Age(kAge));
      });
      return;
    }

    var total = ageChoice === TOTAL_AGE;
    model.extraKpis = [
      card(reader, "Standarditud määr 100 000 elaniku kohta", year, prevYear, sex, total ? STANDARD : null,
           "Vanuserühmale ei arvutata"),
      card(reader, total ? "Üldkordaja 100 000 elaniku kohta" : "Vanuserühma määr 100 000 elaniku kohta", year, prevYear, sex,
           total ? CRUDE : sd22Age(ageChoice), "Määra ei ole avaldatud")
    ];
  }

  /* Lisalause kokkuvõttesse: ainult kaartidel olevad määrad. */
  function calloutExtra(model) {
    var cards = (model.extraKpis || []).filter(function (c) { return c.value !== null; });
    if (!cards.length) return null;
    return cards.map(function (c) { return c.cardLabel + " oli " + c.valueText; }).join(". ") + ".";
  }

  TAI.sd22 = { query: rateQuery, decorateModel: decorateModel, calloutExtra: calloutExtra, ageCode: sd22Age };
})(window.TAI);
