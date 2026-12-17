# Smarvy Area Card v3 für Home Assistant

![Version](https://img.shields.io/badge/version-3.4.0-blue.svg)
![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)
![Made with Love](https://img.shields.io/badge/Made_with-❤️_by_Smarvy-green.svg)

Willkommen zur **Smarvy Area Card v3** – der Raumkarte im Glas-Look für dein Home Assistant Dashboard, jetzt mit einem komplett neuen visuellen Editor.

Gleiches Premium-Design (Glassmorphism) und native Pop-ups wie bisher, **ganz ohne externe Abhängigkeiten wie `browser_mod`** – und alles lässt sich bequem in der Home-Assistant-Oberfläche einstellen.

---

## ✨ Highlights & Features

*  **Premium Glassmorphism Design:** Moderne Blur-Effekte und dynamische "Shimmer"-Verläufe. Im hellen Modus von Home Assistant wird die Karte automatisch hell – mit **„Immer hell“** bleibt sie auch im dunklen Modus hell (ideal für helle Hintergrundbilder), mit **„Immer dunkel“** auch im hellen Modus dunkel.
*  **NEU – Visueller Editor:** Übersichtlich in vier Bereiche aufgeteilt: Raum, Geräte, Sensoren & Klima, Design.
   * Geräte per **Ziehen sortieren** (oder mit den Pfeiltasten) – mit Live-Zustand und einer Linie, ab der Geräte nur noch im ⋯-Pop-up erscheinen.
   * Antippen öffnet ein Gerät: Entität, Name, Icon, Aktion beim Tippen und beim Halten. Löschen mit **Rückgängig**.
   * Farben aus der Theme-Palette oder frei gewählt – für das dunkle und das helle Design.
   * Die Eingabefelder sind die von Home Assistant selbst. Dadurch sieht der Editor immer aus wie HA und bleibt auch nach HA-Updates intakt.
   * Sauberes YAML: keine leeren Felder, keine Standardwerte.
*  **NEU – Bereichs-Automatik:** `area: wohnzimmer` reicht. Name, Icon, Raumseite, Temperatur, Luftfeuchtigkeit, Fenster, Thermostat und Geräte kommen automatisch aus dem Bereich – alles lässt sich einzeln überschreiben oder ausblenden.
*  **NEU – Home-Assistant-Aktionen:** Jeder Button kann eine eigene Aktion beim Tippen und Halten bekommen (Navigieren, Aktion ausführen, Link, …). Szenen, Skripte und Buttons werden direkt ausgeführt.
*  **Touch-Optimiert & Gestensteuerung:**
   * **Long-Press:** Haptisches Feedback und visuelle "Veil"-Ladebalken beim gedrückt Halten.
   * **Swipe-to-Close:** Schließe das integrierte Pop-up elegant mit einer Wischgeste nach unten.
*  **Zero Dependencies (Kein browser_mod!):** Das Pop-up-System ist zu 100 % in der Karte integriert. Ein Skript, alles funktioniert.
*  **Smarte Klima- & Sensor-Integration:**
   * Platzsparende "Badges" für Temperatur, Luftfeuchtigkeit und offene/geschlossene Fenster direkt auf der Hauptkarte.
   * Klima-Pop-up mit **+ / −** und Modus-Buttons (z. B. Heizen, Aus).
*  **Intelligenter "Master Off":** Halte das Raum-Icon gedrückt, um sofort alle aktiven Lichter, Schalter oder Ventilatoren in diesem Raum auszuschalten.
*  **Passt sich der Kartenbreite an** – vom breiten Tablet bis zum schmalen Handy.
*  **Kompatibel & parallel testbar:** Bestehende Konfigurationen der Smarvy Area Card funktionieren unverändert weiter – und v3 läuft auf Wunsch neben der bisherigen Version, damit du in Ruhe vergleichen kannst.

---

## 🚀 Installation

> **Voraussetzung:** Home Assistant 2024.8 oder neuer.

### HACS (bis Home Assistant 2026.10)
1. Gehe auf HACS in deinem Home Assistant
2. Klicke oben rechts auf die 3 Punkte -> **Benutzerdefinierte Repositories**
3. In der Zeile "Repository" den Link `https://github.com/AlexWithRelax/smarvy-area-card-v3` einfügen, "Typ" auf **Dashboard** stellen und **Hinzufügen**
4. Oben in der Suchleiste "Smarvy Area Card v3" eingeben -> Auswählen und **Herunterladen**
5. Browser neu laden

### Marketplace (ab Home Assistant 2026.11)
Seit Home Assistant 2026.11 ist HACS als **Marketplace** eingebaut. Was du bereits über HACS installiert hast, wird automatisch übernommen.
1. **Einstellungen** -> **Marketplace**
2. Oben rechts den Button zum Hinzufügen per Link wählen (englisch *Add from link*)
3. Den Link `https://github.com/AlexWithRelax/smarvy-area-card-v3` einfügen und hinzufügen – falls nach dem Typ gefragt wird: **Dashboard**
4. Die Karte herunterladen und den Browser neu laden

### Neben der bisherigen Smarvy Area Card testen & umsteigen
v3 hat einen eigenen Kartentyp: `custom:smarvy-area-card-v3`. Du kannst sie deshalb **zusätzlich** zur bisherigen Smarvy Area Card installieren – die alte bleibt installiert, und deine Kacheln bleiben, wie sie sind.

1. **Testen:** Lege eine zweite Kachel an – über *Karte hinzufügen* → **Smarvy Area Card v3**, oder kopiere die YAML einer bestehenden Kachel und ändere nur die erste Zeile in `type: custom:smarvy-area-card-v3`. So siehst du alt und neu nebeneinander.
2. **Umsteigen:** Gefällt dir v3, entferne die alte Smarvy Area Card in HACS bzw. im Marketplace und lade den Browser neu. v3 übernimmt dann automatisch auch den alten Typ `custom:smarvy-area-card` – alle bestehenden Kacheln laufen ohne Änderung mit v3 weiter.
3. **Zurück:** Installierst du die alte Karte wieder, zeigen die Kacheln mit `custom:smarvy-area-card` wieder die alte Version.

Testkacheln mit `custom:smarvy-area-card-v3` kannst du nach dem Umstieg behalten oder löschen.

### Manuelle Installation

1. Lade die Datei `smarvy-area-card-v3.js` herunter.
2. Lege die Datei in deinem Home Assistant Verzeichnis unter `/config/www/` ab (erstelle den Ordner `www`, falls er noch nicht existiert).
3. Gehe in Home Assistant zu **Einstellungen** > **Dashboards** > Oben rechts auf die drei Punkte > **Ressourcen**.
4. Klicke auf **Ressource hinzufügen**:
   * **URL:** `/local/smarvy-area-card-v3.js?v=3.4.0`
   * **Ressourcentyp:** `JavaScript-Modul`
5. Lade dein Browser-Fenster neu (Strg+F5). In der Browser-Konsole erscheint dann `SMARVY-AREA-CARD v3.4.0`.
6. Gehe in dein Dashboard, klicke auf "Karte hinzufügen" und suche nach **Smarvy Area Card v3**.

Erhöhe bei einem manuellen Update die Zahl hinter `?v=`, damit der Browser die neue Datei lädt.

---

<details>
<summary> <b>Konfiguration (Hier klicken)</b></summary>

Am einfachsten richtest du alles über den visuellen Editor ein. Für Nutzer, die lieber YAML schreiben:

**Minimal – alles kommt aus dem Bereich:**

```yaml
type: custom:smarvy-area-card-v3
area: wohnzimmer
```

**Ausführlich:**

```yaml
type: custom:smarvy-area-card-v3
name: Essbereich
icon: mdi:table-chair
nav_path: /home/areas-essbereich
temp_entity: sensor.temperatur_essbereich
window_entity:
  - binary_sensor.fenster_essbereich
  - binary_sensor.terrassentuer_essbereich
climate_entity: climate.essbereich
cover_invert: true
max_buttons: 3
buttons:
  - entity: light.essbereich_spots_1
    icon: mdi:lightbulb
  - entity: cover.rolladen_essbereich
    icon: mdi:window-shutter
  - entity: light.licht_esstisch
    name: Esstisch
    icon: mdi:wall-sconce-round
  - entity: scene.abendessen
  - name: Wohnzimmer
    icon: mdi:sofa
    tap_action:
      action: navigate
      navigation_path: /home/areas-wohnzimmer
```

Bestehende Kacheln mit `type: custom:smarvy-area-card` funktionieren genauso – solange die bisherige Smarvy Area Card nicht mehr installiert ist (siehe *Neben der bisherigen Smarvy Area Card testen & umsteigen*).

### Optionen

| Option | Bedeutung | Standard |
|---|---|---|
| `area` | Bereich (ID). Füllt alle leeren Felder automatisch aus dem Bereich. | – |
| `name` | Raumname | Name des Bereichs |
| `icon` | Raum-Icon | Icon des Bereichs, sonst `mdi:home` |
| `nav_path` | Ziel beim Tippen auf Raum-Icon oder Namen | mit `area`: `/home/areas-<bereich>` |
| `temp_entity` | Temperatursensor | Temperatursensor des Bereichs |
| `humidity_entity` | Luftfeuchtigkeitssensor | Luftfeuchtigkeitssensor des Bereichs |
| `window_entity` | Fenster-/Türkontakt, auch als Liste | Fenster und Türen des Bereichs |
| `climate_entity` | Thermostat für das Klima-Pop-up | Thermostat des Bereichs |
| `show_door_closed` | „Zu“ auch bei geschlossenen Fenstern anzeigen | `false` |
| `max_buttons` | Buttons in der Zeile (1–4), der Rest landet im ⋯-Pop-up | `4` |
| `buttons` | Geräte-Buttons (siehe unten) | Lichter, Ventilatoren, Schalter und Rollläden des Bereichs |
| `exclude_entities` | Geräte, die die Bereichs-Automatik auslassen soll | – |
| `appearance` | Erscheinungsbild: `auto` (folgt Home Assistant), `light` („Immer hell“) oder `dark` („Immer dunkel“). Das ältere `dark_text: true` gilt weiter als `light`. | `auto` |
| `cover_invert` | Rollladen-Prozent umkehren (0 % = offen) | `false` |
| `blur` | Glas-Unschärfe in px (0–40, 0 = aus) | `16` |
| `color_on` / `color_on_dark` | Farbe „Gerät an“ – dunkles / helles Design | Gelb (Theme-Farbe) |
| `color_cover` / `color_cover_dark` | Farbe „Rollladen fährt“ | Grün |
| `color_door_open` / `color_door_open_dark` | Farbe „Fenster offen“ | Rot |
| `color_door_closed` / `color_door_closed_dark` | Farbe „Fenster zu“ | Grün |

### Buttons

Jeder Eintrag in `buttons` ist entweder nur die Entität (`- light.flur`) oder ein Objekt mit `entity`, `name`, `icon`, `tap_action` und `hold_action` – mit den üblichen Home-Assistant-Aktionen wie `toggle`, `more-info`, `navigate`, `perform-action`, `url` oder `none`.

Ohne eigene Aktion gilt: **Tippen** schaltet Lichter, Schalter, Ventilatoren, Rollläden usw. um (fährt ein Rollladen gerade, stoppt er), führt Szenen, Skripte und Buttons aus und öffnet sonst die Details. **Halten** öffnet die Details.

Ältere Buttons mit `type: navigate`, `type: more-info` oder `type: service` funktionieren weiter. Bearbeitest du sie im Editor, werden sie automatisch ins neue Format übernommen.
</details>

---

<details>
<summary> <b>Design & Farben anpassen (Hier klicken)</b></summary>

Unter **Design → Erscheinungsbild** wählst du:

* **Automatisch** (Standard): im dunklen Modus von Home Assistant dunkles Glas, im hellen Modus automatisch helles Glas.
* **Immer hell** (`appearance: light`): helles Design auch im dunklen Modus – perfekt für helle Hintergrundbilder.
* **Immer dunkel** (`appearance: dark`): dunkles Design auch im hellen Modus. Das Glas ist dann kräftiger getönt, damit die Karte auch auf hellem Hintergrund gut lesbar bleibt.

Die Farben für aktive Geräte, Rollläden und Fensterzustände (offen/geschlossen) stellst du im Editor unter **Design → Farben** ein – bei „Automatisch“ getrennt für das dunkle und das helle Design. „Immer dunkel“ nutzt die Farben des dunklen, „Immer hell“ die des hellen Designs. Erlaubt sind Theme-Farben (z. B. `orange`, `blue`, `primary`) oder Hex-Codes (z. B. `#ff9800`).

Im YAML heißen die Farben des hellen Designs `…_dark` (z. B. `color_on_dark`). Ist dort nichts eingetragen, übernimmt das automatisch helle Design für „Gerät an“ und „Rollladen“ die normale Farbe.

Die Glas-Unschärfe (`blur`) kannst du verringern oder abschalten – das entlastet schwache Wandtablets.
</details>

---

<details>
<summary> <b>Bedienung & Gesten (Hier klicken)</b></summary>

Die **Smarvy Area Card** wurde für ein haptisches und visuelles Premium-Erlebnis entwickelt. Sie kombiniert intuitive Gesten mit direktem Feedback, wie man es von modernen High-End-Interfaces kennt.

###  Visuelles & Haptisches Feedback (Premium Feel)
Um Fehlbedienungen zu vermeiden und eine wertige Haptik zu garantieren, nutzt die Karte zwei besondere Mechanismen:

* **Der "Schleier-Effekt" (Visual Shroud):** Bei jedem Halten (**Long Press**) breitet sich ein sanfter Schleier über das gedrückte Element aus. Die Aktion (z. B. der Master Off) wird erst ausgelöst, wenn der Schleier es vollständig "eingehüllt" hat. Dies signalisiert dir visuell den Fortschritt der Aktivierung.
* **Haptisches Feedback:** Auf touchfähigen Geräten mit Vibrationsmotor (Smartphones & Tablets) erhältst du eine kurze, präzise Vibration, sobald der Long-Press-Befehl erfolgreich registriert wurde.

###  Hauptbereich (Links & Mitte)
* **Tippen auf das Raum-Icon oder den Raumnamen:** Öffnet die hinterlegte Raumseite (`nav_path`).
* **Halten auf das Raum-Icon (Long Press):** **Master Off** – Schaltet sofort alle aktiven Lichter, Schalter und Ventilatoren im Raum aus.
* **Halten auf den Raumnamen/Sensoren:** Öffnet direkt das **Klima-Pop-up**, falls ein Thermostat konfiguriert ist.

###  Geräte-Buttons (Rechts)
* **Einfaches Tippen:** Schaltet das Gerät um (z. B. Licht, Ventilator, Schalter, Rollladen) oder führt die eingestellte Aktion aus.
* **Halten (Long Press):** Öffnet den Standard-Home-Assistant-Dialog für detaillierte Einstellungen (z. B. Farbe des Lichts) – oder die eingestellte Halte-Aktion.
* **Drei Punkte (⋯) - Tippen:** Öffnet das **Steuerungs-Pop-up** mit allen Geräten des Raums.
* **Drei Punkte (⋯) - Halten:** **Quick Off** – Schaltet nur die im Pop-up versteckten Geräte aus.

### Pop-up & Klima-Steuerung
* **Temperatur anpassen:** Nutze die **+** und **−** Tasten im Klima-Pop-up.
* **Modus wechseln:** Über die Modus-Buttons (z. B. Heizen, Aus), wenn dein Thermostat mehrere Modi hat.
* **Tippen oder Halten auf die Temperatur:** Öffnet den Standard-Home-Assistant-Dialog des Thermostats.
* **Ist-Temperatur:** Die Karte zeigt dir im Badge und im Pop-up immer die aktuelle Ist-Temperatur sowie die Luftfeuchtigkeit an.
* **Schließen:** Wischgeste nach unten (Swipe down), daneben auf den Bildschirm tippen, auf das "X" tippen oder Esc drücken.

### Tastatur
Alle Buttons sind mit der Tab-Taste erreichbar: Enter tippt, Umschalt+Enter hält.
</details>

---

<details>
<summary> <b>Bekannte Einschränkungen & Roadmap (Hier klicken)</b></summary>

* Benötigt Home Assistant 2024.8 oder neuer.
* Der Glas-Effekt braucht etwas Rechenleistung. Auf sehr schwachen Geräten kannst du ihn mit `blur: 0` abschalten.

### Geplante Features
* [ ] Media-Integration
* [ ] Klima-Funktion erweitern
</details>

---

<details>
<summary> <b>Über den Entwickler (Hier klicken)</b></summary>

Dieses Projekt wird entwickelt und gepflegt von **[Smarvy](https://smarvy.de)**. 

Planung, Einrichtung und Optimierung von Smart-Home-Systemen, auf Basis von Home Assistant. Integration von Shelly, KNX, HomematicIP, Zigbee usw. in Home Assistant.
Wenn du dein Smart Home auf das nächste Level heben möchtest oder Unterstützung bei einem komplexen Projekt brauchst, schau auf meiner Website vorbei!

> **Dir gefällt diese Karte?**
> Empfiehl uns weiter oder lass mich wissen, wie du sie in deinem Dashboard einsetzt!
</details>

---

### ❤️ Unterstütze das Projekt

Dir gefällt die **Smarvy Area Card**? Die Entwicklung und Wartung solcher Karten steckt voller Herzblut und Zeit. Wenn du meine Arbeit unterstützen möchtest, freue ich mich riesig über einen virtuellen Kaffee oder eine kleine Spende!

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/alexwithrelax)
[![PayPal](https://img.shields.io/badge/PayPal-00457C?style=for-the-badge&logo=paypal&logoColor=white)](https://www.paypal.me/alexbensel)

Vielen Dank für deinen Support! 🙏

---

### 📸 Screenshots
*Aufnahmen der bisherigen Version – das Design ist in v3 gleich geblieben.*

![Karten im dunklen Design](./images/1.jpg)
![Karten mit Fenster- und Temperatur-Badges](./images/5.jpg)
![Karten im hellen Design](./images/3.jpg)
![Geräte-Pop-up im dunklen Design](./images/2.jpg)
![Geräte-Pop-up im hellen Design](./images/4.jpg)

---

*Lizenz: Nutzung für private Home Assistant Dashboards freigegeben.*
