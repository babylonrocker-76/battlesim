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
Il gioco funziona anche aprendolo da un altro computer della rete: `http://IP-DEL-SERVER:5000`.

Test: `npm test` (regole) e `node test/e2e.mjs http://IP:5000/` (partita completa in 3 browser, richiede Playwright).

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

**Esercito iniziale**: comandante (eroe) + 4 plotoni di fanteria leggera + 2 di arcieri (`DEFAULT_ARMY`).

**Provvisori** (da definire): movimento, gittata degli arcieri (4), comandante
(CA 15, 1d8+1, 12 PV, 5 uomini di scorta, aura +1), quantità dell'esercito iniziale,
effetti dei terreni (`shared/terrain.js`) e delle carte speciali (`shared/specialCards.js`).

## Eroi — capitani di ventura (`shared/heroes.js`)

Ogni giocatore sceglie un eroe nella lobby (due giocatori non possono avere lo stesso):
l'eroe è il comandante dell'esercito. Ha statistiche proprie, un **bonus passivo** e
un'**abilità attiva** utilizzabile una volta per battaglia (pulsante sulla sua carta).
Galleria: `http://localhost:5000/eroi.html`.

| Eroe | Passivo | Abilità (1 volta) |
|---|---|---|
| Giovanni dalle Bande Nere | Cav. leggera +1 mov, +1 attacco | Carica: cavalleria +3 attacco, +2 mov per un turno |
| Bartolomeo Colleoni | Picchieri/spadaccini entro 2 esagoni: +2 CA | Bombarde: 4 tiri d20+3 (1d8) su ogni nemico entro 3 esagoni |
| Giovanni Acuto | Arcieri +1 gittata, +1 attacco | Imboscata: unità nel bosco +3 attacco, +2 CA |
| Francesco Sforza | Aura del comandante +2, raggio 2 | Riserve: riempie gli slot carte, +1 mov a tutti |
| Gattamelata | Bosco, palude, collina, guado: −1 costo movimento | Galeas per montes: chi non ha attaccato rimuove, +2 mov |

Licenza storica: i condottieri sono del XIV–XVI secolo. Lo stemma del Gattamelata è di fantasia.

## Schieramento e tattiche (`shared/deployments.js`, `shared/tactics.js`)

- **Schieramento in linea** (unico per ora): tutte le truppe su una linea, comandante al centro,
  fanteria ai lati, arcieri alle ali; i due eserciti si fronteggiano a 5 esagoni (distanza di scontro).
  Se il terreno lo impedisce (fiume, mura, abitato) la linea arretra fino a trovare spazio.
- **Tattiche di battaglia** (scheda *Tattiche*): **Attacca**, **Muovi**, **Ritirati**, come ordine
  a un plotone selezionato o a tutto l'esercito.
- Per aggiungerne altre basta una nuova voce in `DEPLOYMENTS` / `TACTICS`.

Pedine della mappa: `/pedine.html`. Passando il mouse su una carta in alto se ne vede l'ingrandimento.

## Combattimento (`shared/combat.js`, `shared/battle.js`)

**Attacca** (pulsante dorato in basso a destra, o scheda *Tattiche*): attacca l'esercito nemico con
tutto l'esercito oppure con il gruppo selezionato (un gruppo affronta solo i plotoni nemici che ha di
fronte). Ogni plotone combatte una volta per turno. Per provare da soli: *Gioca contro il computer*.

Comandi mappa: sinistro + trascina = selezione a riquadro, Maiusc + clic = aggiungi/togli dal gruppo,
destro (o spazio) + trascina = sposta la mappa, rotellina = zoom.

Regole della battaglia:
quando i due eserciti schierati in linea si scontrano,

1. **Iniziativa**: ogni schieramento tira 1d10 + bonus (provvisori: +1 comandante in campo,
   +1 Giovanni dalle Bande Nere); chi vince ha +1 al colpire nel primo scontro.
2. **Tre scontri simultanei**. In ogni scontro ogni soldato vivo di entrambi gli schieramenti sceglie
   un bersaglio: un soldato di una truppa contro cui ha bonus, altrimenti un nemico a caso. Tira 1d20 +
   modificatori contro la CA; se colpisce tira il danno della sua truppa. I danni si applicano tutti
   insieme a fine scontro, sui PV dei singoli soldati.
3. A fine scontro si contano **morti e feriti**; il **rapporto di battaglia** mostra iniziativa,
   i tre scontri, le perdite per esercito e per plotone e ogni singolo tiro.
4. **Comandante in seconda linea**: il comandante e la scorta si possono colpire solo quando è caduta
   almeno metà dei plotoni del loro schieramento.
5. **Cavalleria e arcieri** (bonus e malus reciproci): gli arcieri usano il bonus a distanza (1° scontro
   o tiro da lontano) e il malus in mischia; la cavalleria subisce il malus a distanza e usa il bonus in
   mischia (scontri 2 e 3).

Simulazioni: `node tools/simulate.mjs 2000` (duelli tra truppe, partite complete, eroi).

Bonus/malus (valori provvisori in `COMBAT_CONFIG`): *bonus vs X* = +2 al colpire e +1 al danno
contro X; *malus vs X* = −2 e −1 contro X. Un colpo fa almeno 1 danno; 20 colpisce sempre,
1 manca sempre. Altri modificatori: aura del comandante, collina, eroi, carte.
L'attacco del singolo plotone (clic sulla mappa, tattica *Attacca*) usa le stesse regole.

## Struttura

```
server/index.js   server HTTP + Socket.IO, lobby e stanze
server/game.js    stato autoritativo della partita
shared/           regole condivise tra server e browser (hex, truppe, terreni, scenari, combattimento)
public/           client: index.html, eroi.html, css, js (mappa canvas, carte, carte eroe SVG, pannelli)
test/             test (npm test)
```
