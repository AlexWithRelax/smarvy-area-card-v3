/*!
 * Smarvy Area Card v3.4.0
 * Raumkarte im Glas-Look für Home Assistant.
 * https://github.com/AlexWithRelax/smarvy-area-card-v3
 *
 *   [Raum-Icon] [ Name + Fenster | Temperatur | Luftfeuchte ] [bis zu 4 Geräte-Buttons]
 *
 *   Raum-Icon  tippen: Raumseite öffnen   halten: alle Lichter/Schalter/Ventilatoren aus
 *   Name       tippen: Raumseite öffnen   halten: Thermostat-Pop-up
 *   Button     tippen: schalten/Aktion    halten: Details (more-info) bzw. eigene Halte-Aktion
 *   "⋯"        tippen: Pop-up mit allen Geräten   halten: versteckte Geräte aus
 *
 * Kartentyp: custom:smarvy-area-card-v3. Bestehende Kacheln mit custom:smarvy-area-card (v1/v2)
 * laufen ohne Änderung weiter: Ist die alte Smarvy Area Card nicht installiert, übernimmt v3 auch
 * diesen Typ. Ist sie installiert, laufen beide nebeneinander – zum Vergleichen.
 * Neu u. a.: Bereichs-Automatik (area), HA-Standardaktionen (tap_action/hold_action),
 * natives <dialog>-Pop-up, Container Queries und ein eigener visueller Editor
 * (Geräte sortieren per Ziehen, Live-Zustände, Farbpaletten, sauberes YAML) –
 * die Eingabefelder darin sind HAs eigene (ha-form), also immer im aktuellen HA-Look.
 * Erscheinungsbild (appearance): auto folgt HA wie in v1.1 (im hellen Modus hell),
 * light („Immer hell“, früher dark_text: true) und dark („Immer dunkel“) gelten in beiden Modi.
 * Voraussetzung: HA 2024.8 oder neuer.
 *
 * Installation per HACS (benutzerdefiniertes Repository, Typ „Dashboard“) oder von Hand:
 * Datei nach /config/www/ kopieren und als Ressource (JavaScript-Modul) eintragen,
 * z. B. /local/smarvy-area-card-v3.js?v=3.4.0.
 */
