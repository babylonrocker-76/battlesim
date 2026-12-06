# BattleSim — Battaglie campali del XII secolo

Simulatore multiplayer di battaglie tra eserciti medievali, giocabile dal browser
(ogni giocatore sul proprio browser), servito da un container Docker.

## Avvio rapido (Docker)

```bash
docker compose up -d --build
# poi apri http://localhost:5000
```

Porta diversa: `BATTLESIM_PORT=8080 docker compose up -d --build`.

Senza Docker (Node 20+): `npm install && npm start`.

## Come si gioca (scheletro attuale)

1. Il primo giocatore inserisce il nome, sceglie uno scenario e clicca **Crea partita**.
2. Condivide il **codice partita** (o il link `?partita=CODICE`) con l'avversario,
   che lo inserisce in **Unisciti**. Chi arriva dopo entra come spettatore.
3. A turno: seleziona un plotone (dalla mappa o dalla sua carta), clicca un esagono
   evidenziato per muovere, un nemico cerchiato per attaccare
   (rosso = mischia, arancio tratteggiato = tiro). Poi **Fine turno**.
4. Le carte speciali (5 slot) si giocano selezionando carta + plotone.
5. Vince chi uccide il comandante avversario o ne distrugge tutti i plotoni.

Ricaricando la pagina si rientra nella stessa partita (token nel browser).

## Interfaccia

- **Alto**: comandante (a sinistra), carte truppa (una per plotone), 5 slot carte speciali.
- **Centro**: mappa esagonale dettagliata, griglia appena visibile.
- **Destra**: partita/turno, unità selezionata, terreno, eserciti, ultimo scontro (tutti i tiri), cronaca.

## Scenari

Città murata · Castello · Radura · Foresta · Fiume (due guadi) · Guado · Ponte.
Le mappe sono generate in modo deterministico da un seed (`shared/scenarios.js`).

## Truppe (`shared/troops.js`)

Un **plotone** = una carta = un segnalino: **10 uomini** (fanteria) o **5** (cavalleria).
I PV sono per singolo uomo.

| Truppa | CA | Danno | PV | Bonus contro | Malus contro |
|---|---|---|---|---|---|
| Milizia | 8 | 1d6 | 6 | — | arcieri, cav. leggera, cav. pesante |
| Fanteria leggera | 10 | 1d8 | 8 | — | arcieri, cav. leggera, cav. pesante |
| Picchieri | 12 | 1d10 | 8 | cav. leggera, cav. pesante, arcieri a cavallo | — |
| Spadaccini | 14 | 1d8 | 10 | arcieri | — |
| Arcieri | 10 | 1d6 | 8 | milizia, fant. leggera, cav. leggera, cav. pesante | cav. leggera, cav. pesante |
| Cavalleria leggera | 12 | 1d8 | 8 | milizia, arcieri | arcieri, picchieri |
| Cavalleria pesante | 14 | 1d8+2 | 10 | milizia, fant. leggera, arcieri | arcieri, picchieri |

**Provvisori** (da definire): movimento, gittata degli arcieri (4), comandante
(CA 15, 1d8+1, 12 PV, 5 uomini di scorta, aura +1), composizione dell'esercito,
effetti dei terreni (`shared/terrain.js`) e delle carte speciali (`shared/specialCards.js`).

## Combattimento — SEGNAPOSTO (`shared/combat.js`)

Regola provvisoria, isolata in un solo file e sostituibile con `setCombatResolver()`:
ogni uomo vivo tira 1d20 + modificatori contro la CA (+ terreno) del bersaglio;
ogni colpo infligge il dado di danno al primo uomo vivo. Modificatori: +2 se il
bersaglio è nei "bonus" dell'attaccante, +2 se l'attaccante è nei "malus contro"
del bersaglio, +1 aura del comandante, +1 collina, carte. In mischia il difensore risponde.

## Struttura

```
server/index.js   server HTTP + Socket.IO, lobby e stanze
server/game.js    stato autoritativo della partita
shared/           regole condivise tra server e browser (hex, truppe, terreni, scenari, combattimento)
public/           client: index.html, css, js (mappa canvas, carte, pannelli)
test/             test (npm test)
```
