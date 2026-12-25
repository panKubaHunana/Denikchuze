# Deník chůze

PWA aplikace pro denní zápis kroků, kilometrů pěšky a na kole. Zobrazuje kroužky, denní, týdenní, měsíční a roční přehled a statistiky po letech.

- **Data** zůstávají jen v telefonu (localStorage). Do repozitáře žádná osobní data nepatří.
- **Přepočet:** z kroků na km a obráceně podle délky kroku v nastavení. Zapsaná hodnota má vždy přednost před přepočtenou.
- **Načtení dat:** Apple Zdraví (`export.zip`), Google Mapy (Timeline JSON), CSV (`datum;kroky;km pěšky;km kolo`).
- **Při každé změně** zvyš `CACHE` v `sw.js` a `VERSION` v `app.js`.