(() => {
  "use strict";

  const VERSION = "3.4.0";
  const TAG = "smarvy-area-card-v3";
  const LEGACY_TAG = "smarvy-area-card"; // Typ der alten Karte (v1/v2), siehe Registrierung
  const EDITOR_TAG = "smarvy-area-card-v3-editor";

  /* ── Feinabstimmung ─────────────────────────────────────────────── */
  const HOLD_DELAY = 250; // ms, bis der Fortschritts-Schleier startet
  const HOLD_FILL = 600; // ms Füllzeit bis "Halten" auslöst (= --smarvy-hold-fill im CSS)
  const MOVE_TOLERANCE = 12; // px Bewegung, ab der ein Halten abgebrochen wird
  const SWIPE_CLOSE = 90; // px Wischweg nach unten, der das Pop-up schließt
  const TEMP_DEBOUNCE = 700; // ms, in denen mehrere +/- Tipps gesammelt werden
  const MIN_NAME_WIDTH = 96; // px, die für Name + Badge mindestens frei bleiben

  /* ── Domains ────────────────────────────────────────────────────── */
  // Tippen = umschalten. Rollläden/Ventile: HA Core stoppt beim Fahren, sonst Gegenrichtung.
  const TOGGLE_DOMAINS = new Set(["light", "switch", "fan", "input_boolean", "cover", "valve", "humidifier", "siren"]);
  // Tippen = ausführen
  const RUN_SERVICES = {
    scene: "scene.turn_on",
    script: "script.turn_on",
    button: "button.press",
    input_button: "input_button.press",
  };
  // Bestimmen "Raum aktiv" und werden bei "Alles aus" abgeschaltet
  const POWER_DOMAINS = new Set(["light", "switch", "fan", "input_boolean"]);
  // Bereichs-Automatik: aus diesen Domains werden Buttons (in dieser Reihenfolge)
  const AUTO_DOMAINS = ["light", "fan", "switch", "cover"];
  const OPENING_CLASSES = new Set(["window", "door", "garage_door", "opening"]);
  // Farbliche Hervorhebung "an" – angelehnt an stateActive() aus dem HA-Frontend
  const ACTIVE_DOMAINS = new Set([
    ...POWER_DOMAINS,
    "humidifier", "siren", "valve", "media_player", "climate", "water_heater",
    "vacuum", "lawn_mower", "lock", "remote", "automation", "binary_sensor",
  ]);
  const INACTIVE_STATES = new Set([
    "off", "closed", "locked", "idle", "standby", "docked", "paused",
    "disarmed", "not_home", "unavailable", "unknown",
  ]);

  const DOMAIN_ICONS = {
    light: "mdi:lightbulb",
    switch: "mdi:power-socket-de",
    fan: "mdi:fan",
    input_boolean: "mdi:toggle-switch",
    climate: "mdi:thermostat",
    media_player: "mdi:cast",
    scene: "mdi:palette",
    script: "mdi:script-text-outline",
    button: "mdi:gesture-tap-button",
    input_button: "mdi:gesture-tap-button",
    lock: "mdi:lock",
    vacuum: "mdi:robot-vacuum",
    humidifier: "mdi:air-humidifier",
    valve: "mdi:valve",
    siren: "mdi:bullhorn",
    automation: "mdi:robot",
  };
  // [offen, zu] je device_class – dieselben Icons wie im HA-Frontend
  const COVER_ICONS = {
    shutter: ["mdi:window-shutter-open", "mdi:window-shutter"],
    blind: ["mdi:blinds-horizontal", "mdi:blinds-horizontal-closed"],
    shade: ["mdi:roller-shade", "mdi:roller-shade-closed"],
    curtain: ["mdi:curtains", "mdi:curtains-closed"],
    garage: ["mdi:garage-open", "mdi:garage"],
    gate: ["mdi:gate-open", "mdi:gate"],
    door: ["mdi:door-open", "mdi:door-closed"],
    window: ["mdi:window-open", "mdi:window-closed"],
    damper: ["mdi:circle", "mdi:circle-slice-8"],
  };
  const HVAC_ICONS = {
    off: "mdi:power",
    heat: "mdi:fire",
    cool: "mdi:snowflake",
    heat_cool: "mdi:sun-snowflake-variant",
    auto: "mdi:thermostat-auto",
    dry: "mdi:water-percent",
    fan_only: "mdi:fan",
  };
  // Theme-Farbnamen (wie im HA-Farbwähler) → var(--name-color)
  const THEME_COLORS = new Set([
    "primary", "accent", "red", "pink", "purple", "deep-purple", "indigo", "blue",
    "light-blue", "cyan", "teal", "green", "light-green", "lime", "yellow", "amber",
    "orange", "deep-orange", "brown", "light-grey", "grey", "dark-grey", "blue-grey",
    "black", "white", "primary-text", "secondary-text", "disabled",
  ]);
  const COLOR_KEYS = [
    "color_on", "color_on_dark", "color_cover", "color_cover_dark",
    "color_door_open", "color_door_open_dark", "color_door_closed", "color_door_closed_dark",
  ];
  // Erscheinungsbild: auto = folgt HA, light = „Immer hell“, dark = „Immer dunkel“
  const APPEARANCES = new Set(["auto", "light", "dark"]);
  const NUMBER_LOCALES = { comma_decimal: "en-US", decimal_comma: "de", space_comma: "fr", quote_decimal: "de-CH" };

  const STRINGS = {
    de: {
      devicesHint: "Tippen schaltet · Halten zeigt Details",
      climate: "Temperatur",
      current: "Ist",
      open: "Offen",
      openCount: (n) => `${n} offen`,
      closed: "Zu",
      more: (n) => `${n} weitere Geräte`,
      close: "Schließen",
      warmer: "Wärmer",
      colder: "Kälter",
      mainHint: "Halten schaltet alles aus",
      missing: "Entität nicht gefunden",
      button: "Button",
    },
    en: {
      devicesHint: "Tap to toggle · hold for details",
      climate: "Temperature",
      current: "Now",
      open: "Open",
      openCount: (n) => `${n} open`,
      closed: "Closed",
      more: (n) => `${n} more devices`,
      close: "Close",
      warmer: "Warmer",
      colder: "Colder",
      mainHint: "Hold to turn everything off",
      missing: "Entity not found",
      button: "Button",
    },
  };

  /* ── Helfer ─────────────────────────────────────────────────────── */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const str = (v) => (v == null ? "" : String(v).trim());
  const toList = (v) => (Array.isArray(v) ? v : [v]).map(str).filter(Boolean);
  const domainOf = (id) => str(id).split(".")[0];
  const isUnavailable = (st) => !st || st.state === "unavailable" || st.state === "unknown";
  const isOn = (st) => st?.state === "on";
  const isActive = (st) =>
    !!st && ACTIVE_DOMAINS.has(domainOf(st.entity_id)) && !INACTIVE_STATES.has(st.state);
  const fire = (node, type, detail) =>
    node.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  const haptic = (node, type) => fire(node, "haptic", type);
  const cssColor = (value) => {
    const c = str(value);
    return THEME_COLORS.has(c) ? `var(--${c}-color)` : c;
  };
  const setText = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
  // ha-icon per Attribut setzen: funktioniert auch, bevor das Element registriert ist
  const setIcon = (el, icon) => {
    if (el.getAttribute("icon") !== icon) el.setAttribute("icon", icon);
  };
  const langOf = (hass) =>
    (hass?.locale?.language || hass?.language || document.documentElement.lang || "de").startsWith("de")
      ? "de"
      : "en";

  const coverIcon = (st, open) => {
    const [opened, closed] = COVER_ICONS[st?.attributes?.device_class] || COVER_ICONS.shutter;
    return open ? opened : closed;
  };
  const openingIcon = (st, open) => {
    const dc = st?.attributes?.device_class;
    if (dc === "door") return open ? "mdi:door-open" : "mdi:door-closed";
    if (dc === "garage_door") return open ? "mdi:garage-open" : "mdi:garage";
    return open ? "mdi:window-open-variant" : "mdi:window-closed-variant";
  };
  const entityIcon = (hass, id, st) =>
    hass?.entities?.[id]?.icon ||
    st?.attributes?.icon ||
    (domainOf(id) === "cover" && st ? coverIcon(st, st.state !== "closed") : "") ||
    DOMAIN_ICONS[domainOf(id)] ||
    "mdi:flash";

  const numberFormats = new Map();
  const formatNumber = (hass, value, decimals) => {
    const n = Number(value);
    if (value == null || !Number.isFinite(n)) return "–";
    const nf = hass?.locale?.number_format;
    const locale = nf === "system" ? undefined : NUMBER_LOCALES[nf] || hass?.locale?.language || hass?.language;
    const key = `${locale}|${decimals}`;
    let format = numberFormats.get(key);
    if (!format) {
      const opts = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
      try {
        format = new Intl.NumberFormat(locale, opts);
      } catch {
        format = new Intl.NumberFormat(undefined, opts);
      }
      numberFormats.set(key, format);
    }
    return format.format(n);
  };
  // Zustand wie in HA formatiert (Nachkommastellen, Einheit, Sprache)
  const formatState = (hass, st, state) => {
    try {
      if (hass?.formatEntityState) return hass.formatEntityState(st, state);
    } catch {
      /* Fallback unten */
    }
    const value = state ?? st.state;
    const unit = st.attributes?.unit_of_measurement;
    return unit ? `${value} ${unit}` : value;
  };
  const formatAttribute = (hass, st, attribute) => {
    try {
      if (hass?.formatEntityAttributeValue) return hass.formatEntityAttributeValue(st, attribute);
    } catch {
      /* Fallback unten */
    }
    return str(st.attributes?.[attribute]);
  };

  // Entitäten eines Bereichs (direkt oder über das Gerät zugeordnet), ohne versteckte/Diagnose
  const areaEntityIds = (hass, areaId) => {
    const ids = [];
    for (const [id, entry] of Object.entries(hass?.entities || {})) {
      if (entry.hidden || entry.entity_category) continue;
      const area = entry.area_id || (entry.device_id && hass.devices?.[entry.device_id]?.area_id);
      if (area === areaId && hass.states[id]) ids.push(id);
    }
    return ids;
  };

  /* ── Konfiguration ──────────────────────────────────────────────── */
  const asAction = (a) => (a && typeof a === "object" && a.action ? a : undefined);

  const normalizeButton = (raw) => {
    if (typeof raw === "string") raw = { entity: raw }; // Kurzform: "- light.flur"
    if (!raw || typeof raw !== "object") return null;
    const button = {
      entity: str(raw.entity),
      icon: str(raw.icon),
      name: str(raw.name),
      tap_action: asAction(raw.tap_action),
      hold_action: asAction(raw.hold_action),
    };
    // v2-Kompatibilität: type navigate | more-info | service
    const type = str(raw.type).toLowerCase();
    if (!button.tap_action) {
      if (type === "navigate" && str(raw.nav_path)) {
        button.tap_action = { action: "navigate", navigation_path: str(raw.nav_path) };
      } else if (type === "more-info") {
        button.tap_action = { action: "more-info" };
      } else if (type === "service" && str(raw.service).includes(".")) {
        let extra = raw.service_data;
        if (typeof extra === "string") {
          try {
            extra = JSON.parse(extra);
          } catch {
            extra = null;
          }
        }
        const data = { ...(extra && typeof extra === "object" ? extra : {}) };
        if (button.entity && data.entity_id == null) data.entity_id = button.entity;
        button.tap_action = { action: "perform-action", perform_action: str(raw.service), data };
      }
    }
    return button.entity || button.tap_action ? button : null;
  };

  const normalizeConfig = (raw) => {
    if (!raw || typeof raw !== "object") throw new Error("Smarvy Area Card: ungültige Konfiguration");
    const maxButtons = Number(raw.max_buttons);
    const blur = raw.blur == null || raw.blur === "" ? 16 : Number(raw.blur);
    const appearance = str(raw.appearance).toLowerCase();
    return {
      area: str(raw.area),
      name: str(raw.name),
      icon: str(raw.icon),
      nav_path: str(raw.nav_path),
      temp_entity: str(raw.temp_entity),
      humidity_entity: str(raw.humidity_entity),
      window_entities: toList(raw.window_entity), // YAML darf auch eine Liste sein
      climate_entity: str(raw.climate_entity),
      show_door_closed: !!raw.show_door_closed,
      cover_invert: !!raw.cover_invert,
      // dark_text: true (v1/v2) heißt „Immer hell“
      appearance: APPEARANCES.has(appearance) ? appearance : raw.dark_text ? "light" : "auto",
      max_buttons: Number.isFinite(maxButtons) ? clamp(Math.round(maxButtons), 1, 4) : 4,
      blur: Number.isFinite(blur) ? clamp(blur, 0, 40) : 16,
      colors: Object.fromEntries(COLOR_KEYS.map((key) => [key, cssColor(raw[key])])),
      buttons: (Array.isArray(raw.buttons) ? raw.buttons : []).map(normalizeButton).filter(Boolean),
      exclude: new Set(toList(raw.exclude_entities)),
    };
  };

  // Konfiguration + Bereichs-Automatik zusammenführen. Eigene Angaben haben Vorrang.
  // Wird von Karte und Editor gleichermaßen genutzt – der Editor zeigt also genau das an,
  // was die Karte tut.
  const resolveConfig = (c, h) => {
    const r = {
      name: c.name,
      icon: c.icon,
      nav: c.nav_path,
      temp: c.temp_entity,
      hum: c.humidity_entity,
      windows: c.window_entities,
      climate: c.climate_entity,
      buttons: c.buttons,
    };
    const area = c.area && h?.areas?.[c.area];
    if (area) {
      const ids = areaEntityIds(h, area.area_id).filter((id) => !c.exclude.has(id));
      const label = (id) => h.states[id]?.attributes?.friendly_name || id;
      // In HA am Bereich hinterlegter Sensor, sonst der erste passende Sensor im Bereich
      const sensorOf = (cls) =>
        ids.find((id) => domainOf(id) === "sensor" && h.states[id]?.attributes?.device_class === cls) || "";
      r.name ||= area.name;
      r.icon ||= area.icon || "";
      r.nav ||= `/home/areas-${area.area_id}`;
      r.temp ||= area.temperature_entity_id || sensorOf("temperature");
      r.hum ||= area.humidity_entity_id || sensorOf("humidity");
      if (!r.windows.length) {
        r.windows = ids.filter(
          (id) => domainOf(id) === "binary_sensor" && OPENING_CLASSES.has(h.states[id]?.attributes?.device_class),
        );
      }
      r.climate ||= ids.find((id) => domainOf(id) === "climate") || "";
      if (!r.buttons.length) {
        r.buttons = ids
          .filter((id) => AUTO_DOMAINS.includes(domainOf(id)))
          .sort(
            (a, b) =>
              AUTO_DOMAINS.indexOf(domainOf(a)) - AUTO_DOMAINS.indexOf(domainOf(b)) || label(a).localeCompare(label(b)),
          )
          .map((id) => ({ entity: id, icon: "", name: "" }));
      }
    }
    r.icon ||= "mdi:home";
    return r;
  };

  // Anzeigename eines Buttons. Navigations-Button ohne Entität: Bereichsname bzw.
  // letzter Pfadteil ("/home/areas-kueche" → "Küche")
  const buttonName = (h, btn, fallback) => {
    const st = btn.entity ? h?.states[btn.entity] : null;
    if (btn.name || st) return btn.name || st.attributes.friendly_name || btn.entity;
    const segment = str(btn.tap_action?.navigation_path).split(/[?#]/)[0].split("/").filter(Boolean).pop() || "";
    const label = h?.areas?.[segment.replace(/^areas-/, "")]?.name || segment.replace(/[-_]+/g, " ");
    return label ? label[0].toUpperCase() + label.slice(1) : btn.entity || fallback;
  };

  /* ── Gesten ─────────────────────────────────────────────────────── */

  // Nach einem ausgelösten Halten das Loslassen schlucken. Sonst landet es in dem
  // Dialog, der gerade geöffnet wurde, und schließt ihn sofort wieder.
  const swallowRelease = () => {
    const types = ["pointerup", "pointercancel", "mouseup", "touchend", "click"];
    let timer = 0;
    const done = () => {
      clearTimeout(timer);
      for (const type of types) window.removeEventListener(type, block, true);
    };
    const block = (ev) => {
      ev.stopPropagation();
      if (ev.cancelable) ev.preventDefault();
      if (ev.type !== "click" && ev.type !== "mouseup") {
        clearTimeout(timer);
        timer = setTimeout(done, 350); // der Klick folgt unmittelbar auf das Loslassen
      }
    };
    for (const type of types) window.addEventListener(type, block, true);
    timer = setTimeout(done, 8000); // Sicherheitsnetz, falls nie ein Loslassen ankommt
  };

  // Tippen / Halten mit Fortschritts-Schleier. Loslassen vor dem Auslösen = Tippen
  // (auch langsames Tippen funktioniert), Wegziehen bricht ab.
  const bindPress = (card, el, { tap, hold, canHold }) => {
    let delayTimer = 0;
    let fillTimer = 0;
    let pointerId = null;
    let x0 = 0;
    let y0 = 0;
    let fired = false;

    const reset = (instant) => {
      clearTimeout(delayTimer);
      clearTimeout(fillTimer);
      delayTimer = fillTimer = 0;
      pointerId = null;
      if (instant) {
        el.classList.add("no-anim");
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("no-anim")));
      }
      el.classList.remove("holding", "touch");
    };

    el.addEventListener("pointerdown", (ev) => {
      fired = false;
      if (ev.button !== 0 || !hold || (canHold && !canHold())) return;
      reset(false);
      pointerId = ev.pointerId;
      x0 = ev.clientX;
      y0 = ev.clientY;
      const touch = ev.pointerType !== "mouse";
      delayTimer = setTimeout(() => {
        el.classList.toggle("touch", touch);
        el.classList.add("holding");
        fillTimer = setTimeout(() => {
          fired = true;
          reset(true);
          haptic(card, "heavy");
          swallowRelease();
          hold();
        }, HOLD_FILL);
      }, HOLD_DELAY);
    });
    el.addEventListener("pointermove", (ev) => {
      if (ev.pointerId === pointerId && Math.hypot(ev.clientX - x0, ev.clientY - y0) > MOVE_TOLERANCE) {
        reset(false);
      }
    });
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
      el.addEventListener(type, () => {
        if (delayTimer || fillTimer) reset(false);
      });
    }
    el.addEventListener("contextmenu", (ev) => ev.preventDefault());
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (fired) {
        fired = false;
        return;
      }
      tap?.();
    });
    // Tastatur: Enter/Leertaste = Tippen (nativ über <button>), Umschalt+Enter = Halten
    el.addEventListener("keydown", (ev) => {
      fired = false; // ein Tastendruck ist nie das Loslassen eines Haltens
      if (ev.key === "Enter" && ev.shiftKey && hold && (!canHold || canHold())) {
        ev.preventDefault();
        hold();
      }
    });
  };

  /* ── Styles ─────────────────────────────────────────────────────── */
  const STYLES = `
    :host {
      display: block;
      --smarvy-text-color: var(--primary-text-color);
      --smarvy-theme-bg: var(--card-background-color, var(--primary-background-color, #ffffff));
      --smarvy-on: var(--config-color-on, var(--state-icon-active-color, #fdd835));
      --smarvy-cover-on: var(--config-color-cover, #34c759);
      --smarvy-door-open: var(--config-color-door-open, #c23232);
      --smarvy-door-closed: var(--config-color-door-closed, #50de65);
      --smarvy-glass-bg: color-mix(in srgb, var(--smarvy-theme-bg) 30%, transparent);
      --smarvy-glass-btn: transparent;
      --smarvy-glass-btn-hover: color-mix(in srgb, var(--smarvy-text-color) 6%, transparent);
      --smarvy-border: color-mix(in srgb, var(--smarvy-text-color) 12%, transparent);
      --smarvy-icon-inactive: color-mix(in srgb, var(--smarvy-text-color) 60%, transparent);
      --smarvy-glass-edge: rgb(255 255 255 / 0.15);
      --smarvy-glass-shimmer: linear-gradient(135deg, rgb(255 255 255 / 0.12) 0%, rgb(255 255 255 / 0) 35%);
      --smarvy-shadow: 0 8px 32px rgb(0 0 0 / 0.12);
      --smarvy-active-btn-bg: color-mix(in srgb, var(--smarvy-on) 15%, transparent);
      --smarvy-active-cover-bg: color-mix(in srgb, var(--smarvy-cover-on) 15%, transparent);
      --smarvy-active-card-bg: linear-gradient(135deg, color-mix(in srgb, var(--smarvy-glass-bg) 85%, var(--smarvy-on)), var(--smarvy-glass-bg) 100%);
      --smarvy-main-icon-active: var(--smarvy-on);
      --smarvy-on-glow: 0 0 15px color-mix(in srgb, var(--smarvy-on) 15%, transparent);
      --smarvy-cover-glow: 0 0 15px color-mix(in srgb, var(--smarvy-cover-on) 15%, transparent);
      --smarvy-veil-color: rgb(255 255 255 / 0.25);
      --smarvy-backdrop: blur(16px);
      --smarvy-hold-fill: 600ms;
      --smarvy-focus: var(--primary-color, #03a9f4);
    }
    :host(.dark-text) {
      --smarvy-text-color: #1c1c1e;
      --smarvy-theme-bg: #ffffff;
      --smarvy-on: var(--config-color-on-dark, #cc8d14);
      --smarvy-cover-on: var(--config-color-cover-dark, #305e3b);
      --smarvy-door-open: var(--config-color-door-open-dark, #7d2424);
      --smarvy-door-closed: var(--config-color-door-closed-dark, #397d50);
      --smarvy-glass-bg: color-mix(in srgb, var(--smarvy-theme-bg) 20%, transparent);
      --smarvy-border: color-mix(in srgb, var(--smarvy-text-color) 20%, transparent);
      --smarvy-glass-edge: rgb(255 255 255 / 0.5);
      --smarvy-glass-shimmer: linear-gradient(135deg, rgb(255 255 255 / 0.25) 0%, rgb(255 255 255 / 0) 40%);
      --smarvy-shadow: 0 8px 32px rgb(0 0 0 / 0.08);
      --smarvy-active-btn-bg: rgb(255 255 255 / 0.95);
      --smarvy-active-cover-bg: rgb(255 255 255 / 0.95);
      --smarvy-main-icon-active: var(--smarvy-text-color);
      --smarvy-on-glow: 0 4px 12px color-mix(in srgb, var(--smarvy-on) 20%, transparent);
      --smarvy-cover-glow: 0 4px 12px color-mix(in srgb, var(--smarvy-cover-on) 20%, transparent);
      --smarvy-veil-color: rgb(44 44 46 / 0.3);
    }
    /* Automatisch hell, solange Home Assistant im hellen Modus ist (wie v1.1).
       Geräte- und Rollladenfarbe: erst die *_dark-Farbe, sonst die normale. */
    :host(.auto-light) {
      --smarvy-text-color: #1c1c1e;
      --smarvy-theme-bg: var(--card-background-color, #e5e5ea);
      --smarvy-on: var(--config-color-on-dark, var(--config-color-on, #cc8d14));
      --smarvy-cover-on: var(--config-color-cover-dark, var(--config-color-cover, #305e3b));
      --smarvy-door-open: var(--config-color-door-open-dark, #7d2424);
      --smarvy-door-closed: var(--config-color-door-closed-dark, #397d50);
      --smarvy-glass-bg: rgb(0 0 0 / 0.06);
      --smarvy-border: rgb(0 0 0 / 0.15);
      --smarvy-glass-edge: rgb(0 0 0 / 0.2);
      --smarvy-glass-shimmer: linear-gradient(135deg, rgb(0 0 0 / 0.1) 0%, rgb(0 0 0 / 0) 40%);
      --smarvy-shadow: 0 8px 32px rgb(0 0 0 / 0.15);
      --smarvy-active-btn-bg: color-mix(in srgb, var(--smarvy-on) 15%, rgb(0 0 0 / 0.05));
      --smarvy-active-cover-bg: color-mix(in srgb, var(--smarvy-cover-on) 15%, rgb(0 0 0 / 0.05));
      --smarvy-main-icon-active: var(--smarvy-text-color);
      --smarvy-on-glow: 0 4px 12px color-mix(in srgb, var(--smarvy-on) 20%, transparent);
      --smarvy-cover-glow: 0 4px 12px color-mix(in srgb, var(--smarvy-cover-on) 20%, transparent);
      --smarvy-veil-color: rgb(0 0 0 / 0.15);
    }
    /* „Immer dunkel“, während Home Assistant hell ist: feste dunkle Farben statt der hellen
       Theme-Farben und kräftigeres Glas – so bleibt die Karte auch auf hellem Hintergrund lesbar */
    :host(.force-dark) {
      --smarvy-text-color: #e1e1e1;
      --smarvy-theme-bg: #1c1c1c;
      --smarvy-glass-bg: color-mix(in srgb, var(--smarvy-theme-bg) 80%, transparent);
      --smarvy-shadow: 0 8px 32px rgb(0 0 0 / 0.25);
    }
    /* Helle Designs: Das Pop-up dunkelt nur seine Umgebung ab (Schatten-Ausschnitt),
       das Glas selbst bleibt hell */
    :host(.dark-text), :host(.auto-light) {
      --smarvy-dialog-cutout: 0 0 0 150vmax rgb(0 0 0 / 0.45);
    }
    /* Im Karten-Editor: heller Hintergrund, damit das helle Design lesbar ist */
    :host([preview].dark-text) {
      padding: 16px;
      border-radius: 16px;
      background: linear-gradient(135deg, #d6e8ff 0%, #b8d4ff 100%);
    }
    :host([preview].auto-light) {
      padding: 16px;
      border-radius: 16px;
      background: #f5f5f5;
      box-shadow: inset 0 0 20px rgb(0 0 0 / 0.05);
    }

    *, *::before, *::after { box-sizing: border-box; }
    button {
      all: unset;
      box-sizing: border-box;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      -webkit-tap-highlight-color: transparent;
      touch-action: manipulation;
    }
    button:focus-visible { outline: 2px solid var(--smarvy-focus); outline-offset: 2px; }
    /* kein Fokusrahmen nach Tippen oder Klicken – nur bei Tastatur */
    :focus:not(:focus-visible) { outline: none !important; }
    ha-icon { display: flex; }

    ha-card {
      container: smarvy / inline-size;
      position: relative;
      border-radius: 20px;
      background: var(--smarvy-glass-shimmer), var(--smarvy-glass-bg);
      backdrop-filter: var(--smarvy-backdrop);
      -webkit-backdrop-filter: var(--smarvy-backdrop);
      border: 1px solid var(--smarvy-border);
      box-shadow: inset 0 1px 1px var(--smarvy-glass-edge), var(--smarvy-shadow);
      transition: border-color 0.3s ease, box-shadow 0.3s ease;
    }
    ha-card.active {
      background: var(--smarvy-glass-shimmer), var(--smarvy-active-card-bg);
      border-color: color-mix(in srgb, var(--smarvy-border) 70%, var(--smarvy-on));
    }

    .row {
      --mini: 42px;
      --gap: 8px;
      --mini-radius: 16px;
      --mini-icon: 24px;
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 48px;
      padding: 16px;
    }

    /* Fortschritts-Schleier beim Halten */
    .veil {
      position: absolute;
      inset: 0 auto 0 0;
      width: 0;
      background: var(--smarvy-veil-color);
      pointer-events: none;
      z-index: 1;
      transition: width 0.3s ease-out;
    }
    .holding > .veil { width: 100%; transition: width var(--smarvy-hold-fill) linear; }
    .no-anim > .veil { width: 0; transition: none; }
    .info > .veil, .target-box > .veil {
      background: linear-gradient(to right, transparent 0%, var(--smarvy-veil-color) 25%, var(--smarvy-veil-color) 100%);
    }

    .main {
      position: relative;
      z-index: 3;
      flex: none;
      display: grid;
      place-items: center;
      width: 48px;
      height: 58px;
      margin: -5px 0 -5px -6px;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: inset 0 1px 1px var(--smarvy-glass-edge), inset 0 0 0 1px var(--smarvy-border);
      transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), background-color 0.3s ease, box-shadow 0.3s ease;
    }
    .main ha-icon {
      --mdc-icon-size: 24px;
      position: relative;
      z-index: 2;
      color: var(--smarvy-text-color);
      opacity: 0.9;
      transition: color 0.3s ease;
    }
    ha-card.active .main ha-icon { color: var(--smarvy-main-icon-active); }

    .info {
      position: relative;
      z-index: 2;
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      margin: -5px 0;
      padding: 5px 0;
      border-radius: 12px;
      overflow: hidden;
    }
    .name {
      position: relative;
      z-index: 2;
      width: 100%;
      color: var(--smarvy-text-color);
      font-size: 18px;
      font-weight: 600;
      line-height: 1.2;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Badge: Fenster | Temperatur | Luftfeuchte */
    .badge-row {
      --badge-scale: 1;
      --mdc-icon-size: calc(14px * var(--badge-scale));
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      margin-top: 6px;
      padding: calc(3px * var(--badge-scale)) calc(8px * var(--badge-scale));
      border-radius: calc(12px * var(--badge-scale));
      background: var(--smarvy-glass-shimmer), var(--smarvy-glass-btn);
      box-shadow: inset 0 1px 1px var(--smarvy-glass-edge), inset 0 0 0 1px var(--smarvy-border);
      color: var(--smarvy-text-color);
      opacity: 0.85;
      font-size: calc(11px * var(--badge-scale));
      font-weight: 600;
      white-space: nowrap;
    }
    .badge-row.large {
      --badge-scale: 1.2;
      margin-top: 20px;
      font-weight: 500;
      opacity: 1;
    }
    .badge-row[hidden], .part[hidden] { display: none; }
    .part { display: inline-flex; align-items: center; gap: calc(2px * var(--badge-scale)); }
    .part:not([hidden]) ~ .part:not([hidden])::before {
      content: "|";
      margin: 0 calc(3px * var(--badge-scale)) 0 calc(2px * var(--badge-scale));
      opacity: 0.35;
      font-weight: 400;
    }
    .part.win { gap: calc(3px * var(--badge-scale)); font-weight: 700; }
    .part.win.open { color: var(--smarvy-door-open); }
    .part.win.closed { color: var(--smarvy-door-closed); }
    .part.temp.heating ha-icon { color: var(--state-climate-heat-color, #ff8100); }
    .part.temp.cooling ha-icon { color: var(--state-climate-cool-color, #2b9af9); }

    /* Geräte-Buttons */
    .btns {
      position: relative;
      z-index: 3;
      flex: 0 0 calc(var(--slots, 4) * var(--mini) + (var(--slots, 4) - 1) * var(--gap));
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--gap);
    }
    .mini {
      position: relative;
      flex: none;
      display: grid;
      place-items: center;
      width: var(--mini, 42px);
      height: var(--mini, 42px);
      border-radius: var(--mini-radius, 16px);
      overflow: hidden;
      color: var(--smarvy-icon-inactive);
      background: var(--smarvy-glass-shimmer), var(--smarvy-glass-btn);
      --smarvy-glow: inset 0 1px 1px var(--smarvy-glass-edge), inset 0 0 0 1px var(--smarvy-border);
      box-shadow: var(--smarvy-glow);
      transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s ease, box-shadow 0.2s ease,
        color 0.2s ease, opacity 0.2s ease;
    }
    .mini ha-icon {
      --mdc-icon-size: var(--mini-icon, 24px);
      position: relative;
      z-index: 2;
      transition: translate 0.2s ease;
    }
    .mini.has-badge ha-icon { translate: 0 -4px; }
    .mini .val {
      position: absolute;
      inset: auto 0 3px;
      z-index: 2;
      text-align: center;
      font-size: 10px;
      line-height: 10px;
      font-weight: 600;
      opacity: 0.9;
      pointer-events: none;
    }
    .mini .val:empty { display: none; }

    @media (hover: hover) {
      .main:hover { background: color-mix(in srgb, var(--smarvy-glass-btn-hover) 50%, transparent); }
      .mini:hover {
        transform: translateY(-2px) scale(1.05);
        background: var(--smarvy-glass-shimmer), var(--smarvy-glass-btn-hover);
        box-shadow: var(--smarvy-glow), 0 4px 12px rgb(0 0 0 / 0.05);
      }
      .close:hover, .step:not(:disabled):hover, .mode:hover {
        background: var(--smarvy-glass-shimmer), var(--smarvy-glass-btn-hover);
        transform: scale(1.05);
      }
    }
    .mini:active { transform: scale(0.95); }

    .mini.on {
      background: var(--smarvy-active-btn-bg);
      color: var(--smarvy-on);
      --smarvy-glow: inset 0 0 0 1px color-mix(in srgb, var(--smarvy-on) 40%, transparent), var(--smarvy-on-glow);
    }
    .mini.moving {
      background: var(--smarvy-active-cover-bg);
      color: var(--smarvy-cover-on);
      --smarvy-glow: inset 0 0 0 1px color-mix(in srgb, var(--smarvy-cover-on) 40%, transparent), var(--smarvy-cover-glow);
    }
    .mini.unavailable { opacity: 0.45; }
    .mini.spin ha-icon { animation: smarvy-spin 1.5s linear infinite; }
    @keyframes smarvy-spin { to { rotate: 360deg; } }

    /* Halten auf Touch: Button hebt sich an */
    .main.touch.holding {
      z-index: 50;
      transform: scale(1.15);
      box-shadow: 0 20px 40px rgb(0 0 0 / 0.25), inset 0 1px 1px var(--smarvy-glass-edge), inset 0 0 0 1px var(--smarvy-border);
      transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.6s ease-out;
    }
    .mini.touch.holding {
      z-index: 50;
      transform: scale(1.45);
      box-shadow: 0 20px 40px rgb(0 0 0 / 0.25), var(--smarvy-glow);
      transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.6s ease-out;
    }

    /* Rotierender Rand, solange ein Rollladen fährt */
    .ring {
      position: absolute;
      inset: 0;
      z-index: 1;
      border-radius: inherit;
      overflow: hidden;
      padding: 1.5px;
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: destination-out;
      mask-composite: exclude;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.3s ease;
    }
    .ring::before {
      content: "";
      position: absolute;
      inset: -50%;
      background: conic-gradient(transparent 30%, var(--smarvy-cover-on) 100%);
      animation: smarvy-spin 3s linear infinite paused;
    }
    .mini.moving .ring { opacity: 1; }
    .mini.moving .ring::before { animation-play-state: running; }
    .mini[data-dir="up"] .ring::before {
      background: conic-gradient(var(--smarvy-cover-on) 0%, transparent 70%);
      animation-direction: reverse;
    }

    /* Platzmangel im Badge (gesetzt von _fitBadge) */
    .badge-row.no-win-txt .part.win .txt, .badge-row.no-hum .part.hum { display: none; }

    /* Breite der Karte (nicht des Bildschirms) entscheidet über das Layout */
    @container smarvy (max-width: 360px) {
      .row { --mini: 36px; --gap: 6px; --mini-radius: 12px; --mini-icon: 22px; padding: 12px; }
      .name { font-size: 16px; }
      .main { width: 44px; height: 50px; border-radius: 12px; margin: -4px 0 -4px -4px; }
    }

    /* Pop-up: natives <dialog> im Top-Layer */
    dialog {
      width: min(620px, calc(100vw - 32px));
      max-width: none;
      max-height: none;
      margin: auto;
      padding: 0;
      border: 0;
      background: none;
      color: var(--smarvy-text-color);
      overflow: visible;
      opacity: 0;
      translate: 0 24px;
      scale: 0.96;
      transition: opacity 0.25s ease, translate 0.4s cubic-bezier(0.34, 1.56, 0.64, 1),
        scale 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), overlay 0.4s allow-discrete, display 0.4s allow-discrete;
    }
    dialog[open] { opacity: 1; translate: 0 0; scale: 1; }
    @starting-style { dialog[open] { opacity: 0; translate: 0 24px; scale: 0.96; } }
    dialog::backdrop {
      background-color: rgb(0 0 0 / 0);
      transition: background-color 0.3s ease, overlay 0.3s allow-discrete, display 0.3s allow-discrete;
    }
    dialog[open]::backdrop { background-color: rgb(0 0 0 / 0.45); }
    @starting-style { dialog[open]::backdrop { background-color: rgb(0 0 0 / 0); } }
    /* helle Designs: abgedunkelt wird über den Schatten des Pop-ups (--smarvy-dialog-cutout) */
    :host(.dark-text) dialog[open]::backdrop, :host(.auto-light) dialog[open]::backdrop { background-color: transparent; }

    .sheet {
      border-radius: 24px;
      overflow: hidden;
      /* --smarvy-sheet-bg: optional, z. B. per card_mod */
      background: var(--smarvy-glass-shimmer), var(--smarvy-sheet-bg, var(--smarvy-glass-bg));
      border: 1px solid var(--smarvy-border);
      box-shadow: inset 0 1px 1px var(--smarvy-glass-edge), 0 24px 48px rgb(0 0 0 / 0.3),
        var(--smarvy-dialog-cutout, 0 0 #0000);
      backdrop-filter: var(--smarvy-backdrop);
      -webkit-backdrop-filter: var(--smarvy-backdrop);
      translate: 0 var(--drag, 0px);
      transition: translate 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .sheet.dragging { transition: none; }
    .scroll {
      max-height: min(75vh, 640px);
      max-height: min(75dvh, 640px);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 20px;
    }
    .handle {
      width: 40px;
      height: 5px;
      margin: 0 auto 16px;
      border-radius: 3px;
      background: color-mix(in srgb, var(--smarvy-text-color) 25%, transparent);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 20px;
      padding: 0 4px;
    }
    .head { min-width: 0; }
    .title { margin: 0; font-size: 18px; font-weight: 700; line-height: 1.25; opacity: 0.95; }
    .hint { margin-top: 4px; font-size: 13px; opacity: 0.6; }
    .close, .step, .mode {
      display: grid;
      place-items: center;
      flex: none;
      background: var(--smarvy-glass-shimmer), var(--smarvy-glass-btn);
      box-shadow: inset 0 1px 1px var(--smarvy-glass-edge), inset 0 0 0 1px var(--smarvy-border);
      transition: background 0.2s ease, transform 0.2s ease, opacity 0.2s ease, color 0.2s ease;
    }
    .close { width: 36px; height: 36px; border-radius: 50%; --mdc-icon-size: 20px; }

    .sheet:not([data-mode="devices"]) .grid,
    .sheet:not([data-mode="climate"]) .climate { display: none; }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      justify-items: center;
      gap: 12px;
    }
    .cell {
      width: 100%;
      max-width: 150px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 12px 8px;
      border-radius: 20px;
      background: var(--smarvy-glass-shimmer), var(--smarvy-glass-btn);
      box-shadow: inset 0 1px 1px var(--smarvy-glass-edge), inset 0 0 0 1px var(--smarvy-border);
      animation: smarvy-rise 0.3s ease both;
      animation-delay: calc(var(--i, 0) * 40ms);
    }
    @keyframes smarvy-rise { from { opacity: 0; translate: 0 15px; } }
    .cell-label {
      width: 100%;
      min-height: 2.4em;
      font-size: 12px;
      font-weight: 500;
      line-height: 1.2;
      text-align: center;
      text-wrap: balance;
      word-break: break-word;
      opacity: 0.85;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }

    .climate { display: flex; flex-direction: column; align-items: center; padding: 10px 0 20px; }
    .controls { display: flex; align-items: center; justify-content: center; gap: 30px; width: 100%; }
    .step { width: 56px; height: 56px; border-radius: 20px; --mdc-icon-size: 28px; }
    .step:active:not(:disabled) { transform: scale(0.95); }
    .step:disabled { opacity: 0.35; cursor: default; }
    .target-box {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      margin: -5px 0;
      padding: 10px 24px;
      border-radius: 16px;
      overflow: hidden;
    }
    .target, .current { position: relative; z-index: 2; }
    .target {
      margin-bottom: 4px;
      font-size: 42px;
      font-weight: 700;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      transition: opacity 0.2s ease;
    }
    .target.pending { opacity: 0.7; }
    .current { font-size: 14px; font-weight: 500; opacity: 0.6; text-align: center; }
    .modes { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 18px; }
    .modes[hidden] { display: none; }
    .mode { width: 44px; height: 44px; border-radius: 14px; color: var(--smarvy-icon-inactive); --mdc-icon-size: 22px; }
    .mode[aria-pressed="true"] {
      color: var(--mode-color);
      background: color-mix(in srgb, var(--mode-color) 15%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mode-color) 40%, transparent);
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
      dialog, dialog::backdrop { transition: none; }
    }
  `;

  const badgeMarkup = (extra = "") => `
    <span class="badge-row ${extra}" hidden>
      <span class="part win" hidden><ha-icon></ha-icon><span class="txt"></span></span>
      <span class="part temp" hidden><ha-icon icon="mdi:thermometer"></ha-icon><span class="txt"></span></span>
      <span class="part hum" hidden><ha-icon icon="mdi:water-percent"></ha-icon><span class="txt"></span></span>
    </span>`;

  /* ── Karte ──────────────────────────────────────────────────────── */
  class SmarvyAreaCard extends HTMLElement {
    constructor() {
      super();
      this._cfg = null; // normalisierte Konfiguration
      this._hass = null;
      this._r = null; // aufgelöst: Konfiguration + Bereichs-Automatik
      this._t = STRINGS.de;
      this._tracked = new Set();
      this._raf = 0;
      this._resolveDirty = true;
      this._layoutDirty = true;
      this._fit = 4; // Plätze, die in die aktuelle Kartenbreite passen
      this._width = 0;
      this._rowMinis = [];
      this._cells = [];
      this._visible = [];
      this._hidden = [];
      this._mode = null;
      this._openedAt = 0;
      this._pendingTemp = null;
      this._tempEntity = "";
      this._tempTimer = 0;
      this._tempUntil = 0;
      this._modesKey = null;
      this.attachShadow({ mode: "open" });
      this._build();
      this._ro = new ResizeObserver((entries) => this._onResize(entries));
    }

    /* Lovelace-API */

    static getConfigElement() {
      return document.createElement(EDITOR_TAG);
    }

    static getStubConfig(hass) {
      const base = { type: `custom:${TAG}` };
      const best = Object.values(hass?.areas || {})
        .map((area) => ({
          area,
          count: areaEntityIds(hass, area.area_id).filter((id) => AUTO_DOMAINS.includes(domainOf(id))).length,
        }))
        .sort((a, b) => b.count - a.count)[0];
      return best?.count ? { ...base, area: best.area.area_id } : { ...base, name: "Wohnzimmer", icon: "mdi:sofa" };
    }

    setConfig(config) {
      const cfg = normalizeConfig(config);
      this._cfg = cfg;
      this._applyTheme();
      for (const key of COLOR_KEYS) {
        const prop = `--config-${key.replace(/_/g, "-")}`;
        if (cfg.colors[key]) this.style.setProperty(prop, cfg.colors[key]);
        else this.style.removeProperty(prop);
      }
      if (cfg.blur === 16) this.style.removeProperty("--smarvy-backdrop");
      else this.style.setProperty("--smarvy-backdrop", cfg.blur > 0 ? `blur(${cfg.blur}px)` : "none");
      this._resolveDirty = true;
      this._schedule();
    }

    // Hell oder dunkel: „Automatisch“ folgt Home Assistant (im hellen Modus auto-light, wie v1.1).
    // „Immer hell“ (dark-text) und „Immer dunkel“ (force-dark) greifen nur, wenn HA gerade
    // anders steht – sonst sehen sie genau aus wie „Automatisch“.
    _applyTheme() {
      const haLight = this._hass?.themes?.darkMode === false;
      const appearance = this._cfg?.appearance ?? "auto";
      this.classList.toggle("auto-light", haLight && appearance !== "dark");
      this.classList.toggle("dark-text", !haLight && appearance === "light");
      this.classList.toggle("force-dark", haLight && appearance === "dark");
    }

    set hass(hass) {
      const prev = this._hass;
      this._hass = hass;
      if (!this._cfg || !hass) return;
      if (prev?.themes?.darkMode !== hass.themes?.darkMode) this._applyTheme();
      if (
        !prev ||
        prev.areas !== hass.areas ||
        prev.entities !== hass.entities ||
        prev.devices !== hass.devices ||
        prev.locale !== hass.locale
      ) {
        this._resolveDirty = true;
        this._schedule();
        return;
      }
      for (const id of this._tracked) {
        if (prev.states[id] !== hass.states[id]) {
          this._schedule();
          return;
        }
      }
    }

    get hass() {
      return this._hass;
    }

    // HA setzt preview=true in der Editor-Vorschau
    set preview(value) {
      this.toggleAttribute("preview", !!value);
    }

    get preview() {
      return this.hasAttribute("preview");
    }

    getCardSize() {
      return 2;
    }

    getGridOptions() {
      return { columns: 12, rows: "auto", min_columns: 6 };
    }

    connectedCallback() {
      this._ro.observe(this.$.row);
      if (this._cfg) {
        this._layoutDirty = true;
        this._schedule();
      }
    }

    disconnectedCallback() {
      this._ro.disconnect();
      this._flushTemp();
      // Sonst bleibt das Pop-up nach einem Ansichtswechsel "offen" im Seitenfluss hängen
      if (this.$.dialog.open) this.$.dialog.close();
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = 0;
    }

    /* Aufbau */

    _build() {
      const root = this.shadowRoot;
      root.innerHTML = `
        <style>${STYLES}</style>
        <ha-card>
          <div class="row">
            <button type="button" class="main"><span class="veil"></span><ha-icon></ha-icon></button>
            <button type="button" class="info"><span class="veil"></span><span class="name"></span>${badgeMarkup()}</button>
            <div class="btns"></div>
          </div>
        </ha-card>
        <dialog aria-labelledby="smarvy-title">
          <div class="sheet">
            <div class="scroll">
              <div class="handle" aria-hidden="true"></div>
              <header>
                <div class="head"><h2 class="title" id="smarvy-title"></h2><div class="hint"></div></div>
                <button type="button" class="close"><ha-icon icon="mdi:close"></ha-icon></button>
              </header>
              <div class="grid"></div>
              <div class="climate">
                <div class="controls">
                  <button type="button" class="step minus"><ha-icon icon="mdi:minus"></ha-icon></button>
                  <button type="button" class="target-box"><span class="veil"></span><span class="target">–</span><span class="current"></span></button>
                  <button type="button" class="step plus"><ha-icon icon="mdi:plus"></ha-icon></button>
                </div>
                <div class="modes" hidden></div>
                ${badgeMarkup("large")}
              </div>
            </div>
          </div>
        </dialog>`;

      const q = (selector) => root.querySelector(selector);
      const badge = (row) => ({
        row,
        win: row.querySelector(".win"),
        winIcon: row.querySelector(".win ha-icon"),
        winTxt: row.querySelector(".win .txt"),
        temp: row.querySelector(".temp"),
        tempIcon: row.querySelector(".temp ha-icon"),
        tempTxt: row.querySelector(".temp .txt"),
        hum: row.querySelector(".hum"),
        humTxt: row.querySelector(".hum .txt"),
      });
      const $ = (this.$ = {
        card: q("ha-card"),
        row: q(".row"),
        main: q(".main"),
        mainIcon: q(".main ha-icon"),
        info: q(".info"),
        name: q(".name"),
        btns: q(".btns"),
        dialog: q("dialog"),
        sheet: q(".sheet"),
        scroll: q(".scroll"),
        title: q(".title"),
        hint: q(".hint"),
        close: q(".close"),
        grid: q(".grid"),
        minus: q(".minus"),
        plus: q(".plus"),
        targetBox: q(".target-box"),
        target: q(".target"),
        current: q(".current"),
        modes: q(".modes"),
        badge: badge(q(".info .badge-row")),
        popupBadge: badge(q(".climate .badge-row")),
      });

      bindPress(this, $.main, {
        tap: () => this._navigate(),
        hold: () => this._allOff(this._r?.buttons),
        // auch wenn schon alles aus ist: Halten bleibt Halten (und wird nicht zum Navigieren)
        canHold: () => !!this._r?.buttons.some((b) => POWER_DOMAINS.has(domainOf(b.entity))),
      });
      bindPress(this, $.info, {
        tap: () => this._navigate(),
        hold: () => this._openPopup("climate"),
        canHold: () => !!this._r?.climate,
      });
      bindPress(this, $.targetBox, {
        tap: () => this._moreInfo(this._r?.climate),
        hold: () => this._moreInfo(this._r?.climate),
        canHold: () => !!this._r?.climate,
      });
      $.minus.addEventListener("click", () => this._stepTemp(-1));
      $.plus.addEventListener("click", () => this._stepTemp(1));
      $.close.addEventListener("click", () => this._closePopup());
      // Klick auf den abgedunkelten Hintergrund schließt (der ::backdrop gehört zum <dialog>)
      $.dialog.addEventListener("click", (ev) => {
        if (ev.target === $.dialog && performance.now() - this._openedAt > 350) this._closePopup();
      });
      $.dialog.addEventListener("close", () => this._onPopupClosed());
      $.dialog.addEventListener(
        "touchmove",
        (ev) => {
          if (ev.target === $.dialog && ev.cancelable) ev.preventDefault();
        },
        { passive: false },
      );
      this._bindSwipe();
    }

    _bindSwipe() {
      const { sheet, scroll } = this.$;
      let y0 = null;
      let dy = 0;
      let armed = false;
      let buzzed = false;
      sheet.addEventListener(
        "touchstart",
        (ev) => {
          if (ev.touches.length !== 1) {
            y0 = null;
            return;
          }
          y0 = ev.touches[0].clientY;
          dy = 0;
          buzzed = false;
          armed = scroll.scrollTop <= 0;
        },
        { passive: true },
      );
      sheet.addEventListener(
        "touchmove",
        (ev) => {
          if (y0 == null) return;
          dy = ev.touches[0].clientY - y0;
          const scrollable = scroll.scrollHeight > scroll.clientHeight;
          if (armed && dy > 0) {
            if (ev.cancelable) ev.preventDefault();
            sheet.classList.add("dragging");
            sheet.style.setProperty("--drag", `${Math.round(dy * 0.4)}px`);
            if (dy > SWIPE_CLOSE && !buzzed) {
              buzzed = true;
              haptic(this, "light");
            }
          } else if (!scrollable && ev.cancelable) {
            ev.preventDefault(); // Seite dahinter nicht mitscrollen
          }
        },
        { passive: false },
      );
      const end = () => {
        if (y0 == null) return;
        y0 = null;
        sheet.classList.remove("dragging");
        sheet.style.removeProperty("--drag");
        if (armed && dy > SWIPE_CLOSE) this._closePopup();
        armed = false;
      };
      sheet.addEventListener("touchend", end, { passive: true });
      sheet.addEventListener("touchcancel", end, { passive: true });
    }

    _createMini() {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "mini";
      el.innerHTML = `<span class="veil"></span><span class="ring"></span><ha-icon></ha-icon><span class="val"></span>`;
      const mini = { el, icon: el.querySelector("ha-icon"), val: el.querySelector(".val"), kind: "entity", btn: null };
      bindPress(this, el, {
        tap: () => (mini.kind === "more" ? this._openPopup("devices") : this._tap(mini.btn)),
        hold: () => (mini.kind === "more" ? this._allOff(this._hidden) : this._hold(mini.btn)),
        canHold: () => {
          if (mini.kind === "more") return this._anyOn(this._hidden);
          const custom = mini.btn?.hold_action;
          return custom ? custom.action !== "none" : !!mini.btn?.entity;
        },
      });
      return mini;
    }

    /* Rendern */

    _schedule() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        this._render();
      });
    }

    _render() {
      if (!this._cfg) return;
      if (this._resolveDirty) {
        this._resolveDirty = false;
        this._t = STRINGS[langOf(this._hass)];
        this._r = this._resolve();
        const r = this._r;
        this._tracked = new Set(
          [r.temp, r.hum, r.climate, ...r.windows, ...r.buttons.map((b) => b.entity)].filter(Boolean),
        );
        this._layoutDirty = true;
      }
      if (this._layoutDirty) {
        this._layoutDirty = false;
        this._renderLayout();
      }
      if (this._hass) this._renderStates();
    }

    _resolve() {
      return resolveConfig(this._cfg, this._hass);
    }

    // Statisches: Icon, Name, Anzahl/Belegung der Buttons, Pop-up-Raster
    _renderLayout() {
      const r = this._r;
      const $ = this.$;
      setIcon($.mainIcon, r.icon);
      setText($.name, r.name);
      $.main.setAttribute("aria-label", `${r.name || "Raum"} – ${this._t.mainHint}`);

      // max_buttons = sichtbare Plätze inklusive "⋯"
      const slots = Math.min(this._cfg.max_buttons, this._fit);
      const all = r.buttons;
      const overflow = all.length > slots;
      this._visible = overflow ? all.slice(0, slots - 1) : all;
      this._hidden = overflow ? all.slice(slots - 1) : [];
      $.btns.style.setProperty("--slots", String(slots));

      const wanted = this._visible.length + (overflow ? 1 : 0);
      while (this._rowMinis.length > wanted) this._rowMinis.pop().el.remove();
      while (this._rowMinis.length < wanted) {
        const mini = this._createMini();
        this._rowMinis.push(mini);
        $.btns.append(mini.el);
      }
      this._rowMinis.forEach((mini, i) => {
        const more = overflow && i === wanted - 1;
        mini.kind = more ? "more" : "entity";
        mini.btn = more ? null : this._visible[i];
      });

      while (this._cells.length > all.length) this._cells.pop().cell.remove();
      while (this._cells.length < all.length) {
        const mini = this._createMini();
        mini.cell = document.createElement("div");
        mini.cell.className = "cell";
        mini.label = document.createElement("span");
        mini.label.className = "cell-label";
        mini.cell.append(mini.label, mini.el);
        this._cells.push(mini);
        $.grid.append(mini.cell);
      }
      this._cells.forEach((mini, i) => {
        mini.btn = all[i];
        mini.cell.style.setProperty("--i", String(i));
      });
    }

    // Dynamisches: alles, was vom Zustand der Entitäten abhängt
    _renderStates() {
      const r = this._r;
      this._renderBadge(this.$.badge, false);
      for (const mini of this._rowMinis) this._renderMini(mini);
      this.$.card.classList.toggle("active", this._anyOn(r.buttons));
      if (this.$.dialog.open) this._renderPopup();
      this._fitBadge();
    }

    _renderBadge(b, popup) {
      const h = this._hass;
      const r = this._r;
      const t = this._t;

      const sensors = r.windows.map((id) => h.states[id]).filter((st) => st && !isUnavailable(st));
      const open = sensors.filter((st) => st.state === "on" || st.state === "open");
      let showWindow = false;
      if (open.length) {
        showWindow = true;
        b.win.classList.add("open");
        b.win.classList.remove("closed");
        setIcon(b.winIcon, openingIcon(open[0], true));
        setText(b.winTxt, open.length > 1 ? t.openCount(open.length) : t.open);
      } else if (sensors.length && (this._cfg.show_door_closed || popup)) {
        showWindow = true;
        b.win.classList.add("closed");
        b.win.classList.remove("open");
        setIcon(b.winIcon, openingIcon(sensors[0], false));
        setText(b.winTxt, t.closed);
      }
      b.win.hidden = !showWindow;

      // Temperatur: Sensor, sonst Ist-Wert des Thermostats. Flamme/Schneeflocke, wenn es arbeitet.
      let temperature = "";
      const climate = r.climate ? h.states[r.climate] : null;
      if (!popup) {
        const sensor = r.temp ? h.states[r.temp] : null;
        if (sensor) temperature = isUnavailable(sensor) ? "–" : formatState(h, sensor);
        else if (r.temp) temperature = "–";
        else if (climate?.attributes?.current_temperature != null) {
          const unit = h.config?.unit_system?.temperature || "°C";
          temperature = `${formatNumber(h, climate.attributes.current_temperature, 1)} ${unit}`;
        }
      }
      const action = climate && !isUnavailable(climate) ? climate.attributes.hvac_action : null;
      b.temp.hidden = !temperature;
      setText(b.tempTxt, temperature);
      setIcon(b.tempIcon, action === "heating" ? "mdi:fire" : action === "cooling" ? "mdi:snowflake" : "mdi:thermometer");
      b.temp.classList.toggle("heating", action === "heating");
      b.temp.classList.toggle("cooling", action === "cooling");

      const humidity = r.hum ? h.states[r.hum] : null;
      b.hum.hidden = !r.hum;
      if (r.hum) setText(b.humTxt, humidity && !isUnavailable(humidity) ? formatState(h, humidity) : "–");

      b.row.hidden = b.win.hidden && b.temp.hidden && b.hum.hidden;
      b.row.classList.toggle("has-win", showWindow);
    }

    _renderMini(mini) {
      const h = this._hass;
      const t = this._t;
      const el = mini.el;
      let icon = "mdi:dots-horizontal";
      let value = "";
      let label;
      let on = false;
      let moving = false;
      let spin = false;
      let dim = false;
      let pressed = null;

      if (mini.kind === "more") {
        on = this._anyOn(this._hidden);
        label = t.more(this._hidden.length);
      } else {
        const btn = mini.btn;
        const id = btn.entity;
        const st = id ? h.states[id] : undefined;
        const domain = domainOf(id);
        const name = this._nameOf(btn);
        icon = btn.icon || entityIcon(h, id, st);
        label = name;
        if (id && !st) {
          dim = true;
          label = `${name}: ${t.missing}`;
        } else if (st) {
          label = `${name}: ${formatState(h, st)}`;
          if (isUnavailable(st)) {
            dim = true;
          } else if (domain === "cover") {
            const raw = st.attributes.current_position;
            const pos = typeof raw === "number" ? clamp(raw, 0, 100) : null;
            moving = st.state === "opening" || st.state === "closing";
            if (moving) {
              icon = st.state === "opening" ? "mdi:arrow-up-bold" : "mdi:arrow-down-bold";
              el.dataset.dir = st.state === "opening" ? "up" : "down";
            } else {
              icon = coverIcon(st, pos != null ? pos >= 99 : st.state === "open");
            }
            if (pos != null) value = `${Math.round(this._cfg.cover_invert ? 100 - pos : pos)}%`;
          } else {
            on = isActive(st);
            spin = on && domain === "fan";
            if (TOGGLE_DOMAINS.has(domain) && !btn.tap_action) pressed = on;
          }
        }
        if (mini.label) setText(mini.label, name);
      }

      setIcon(mini.icon, icon);
      setText(mini.val, value);
      el.classList.toggle("has-badge", !!value);
      el.classList.toggle("on", on);
      el.classList.toggle("moving", moving);
      el.classList.toggle("spin", spin);
      el.classList.toggle("unavailable", dim);
      if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
      if (pressed == null) el.removeAttribute("aria-pressed");
      else el.setAttribute("aria-pressed", String(pressed));
    }

    // Passt der Badge nicht neben die Buttons: erst "Offen"-Text weglassen, dann (bei offenem
    // Fenster) die Luftfeuchte, erst danach verkleinern. Gemessen statt fester Breakpoints.
    _fitBadge() {
      const row = this.$.badge.row;
      row.classList.remove("no-win-txt", "no-hum");
      row.style.removeProperty("--badge-scale");
      const available = this.$.info.clientWidth - 8;
      if (row.hidden || available < 24) return; // unsichtbar (z. B. anderer Tab) – später neu
      if (row.scrollWidth > available) row.classList.add("no-win-txt");
      if (row.scrollWidth > available && row.classList.contains("has-win")) row.classList.add("no-hum");
      const needed = row.scrollWidth;
      if (needed > available) row.style.setProperty("--badge-scale", Math.max(0.6, available / needed).toFixed(3));
    }

    // Wie viele Plätze passen in die Karte? Ersetzt die festen Viewport-Breakpoints von v2.
    _onResize(entries) {
      const width = entries[entries.length - 1].contentRect.width;
      if (!width || Math.abs(width - this._width) < 1) return;
      this._width = width;
      const style = getComputedStyle(this.$.row);
      const mini = parseFloat(style.getPropertyValue("--mini")) || 42;
      const gap = parseFloat(style.getPropertyValue("--gap")) || 8;
      const rowGap = parseFloat(style.columnGap) || 12;
      const available = width - this.$.main.offsetWidth - 2 * rowGap - MIN_NAME_WIDTH;
      const fit = clamp(Math.floor((available + gap) / (mini + gap)), 1, 4);
      if (fit !== this._fit) {
        this._fit = fit;
        this._layoutDirty = true;
        // synchron vor dem Zeichnen – kein sichtbares Umspringen
        if (this._cfg && this._r) this._render();
      } else if (this._hass && this._r) {
        this._fitBadge();
      }
    }

    /* Aktionen */

    _act(config, action) {
      fire(this, "hass-action", { config, action });
    }

    _navigate() {
      const path = this._r?.nav;
      if (path) this._act({ tap_action: { action: "navigate", navigation_path: path } }, "tap");
    }

    _moreInfo(entityId) {
      if (entityId) fire(this, "hass-more-info", { entityId });
    }

    _tap(btn) {
      if (!btn) return;
      if (btn.tap_action) {
        this._act({ entity: btn.entity || undefined, tap_action: btn.tap_action }, "tap");
        return;
      }
      const st = this._hass?.states[btn.entity];
      if (!st) return; // Entität existiert nicht
      const domain = domainOf(btn.entity);
      let action = { action: "more-info" };
      if (!isUnavailable(st) && TOGGLE_DOMAINS.has(domain)) action = { action: "toggle" };
      else if (!isUnavailable(st) && RUN_SERVICES[domain]) {
        action = { action: "perform-action", perform_action: RUN_SERVICES[domain], target: { entity_id: btn.entity } };
      }
      this._act({ entity: btn.entity, tap_action: action }, "tap");
    }

    _hold(btn) {
      if (!btn) return;
      this._act({ entity: btn.entity || undefined, hold_action: btn.hold_action || { action: "more-info" } }, "hold");
    }

    _powerOn(buttons) {
      const h = this._hass;
      if (!h || !buttons) return [];
      return [
        ...new Set(
          buttons
            .map((b) => b.entity)
            .filter((id) => POWER_DOMAINS.has(domainOf(id)) && isOn(h.states[id])),
        ),
      ];
    }

    _anyOn(buttons) {
      return this._powerOn(buttons).length > 0;
    }

    // Ein einziger Service-Aufruf statt einem pro Gerät
    _allOff(buttons) {
      const ids = this._powerOn(buttons);
      if (ids.length) this._hass.callService("homeassistant", "turn_off", { entity_id: ids });
    }

    _nameOf(btn) {
      return buttonName(this._hass, btn, this._t.button);
    }

    /* Pop-up */

    _openPopup(mode) {
      if (!this.isConnected || !this._r) return;
      const $ = this.$;
      const t = this._t;
      this._mode = mode;
      $.sheet.dataset.mode = mode;
      if (mode === "climate") {
        const st = this._hass?.states[this._r.climate];
        setText($.title, t.climate);
        setText($.hint, st?.attributes?.friendly_name || this._r.climate);
        $.minus.setAttribute("aria-label", t.colder);
        $.plus.setAttribute("aria-label", t.warmer);
      } else {
        setText($.title, this._r.name || t.more(this._r.buttons.length));
        setText($.hint, t.devicesHint);
      }
      $.close.setAttribute("aria-label", t.close);
      if (this._hass) this._renderPopup();
      if (!$.dialog.open) {
        $.dialog.showModal();
        this._openedAt = performance.now();
        $.scroll.scrollTop = 0;
      }
    }

    _closePopup() {
      if (this.$.dialog.open) this.$.dialog.close();
    }

    _onPopupClosed() {
      this._flushTemp();
      this._mode = null;
      this.$.sheet.classList.remove("dragging");
      this.$.sheet.style.removeProperty("--drag");
    }

    _renderPopup() {
      if (this._mode === "devices") {
        for (const mini of this._cells) this._renderMini(mini);
      } else if (this._mode === "climate") {
        this._renderClimate();
        this._renderBadge(this.$.popupBadge, true);
      }
    }

    _tempStep(attributes) {
      return attributes.target_temp_step || (this._hass?.config?.unit_system?.temperature === "°F" ? 1 : 0.5);
    }

    _renderClimate() {
      const h = this._hass;
      const $ = this.$;
      const t = this._t;
      const st = this._r.climate ? h.states[this._r.climate] : null;
      const a = st?.attributes || {};
      const unavailable = isUnavailable(st);
      const dual = a.temperature == null && (a.target_temp_low != null || a.target_temp_high != null);

      // Gesendeten Wert stehen lassen, bis HA ihn bestätigt (oder nach 4 s)
      if (
        this._pendingTemp != null &&
        !this._tempTimer &&
        (a.temperature === this._pendingTemp || Date.now() > this._tempUntil)
      ) {
        this._pendingTemp = null;
      }
      const step = this._tempStep(a);
      const decimals = step < 1 ? 1 : 0;
      const target = this._pendingTemp ?? a.temperature;

      let big = "–";
      if (!unavailable && dual) {
        big = `${formatNumber(h, a.target_temp_low, decimals)}–${formatNumber(h, a.target_temp_high, decimals)}°`;
      } else if (!unavailable && target != null) {
        big = `${formatNumber(h, target, decimals)}°`;
      }
      setText($.target, big);
      $.target.classList.toggle("pending", this._pendingTemp != null);

      const details = [];
      if (a.current_temperature != null) details.push(`${t.current}: ${formatNumber(h, a.current_temperature, 1)}°`);
      if (!unavailable && a.hvac_action) details.push(formatAttribute(h, st, "hvac_action"));
      if (unavailable && st) details.push(formatState(h, st));
      setText($.current, details.join(" · "));

      const canStep = !unavailable && !dual && target != null;
      $.minus.disabled = !canStep || target <= (a.min_temp ?? -Infinity);
      $.plus.disabled = !canStep || target >= (a.max_temp ?? Infinity);

      this._renderModes(st, unavailable);
    }

    _renderModes(st, unavailable) {
      const modes = (!unavailable && Array.isArray(st?.attributes?.hvac_modes) && st.attributes.hvac_modes) || [];
      const key = modes.join(",");
      if (key !== this._modesKey) {
        this._modesKey = key;
        this.$.modes.replaceChildren(
          ...modes.map((mode) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mode";
            btn.dataset.mode = mode;
            btn.style.setProperty("--mode-color", `var(--state-climate-${mode}-color, var(--smarvy-on))`);
            const icon = document.createElement("ha-icon");
            icon.setAttribute("icon", HVAC_ICONS[mode] || "mdi:thermostat");
            btn.append(icon);
            btn.addEventListener("click", () => this._setHvacMode(mode));
            return btn;
          }),
        );
      }
      for (const btn of this.$.modes.children) {
        const mode = btn.dataset.mode;
        const label = formatState(this._hass, st, mode);
        btn.setAttribute("aria-pressed", String(st?.state === mode));
        btn.setAttribute("aria-label", label);
        btn.title = label;
      }
      this.$.modes.hidden = modes.length < 2;
    }

    _setHvacMode(mode) {
      const id = this._r?.climate;
      if (!id || !this._hass) return;
      haptic(this, "light");
      this._hass.callService("climate", "set_hvac_mode", { entity_id: id, hvac_mode: mode });
    }

    // Schnelles Mehrfach-Tippen sammeln und einmal senden – mit min/max und Schrittweite
    _stepTemp(direction) {
      const h = this._hass;
      const id = this._r?.climate;
      const st = id ? h?.states[id] : null;
      if (!st || isUnavailable(st)) return;
      const a = st.attributes;
      const base = this._pendingTemp ?? a.temperature;
      if (base == null) return;
      const step = this._tempStep(a);
      let next = Math.round((base + direction * step) / step) * step;
      next = Math.round(clamp(next, a.min_temp ?? -Infinity, a.max_temp ?? Infinity) * 100) / 100;
      if (next === base) return;
      this._pendingTemp = next;
      this._tempEntity = id;
      haptic(this, "light");
      clearTimeout(this._tempTimer);
      this._tempTimer = setTimeout(() => this._flushTemp(), TEMP_DEBOUNCE);
      this._renderClimate();
    }

    _flushTemp() {
      if (!this._tempTimer) return;
      clearTimeout(this._tempTimer);
      this._tempTimer = 0;
      const value = this._pendingTemp;
      const id = this._tempEntity;
      if (value == null || !id || !this._hass) return;
      this._tempUntil = Date.now() + 4000;
      Promise.resolve(this._hass.callService("climate", "set_temperature", { entity_id: id, temperature: value }))
        .catch(() => {
          this._tempUntil = 0; // HA zeigt den Fehler selbst als Hinweis an
        })
        .finally(() => this._schedule());
      setTimeout(() => this._schedule(), 4100);
    }
  }

  /* ── Visueller Editor ───────────────────────────────────────────── */
  //
  // Eigene, durchdachte Oberfläche – aber jedes Eingabefeld (Entität, Icon, Aktion,
  // Bereich, Schalter, Regler) kommt aus HAs eigenem ha-form. Dadurch sehen die Felder
  // aus wie überall in HA und gehen bei HA-Updates nicht kaputt. (Der v2-Editor baute
  // interne HA-Elemente direkt ein, u. a. ha-textfield – das gibt es seit 2026 nicht mehr.)

  const withTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms))]);

  // HA lädt ha-form erst bei Bedarf. Der Editor der immer geladenen Button-Karte bringt
  // es mit – das ist der übliche, stabile Weg, es nachzuladen.
  let haFormLoad = null;
  const loadHaForm = () =>
    (haFormLoad ||= (async () => {
      if (!customElements.get("ha-form")) {
        try {
          if (!customElements.get("hui-button-card") && window.loadCardHelpers) {
            (await window.loadCardHelpers()).createCardElement({ type: "button" });
            await withTimeout(customElements.whenDefined("hui-button-card"), 5000);
          }
          await customElements.get("hui-button-card")?.getConfigElement?.();
        } catch (err) {
          console.warn("Smarvy Area Card: HA-Eingabefelder nicht geladen", err);
        }
        await withTimeout(customElements.whenDefined("ha-form"), 8000);
      }
      const ok = !!customElements.get("ha-form");
      if (!ok) haFormLoad = null; // beim nächsten Versuch erneut laden
      return ok;
    })());

  const COLOR_BASES = ["color_on", "color_cover", "color_door_open", "color_door_closed"];
  // Standardfarben [dunkles Design, helles Design] – identisch mit dem CSS der Karte
  const COLOR_DEFAULTS = {
    color_on: ["var(--state-icon-active-color, #fdd835)", "#cc8d14"],
    color_cover: ["#34c759", "#305e3b"],
    color_door_open: ["#c23232", "#7d2424"],
    color_door_closed: ["#50de65", "#397d50"],
  };
  const PALETTE = [
    "primary", "accent", "red", "pink", "purple", "deep-purple", "indigo", "blue", "light-blue", "cyan", "teal",
    "green", "light-green", "lime", "yellow", "amber", "orange", "deep-orange", "brown", "grey", "blue-grey",
    "white", "black",
  ];
  // Diese Domains schlägt der Editor aus dem Bereich als Buttons vor
  const SUGGEST_DOMAINS = [
    ...AUTO_DOMAINS, "scene", "script", "media_player", "climate", "lock", "vacuum", "valve", "humidifier",
    "input_boolean", "button",
  ];
  // Reihenfolge im YAML. Unbekannte Schlüssel (card_mod, grid_options, visibility …) bleiben erhalten.
  const KEY_ORDER = [
    "type", "area", "name", "icon", "nav_path", "temp_entity", "humidity_entity", "window_entity",
    "climate_entity", "show_door_closed", "max_buttons", "buttons", "exclude_entities", "appearance",
    "dark_text", "cover_invert", "blur", ...COLOR_KEYS,
  ];
  const BOOL_KEYS = new Set(["show_door_closed", "dark_text", "cover_invert"]);
  const DEFAULT_VALUES = { max_buttons: 4, blur: 16 };

  const isBlank = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);

  // Aufgeräumtes YAML: keine leeren Felder, keine Standardwerte, feste Reihenfolge
  const cleanConfig = (raw) => {
    const out = {};
    const extra = Object.keys(raw).filter((key) => !KEY_ORDER.includes(key));
    for (const key of [...KEY_ORDER, ...extra]) {
      if (!(key in raw)) continue;
      const v = raw[key];
      const known = KEY_ORDER.includes(key);
      if (known && (isBlank(v) || (BOOL_KEYS.has(key) && !v) || Number(v) === DEFAULT_VALUES[key])) continue;
      out[key] = v;
    }
    return out;
  };

  const BUTTON_KEYS = ["entity", "name", "icon", "tap_action", "hold_action"];
  const LEGACY_BUTTON_KEYS = ["type", "nav_path", "service", "service_data"]; // v2 – beim Bearbeiten umgewandelt
  const cleanButton = (b) => {
    const out = {};
    for (const key of BUTTON_KEYS) {
      if (!isBlank(b?.[key])) out[key] = b[key];
    }
    return out;
  };

  const COLOR_NAMES_DE = {
    primary: "Primärfarbe", accent: "Akzentfarbe", red: "Rot", pink: "Pink", purple: "Lila",
    "deep-purple": "Dunkellila", indigo: "Indigo", blue: "Blau", "light-blue": "Hellblau", cyan: "Cyan",
    teal: "Petrol", green: "Grün", "light-green": "Hellgrün", lime: "Limette", yellow: "Gelb", amber: "Bernstein",
    orange: "Orange", "deep-orange": "Dunkelorange", brown: "Braun", grey: "Grau", "blue-grey": "Blaugrau",
    white: "Weiß", black: "Schwarz",
  };
  const COLOR_NAMES_EN = Object.fromEntries(
    PALETTE.map((name) => [name, name[0].toUpperCase() + name.slice(1).replace("-", " ")]),
  );

  const EDITOR_STRINGS = {
    de: {
      loading: "Editor wird geladen …",
      loadFailed:
        "Die Eingabefelder von Home Assistant ließen sich nicht laden. Lade die Seite neu oder nutze den Code-Editor.",
      retry: "Erneut versuchen",
      room: "Raum",
      devices: "Geräte",
      sensors: "Sensoren & Klima",
      design: "Design",
      area: "Bereich",
      area_helper:
        "Optional – füllt Name, Icon, Sensoren, Fenster, Thermostat und Geräte automatisch. Eigene Angaben haben Vorrang.",
      name: "Name",
      icon: "Icon",
      nav_path: "Ziel beim Tippen auf Raum-Icon oder Name",
      navAuto: (path) => `Leer lassen für ${path}`,
      navNone: "Leer lassen: Tippen bleibt ohne Funktion",
      temp_entity: "Temperatur",
      humidity_entity: "Luftfeuchtigkeit",
      window_entity: "Fenster & Türen",
      window_entity_helper: "Erscheinen im Badge, sobald etwas offen ist",
      climate_entity: "Thermostat",
      climate_entity_helper: "Name gedrückt halten öffnet die Temperatursteuerung",
      show_door_closed: "Auch „Zu“ anzeigen",
      show_door_closed_helper: "Sonst erscheint der Fensterstatus nur, wenn etwas offen ist",
      autoValue: (value) => `Automatisch: ${value}`,
      slots: "Plätze in der Zeile",
      slotsHelper: "inklusive „⋯“ – schmale Karten nutzen automatisch weniger",
      onlyPopup: "ab hier nur im ⋯-Pop-up",
      autoBanner: (area) => `Automatisch: alle Lichter, Ventilatoren, Schalter und Rollläden aus „${area}“.`,
      customize: "Anpassen",
      backToAuto: "Wieder automatisch aus dem Bereich",
      hide: "Ausblenden",
      hiddenTitle: "Ausgeblendet – antippen zum Einblenden",
      suggestTitle: "Mehr aus dem Bereich",
      addDevice: "Gerät hinzufügen",
      addPlain: "Button ohne Gerät",
      cancel: "Abbrechen",
      edit: "Bearbeiten",
      done: "Fertig",
      remove: "Entfernen",
      move: "Zum Sortieren ziehen (oder Pfeiltasten)",
      removed: (name) => `„${name}“ entfernt`,
      listRemoved: "Eigene Liste entfernt",
      undo: "Rückgängig",
      empty: "Noch keine Geräte",
      emptyHint: "Füge Geräte hinzu – oder wähle oben einen Bereich, dann kommen sie automatisch.",
      emptyArea: (area) =>
        `In „${area}“ gibt es keine Lichter, Ventilatoren, Schalter oder Rollläden. Füge beliebige Geräte hinzu.`,
      missing: "nicht gefunden",
      button: "Button",
      noEntity: "ohne Gerät",
      entity: "Entität",
      tap_action: "Beim Tippen",
      hold_action: "Beim Halten",
      tapShort: "Tippen",
      holdShort: "Halten",
      actions: {
        toggle: "Umschalten",
        "more-info": "Details",
        navigate: "Navigieren",
        url: "Link",
        "perform-action": "Aktion",
        "call-service": "Aktion",
        assist: "Assist",
        none: "nichts",
        "fire-dom-event": "Ereignis",
      },
      appearance: "Erscheinungsbild",
      autoHint: (light) => `Folgt Home Assistant – gerade ${light ? "hell" : "dunkel"}`,
      alwaysLight: "Immer hell",
      alwaysLightHint: "Auch im dunklen Modus – für helle Hintergrundbilder",
      alwaysDark: "Immer dunkel",
      alwaysDarkHint: "Auch im hellen Modus – dunkles Glas, gut lesbar auf hellem Hintergrund",
      dark: "Dunkel",
      light: "Hell",
      colors: "Farben",
      colorsFor: (design) => `für „${design}“`,
      colorsNow: "gerade sichtbar",
      colorsLater: (light) => `gilt, wenn HA ${light ? "hell" : "dunkel"} ist`,
      sameAsDark: "wie bei „Dunkel“",
      color_on: "Gerät an",
      color_cover: "Rollladen fährt",
      color_door_open: "Fenster offen",
      color_door_closed: "Fenster zu",
      standard: "Standard",
      custom: "Eigene",
      blur: "Glas-Unschärfe",
      blur_helper: "0 = aus – entlastet schwache Wandtablets",
      cover_invert: "Rollladen-Prozent umkehren",
      cover_invert_helper: "0 % bedeutet dann offen",
      fromArea: "aus dem Bereich",
      auto: "Automatisch",
      nothing: "Nichts eingestellt",
      devicesCount: (n) => (n === 1 ? "1 Gerät" : `${n} Geräte`),
      inRow: (n) => `${n} + ⋯ in der Zeile`,
      windows: (n) => `${n} Fenster`,
      thermostat: "Thermostat",
      blurPx: (n) => `Unschärfe ${n} px`,
      blurOff: "ohne Unschärfe",
      colorNames: COLOR_NAMES_DE,
    },
    en: {
      loading: "Loading editor …",
      loadFailed: "Home Assistant's input fields could not be loaded. Reload the page or use the code editor.",
      retry: "Try again",
      room: "Room",
      devices: "Devices",
      sensors: "Sensors & climate",
      design: "Design",
      area: "Area",
      area_helper:
        "Optional – fills name, icon, sensors, windows, thermostat and devices automatically. Your own settings win.",
      name: "Name",
      icon: "Icon",
      nav_path: "Target when tapping room icon or name",
      navAuto: (path) => `Leave empty for ${path}`,
      navNone: "Leave empty: tapping does nothing",
      temp_entity: "Temperature",
      humidity_entity: "Humidity",
      window_entity: "Windows & doors",
      window_entity_helper: "Shown in the badge as soon as something is open",
      climate_entity: "Thermostat",
      climate_entity_helper: "Hold the name to open the temperature control",
      show_door_closed: "Also show “closed”",
      show_door_closed_helper: "Otherwise the window state only appears when something is open",
      autoValue: (value) => `Automatic: ${value}`,
      slots: "Slots in the row",
      slotsHelper: "including “⋯” – narrow cards automatically use fewer",
      onlyPopup: "from here only in the ⋯ pop-up",
      autoBanner: (area) => `Automatic: all lights, fans, switches and covers from “${area}”.`,
      customize: "Customize",
      backToAuto: "Back to automatic from the area",
      hide: "Hide",
      hiddenTitle: "Hidden – tap to show again",
      suggestTitle: "More from the area",
      addDevice: "Add device",
      addPlain: "Button without device",
      cancel: "Cancel",
      edit: "Edit",
      done: "Done",
      remove: "Remove",
      move: "Drag to reorder (or arrow keys)",
      removed: (name) => `“${name}” removed`,
      listRemoved: "Custom list removed",
      undo: "Undo",
      empty: "No devices yet",
      emptyHint: "Add devices – or pick an area above and they appear automatically.",
      emptyArea: (area) => `“${area}” has no lights, fans, switches or covers. Add any device you like.`,
      missing: "not found",
      button: "Button",
      noEntity: "no device",
      entity: "Entity",
      tap_action: "Tap action",
      hold_action: "Hold action",
      tapShort: "Tap",
      holdShort: "Hold",
      actions: {
        toggle: "Toggle",
        "more-info": "More info",
        navigate: "Navigate",
        url: "Link",
        "perform-action": "Action",
        "call-service": "Action",
        assist: "Assist",
        none: "nothing",
        "fire-dom-event": "Event",
      },
      appearance: "Appearance",
      autoHint: (light) => `Follows Home Assistant – ${light ? "light" : "dark"} right now`,
      alwaysLight: "Always light",
      alwaysLightHint: "Also in dark mode – for bright background images",
      alwaysDark: "Always dark",
      alwaysDarkHint: "Also in light mode – dark glass that stays readable on light backgrounds",
      dark: "Dark",
      light: "Light",
      colors: "Colors",
      colorsFor: (design) => `for “${design}”`,
      colorsNow: "visible right now",
      colorsLater: (light) => `used when HA is ${light ? "light" : "dark"}`,
      sameAsDark: "same as “Dark”",
      color_on: "Device on",
      color_cover: "Cover moving",
      color_door_open: "Window open",
      color_door_closed: "Window closed",
      standard: "Default",
      custom: "Custom",
      blur: "Glass blur",
      blur_helper: "0 = off – easier on weak wall tablets",
      cover_invert: "Invert cover percentage",
      cover_invert_helper: "0 % then means open",
      fromArea: "from the area",
      auto: "Automatic",
      nothing: "Nothing set",
      devicesCount: (n) => (n === 1 ? "1 device" : `${n} devices`),
      inRow: (n) => `${n} + ⋯ in the row`,
      windows: (n) => (n === 1 ? "1 window" : `${n} windows`),
      thermostat: "Thermostat",
      blurPx: (n) => `blur ${n} px`,
      blurOff: "no blur",
      colorNames: COLOR_NAMES_EN,
    },
  };

  const EDITOR_STYLES = `
    :host { display: block; }
    *, *::before, *::after { box-sizing: border-box; }
    ha-icon { display: inline-flex; flex: none; }
    .status {
      display: flex; flex-direction: column; align-items: center; gap: 12px;
      padding: 32px 16px; text-align: center; color: var(--secondary-text-color);
    }
    .status.error { color: var(--error-color, #db4437); }
    .editor { display: flex; flex-direction: column; gap: 12px; }

    /* Abschnitte */
    .panel {
      border: 1px solid var(--divider-color, rgb(127 127 127 / 0.25));
      border-radius: var(--ha-card-border-radius, 12px);
    }
    .head {
      all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%;
      min-height: 60px; padding: 10px 12px 10px 14px; border-radius: var(--ha-card-border-radius, 12px);
      cursor: pointer; -webkit-tap-highlight-color: transparent;
    }
    .head:hover { background: color-mix(in srgb, var(--primary-text-color) 3%, transparent); }
    .head:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
    .lead {
      display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; --mdc-icon-size: 20px;
      color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 12%, transparent); flex: none;
    }
    .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .t { font-size: 15px; font-weight: 500; line-height: 1.3; color: var(--primary-text-color); }
    .s {
      font-size: 12.5px; line-height: 1.3; color: var(--secondary-text-color);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .chev { color: var(--secondary-text-color); transition: rotate 0.2s ease; }
    .panel.open > .head .chev, .crow.open .chev { rotate: 180deg; }
    /* minmax(0, 1fr): lange Entitätsnamen dürfen die Spalte nicht über die Panelbreite drücken */
    .body {
      display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: 0fr;
      transition: grid-template-rows 0.25s ease;
    }
    .panel.open > .body { grid-template-rows: 1fr; }
    .inner { min-height: 0; overflow: hidden; visibility: hidden; transition: visibility 0s linear 0.25s; }
    .panel.open > .body > .inner { visibility: visible; transition: none; }
    .panel.open:not(.animating) > .body > .inner { overflow: visible; }
    .pad { display: flex; flex-direction: column; gap: 16px; padding: 4px 14px 16px; }
    [hidden] { display: none !important; }

    /* Knöpfe */
    .text-btn {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      height: 36px; padding: 0 14px; border-radius: 18px; font-size: 14px; font-weight: 500; white-space: nowrap;
      color: var(--primary-color); cursor: pointer; --mdc-icon-size: 18px; -webkit-tap-highlight-color: transparent;
    }
    .text-btn:hover { background: color-mix(in srgb, var(--primary-color) 10%, transparent); }
    .text-btn:focus-visible, .ibtn:focus-visible, .handle:focus-visible, .chipbtn:focus-visible,
    .add-btn:focus-visible, .seg button:focus-visible, .design:focus-visible, .chead:focus-visible,
    .swatch:focus-visible, .pill:focus-visible, .pill:focus-within {
      outline: 2px solid var(--primary-color); outline-offset: 2px;
    }
    .back-auto { align-self: flex-start; margin: -6px 0 0 -6px; }

    /* Plätze */
    .slots-row { display: flex; align-items: center; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; }
    .lbl { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 180px; }
    .l1 { font-size: 14px; color: var(--primary-text-color); }
    .l2 { font-size: 12px; line-height: 1.35; color: var(--secondary-text-color); }
    .seg {
      display: inline-flex; gap: 2px; padding: 3px; border-radius: 12px; flex: none;
      background: color-mix(in srgb, var(--primary-text-color) 7%, transparent);
    }
    .seg button {
      all: unset; box-sizing: border-box; display: inline-grid; place-items: center; min-width: 40px; height: 32px;
      border-radius: 9px; font-size: 14px; font-weight: 500; color: var(--secondary-text-color); cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
    }
    .seg button[aria-pressed="true"] {
      color: var(--text-primary-color, #fff); background: var(--primary-color);
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
    }

    /* Hinweis Bereichs-Automatik */
    .banner {
      display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 12px; border-radius: 12px;
      font-size: 13.5px; line-height: 1.35; color: var(--primary-text-color); --mdc-icon-size: 20px;
      background: color-mix(in srgb, var(--primary-color) 10%, transparent);
    }
    .banner > ha-icon { color: var(--primary-color); }
    .banner > span { flex: 1; min-width: 0; }

    /* Geräteliste */
    .list { position: relative; display: flex; flex-direction: column; gap: 6px; }
    .list:empty { display: none; }
    .item {
      position: relative; border-radius: 12px;
      background: color-mix(in srgb, var(--primary-text-color) 4%, transparent);
      transition: background 0.15s ease, box-shadow 0.15s ease;
    }
    .item.expanded { background: transparent; box-shadow: inset 0 0 0 1px var(--divider-color, rgb(127 127 127 / 0.3)); }
    .item.dragging {
      z-index: 2; cursor: grabbing; background: var(--card-background-color, #fff);
      box-shadow: 0 10px 28px rgb(0 0 0 / 0.25), inset 0 0 0 1px var(--primary-color);
    }
    .list.sorting { user-select: none; -webkit-user-select: none; }
    .list.sorting > :not(.dragging), .item.dropping { transition: translate 0.18s ease; }
    .item.flash { animation: smarvy-flash 1.4s ease; }
    @keyframes smarvy-flash { from { background: color-mix(in srgb, var(--primary-color) 25%, transparent); } }
    .row { display: flex; align-items: center; gap: 8px; min-height: 58px; padding: 6px 4px 6px 0; cursor: pointer; }
    .item.auto .row { cursor: default; padding-left: 12px; }
    .handle, .ibtn {
      all: unset; box-sizing: border-box; display: grid; place-items: center; flex: none; cursor: pointer;
      color: var(--secondary-text-color); --mdc-icon-size: 20px; -webkit-tap-highlight-color: transparent;
    }
    .handle { width: 34px; height: 48px; border-radius: 10px; cursor: grab; touch-action: none; }
    .ibtn { width: 40px; height: 40px; border-radius: 50%; }
    .handle:hover, .ibtn:hover {
      color: var(--primary-text-color); background: color-mix(in srgb, var(--primary-text-color) 8%, transparent);
    }
    .ibtn.danger:hover { color: var(--error-color, #db4437); background: color-mix(in srgb, var(--error-color, #db4437) 12%, transparent); }
    .chip {
      display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 12px; --mdc-icon-size: 22px;
      color: var(--secondary-text-color); background: color-mix(in srgb, var(--primary-text-color) 7%, transparent);
      transition: color 0.2s ease, background 0.2s ease, opacity 0.2s ease;
    }
    /* Mit etwas Textfarbe gemischt: Gelb bleibt auch auf hellem Theme gut lesbar */
    .chip.on {
      color: color-mix(in srgb, var(--sm-on) 78%, var(--primary-text-color));
      background: color-mix(in srgb, var(--sm-on) 20%, transparent);
    }
    .chip.moving {
      color: color-mix(in srgb, var(--sm-cover) 85%, var(--primary-text-color));
      background: color-mix(in srgb, var(--sm-cover) 18%, transparent);
    }
    .chip.dim { opacity: 0.45; }
    .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .n { font-size: 14px; font-weight: 500; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .e { font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .e.warn { color: var(--error-color, #db4437); }
    .details { padding: 2px 12px 12px; }
    .details-foot { display: flex; justify-content: flex-end; margin-top: 8px; }
    .divider {
      display: flex; align-items: center; gap: 8px; padding: 2px 4px; font-size: 12px; font-weight: 500;
      color: var(--secondary-text-color); --mdc-icon-size: 16px;
    }
    .divider::before, .divider::after {
      content: ""; flex: 1; border-top: 1px dashed color-mix(in srgb, var(--secondary-text-color) 55%, transparent);
    }

    .empty {
      display: flex; align-items: center; gap: 14px; padding: 16px; border-radius: 12px; font-size: 13.5px; line-height: 1.4;
      color: var(--secondary-text-color); border: 1px dashed var(--divider-color, rgb(127 127 127 / 0.35)); --mdc-icon-size: 28px;
    }
    .empty b { display: block; margin-bottom: 2px; font-weight: 500; color: var(--primary-text-color); }

    .undo {
      display: flex; align-items: center; gap: 8px; padding: 4px 4px 4px 14px; border-radius: 12px; font-size: 13.5px;
      color: var(--card-background-color, #fff); background: var(--primary-text-color, #212121);
      animation: smarvy-rise 0.2s ease;
    }
    .undo > span { flex: 1; min-width: 0; }
    .undo .text-btn { color: color-mix(in srgb, var(--primary-color) 65%, var(--card-background-color, #fff)); }
    @keyframes smarvy-rise { from { opacity: 0; translate: 0 6px; } }

    .add { display: flex; flex-direction: column; }
    .add-btn {
      all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px;
      height: 48px; border-radius: 12px; font-size: 14px; font-weight: 500; color: var(--primary-color); cursor: pointer;
      border: 1.5px dashed color-mix(in srgb, var(--primary-color) 55%, transparent); --mdc-icon-size: 20px;
      transition: background 0.15s ease;
    }
    .add-btn:hover { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
    .picker {
      display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 12px;
      box-shadow: inset 0 0 0 1px var(--primary-color); animation: smarvy-rise 0.2s ease;
    }
    .picker-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px; margin: 0 -6px -4px; }

    .chips-block { display: flex; flex-direction: column; gap: 8px; }
    .chips-title { font-size: 12px; font-weight: 500; color: var(--secondary-text-color); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chipbtn {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
      height: 32px; padding: 0 8px; border-radius: 16px; font-size: 13px; color: var(--primary-text-color);
      box-shadow: inset 0 0 0 1px var(--divider-color, rgb(127 127 127 / 0.35)); cursor: pointer; --mdc-icon-size: 18px;
      transition: background 0.15s ease;
    }
    .chipbtn > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chipbtn > ha-icon { color: var(--secondary-text-color); }
    .chipbtn > ha-icon.act { color: var(--primary-color); }
    .chipbtn:hover { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
    .excl .chipbtn > span { opacity: 0.75; }

    /* Design */
    .ftitle { display: flex; align-items: baseline; gap: 6px; margin-bottom: -6px; font-size: 14px; color: var(--primary-text-color); }
    .ftitle small { font-size: 12px; color: var(--secondary-text-color); }
    .designs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .design {
      all: unset; box-sizing: border-box; display: flex; flex-direction: column; gap: 4px; min-width: 0;
      padding: 6px 6px 8px; border-radius: 14px; cursor: pointer; container-type: inline-size;
      box-shadow: inset 0 0 0 1px var(--divider-color, rgb(127 127 127 / 0.35)); transition: box-shadow 0.15s ease;
    }
    .design[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--primary-color); }
    .design:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .mock {
      display: flex; align-items: center; height: 52px; padding: 0 6px; margin-bottom: 4px; border-radius: 9px;
      background: linear-gradient(135deg, #4a3474, #173f5a);
    }
    .design.light .mock { background: linear-gradient(135deg, #d6e8ff, #b8d4ff); }
    .design.dark .mock { background: linear-gradient(135deg, #343844, #14161c); }
    .mcard {
      flex: 1; display: flex; align-items: center; gap: 4px; min-width: 0; height: 30px; padding: 0 5px; border-radius: 8px;
      background: rgb(255 255 255 / 0.1); box-shadow: inset 0 1px 1px rgb(255 255 255 / 0.18), inset 0 0 0 1px rgb(255 255 255 / 0.12);
    }
    .design.light .mcard {
      background: rgb(255 255 255 / 0.45); box-shadow: inset 0 1px 1px rgb(255 255 255 / 0.7), inset 0 0 0 1px rgb(0 0 0 / 0.08);
    }
    /* „Automatisch“, während HA hell ist: so sieht die Karte gerade aus */
    .design.now-light .mock { background: linear-gradient(135deg, #f3f3f6, #dfe0e5); }
    .design.now-light .mcard {
      background: rgb(0 0 0 / 0.06); box-shadow: inset 0 1px 1px rgb(0 0 0 / 0.12), inset 0 0 0 1px rgb(0 0 0 / 0.1);
    }
    .mi { flex: none; width: 12px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.3); }
    .design.light .mi, .design.now-light .mi { box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15); }
    .mt { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; }
    .mn { width: 70%; max-width: 44px; height: 5px; border-radius: 3px; background: rgb(255 255 255 / 0.85); }
    .mb { width: 45%; max-width: 30px; height: 4px; border-radius: 2px; background: rgb(255 255 255 / 0.35); }
    .design.light .mn, .design.now-light .mn { background: rgb(28 28 30 / 0.8); }
    .design.light .mb, .design.now-light .mb { background: rgb(28 28 30 / 0.3); }
    .mm {
      display: grid; place-items: center; flex: none; width: 13px; height: 13px; border-radius: 4px;
      box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.22);
    }
    /* schmale Kacheln (Handy): nur ein Mini-Button, etwas kleinere Schrift */
    @container (max-width: 104px) {
      .mm + .mm { display: none; }
      .design .dt { font-size: 13px; }
    }
    .design.light .mm, .design.now-light .mm { box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12); }
    .mm.on {
      background: color-mix(in srgb, var(--on) 22%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--on) 55%, transparent);
    }
    .design.light .mm.on { background: #fff; }
    .design.now-light .mm.on {
      background: color-mix(in srgb, var(--on) 15%, rgb(0 0 0 / 0.05));
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--on) 55%, transparent);
    }
    .ctitle { display: flex; align-items: center; justify-content: space-between; gap: 6px 12px; flex-wrap: wrap; margin-bottom: -6px; }
    .ctitle .ftitle { margin-bottom: 0; }
    .seg.small button { min-width: 0; height: 28px; padding: 0 12px; font-size: 13px; }
    .mm.on::after { content: ""; width: 5px; height: 5px; border-radius: 50%; background: var(--on); }
    .dt { padding: 0 2px; font-size: 14px; font-weight: 500; line-height: 1.25; color: var(--primary-text-color); text-wrap: balance; }
    .ds { margin-top: -8px; padding: 0 2px; font-size: 12px; line-height: 1.3; color: var(--secondary-text-color); }

    .colors { border-radius: 12px; box-shadow: inset 0 0 0 1px var(--divider-color, rgb(127 127 127 / 0.35)); }
    .crow + .crow { border-top: 1px solid var(--divider-color, rgb(127 127 127 / 0.35)); }
    .chead {
      all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%;
      min-height: 52px; padding: 8px 12px; border-radius: 12px; cursor: pointer; -webkit-tap-highlight-color: transparent;
    }
    .sw, .dot { flex: none; border-radius: 50%; background: var(--c, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary-text-color) 28%, transparent); }
    .sw { width: 26px; height: 26px; }
    .cl { flex: 1; min-width: 0; font-size: 14px; color: var(--primary-text-color); }
    .cv { font-size: 12.5px; color: var(--secondary-text-color); }
    .palette { display: flex; flex-direction: column; gap: 12px; padding: 2px 12px 14px; }
    .pal-top { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill {
      all: unset; box-sizing: border-box; position: relative; display: inline-flex; align-items: center; gap: 8px;
      height: 32px; padding: 0 12px 0 6px; border-radius: 16px; font-size: 13px; color: var(--primary-text-color);
      box-shadow: inset 0 0 0 1px var(--divider-color, rgb(127 127 127 / 0.35)); cursor: pointer; overflow: hidden;
    }
    .pill .dot { width: 20px; height: 20px; }
    .pill.custom:not(.selected) .dot {
      background: conic-gradient(from 90deg, #f44336, #ffeb3b, #4caf50, #00bcd4, #2196f3, #9c27b0, #f44336);
    }
    .pill[aria-pressed="true"], .pill.selected { box-shadow: inset 0 0 0 2px var(--primary-color); }
    .pill input { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: 0; opacity: 0; cursor: pointer; }
    .swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(32px, 1fr)); gap: 10px 8px; }
    .swatch {
      all: unset; box-sizing: border-box; justify-self: center; width: 30px; height: 30px; border-radius: 50%;
      background: var(--c); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary-text-color) 28%, transparent); cursor: pointer; transition: transform 0.12s ease;
    }
    .swatch:hover { transform: scale(1.12); }
    .swatch[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--card-background-color, #fff), 0 0 0 4px var(--primary-color); }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
    }
  `;

  class SmarvyAreaCardEditor extends HTMLElement {
    constructor() {
      super();
      this._config = null;
      this._json = "";
      this._hass = null;
      this._ready = false;
      this._starting = false;
      this._L = EDITOR_STRINGS.de;
      this._m = null;
      this._entries = []; // eigene Buttons: { raw (wie im YAML), btn (normalisiert) }
      this._rows = [];
      this._auto = false; // Geräte kommen aus der Bereichs-Automatik
      this._expandedRaw = null; // aufgeklappter Button – überlebt Umsortieren und Neuaufbau
      this._expandedIndex = -1;
      this._autoKey = "";
      this._open = { room: true, devices: true, sensors: false, design: false };
      this._openColor = "";
      this._colorPick = null; // vom Nutzer gewählter Farbsatz, sonst der sichtbare
      this._undoList = null;
      this._undoTimer = 0;
      this._raf = 0;
      this._rafRebuild = false;
      this._dragging = false;
      this._chipKey = "";
      this._divider = null;
      this.attachShadow({ mode: "open" });
    }

    /* Schnittstelle zu HA */

    setConfig(config) {
      if (!config || typeof config !== "object") throw new Error("Smarvy Area Card: ungültige Konfiguration");
      const json = JSON.stringify(config);
      if (json === this._json) return; // Echo der eigenen Änderung – nichts neu aufbauen
      this._json = json;
      this._config = { ...config };
      if (this._ready) this._sync(true);
    }

    set hass(hass) {
      const prev = this._hass;
      this._hass = hass;
      if (!this._ready) {
        this._start();
        return;
      }
      for (const form of this.shadowRoot.querySelectorAll("ha-form")) form.hass = hass;
      this._schedule(!prev || prev.areas !== hass.areas || prev.entities !== hass.entities || prev.devices !== hass.devices);
    }

    get hass() {
      return this._hass;
    }

    connectedCallback() {
      this._start();
    }

    disconnectedCallback() {
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = 0;
    }

    async _start() {
      if (this._ready || this._starting || !this._hass || !this.isConnected) return;
      this._starting = true;
      const L = (this._L = EDITOR_STRINGS[langOf(this._hass)]);
      this.shadowRoot.innerHTML = `<style>${EDITOR_STYLES}</style><div class="status">${L.loading}</div>`;
      const ok = await loadHaForm();
      this._starting = false;
      if (!ok) {
        const status = this.shadowRoot.querySelector(".status");
        status.classList.add("error");
        status.textContent = L.loadFailed;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "text-btn";
        retry.textContent = L.retry;
        retry.addEventListener("click", () => this._start());
        status.append(retry);
        return;
      }
      this._build();
      this._ready = true;
      if (this._config) this._sync(true);
    }

    /* Aufbau */

    _build() {
      const L = this._L;
      const panel = (id, icon, title, body) => `
        <section class="panel" data-panel="${id}">
          <button type="button" class="head" aria-expanded="false">
            <span class="lead"><ha-icon icon="${icon}"></ha-icon></span>
            <span class="txt"><span class="t">${title}</span><span class="s"></span></span>
            <ha-icon class="chev" icon="mdi:chevron-down"></ha-icon>
          </button>
          <div class="body"><div class="inner"><div class="pad">${body}</div></div></div>
        </section>`;
      // appearance: auto = „Automatisch“ (folgt HA), light = „Immer hell“, dark = „Immer dunkel“
      const tile = (mode, title) => `
        <button type="button" class="design ${mode}" data-mode="${mode}" aria-pressed="false">
          <span class="mock" aria-hidden="true"><span class="mcard"><span class="mi"></span>
            <span class="mt"><span class="mn"></span><span class="mb"></span></span>
            <span class="mm on"></span><span class="mm"></span></span></span>
          <span class="dt">${title}</span>
        </button>`;
      this.shadowRoot.innerHTML = `
        <style>${EDITOR_STYLES}</style>
        <div class="editor">
          ${panel("room", "mdi:sofa-outline", L.room, `<ha-form class="room-form"></ha-form>`)}
          ${panel(
            "devices",
            "mdi:gesture-tap-button",
            L.devices,
            `
            <div class="slots-row">
              <div class="lbl"><span class="l1">${L.slots}</span><span class="l2">${L.slotsHelper}</span></div>
              <div class="seg slots" role="group" aria-label="${L.slots}">
                ${[1, 2, 3, 4].map((n) => `<button type="button" data-slots="${n}" aria-pressed="false">${n}</button>`).join("")}
              </div>
            </div>
            <div class="banner" hidden>
              <ha-icon icon="mdi:auto-fix"></ha-icon><span class="banner-t"></span>
              <button type="button" class="text-btn customize">${L.customize}</button>
            </div>
            <div class="list"></div>
            <div class="empty" hidden><ha-icon icon="mdi:gesture-tap-button"></ha-icon><div><b>${L.empty}</b><span class="empty-t"></span></div></div>
            <div class="undo" role="status" hidden>
              <span class="undo-t"></span><button type="button" class="text-btn undo-b">${L.undo}</button>
            </div>
            <div class="add">
              <button type="button" class="add-btn"><ha-icon icon="mdi:plus"></ha-icon>${L.addDevice}</button>
              <div class="picker" hidden>
                <ha-form class="add-form"></ha-form>
                <div class="picker-foot">
                  <button type="button" class="text-btn add-plain"><ha-icon icon="mdi:gesture-tap"></ha-icon>${L.addPlain}</button>
                  <button type="button" class="text-btn add-cancel">${L.cancel}</button>
                </div>
              </div>
            </div>
            <div class="chips-block sugg" hidden><div class="chips-title">${L.suggestTitle}</div><div class="chips"></div></div>
            <div class="chips-block excl" hidden><div class="chips-title">${L.hiddenTitle}</div><div class="chips"></div></div>
            <button type="button" class="text-btn back-auto" hidden><ha-icon icon="mdi:auto-fix"></ha-icon>${L.backToAuto}</button>`,
          )}
          ${panel("sensors", "mdi:thermometer", L.sensors, `<ha-form class="sensor-form"></ha-form>`)}
          ${panel(
            "design",
            "mdi:palette-outline",
            L.design,
            `
            <div class="ftitle">${L.appearance}</div>
            <div class="designs" role="group" aria-label="${L.appearance}">
              ${tile("auto", L.auto)}${tile("light", L.alwaysLight)}${tile("dark", L.alwaysDark)}
            </div>
            <div class="ds design-hint"></div>
            <div class="ctitle">
              <div class="ftitle">${L.colors} <small class="colors-for"></small></div>
              <div class="seg small cset" role="group" aria-label="${L.colors}">
                <button type="button" data-set="0" aria-pressed="false">${L.dark}</button>
                <button type="button" data-set="1" aria-pressed="false">${L.light}</button>
              </div>
            </div>
            <div class="colors"></div>
            <ha-form class="design-form"></ha-form>`,
          )}
        </div>`;

      const root = this.shadowRoot;
      const q = (selector) => root.querySelector(selector);
      const $ = (this.$ = {
        roomForm: q(".room-form"),
        sensorForm: q(".sensor-form"),
        designForm: q(".design-form"),
        addForm: q(".add-form"),
        slots: q(".slots"),
        banner: q(".banner"),
        bannerText: q(".banner-t"),
        list: q(".list"),
        empty: q(".empty"),
        emptyText: q(".empty-t"),
        undo: q(".undo"),
        undoText: q(".undo-t"),
        addBtn: q(".add-btn"),
        picker: q(".picker"),
        sugg: q(".sugg"),
        suggChips: q(".sugg .chips"),
        excl: q(".excl"),
        exclChips: q(".excl .chips"),
        backAuto: q(".back-auto"),
        designs: q(".designs"),
        designHint: q(".design-hint"),
        colorsFor: q(".colors-for"),
        cset: q(".cset"),
        colors: q(".colors"),
        summary: Object.fromEntries(
          [...root.querySelectorAll(".panel")].map((el) => [el.dataset.panel, el.querySelector(".s")]),
        ),
      });

      // Abschnitte auf- und zuklappen
      for (const el of root.querySelectorAll(".panel")) {
        const id = el.dataset.panel;
        this._applyPanel(el, this._open[id], false);
        el.querySelector(".head").addEventListener("click", () => {
          this._open[id] = !this._open[id];
          this._applyPanel(el, this._open[id], true);
        });
      }

      // HA-Formulare
      const form = (el, onChange) => {
        el.hass = this._hass;
        el.computeLabel = (schema) => this._label(schema);
        el.computeHelper = (schema) => this._helper(schema);
        el.addEventListener("value-changed", (ev) => {
          ev.stopPropagation();
          onChange(ev.detail.value || {});
        });
      };
      form($.roomForm, (v) => this._onRoom(v));
      form($.sensorForm, (v) => this._onSensors(v));
      form($.designForm, (v) => this._onDesign(v));
      form($.addForm, (v) => this._onPicked(v));
      $.addForm.schema = [{ name: "entity", selector: { entity: {} } }];
      $.addForm.data = {};

      // Geräte
      $.slots.addEventListener("click", (ev) => {
        const btn = ev.target.closest("[data-slots]");
        if (!btn) return;
        this._update({ max_buttons: Number(btn.dataset.slots) });
        this._sync(false);
      });
      q(".customize").addEventListener("click", () => {
        this._update({ buttons: this._m.auto.buttons.map((b) => ({ entity: b.entity })) });
        this._sync(true);
      });
      $.backAuto.addEventListener("click", () => {
        const before = this._entries.map((e) => e.raw);
        this._expandedRaw = null;
        this._update({ buttons: [] });
        this._showUndo(this._L.listRemoved, before);
        this._sync(true);
      });
      q(".undo-b").addEventListener("click", () => {
        if (!this._undoList) return;
        this._update({ buttons: this._undoList });
        this._hideUndo();
        this._sync(true);
      });
      $.addBtn.addEventListener("click", () => this._showPicker(true));
      q(".add-cancel").addEventListener("click", () => this._showPicker(false));
      q(".add-plain").addEventListener("click", () => {
        this._showPicker(false);
        this._add({ icon: "mdi:gesture-tap-button", tap_action: { action: "navigate" } }, true);
      });

      // Design
      $.designs.addEventListener("click", (ev) => {
        const tile = ev.target.closest(".design");
        if (!tile) return;
        this._colorPick = null; // Farben wieder für das sichtbare Design zeigen
        const mode = tile.dataset.mode;
        // „Automatisch“ ist der Standard und steht nicht im YAML; dark_text (v1/v2) wird ersetzt
        this._update({ appearance: mode === "auto" ? "" : mode, dark_text: false });
        this._sync(false);
      });
      // Welche Farben bearbeitet werden (nur bei „Automatisch“: dunkles oder helles Design)
      $.cset.addEventListener("click", (ev) => {
        const btn = ev.target.closest("button[data-set]");
        if (!btn) return;
        this._colorPick = Number(btn.dataset.set);
        this._renderDesign();
      });
      this._colorRows = COLOR_BASES.map((base) => this._createColorRow(base));
      $.colors.replaceChildren(...this._colorRows.map((row) => row.el));
    }

    _applyPanel(el, open, animate) {
      el.classList.toggle("open", open);
      el.querySelector(".head").setAttribute("aria-expanded", String(open));
      if (!animate) return;
      el.classList.add("animating"); // während der Animation abschneiden, danach Auswahllisten nicht beschneiden
      clearTimeout(el._smarvyTimer);
      el._smarvyTimer = setTimeout(() => el.classList.remove("animating"), 320);
    }

    _label(schema) {
      return this._L[schema.name] ?? schema.name;
    }

    _helper(schema) {
      return schema._helper ?? this._L[`${schema.name}_helper`] ?? "";
    }

    /* Zustand */

    _schedule(rebuild) {
      this._rafRebuild ||= rebuild;
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        const rebuildNow = this._rafRebuild && !this._busy();
        if (rebuildNow) this._rafRebuild = false;
        this._sync(rebuildNow, true);
      });
    }

    // Wird gerade etwas bearbeitet? Dann die Liste nicht unter den Fingern neu aufbauen.
    _busy() {
      return this._dragging || this._rows.some((row) => row.form) || !this.$.picker.hidden;
    }

    // Oberfläche an die Konfiguration anpassen. rebuild: Geräteliste neu aufbauen.
    _sync(rebuild, fromHass = false) {
      if (!this._ready || !this._config) return;
      const c = this._config;
      this._computeModel();
      this._setForm(
        this.$.roomForm,
        this._roomSchema(),
        fromHass ? null : { area: c.area, name: c.name, icon: c.icon, nav_path: c.nav_path },
      );
      this._setForm(
        this.$.sensorForm,
        this._sensorSchema(),
        fromHass
          ? null
          : {
              temp_entity: c.temp_entity,
              humidity_entity: c.humidity_entity,
              window_entity: toList(c.window_entity),
              climate_entity: c.climate_entity,
              show_door_closed: !!c.show_door_closed,
            },
      );
      this._setForm(
        this.$.designForm,
        this._designSchema(),
        fromHass ? null : { blur: this._m.cfg.blur, cover_invert: !!c.cover_invert },
      );
      // Automatik-Liste neu aufbauen, wenn sich die Geräte im Bereich geändert haben
      if (!rebuild && this._auto && !this._busy()) {
        const m = this._m;
        rebuild = !m.area || m.auto.buttons.map((b) => b.entity).join() !== this._autoKey;
      }
      if (rebuild && !this._dragging) this._renderList();
      else this._refreshRows();
      this._renderExtras();
      this._renderDesign();
      this._renderSummaries();
    }

    _computeModel() {
      const h = this._hass;
      let cfg;
      try {
        cfg = normalizeConfig(this._config);
      } catch {
        cfg = normalizeConfig({});
      }
      const area = (cfg.area && h?.areas?.[cfg.area]) || null;
      const blank = {
        ...cfg, name: "", icon: "", nav_path: "", temp_entity: "", humidity_entity: "",
        window_entities: [], climate_entity: "", buttons: [],
      };
      this._m = {
        cfg,
        area,
        resolved: resolveConfig(cfg, h), // was die Karte gerade anzeigt
        auto: area ? resolveConfig(blank, h) : null, // was die Automatik für leere Felder liefert
        areaIds: area ? areaEntityIds(h, area.area_id) : [],
      };
    }

    _update(patch) {
      const next = cleanConfig({ ...this._config, ...patch });
      this._config = next;
      this._json = JSON.stringify(next);
      fire(this, "config-changed", { config: next });
    }

    _setForm(form, schema, data) {
      const key = JSON.stringify(schema);
      if (form._smarvyKey !== key) {
        form._smarvyKey = key;
        form.schema = schema;
      }
      if (data) form.data = data;
    }

    _friendly(id) {
      return this._hass?.states[id]?.attributes?.friendly_name || id;
    }

    /* Raum, Sensoren, Design-Formular */

    _roomSchema() {
      const L = this._L;
      const area = this._m.area;
      return [
        { name: "area", selector: { area: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "name", selector: { text: {} }, default: area?.name },
            { name: "icon", selector: { icon: { placeholder: area?.icon || "mdi:home" } } },
          ],
        },
        {
          name: "nav_path",
          selector: { navigation: {} },
          _helper: area ? L.navAuto(`/home/areas-${area.area_id}`) : L.navNone,
        },
      ];
    }

    _sensorSchema() {
      const L = this._L;
      const auto = this._m.auto;
      // Leere Felder zeigen grau an, was die Bereichs-Automatik einsetzt
      const hint = (id) => (id ? L.autoValue(this._friendly(id)) : undefined);
      const filter = (cls) => [{ domain: "sensor", device_class: cls }, { domain: "input_number" }];
      const windows = !toList(this._config.window_entity).length && auto?.windows.length ? auto.windows : [];
      return [
        { name: "temp_entity", selector: { entity: { filter: filter("temperature") } }, default: hint(auto?.temp) },
        { name: "humidity_entity", selector: { entity: { filter: filter("humidity") } }, default: hint(auto?.hum) },
        {
          name: "window_entity",
          selector: { entity: { multiple: true, filter: { domain: "binary_sensor", device_class: [...OPENING_CLASSES] } } },
          _helper: windows.length ? L.autoValue(windows.map((id) => this._friendly(id)).join(", ")) : undefined,
        },
        { name: "climate_entity", selector: { entity: { filter: { domain: "climate" } } }, default: hint(auto?.climate) },
        { name: "show_door_closed", selector: { boolean: {} } },
      ];
    }

    _designSchema() {
      return [
        { name: "blur", selector: { number: { min: 0, max: 40, step: 1, mode: "slider", unit_of_measurement: "px" } } },
        { name: "cover_invert", selector: { boolean: {} } },
      ];
    }

    _onRoom(v) {
      const areaChanged = str(v.area) !== str(this._config.area);
      this._update({ area: v.area, name: v.name, icon: v.icon, nav_path: v.nav_path });
      this._sync(areaChanged);
    }

    _onSensors(v) {
      const windows = toList(v.window_entity);
      this._update({
        temp_entity: v.temp_entity,
        humidity_entity: v.humidity_entity,
        window_entity: windows.length > 1 ? windows : windows[0],
        climate_entity: v.climate_entity,
        show_door_closed: v.show_door_closed,
      });
      this._sync(false);
    }

    _onDesign(v) {
      this._update({ blur: v.blur, cover_invert: v.cover_invert });
      this._sync(false);
    }

    /* Geräteliste */

    _renderList() {
      const m = this._m;
      const raw = Array.isArray(this._config.buttons) ? this._config.buttons : [];
      // Ungültige Einträge (z. B. Entität geleert) bleiben sichtbar, damit man sie bearbeiten oder löschen kann
      this._entries = raw.map((r) => {
        const btn = normalizeButton(r);
        return { raw: r, btn: btn || { entity: "", icon: "", name: "" }, valid: !!btn };
      });
      // Wie die Karte: ohne gültige eigene Buttons greift die Bereichs-Automatik
      this._auto = !this._entries.some((e) => e.valid) && !!m.area;
      this._autoKey = this._auto ? m.auto.buttons.map((b) => b.entity).join() : "";
      const entries = this._auto ? m.auto.buttons.map((btn) => ({ raw: null, btn })) : this._entries;
      this._rows = entries.map((entry) => this._createRow(entry));
      this.$.list.replaceChildren(...this._rows.map((row) => row.el));
      this._refreshRows();
      // Aufgeklappten Button wiederfinden – erst über das Objekt, sonst über Position + Inhalt
      const want = this._expandedRaw;
      const json = want ? JSON.stringify(want) : "";
      const open =
        !this._auto && want
          ? this._rows.find((row) => row.entry.raw === want) ||
            this._rows.find((row, i) => i === this._expandedIndex && JSON.stringify(row.entry.raw) === json)
          : null;
      if (open) this._expand(open);
      else this._expandedRaw = null;
    }

    _createRow(entry) {
      const L = this._L;
      const auto = this._auto;
      const el = document.createElement("div");
      el.className = auto ? "item auto" : "item";
      el.innerHTML = `
        <div class="row">
          ${auto ? "" : `<button type="button" class="handle" aria-label="${L.move}" title="${L.move}"><ha-icon icon="mdi:drag"></ha-icon></button>`}
          <span class="chip"><ha-icon></ha-icon></span>
          <span class="info"><span class="n"></span><span class="e"></span></span>
          ${
            auto
              ? `<button type="button" class="ibtn hide" aria-label="${L.hide}" title="${L.hide}"><ha-icon icon="mdi:eye-off-outline"></ha-icon></button>`
              : `<button type="button" class="ibtn edit" aria-label="${L.edit}" title="${L.edit}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>
                 <button type="button" class="ibtn danger del" aria-label="${L.remove}" title="${L.remove}"><ha-icon icon="mdi:close"></ha-icon></button>`
          }
        </div>
        <div class="details" hidden></div>`;
      const row = {
        el,
        entry,
        form: null,
        chip: el.querySelector(".chip"),
        icon: el.querySelector(".chip ha-icon"),
        name: el.querySelector(".n"),
        sub: el.querySelector(".e"),
        details: el.querySelector(".details"),
        editIcon: el.querySelector(".edit ha-icon"),
      };
      if (auto) {
        el.querySelector(".hide").addEventListener("click", () => this._setExcluded(entry.btn.entity, true));
      } else {
        // Ganze Zeile (außer Griff und Entfernen) klappt die Einstellungen auf
        el.querySelector(".row").addEventListener("click", (ev) => {
          if (!ev.target.closest(".handle, .del")) this._expand(row);
        });
        el.querySelector(".del").addEventListener("click", () => this._remove(row));
        this._bindDrag(row, el.querySelector(".handle"));
      }
      return row;
    }

    // Icons, Zustände und Texte der Zeilen aktualisieren, ohne etwas neu aufzubauen
    _refreshRows() {
      const h = this._hass;
      const L = this._L;
      // dieselben Farben wie die Karte gerade
      const set = this._lightShown() ? 1 : 0;
      this.style.setProperty("--sm-on", this._shownColor("color_on", set));
      this.style.setProperty("--sm-cover", this._shownColor("color_cover", set));
      for (const row of this._rows) {
        const btn = row.entry.btn;
        const st = btn.entity ? h?.states[btn.entity] : undefined;
        const missing = !!btn.entity && !st;
        setIcon(row.icon, btn.icon || entityIcon(h, btn.entity, st));
        row.chip.classList.toggle("on", isActive(st));
        row.chip.classList.toggle("moving", st?.state === "opening" || st?.state === "closing");
        row.chip.classList.toggle("dim", missing || (!!st && isUnavailable(st)));
        setText(row.name, buttonName(h, btn, L.button));
        const parts = [missing ? `${btn.entity} · ${L.missing}` : btn.entity || L.noEntity];
        if (btn.tap_action) parts.push(`${L.tapShort}: ${this._actionLabel(btn.tap_action)}`);
        if (btn.hold_action) parts.push(`${L.holdShort}: ${this._actionLabel(btn.hold_action)}`);
        setText(row.sub, parts.join(" · "));
        row.sub.classList.toggle("warn", missing);
      }
      if (!this._dragging) this._placeDivider();
    }

    _actionLabel(action) {
      const label = this._L.actions[action.action] || action.action;
      if (action.action === "navigate" && action.navigation_path) return `${label} ${action.navigation_path}`;
      return action.perform_action || action.service || label;
    }

    // Trennlinie vor dem ersten Button, der nur noch im ⋯-Pop-up erscheint
    _placeDivider() {
      const list = this.$.list;
      const items = [...list.querySelectorAll(":scope > .item")];
      const slots = this._m.cfg.max_buttons;
      if (items.length <= slots) {
        this._divider?.remove();
        return;
      }
      if (!this._divider) {
        this._divider = document.createElement("div");
        this._divider.className = "divider";
        this._divider.innerHTML = `<span></span>`;
      }
      setText(this._divider.querySelector("span"), this._L.onlyPopup);
      const before = items[slots - 1];
      if (this._divider.nextElementSibling !== before) list.insertBefore(this._divider, before);
    }

    _expand(row) {
      for (const other of this._rows) if (other !== row && other.form) this._collapse(other);
      if (row.form) {
        this._collapse(row);
        this._expandedRaw = null;
        return;
      }
      const form = document.createElement("ha-form");
      form.hass = this._hass;
      form.computeLabel = (schema) => this._label(schema);
      form.computeHelper = (schema) => this._helper(schema);
      this._setForm(form, this._itemSchema(row.entry.btn), this._itemData(row.entry.btn));
      form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        this._onItem(row, ev.detail.value || {});
      });
      const done = document.createElement("button");
      done.type = "button";
      done.className = "text-btn";
      done.textContent = this._L.done;
      done.addEventListener("click", () => {
        this._collapse(row);
        this._expandedRaw = null;
      });
      const foot = document.createElement("div");
      foot.className = "details-foot";
      foot.append(done);
      row.details.replaceChildren(form, foot);
      row.details.hidden = false;
      row.form = form;
      row.el.classList.add("expanded");
      if (row.editIcon) setIcon(row.editIcon, "mdi:chevron-up");
      this._expandedRaw = row.entry.raw;
      this._expandedIndex = this._rows.indexOf(row);
    }

    _collapse(row) {
      row.details.hidden = true;
      row.details.replaceChildren();
      row.form = null;
      row.el.classList.remove("expanded");
      if (row.editIcon) setIcon(row.editIcon, "mdi:pencil-outline");
    }

    _itemSchema(btn) {
      const h = this._hass;
      const st = btn.entity ? h?.states[btn.entity] : undefined;
      const domain = domainOf(btn.entity);
      const tap = !btn.entity
        ? undefined
        : TOGGLE_DOMAINS.has(domain)
          ? "toggle"
          : RUN_SERVICES[domain]
            ? "perform-action"
            : "more-info";
      return [
        { name: "entity", selector: { entity: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "name", selector: { text: {} }, default: st?.attributes?.friendly_name },
            { name: "icon", selector: { icon: { placeholder: entityIcon(h, btn.entity, st) } } },
          ],
        },
        { name: "tap_action", selector: { ui_action: tap ? { default_action: tap } : {} } },
        { name: "hold_action", selector: { ui_action: { default_action: "more-info" } } },
      ];
    }

    _itemData(btn) {
      return {
        entity: btn.entity || undefined,
        name: btn.name || undefined,
        icon: btn.icon || undefined,
        tap_action: btn.tap_action,
        hold_action: btn.hold_action,
      };
    }

    // Änderung an einem Button: v2-Schlüssel (type, nav_path, service …) werden dabei ins neue Format überführt
    _onItem(row, value) {
      const prev = row.entry.raw && typeof row.entry.raw === "object" ? row.entry.raw : {};
      const rest = Object.fromEntries(
        Object.entries(prev).filter(([key]) => !BUTTON_KEYS.includes(key) && !LEGACY_BUTTON_KEYS.includes(key)),
      );
      const raw = { ...cleanButton(value), ...rest };
      const btn = normalizeButton(raw);
      const entityChanged = (btn?.entity || "") !== row.entry.btn.entity;
      row.entry.raw = raw;
      row.entry.btn = btn || { entity: "", icon: "", name: "" };
      row.entry.valid = !!btn;
      this._expandedRaw = raw;
      this._expandedIndex = this._rows.indexOf(row);
      this._update({ buttons: this._entries.map((e) => e.raw) });
      if (entityChanged && row.form) this._setForm(row.form, this._itemSchema(row.entry.btn));
      this._sync(false);
    }

    _remove(row) {
      const before = this._entries.map((e) => e.raw);
      const name = buttonName(this._hass, row.entry.btn, this._L.button);
      this._entries = this._entries.filter((e) => e !== row.entry);
      if (this._expandedRaw === row.entry.raw) this._expandedRaw = null;
      this._update({ buttons: this._entries.map((e) => e.raw) });
      this._showUndo(this._L.removed(name), before);
      this._sync(true);
    }

    _showUndo(text, list) {
      this._undoList = list;
      setText(this.$.undoText, text);
      this.$.undo.hidden = false;
      clearTimeout(this._undoTimer);
      this._undoTimer = setTimeout(() => this._hideUndo(), 8000);
    }

    _hideUndo() {
      clearTimeout(this._undoTimer);
      this._undoList = null;
      this.$.undo.hidden = true;
    }

    _showPicker(show) {
      this.$.picker.hidden = !show;
      this.$.addBtn.hidden = show;
      if (show) {
        this.$.addForm.hass = this._hass;
        this.$.addForm.data = {};
      }
    }

    _onPicked(v) {
      if (!v.entity) return;
      this._showPicker(false);
      this._add({ entity: v.entity });
    }

    // Neuer Button. Im Automatik-Modus wird die automatische Liste dabei als eigene übernommen.
    _add(raw, expand = false) {
      const base = this._auto ? this._m.auto.buttons.map((b) => ({ entity: b.entity })) : this._entries.map((e) => e.raw);
      this._update({ buttons: [...base, raw] });
      if (expand) this._expandedRaw = raw;
      this._sync(true);
      const row = this._rows.find((r) => r.entry.raw === raw);
      if (row) {
        row.el.classList.add("flash");
        row.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }

    _setExcluded(id, excluded) {
      const set = new Set(this._m.cfg.exclude);
      if (excluded) set.add(id);
      else set.delete(id);
      this._update({ exclude_entities: [...set] });
      this._sync(true);
    }

    // Plätze, Hinweise, Vorschläge und ausgeblendete Geräte
    _renderExtras() {
      const $ = this.$;
      const L = this._L;
      const m = this._m;
      for (const btn of $.slots.children) {
        btn.setAttribute("aria-pressed", String(Number(btn.dataset.slots) === m.cfg.max_buttons));
      }
      $.banner.hidden = !(this._auto && this._rows.length);
      if (this._auto) setText($.bannerText, L.autoBanner(m.area.name));
      $.empty.hidden = this._rows.length > 0;
      setText($.emptyText, m.area ? L.emptyArea(m.area.name) : L.emptyHint);
      $.backAuto.hidden = this._auto || !m.area || !this._entries.length;
      const used = new Set(this._rows.map((row) => row.entry.btn.entity));
      const sugg = m.areaIds.filter(
        (id) =>
          SUGGEST_DOMAINS.includes(domainOf(id)) && !used.has(id) && !(this._auto && AUTO_DOMAINS.includes(domainOf(id))),
      );
      const excl = this._auto ? m.areaIds.filter((id) => AUTO_DOMAINS.includes(domainOf(id)) && m.cfg.exclude.has(id)) : [];
      const key = `${sugg.join()}|${excl.join()}`;
      if (key !== this._chipKey) {
        this._chipKey = key;
        $.suggChips.replaceChildren(...sugg.slice(0, 16).map((id) => this._chip(id, "mdi:plus", () => this._add({ entity: id }))));
        $.exclChips.replaceChildren(...excl.map((id) => this._chip(id, "mdi:eye-outline", () => this._setExcluded(id, false))));
      }
      $.sugg.hidden = !sugg.length;
      $.excl.hidden = !excl.length;
    }

    _chip(id, actionIcon, onClick) {
      const st = this._hass?.states[id];
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chipbtn";
      chip.title = id;
      const icon = document.createElement("ha-icon");
      icon.setAttribute("icon", entityIcon(this._hass, id, st));
      const label = document.createElement("span");
      label.textContent = st?.attributes?.friendly_name || id;
      const action = document.createElement("ha-icon");
      action.className = "act";
      action.setAttribute("icon", actionIcon);
      chip.append(icon, label, action);
      chip.addEventListener("click", onClick);
      return chip;
    }

    /* Sortieren */

    _bindDrag(row, handle) {
      handle.addEventListener("click", (ev) => ev.stopPropagation());
      // Tastatur: Pfeiltasten verschieben
      handle.addEventListener("keydown", (ev) => {
        if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
        ev.preventDefault();
        const from = this._entries.indexOf(row.entry);
        const to = from + (ev.key === "ArrowUp" ? -1 : 1);
        if (from < 0 || to < 0 || to >= this._entries.length) return;
        const list = [...this._entries];
        list.splice(to, 0, ...list.splice(from, 1));
        this._entries = list;
        this._update({ buttons: list.map((e) => e.raw) });
        this._sync(true);
        this._rows.find((r) => r.entry.raw === row.entry.raw)?.el.querySelector(".handle")?.focus();
      });
      handle.addEventListener("pointerdown", (ev) => this._drag(ev, row, handle));
    }

    // Ziehen mit Maus oder Finger: das Element folgt dem Zeiger, die anderen weichen animiert aus.
    // Das gezogene Element bleibt dabei im DOM stehen – es wandern nur die Nachbarn. Würde man es
    // selbst verschieben, verlöre der Browser die Zeiger-Erfassung und das Ziehen bliebe hängen.
    // Zusätzlich lauschen wir am window (Capture-Phase), damit kein Loslassen verloren geht.
    _drag(ev, row, handle) {
      if (ev.button !== 0 || this._dragging) return;
      ev.preventDefault();
      const id = ev.pointerId;
      try {
        handle.setPointerCapture(id);
      } catch {
        /* ohne Erfassung geht es dank window-Listenern trotzdem */
      }
      const list = this.$.list;
      const el = row.el;
      const startY = ev.clientY;
      const baseTop = el.offsetTop;
      this._dragging = true;
      el.classList.add("dragging");
      list.classList.add("sorting");
      const move = (e) => {
        if (e.pointerId !== id) return;
        const center = baseTop + (e.clientY - startY) + el.offsetHeight / 2;
        for (let guard = 0; guard < 50; guard++) {
          const items = [...list.querySelectorAll(":scope > .item")];
          const i = items.indexOf(el);
          const prev = items[i - 1];
          const next = items[i + 1];
          if (prev && center < prev.offsetTop + prev.offsetHeight / 2) {
            this._flip(() => {
              list.insertBefore(prev, el.nextElementSibling); // Vorgänger hinter das gezogene Element
              this._placeDivider();
            }, el);
          } else if (next && center > next.offsetTop + next.offsetHeight / 2) {
            this._flip(() => {
              list.insertBefore(next, el); // Nachfolger vor das gezogene Element
              this._placeDivider();
            }, el);
          } else break;
        }
        el.style.translate = `0 ${e.clientY - startY - (el.offsetTop - baseTop)}px`;
      };
      const end = (e) => {
        if (e?.pointerId != null && e.pointerId !== id) return;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", end, true);
        window.removeEventListener("blur", end);
        try {
          handle.releasePointerCapture(id);
        } catch {
          /* schon freigegeben */
        }
        el.classList.remove("dragging");
        el.classList.add("dropping");
        el.style.translate = "";
        setTimeout(() => el.classList.remove("dropping"), 250);
        list.classList.remove("sorting");
        this._dragging = false;
        const order = [...list.querySelectorAll(":scope > .item")].map((item) => this._rows.find((r) => r.el === item));
        if (order.every((r, i) => r === this._rows[i])) return;
        this._rows = order;
        this._entries = order.map((r) => r.entry);
        this._update({ buttons: this._entries.map((e) => e.raw) });
        this._placeDivider();
        this._renderSummaries();
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", end, true);
      window.addEventListener("blur", end); // Fenster verlassen mitten im Ziehen
    }

    // FLIP: Positionen merken, DOM ändern, die verschobenen Elemente vom alten Platz hingleiten lassen
    _flip(mutate, skip) {
      const kids = [...this.$.list.children].filter((k) => k !== skip);
      const before = new Map(kids.map((k) => [k, k.offsetTop]));
      mutate();
      for (const k of kids) {
        if (!k.isConnected) continue;
        const delta = before.get(k) - k.offsetTop;
        if (!delta) continue;
        k.style.transition = "none";
        k.style.translate = `0 ${delta}px`;
        k.getBoundingClientRect();
        k.style.transition = "";
        k.style.translate = "";
      }
    }

    /* Design */

    _createColorRow(base) {
      const L = this._L;
      const el = document.createElement("div");
      el.className = "crow";
      el.innerHTML = `
        <button type="button" class="chead" aria-expanded="false">
          <span class="sw"></span><span class="cl">${L[base]}</span><span class="cv"></span>
          <ha-icon class="chev" icon="mdi:chevron-down"></ha-icon>
        </button>
        <div class="palette" hidden>
          <div class="pal-top">
            <button type="button" class="pill std" aria-pressed="false"><span class="dot"></span>${L.standard}</button>
            <label class="pill custom"><span class="dot"></span>${L.custom}<input type="color" aria-label="${L.custom}"></label>
          </div>
          <div class="swatches">
            ${PALETTE.map(
              (name) =>
                `<button type="button" class="swatch" data-color="${name}" title="${L.colorNames[name]}" aria-label="${L.colorNames[name]}" aria-pressed="false" style="--c: var(--${name}-color)"></button>`,
            ).join("")}
          </div>
        </div>`;
      const row = {
        base,
        el,
        key: base,
        head: el.querySelector(".chead"),
        sw: el.querySelector(".sw"),
        value: el.querySelector(".cv"),
        palette: el.querySelector(".palette"),
        std: el.querySelector(".std"),
        custom: el.querySelector(".custom"),
        input: el.querySelector("input"),
        swatches: [...el.querySelectorAll(".swatch")],
      };
      row.head.addEventListener("click", () => {
        this._openColor = this._openColor === base ? "" : base;
        this._renderColors();
      });
      row.std.addEventListener("click", () => this._setColor(row, undefined));
      el.querySelector(".swatches").addEventListener("click", (ev) => {
        const swatch = ev.target.closest(".swatch");
        if (swatch) this._setColor(row, swatch.dataset.color);
      });
      let timer = 0;
      // Live-Vorschau beim Ziehen im Farbwähler, aber gebremst
      row.input.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => this._setColor(row, row.input.value), 80);
      });
      row.input.addEventListener("change", () => {
        clearTimeout(timer);
        this._setColor(row, row.input.value);
      });
      return row;
    }

    _setColor(row, value) {
      this._update({ [row.key]: value });
      this._sync(false);
    }

    // Ist Home Assistant gerade hell? Dann ist die Karte automatisch hell (auto-light).
    _haLight() {
      return this._hass?.themes?.darkMode === false;
    }

    // Zeigt die Karte gerade das helle Design? („Immer hell“, oder „Automatisch“ bei hellem HA)
    _lightShown(appearance = this._m.cfg.appearance) {
      return appearance === "light" || (appearance === "auto" && this._haLight());
    }

    // Bearbeiteter Farbsatz: 0 = dunkles Design, 1 = helles Design (die *_dark-Schlüssel).
    // „Immer hell“/„Immer dunkel“ nutzen nur ihren Satz; bei „Automatisch“ der sichtbare oder der gewählte.
    _colorSet() {
      const appearance = this._m.cfg.appearance;
      if (appearance !== "auto") return appearance === "light" ? 1 : 0;
      return this._colorPick ?? (this._haLight() ? 1 : 0);
    }

    // Erbt ein leeres helles Feld die normale Farbe? Wie die Karte: im automatisch hellen Design
    // ja (Gerät an, Rollladen), bei „Immer hell“ im dunklen Modus von HA nicht.
    _inherits(base, set, appearance = this._m.cfg.appearance) {
      return (
        set === 1 &&
        (base === "color_on" || base === "color_cover") &&
        (appearance !== "light" || this._haLight()) &&
        !!this._m.cfg.colors[base]
      );
    }

    _fallbackColor(base, set, appearance) {
      return this._inherits(base, set, appearance) ? this._m.cfg.colors[base] : COLOR_DEFAULTS[base][set];
    }

    // Farbe, die die Karte mit diesem Farbsatz zeigt
    _shownColor(base, set, appearance) {
      return this._m.cfg.colors[set ? `${base}_dark` : base] || this._fallbackColor(base, set, appearance);
    }

    _renderDesign() {
      const L = this._L;
      const cfg = this._m.cfg;
      const haLight = this._haLight();
      for (const tile of this.$.designs.children) {
        const mode = tile.dataset.mode;
        tile.setAttribute("aria-pressed", String(mode === cfg.appearance));
        if (mode === "auto") {
          // „Automatisch“ zeigt, wie die Karte gerade aussieht
          tile.classList.toggle("now-light", haLight);
          tile.style.setProperty("--on", this._shownColor("color_on", haLight ? 1 : 0, "auto"));
        } else {
          const set = mode === "light" ? 1 : 0;
          tile.style.setProperty("--on", cfg.colors[set ? "color_on_dark" : "color_on"] || COLOR_DEFAULTS.color_on[set]);
        }
      }
      setText(
        this.$.designHint,
        cfg.appearance === "light" ? L.alwaysLightHint : cfg.appearance === "dark" ? L.alwaysDarkHint : L.autoHint(haLight),
      );
      const set = this._colorSet();
      const fixed = cfg.appearance !== "auto"; // „Immer …“ hat nur einen Farbsatz
      const visible = (this._lightShown() ? 1 : 0) === set;
      this.$.cset.hidden = fixed;
      for (const btn of this.$.cset.children) btn.setAttribute("aria-pressed", String(Number(btn.dataset.set) === set));
      setText(
        this.$.colorsFor,
        fixed ? L.colorsFor(set ? L.light : L.dark) : visible ? L.colorsNow : L.colorsLater(set === 1),
      );
      this._renderColors();
    }

    // Farben des gewählten Satzes (helles Design: die *_dark-Schlüssel)
    _renderColors() {
      const L = this._L;
      const set = this._colorSet();
      for (const row of this._colorRows) {
        row.key = set ? `${row.base}_dark` : row.base;
        const value = str(this._config[row.key]);
        const fallback = this._fallbackColor(row.base, set);
        const custom = !!value && !THEME_COLORS.has(value);
        row.sw.style.setProperty("--c", value ? cssColor(value) : fallback);
        setText(
          row.value,
          !value
            ? (this._inherits(row.base, set) ? L.sameAsDark : L.standard)
            : L.colorNames[value] || (THEME_COLORS.has(value) ? value : value.toUpperCase()),
        );
        row.std.setAttribute("aria-pressed", String(!value));
        row.std.style.setProperty("--c", fallback);
        row.custom.classList.toggle("selected", custom);
        if (custom) row.custom.style.setProperty("--c", value);
        else row.custom.style.removeProperty("--c");
        if (/^#[0-9a-f]{6}$/i.test(value)) row.input.value = value;
        for (const swatch of row.swatches) swatch.setAttribute("aria-pressed", String(swatch.dataset.color === value));
        const open = this._openColor === row.base;
        row.el.classList.toggle("open", open);
        row.palette.hidden = !open;
        row.head.setAttribute("aria-expanded", String(open));
      }
    }

    /* Zusammenfassungen in den Abschnitts-Köpfen */

    _renderSummaries() {
      const L = this._L;
      const m = this._m;
      const r = m.resolved;
      const h = this._hass;
      const s = this.$.summary;
      const room = !m.area ? r.name : m.cfg.name ? `${r.name} · ${L.area} ${m.area.name}` : `${r.name} · ${L.fromArea}`;
      setText(s.room, room || L.nothing);
      const count = this._rows.length;
      let devices = count ? L.devicesCount(count) : L.nothing;
      if (count > m.cfg.max_buttons) devices += ` · ${L.inRow(m.cfg.max_buttons - 1)}`;
      setText(s.devices, this._auto ? `${L.auto} · ${devices}` : devices);
      const value = (id) => {
        const st = id && h?.states[id];
        return st ? (isUnavailable(st) ? "–" : formatState(h, st)) : "";
      };
      const sensors = [
        value(r.temp),
        value(r.hum),
        r.windows.length ? L.windows(r.windows.length) : "",
        r.climate ? L.thermostat : "",
      ].filter(Boolean);
      setText(s.sensors, sensors.join(" · ") || L.nothing);
      const look = { auto: L.auto, light: L.alwaysLight, dark: L.alwaysDark }[m.cfg.appearance];
      setText(s.design, `${look} · ${m.cfg.blur ? L.blurPx(m.cfg.blur) : L.blurOff}`);
    }
  }

  /* ── Registrierung ──────────────────────────────────────────────── */
  if (!customElements.get(TAG)) customElements.define(TAG, SmarvyAreaCard);
  if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, SmarvyAreaCardEditor);

  // Alter Kartentyp custom:smarvy-area-card: Ist die alte Smarvy Area Card (v1/v2) installiert,
  // bleibt er bei ihr und beide laufen nebeneinander. Sonst übernimmt v3 ihn, damit bestehende
  // Kacheln ohne Änderung weiterlaufen (HA zeichnet sie neu, sobald der Typ registriert ist).
  const adoptLegacyType = () => {
    if (!customElements.get(LEGACY_TAG)) customElements.define(LEGACY_TAG, class extends SmarvyAreaCard {});
  };
  const isLegacyScript = (script) => {
    try {
      return /\/smarvy-area-card(?!-v3)[^/]*\.js$/i.test(new URL(script.src, location.href).pathname);
    } catch {
      return false;
    }
  };
  if (!customElements.get(LEGACY_TAG)) {
    const legacy = [...document.querySelectorAll("script[src]")].filter(isLegacyScript);
    if (!legacy.length) {
      adoptLegacyType();
    } else {
      // Die alte Karte ist als Ressource eingetragen, aber noch nicht geladen: abwarten.
      // Lädt sie nicht (z. B. Datei gelöscht), übernimmt v3 trotzdem.
      let pending = legacy.length;
      const settled = () => {
        if (--pending === 0) adoptLegacyType();
      };
      for (const script of legacy) {
        script.addEventListener("load", settled, { once: true });
        script.addEventListener("error", settled, { once: true });
      }
      setTimeout(adoptLegacyType, 5000);
    }
  }

  window.customCards = window.customCards || [];
  if (!window.customCards.some((card) => card.type === TAG)) {
    window.customCards.push({
      type: TAG,
      name: "Smarvy Area Card v3",
      description: "Raumkarte im Glas-Look mit Geräte-Buttons, Pop-up und Thermostat.",
      preview: true,
      documentationURL: "https://github.com/AlexWithRelax/smarvy-area-card-v3",
    });
  }
  console.info(
    `%c SMARVY-AREA-CARD %c v${VERSION} `,
    "color:#fff;background:#34c759;font-weight:700;border-radius:4px 0 0 4px;padding:2px 4px",
    "color:#34c759;background:#1c1c1e;border-radius:0 4px 4px 0;padding:2px 4px",
  );
})();
