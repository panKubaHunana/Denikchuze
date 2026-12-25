# Šlapeto

PWA aplikace pro denní zápis kroků, kilometrů pěšky a na kole. Zobrazuje kroužky, denní, týdenní, měsíční a roční přehled a statistiky po letech.

- **Data** zůstávají jen v telefonu (localStorage). Do repozitáře žádná osobní data nepatří.
- **Přepočet:** z kroků na km a obráceně podle délky kroku v nastavení. Zapsaná hodnota má vždy přednost před přepočtenou.
- **Načtení dat:** Apple Zdraví (`export.zip`), Google Mapy (Timeline JSON), CSV (`datum;kroky;km pěšky;km kolo`).
- **Soubory:** `app.js` hlavní aplikace, `cesta.js` cesta kolem světa a odznaky, `trasa.js` místa a délky dvou pěších tras (z OpenStreetMap, ODbL), `zeme.js` obrysy pevnin (Natural Earth, volné dílo).
- **Zkratka v iPhonu:** kopíruje do schránky řádky `kroky;2027-01-03;8543`, `pesky;2027-01-03;6.21`, `kolo;2027-01-03;12.4`. Tlačítko *Vložit ze Zdraví* je načte. Ručně zapsané hodnoty nepřepíše.
- **Při každé změně** zvyš `CACHE` v `sw.js` a `VERSION` v `app.js`.
