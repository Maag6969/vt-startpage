/*
 * Eurostat hlth_cd_asdr2 — enesetappude standarditud suremuskordaja 100 000 elaniku kohta, Eesti Euroopa Liidu võrdluses
 * (30.11.2026). Sama kuju mis eurostat-ilc-pw01.js (seriesVar = "geo", GET-päring).
 *
 * API kontrollitud 30.11.2026: unit=RT, icd10=X60-X84_Y870, sex T/M/F, age TOTAL/Y_LT65/Y_GE65, aastad 2011–2023.
 * Trend: KPI-seeria on ainult Eesti; EL-27 joon lisatakse decorateModel-is teise trendijoonena (võrdlusel mitte).
 * Pingerida („N. kohal“) arvutatakse lehel kõigi EL-27 riikide väärtustest (mitte ainult joonisel näha olevatest),
 * 1. koht = kõrgeim määr.
 *
 * NB: arvud erinevad TAI SD22 omadest; neid ei tohi omavahel võrrelda (vt joonealused).
 */
(function (TAI) {
  "use strict";

  var YEARS = ["2011", "2012", "2013", "2014", "2015", "2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023"];
  var EU = "EU27_2020";

  var COUNTRIES = [
    ["EE", "Eesti"], ["LV", "Läti"], ["LT", "Leedu"], ["FI", "Soome"], ["SE", "Rootsi"], ["DK", "Taani"],
    ["AT", "Austria"], ["BE", "Belgia"], ["BG", "Bulgaaria"], ["ES", "Hispaania"], ["NL", "Holland"], ["HR", "Horvaatia"],
    ["IE", "Iirimaa"], ["IT", "Itaalia"], ["EL", "Kreeka"], ["CY", "Küpros"], ["LU", "Luksemburg"], ["MT", "Malta"],
    ["PL", "Poola"], ["PT", "Portugal"], ["FR", "Prantsusmaa"], ["RO", "Rumeenia"], ["DE", "Saksamaa"], ["SK", "Slovakkia"],
    ["SI", "Sloveenia"], ["CZ", "Tšehhi"], ["HU", "Ungari"]
  ];
  var CODES = COUNTRIES.map(function (c) { return c[0]; });
  var DEFAULT_COUNTRIES = ["EE", "LV", "LT", "FI", "SE", "DK"];   // Balti riigid ja Põhjamaad (EL)

  /* Eesti koht EL-27 seas valitud aastal ja lõikes; null, kui Eesti väärtus puudub. */
  function ranking(reader, year, sex, age) {
    if (!reader) return null;
    var list = [];
    CODES.forEach(function (geo) {
      var v = reader.get({ time: year, geo: geo, sex: sex, age: age });
      if (v !== null && v !== undefined) list.push({ code: geo, value: v });
    });
    var ee = list.filter(function (x) { return x.code === "EE"; })[0];
    if (!ee) return null;
    list.sort(function (a, b) { return b.value - a.value; });
    return {
      rank: 1 + list.filter(function (x) { return x.value > ee.value; }).length,
      count: list.length, high: list[0], low: list[list.length - 1]
    };
  }

  /* Koht öeldakse alati koos aastaga: „2023. a 4. kohal EL-i 27 riigi hulgas“. */
  function rankText(config, year, r) {
    return TAI.labelOf(config, config.yearVar, year) + ". a " + r.rank + ". kohal " + (r.count === CODES.length
      ? "EL-i " + r.count + " riigi hulgas"
      : r.count + " EL-i riigi hulgas, mille andmed on olemas");
  }

  function decorateModel(model, data) {
    if (model.comparison || !model.kpis.length) return;
    var state = model.state, kpi = model.kpis[0];
    var sex = state.sex || "T", age = state.age || "TOTAL";
    if (model.trend && data.trend) {
      model.trend.push({
        code: EU, label: "EL-27 keskmine", color: "var(--series-2)", valence: "neutral",
        points: model.config.years.map(function (y) {
          var v = data.trend.get({ time: y, geo: EU, sex: sex, age: age });
          return { year: y, value: v === undefined ? null : v };
        })
      });
    }
    var barYear = model.breakdown ? model.breakdown.year : kpi.year;
    model.euRank = barYear === kpi.year ? ranking(data.breakdown, kpi.year, sex, age) : null;
    if (model.euRank) {
      kpi.note = "Eesti on " + rankText(model.config, kpi.year, model.euRank) + " (1. koht = kõrgeim määr, halvim tulemus)";
    }
    kpi.wide = true;
  }

  /* Kokkuvõte (config.callout): ainult lehel olevad arvud; hinnangut ei anta. */
  function callout(model, fmt, suffix) {
    var config = model.config, k = model.kpis[0], sentences = [];
    if (k.value !== null) {
      var s = TAI.inYear(config, k.year) + suffix + " oli Eesti enesetappude standarditud suremuskordaja " +
        fmt(k.value) + " juhtu 100 000 elaniku kohta";
      if (k.delta) {
        s += k.delta.direction === "flat" ? ", mis on praktiliselt sama kui " + TAI.inYear(config, k.prevYear)
          : ", mis on " + k.delta.text.replace(/^[▲▼→]\s*/, "") + (k.delta.direction === "up" ? " rohkem" : " vähem") +
            " kui " + TAI.inYear(config, k.prevYear);
      }
      sentences.push(s + ".");
      if (k.reference) sentences.push(k.reference.label + " oli " + fmt(k.reference.value) + ".");
    }
    var r = model.euRank;
    if (r) {
      sentences.push("Eesti on " + rankText(config, k.year, r) + "; kõrgeim määr oli riigil „" + TAI.labelOf(config, "geo", r.high.code) +
        "“ (" + fmt(r.high.value) + ") ja madalaim riigil „" + TAI.labelOf(config, "geo", r.low.code) + "“ (" + fmt(r.low.value) + ").");
    }
    return sentences.join(" ");
  }

  TAI.registerTable({
    code: "hlth_cd_asdr2",
    title: "Enesetapud (EL)",
    fullTitle: "Enesetappude määr Euroopa Liidu võrdluses",
    description: "Enesetappude standarditud suremuskordaja 100 000 elaniku kohta, Eesti Euroopa Liidu riikide võrdluses. " +
      "NB! Selle metoodika erineb enesetappude üldkordaja määra arvutamisest!",
    eyebrow: "Eurostat · hlth_cd_asdr2",
    group: "Eurostat",
    ai: { profile: "eurostatSuremus" },

    years: YEARS,
    yearVar: "time",
    seriesVar: "geo",
    seriesValues: ["EE"],
    measureLabel: "Enesetappude standarditud suremuskordaja",
    unit: "",
    unitLabel: "juhtu 100 000 elaniku kohta",
    decimals: 1,
    deltaPhrase: "",
    calloutUnit: false,

    kpiSubject: "Eesti",
    kpiReference: { var: "geo", value: EU, label: "EL-27 keskmine", subjectLabel: "Eesti tulemus", sentence: true },
    decorateModel: decorateModel,
    callout: callout,

    source: {
      label: "Eurostat",
      longLabel: "Eurostat (Euroopa Liidu statistikaamet)",
      url: "https://ec.europa.eu/eurostat/databrowser/product/view/hlth_cd_asdr2"
    },

    vars: {
      time: { label: "Aasta", values: YEARS, labels: YEARS },
      geo: {
        label: "Riik",
        values: CODES.concat([EU]),
        labels: COUNTRIES.map(function (c) { return c[1]; }).concat(["EL-27 keskmine"]),
        totalValue: EU,
        totalLabel: "EL-27 keskmine"
      },
      sex: { label: "Sugu", param: "sugu", values: ["T", "M", "F"], labels: ["Kokku", "Mehed", "Naised"], totalValue: "T" },
      age: {
        label: "Vanuserühm", param: "vanus", values: ["TOTAL", "Y_LT65", "Y_GE65"],
        labels: ["Kokku", "Alla 65-aastased", "65-aastased ja vanemad"], totalValue: "TOTAL"
      }
    },

    filters: ["sex", "age"],
    compare: {
      sex: { kind: "sugu", values: ["M", "F"] },
      age: { kind: "vanus", values: ["Y_LT65", "Y_GE65"] }
    },

    views: {
      trend: true,
      breakdown: {
        var: "geo",
        title: "Riikide võrdlus",
        inPhrase: "riikide võrdluses",
        sort: "desc",
        defaultValues: DEFAULT_COUNTRIES,
        expandFlag: "showAllCountries",
        highlight: "EE"
      }
    },

    queries: function (state) {
      var cfg = TAI.getTable("hlth_cd_asdr2");
      var active = TAI.activeComparison(cfg, state);
      function dim(code, fallback) {
        var values = active && active.filter === code ? active.values : [state[code] || fallback];
        return values.map(function (v) { return code + "=" + encodeURIComponent(v); }).join("&");
      }
      var base = TAI.EUROSTAT_BASE + "hlth_cd_asdr2?format=JSON&lang=EN&unit=RT&icd10=X60-X84_Y870&" +
        dim("sex", "T") + "&" + dim("age", "TOTAL");
      function geoParams(codes) { return codes.map(function (c) { return "geo=" + encodeURIComponent(c); }).join("&"); }
      return {
        trend: base + "&" + geoParams(["EE", EU]),
        breakdown: base + "&" + geoParams(cfg.vars.geo.values) + "&lastTimePeriod=1"
      };
    },

    footnotes: [
      "Surmad, mille algpõhjus on tahtlik enesekahjustus või selle hilisnähud (RHK-10 X60–X84, Y87.0), 100 000 elaniku kohta. " +
        "Standarditud kordaja arvestab riikide rahvastiku vanuskoostise erinevusi (Eurostati Euroopa standardrahvastik).",
      "Eurostati arvud erinevad Tervise Arengu Instituudi omadest (nt 2023. aastal Eesti kohta Eurostatis 14,3 ja TAI tabelis " +
        "SD22 13,7; seisuga 30.11.2026), seega ära võrdle neid omavahel.",
      "Eesti koht pingereas on arvutatud sellel lehel Eurostati väärtustest EL-i riikide seas; 1. koht = kõrgeim määr. " +
        "Väikese arvu juhtude tõttu kõigub riigi määr aastati.",
      // Eurostati taaskasutustingimused: töötlemine tuleb märkida ja lisada, et Eurostat ei vastuta
      "Sellel lehel on Eurostati andmeid töödeldud: valitud on riigid ja rühmad, nimetused on eesti keeles ning " +
        "joonised, pingerida ja kokkuvõttelaused on lehe koostatud. Eurostat ei vastuta selle lehe ega andmete töötlemise eest. " +
        "Andmete taaskasutus on lubatud allikale viidates (CC BY 4.0)."
    ]
  });
})(window.TAI);
