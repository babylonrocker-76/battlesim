# BattleSim — Battaglie campali del XII secolo

Simulatore multiplayer di battaglie tra eserciti medievali, giocabile dal browser
(ogni giocatore sul proprio browser), servito da un container Docker.

## Avvio rapido (Docker)

```bash
docker compose up -d --build
# poi apri http://localhost:5000
```

Porta diversa: `BATTLESIM_PORT=8080 docker compose up -d --build`.

Campagne e partite in corso si salvano su disco (volume Docker `battlesim-data`, file `stato.json`):
un riavvio o un aggiornamento del server non le cancella. Per ricominciare da zero: `docker compose down -v`.

Senza Docker (Node 20+): `npm install && npm start`.

## Come si gioca (scheletro attuale)

1. Il primo giocatore inserisce il nome, sceglie uno scenario e clicca **Crea partita**.
2. Condivide il **codice partita** (o il link `?partita=CODICE`) con l'avversario,
   che lo inserisce in **Unisciti**. Chi arriva dopo entra come spettatore.
3. La battaglia si svolge in **5 fasi**:
   1. **Gli eserciti si fronteggiano.** Chi è di turno può manovrare: selezionare un plotone, cliccare un esagono illuminato per muoverlo, usare Avanza, Ritirati o Schiera su un gruppo. Può anche passare con **Fine turno**.
   2. **Dai battaglia.** Chi è di turno preme il pulsante dorato e sfida l'esercito nemico.
   3. **Schieramento.** Ciascuno sceglie lo schieramento di tutto l'esercito, oppure *Resta come sei*. Le scelte sono segrete e si rivelano insieme: le truppe si dispongono sul campo.
   4. **Potere o carta.** Ciascuno può usare *una* sola cosa: il potere del suo eroe (una volta per partita) oppure una carta bonus della mano (alcune vanno giocate su un plotone). Anche questa scelta è segreta.
   5. **Scontro.** È la battaglia campale con tutti i plotoni (iniziativa e 3 scontri simultanei). Il rapporto mostra schieramenti, poteri e carte di entrambi, e poi il turno passa all'altro.

   Contro il computer, il computer sceglie subito e attende la tua scelta.
4. Vince chi uccide il comandante avversario o ne distrugge tutti i plotoni.

**Tutorial** (`public/js/tour.js`, `battleTour.js`, `campaignTour.js`): dalla pagina iniziale *Impara a giocare* apre una
battaglia facile con un suggerimento a ogni passo. Chi non l'ha fatto lo vede partire da solo alla prima battaglia; sulla mappa
della campagna una guida simile parte il primo giorno. Il pulsante **?** apre *Come si gioca* (`help.js`) e permette di rifarlo.

Ricaricando la pagina si rientra nella stessa partita (token nel browser).
Il gioco funziona anche aprendolo da un altro computer della rete: `http://IP-DEL-SERVER:5000`.

Test: `npm test` (regole) e `node test/e2e.mjs http://IP:5000/` (partita completa in 3 browser, richiede Playwright).

## Allenamento (`shared/training.js`)

Dalla pagina iniziale, **Prepara l'allenamento** apre una battaglia di prova contro il computer:

- **Il tuo esercito**: l'eroe scelto nella pagina iniziale più fino a 12 plotoni (al massimo 8 per tipo), scelti tra tutte le truppe. Ci sono le scorciatoie *Esercito base*, *Casuale* e *Svuota*.
- **L'avversario**: un eroe a scelta o tirato a sorte, le sue truppe (anche *Come il mio*) e la difficoltà.
- **Il campo**: uno degli scenari.

Le scelte restano salvate nel browser. Finita la battaglia, *Rivincita* riparte con gli stessi eserciti e *Cambia eserciti* riapre il pannello. Le partite di allenamento non compaiono tra le partite aperte.

| Difficoltà | Effetto sul computer | Il giocatore vince* |
|---|---|---|
| 🌱 Recluta | −1 al colpire, attacca con metà esercito per volta | ~80% |
| ⚔ Soldato | nessuno | ~50% |
| 🛡 Veterano | +1 al colpire | ~24% |
| 👑 Condottiero | +1 al colpire, +1 CA, +1 iniziativa | ~5% |

\* Il dato viene da 600 battaglie simulate a eserciti base uguali, con il giocatore che attacca sempre con tutto l'esercito.

## Campagna d'Italia — la mappa principale (`/campagna.html`)

Dalla lobby: **Nuova campagna** (o *Entra* con il codice di un amico, *Riprendi la campagna*).

- **Mappa realistica dell'Italia del 1176, dalle Alpi alla Sicilia**, generata dalla geografia reale
  (`shared/campaignMap.js`): Alpi innevate, Appennino fino all'Aspromonte, Pianura Padana, laghi (prealpini, Trasimeno,
  Bolsena, Bracciano), Po, Tevere, Volturno, Ofanto e altri fiumi, Paludi Pontine, Vesuvio ed Etna, Adriatico, Tirreno,
  Ionio, Sicilia (lo stretto di Messina si traghetta come una laguna), Sardegna, Corsica e la sponda dalmata.
  97 luoghi: città, castelli e fortezze dell'epoca (Roma, Napoli, Bari, Palermo, Siracusa, Ancona, Perugia, Montecassino,
  Castrogiovanni...), strade sulle vie romane, campi, selve, paludi e villaggi. Esagoni 147 × 211: il Nord ha gli stessi
  esagoni della prima mappa (72 × 62), così le partite salvate restano valide; al caricamento ricevono città, regni e
  condottieri nuovi. L'immagine della mappa si disegna al 62% della scala (`MAP_PX`) e si conserva nella cache del browser.
- **Zoom e trascinamento**: rotellina o pizzico per lo zoom, trascina per spostare, ⚑ centra sul tuo esercito, ▣ mappa intera.
- **Eserciti dei condottieri**: ogni eroe parte dalla sua città (Sforza a Milano, Colleoni a Bergamo, Gattamelata a Padova,
  Bande Nere a Firenze, Acuto a Pisa, Braccio da Montone a Perugia, Alberico da Barbiano a Napoli, Federico da Montefeltro
  ad Ancona, Niccolò Piccinino a Siena). Ogni giorno un esercito ha 6 punti marcia (Bande Nere 7). Costi: pianura/campi 1,
  selva/colline 2, montagna/palude/laguna 3, vette, mari e laghi invalicabili; strada 0,5; guadare un fiume +1.
  Gattamelata paga −1 sui terreni difficili. Entrare in una città la conquista.
- **Contatto = battaglia**: clic su un esercito nemico cerchiato di rosso → *Attacca*. Si passa alla mappa tattica con gli
  eserciti già schierati; lo scenario dipende dal luogo (città → Città murata, castello o colline → Castello, fiume → Fiume/Guado/Ponte,
  selva → Foresta, pianura → Radura). Alla fine si torna alla campagna: il vincitore resta sul campo (e prende la città),
  lo sconfitto ripiega e si riordina per 2 giorni.
- **Giorni**: *Fine giornata*; quando tutti i giocatori hanno finito, muovono i condottieri del computer (difendono la loro
  terra, attaccano chi si avvicina a 5 esagoni dalla loro città, occupano città libere vicine) e inizia un nuovo giorno.
- **Oro (fiorini) — risorsa principale** (`shared/economy.js`, valori provvisori): si parte con 150 fiorini.
  Ogni giorno le città **tue** rendono 20/12/6 fiorini (grande/media/piccola), le fortezze 6, i castelli 4, e +1 gloria
  ciascuna; quelle prese al servizio di un potere vanno al signore e a te non rendono nulla al giorno.
  **Giorno di paga una volta al mese (ogni 30 giorni)**: i soldati pretendono il soldo (per uomo: fanteria, arcieri e milizia 1, spadaccini 2,
  cavalleria leggera 3, pesante 4; la scorta dell'eroe non si paga). Il pannello mostra il conto alla rovescia e avvisa se
  l'oro non basterà; chi resta senza paga se ne va. Conquistare una città dà un bottino una tantum (90/60/35, fortezza 80, castello 45: vedi *Premio di conquista*);
  chi vince una battaglia cattura 1/4 dell'oro dello sconfitto.
- **Perdite e feriti**: l'esercito della campagna è quello che va in battaglia e torna con morti e feriti. I morti
  restano morti; i feriti recuperano 1/3 dei PV al giorno (guariti in 3 giorni, in 2 se fermi in una propria città).
  Se cade il comandante, l'eroe si salva con 1 PV (la scorta va ricostituita).
- **Reintegro a pagamento** (solo dentro una propria città o castello): si riportano i plotoni a pieno organico o se ne
  assoldano di nuovi (max 10). Costo per uomo: milizia 2, fanteria leggera 3, arcieri e picchieri 4, spadaccini 5,
  cavalleria leggera 8, pesante 12, scorta del comandante 10; un plotone nuovo costa 10 in più. Il computer fa lo stesso.
- Più giocatori: ognuno entra con il codice della campagna e guida un condottiero diverso; gli altri li guida il computer.
- **Caricamento veloce**: il rilievo si calcola in parallelo in più worker (`public/js/reliefWorker.js`) e la mappa
  disegnata si salva nel browser (IndexedDB, `public/js/mapCache.js`): dalla seconda apertura si carica in meno di un secondo.
  Se si cambia la geografia o il disegno, aumentare `MAP_VERSION` in `public/js/campaignRenderer.js`.
### Regni, condotte, guarnigioni ed eventi (1176)
- **Regni documentati** (`shared/realms.js`): Sacro Romano Impero (Barbarossa), Lega Lombarda, Venezia, Stato della Chiesa,
  Monferrato, Savoia, Genova, Pisa, Firenze, Lucca. Ogni città, castello e fortezza parte da un potere; i confini sono
  disegnati sulla mappa (tinta e linea del colore del potere, pulsante ⛉ per nasconderli). Guerre e alleanze iniziali:
  Impero contro Lega, Venezia, Chiesa e Savoia; Pisa contro Genova e Lucca; Lucca contro Firenze...
  Nel Centro-Sud: il **Regno di Sicilia** di Guglielmo II (da Palermo all'Abruzzo, in guerra con l'Impero, alleato di papa,
  Lega e Venezia; esercito di Tancredi di Lecce), il **Comune di Roma** del Senato (in guerra col papa, che siede ad Anagni;
  milizie di Giordano Pierleoni), il Patrimonio di San Pietro e Benevento col papa, Siena e il ducato di Spoleto con
  l'imperatore, e comuni liberi (Ancona, Perugia, Arezzo, Fermo, Ascoli, Grosseto, Sovana).
- **Condotte** (`shared/campaignRules.js`, `SERVICE`): il giocatore parte come *cavaliere di ventura libero*. Può firmare
  una condotta con un potere in guerra: fiorini ogni giorno (8 + 0,15 per uomo, secondo la ricchezza del potere),
  caparra di 3 giorni, +1 gloria al giorno, +15 a fine condotta (14 giorni), premi per ogni nemico battuto (+40 fiorini,
  +20 gloria) e per ogni città presa per il signore (+60, +30). Al servizio si entra e si arruola nelle città del signore e
  dei suoi alleati; non si possono attaccare i poteri in pace col signore. Rompere la condotta costa 30 di gloria e un mese
  senza offerte da quel potere. Da liberi si può assaltare chiunque: la città presa diventa una *signoria* del condottiero.
- **Guarnigioni**: ogni luogo ha una guarnigione (capitano + plotoni secondo città, castello o fortezza; il castello ha
  picchieri, fanteria leggera e due plotoni di arcieri) che si rinforza ogni giorno. Assaltare una città nemica apre una
  battaglia tattica contro la guarnigione. I condottieri del computer assaltano solo guarnigioni con meno della metà dei loro uomini.
- **Gloria e titoli**: Venturiero, Capo di compagnia (40), Capitano di ventura (120), Condottiero (250), Gran condottiero (450),
  Signore della guerra (700).
- **Eventi del XII secolo** (`server/events.js`): storici a data fissa (rinforzi tedeschi, **Legnano 29 maggio 1176**,
  il Barbarossa a Pavia, accordi di Anagni, Pace di Venezia 1177) e casuali (45% al giorno): carestia, pestilenza, piena del
  Po, neve sui passi, predicazione della crociata, fiere, banchieri, briganti, tornei, reliquie, comuni che si ribellano,
  guerre tra i poteri, tregue, matrimoni dinastici, scomunica, eclissi, cavalieri erranti, incendi, raccolti, doni del doge,
  febbri di palude, guide locali, monaci, giuramento della Lega, guerra per la Sardegna.
- **Premio di conquista**: ogni città, castello o fortezza presa dà bottino e onore (`CONQUEST` in `shared/campaignRules.js`:
  città grande 90 fiorini/+30, media 60/+20, piccola 35/+12, castello 45/+15, fortezza 80/+25), più il premio del signore se si serve un potere.
- **Scelte del condottiero** (`CHOICES` in `server/events.js`): dopo ogni conquista *saccheggia o risparmia*; ogni giorno può capitare
  una scelta (ambasceria che offre oro per tradire, il vescovo che chiede un dono, disertori, un mercante da scortare,
  una sfida a duello, vettovaglie da requisire o pagare, una reliquia in vendita, una fiera dei cavalli). Se non si sceglie
  entro fine giornata vale il rifiuto.
- **Conseguenze delle scelte** (`REPUTATION`): i saccheggi fanno ribellare le tue signorie, 28 giorni di fedeltà allo stesso
  potere valgono un feudo (un suo castello diventa tuo), la gloria attira volontari, la pietà porta doni, chi tradisce due
  volte perde soldati e viene pagato meno, chi razzia i contadini subisce imboscate.
- **Difficoltà che cresce coi giorni** (`threatOf` in `server/campaign.js`): la minaccia va da 1 (primo giorno) a 2 (giorno 41)
  e 3 (giorno 81), mostrata sotto la data (⚔ *Prime schermaglie* … *Guerra totale*).
  - **Eserciti dei regni**: ogni potere in guerra mette in campo un esercito guidato dal suo generale (Federico Barbarossa,
    Guido da Landriano per la Lega, Enrico Dandolo, il cardinale Ildebrando, Guglielmo il Vecchio, Umberto III...;
    `GENERALS` in `shared/heroes.js`). Impero e Lega da subito, gli altri dal giorno 6. Ricevono rinforzi gratis ogni giorno
    fino a `(30 + 6 × terre) × minaccia` uomini (Impero ×1,7, max 250); nei primi 7 giorni restano sulla difensiva, poi
    attaccano anche nemici più forti e assaltano città e signorie. Distrutti, si sbandano e tornano dopo 15 giorni.
    Batterli vale bottino (50 × minaccia) e +25 gloria. A Legnano il Barbarossa perde metà dell'esercito.
  - **Guarnigioni**: con la minaccia si aggiungono plotoni (picchieri e arcieri, poi spadaccini e cavalleria, poi cavalleria
    pesante...) e arruolano 2–5 uomini al giorno.
  - **Condottieri del computer**: compagnie fino a `110 + 2 × giorno` uomini, sussidi dal signore che crescono con la minaccia,
    più audaci, e assaltano anche le signorie dei condottieri nemici.
- **Incarichi del signore** (scelta `incarico`): chi serve un potere riceve ordini con scadenza: *prendi una città*,
  *sconfiggi un esercito* (anche un generale), *difendi una città minacciata*. Premio in fiorini, gloria e una carta;
  se fallisci −15/−25 gloria e la paga della condotta cala del 15%. Gli obiettivi sono cerchiati sulla mappa (📜).
- **Nuovi eventi**: *taglia* sulla tua testa (l'esercito di un regno e i suoi condottieri ti danno la caccia, 🎯 sul
  segnalino), *chiamata alle armi* di un regno, *dissenteria* nei grandi accampamenti fuori città, *veterani d'Oltralpe* per un
  condottiero rivale, *sobillatori* nelle signorie poco presidiate. Nuove scelte: un *traditore* che apre le porte, una città
  libera che chiede *protezione*, *prigionieri illustri* da riscattare, arruolare o liberare, una *spia* da interrogare o
  usare per depistare il nemico, l'*ammutinamento* quando la cassa non basta per la paga. Un evento non si ripete per
  15 giorni, una scelta per ~12.
- **Castelli, fortezze e torri**: castelli su poggio con mastio e torri, fortezze stellate (Gavi, Lerici), torri di guardia
  sulle alture e sulle coste.
- **Eserciti e luogotenenti**: niente più limite di plotoni, al massimo **250 uomini per esercito** (`ECONOMY.maxMen`).
  In una città o castello amico si può *formare un secondo esercito*: si spuntano i plotoni da affidare a un luogotenente
  (30 fiorini). Gli eserciti si possono moltiplicare senza limite: il tetto di 250 uomini vale per ciascuno, non per
  il totale, che può crescere quanto la cassa regge la paga. Ogni esercito marcia e combatte da solo (clic sul segnalino o sulle
  linguette nel pannello per comandarlo); due eserciti accanto si possono riunire. Oro, paga di tutte le truppe, premi,
  onore e infamia (saccheggi, conquiste) restano del capitano.
- **Battaglie congiunte**: gli eserciti dello stesso condottiero (e gli alleati del computer) accanto all'attaccante o al
  difensore si uniscono allo scontro; in campo vanno al massimo 28 plotoni per lato (`ECONOMY.battlePlatoons`), gli altri
  restano di riserva. Il comandante è quello dell'esercito che guida.
- **Salvare e riprendere**: 💾 *Salva* nella campagna (o in battaglia) crea un salvataggio con nome: mappa, oro, truppe,
  carte, eventi, condotta e battaglie in corso. Nella lobby, *Partite salvate*: Riprendi (riparte con un nuovo codice),
  scarica come file ⬇, elimina, *Carica da file* (anche su un altro server). File in `data/salvataggi/` (`server/saves.js`).
- Per estendere: città/castelli, strade e fiumi in `shared/campaignMap.js`; regole della campagna in `server/campaign.js`.

## La prima crociata — seconda campagna (`/campagna.html?teatro=crociata`)

Nella pagina iniziale si sceglie prima **la campagna** (Italia 1176 o prima crociata 1097), poi **l'eroe** tra quelli
di quella campagna. La crociata usa lo stesso motore della campagna d'Italia (marcia, condotte, guarnigioni, assedi,
battaglie tattiche, luogotenenti, salvataggi): cambiano mappa, potenze, eroi, generali ed eventi.

- **Mappa dal Bosforo al Nilo** (`shared/crusadeMap.js`), generata dalla geografia reale con la stessa logica di quella
  d'Italia: Tracia, Bitinia, l'altopiano anatolico, il Tauro con le Porte Cilicie, l'Amano, il Libano e l'Antilibano, la
  fossa del Giordano e il Mar Morto, il Mar Nero, la Propontide, l'Egeo con le isole, Cipro, il delta del Nilo. Fiumi:
  Sangario, Halys, Meandro, Oronte, Eufrate, Giordano, Nilo... Nuovo terreno **deserto** (2 punti marcia) per il deserto
  siriaco, il Sinai e l'Egitto; le rive dei fiumi restano verdi. Il Bosforo si traghetta, i Dardanelli no.
  99 luoghi: Costantinopoli, Nicea, Dorileo, Iconio, Tarso, Antiochia, Edessa, Aleppo, Damasco, Tripoli, Tiro, Acri,
  Gerusalemme, Ascalona, il Cairo... 150 × 165 esagoni (circa 9 km l'uno, come in Italia). Si parte il **1 maggio 1097**.
- **Potenze** (`shared/realms.js`): Esercito della Croce (il legato Ademaro), Impero bizantino (Alessio I), Sultanato di
  Rum (Kilij Arslan), Danishmendidi, Principati armeni, Emirato di Antiochia (Yaghi-Siyan), Selgiuchidi di Aleppo (Ridwan)
  e di Damasco (Duqaq, i cui vassalli artuqidi tengono Gerusalemme), Atabeg di Mosul (Kerbogha), Emirato di Tripoli
  (Banu Ammar), Califfato fatimide (al-Afdal). Generali: Pietro l'Eremita, Taticio, Kilij Arslan, Malik Ghazi, Costantino
  il Rubenide, Shams ad-Dawla, Ridwan, Toghtekin, Kerbogha, Fakhr al-Mulk, al-Afdal.
- **Principi crociati** (`shared/heroes.js`): Goffredo di Buglione, Boemondo di Taranto, Tancredi d'Altavilla,
  Raimondo di Tolosa, Baldovino di Boulogne, Roberto di Normandia, Roberto di Fiandra, Ugo di Vermandois, Stefano di Blois,
  ciascuno con stemma, motto e storia. Ognuno usa le regole (*kit*) di un condottiero italiano con nomi propri
  (Goffredo = Sforza, Boemondo = Montefeltro, Tancredi = Bande Nere, Raimondo = Colleoni con mangani al posto delle bombarde...).
  I principi del computer servono la Croce; il giocatore parte senza signore e può servire chiunque o farsi un principato.
- **Moneta**: bisanti invece di fiorini.
- **Eventi storici** (`server/events.js`, `theatre: 'crociata'`): le barche sul lago Ascanio, Nicea che apre le porte ai
  Bizantini (se un esercito cristiano è vicino), l'alleanza dei Turchi, **Dorileo** (1 luglio 1097), Giovanni Ducas che
  riprende la costa d'Asia, Kerbogha che raduna l'esercito, i Fatimidi che prendono Gerusalemme e la guerra con la Croce.
  Eventi casuali propri: la Santa Lancia, la sete d'estate, la neve sul Tauro, le piogge d'inverno, navi genovesi,
  mercanti italiani, turcopoli, la fame nell'accampamento. Gli eventi legati all'Italia (piene del Po, il doge, la Lega...)
  restano solo nella campagna d'Italia.
- **Partite salvate**: il salvataggio ricorda la campagna (`theatre`); quelli fatti prima della crociata si riprendono come
  campagne d'Italia, come prima.
- Per aggiungere una campagna: un teatro come `CROCIATA` in `shared/crusadeMap.js` (registrato in `THEATRES`,
  `shared/campaignMap.js`), le sue potenze in `shared/realms.js`, gli eroi con `theatre` in `shared/heroes.js`, le regole
  in `CAMPAIGN_RULES` (`server/campaign.js`) e gli eventi con `theatre`.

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
| Arcieri | 10 | 1d6 | 8 | milizia, fant. leggera | cav. leggera, cav. pesante |
| Cavalleria leggera | 12 | 1d8 | 8 | milizia, arcieri | arcieri, picchieri |
| Cavalleria pesante | 14 | 1d8+2 | 10 | milizia, fant. leggera, arcieri | arcieri, picchieri |

**Esercito iniziale**: comandante (eroe) + 4 plotoni di fanteria leggera + 2 di arcieri (`DEFAULT_ARMY`).

**Provvisori** (da definire): movimento, gittata degli arcieri (4), comandante
(CA 15, 1d8+1, 12 PV, 5 uomini di scorta, aura +1), quantità dell'esercito iniziale,
effetti dei terreni (`shared/terrain.js`) e delle carte bonus (`shared/specialCards.js`).

Le **carte bonus** non si hanno all'inizio: si **guadagnano**. Chi vince uno scontro trova una carta sul campo; nella campagna se ne guadagna una vincendo una battaglia e una espugnando una città o un castello, e le carte restano all'esercito (massimo 5). Se ne gioca una per battaglia, nella fase 4, in alternativa al potere dell'eroe (che si usa **una volta sola per battaglia**):

| Carta | Effetto |
|---|---|
| Carica! | +3 al colpire a un plotone di cavalleria |
| Muro di scudi | +2 CA a un plotone |
| Pioggia di frecce | +2 al colpire a un plotone di arcieri |
| Grido di battaglia | +1 al colpire per tutto l'esercito nel 1° scontro |
| Marcia forzata | +3 all'iniziativa |
| Cerusico | cura 2d6 PV a un plotone |

## Eroi — capitani di ventura (`shared/heroes.js`)

Ogni giocatore sceglie un eroe nella lobby (due giocatori non possono avere lo stesso):
l'eroe è il comandante dell'esercito. Ha statistiche proprie, un **bonus passivo** e
un'**abilità attiva**, da usare una volta per partita nella fase 4 della battaglia (*Potere o carta*). Il suo effetto vale per quella battaglia.
Galleria: `http://localhost:5000/eroi.html`.

| Eroe | Passivo | Abilità (1 volta) |
|---|---|---|
| Giovanni dalle Bande Nere | Cav. leggera +1 mov, +1 attacco | Carica: cavalleria +3 attacco, +2 mov per un turno |
| Bartolomeo Colleoni | Picchieri/spadaccini entro 2 esagoni: +2 CA | Bombarde: 4 tiri d20+3 (1d8) su ogni nemico entro 3 esagoni |
| Giovanni Acuto | Arcieri +1 gittata, +1 attacco | Imboscata: unità nel bosco +3 attacco, +2 CA |
| Francesco Sforza | Aura del comandante +2, raggio 2 | Riserve: pesca 2 carte bonus, +1 al colpire |
| Gattamelata | Bosco, palude, collina, guado: −1 costo movimento | Galeas per montes: chi non ha attaccato rimuove, +2 mov |
| Braccio da Montone | Spadaccini e fanteria leggera +1 attacco | Squadre a rotazione: tutti +1 al colpire, +1 mov |
| Alberico da Barbiano | Cavalleria pesante +1 CA, +1 attacco | Carica di San Giorgio: cavalleria +3 attacco, +2 mov |
| Federico da Montefeltro | Plotoni a 1 esagono dal comandante: +1 CA | Mai sconfitto: +3 iniziativa, +1 CA a tutti |
| Niccolò Piccinino | Fanteria leggera e arcieri +1 mov | Colpo di mano: arcieri +2, bosco +3/+2 CA, primo scontro +1 |

Licenza storica: i condottieri sono del XIV–XVI secolo. Gli stemmi di Gattamelata, Braccio e Piccinino sono di fantasia. Nella campagna i regni hanno anche i loro generali (non giocabili).

## Schieramenti e tattiche (`shared/formations.js`, `shared/tactics.js`)

A inizio partita i due eserciti sono **in linea**, a 5 esagoni l'uno dall'altro. Dalla scheda **Tattiche**, oppure dal pulsante **⛉ Schiera** sotto la mappa, si sceglie uno schieramento. Vale per i plotoni selezionati, o per tutto l'esercito se non ce ne sono. I plotoni si dispongono sul campo attorno alla loro posizione, rivolti verso il nemico. Schierarsi prende il movimento del turno, ma nello stesso turno si può cambiare idea.

Ogni plotone riceve un **ruolo**, segnato sulla pedina: **A** ala, **R** retrovie, **S** riserva.

| Ruolo | In battaglia |
|---|---|
| prima linea | è il bersaglio dei colpi in mischia |
| ala | copre il fianco. Se il fianco nemico è scoperto lo **aggira**: +2 al colpire e può colpire le retrovie |
| retrovie | in mischia si colpiscono solo quando la prima linea è rotta, o da chi aggira. I tiratori nemici le colpiscono sempre |
| riserva | non combatte nel 1° scontro e non si può colpire. Entra dal 2° fresca (+1 al colpire). Finché c'è, la prima linea ha +1 CA. Dopo la prima battaglia passa in prima linea |

| Schieramento | Disposizione | Effetti |
|---|---|---|
| ▬ In linea | tutti su una linea | +1 iniziativa · fianchi coperti · arcieri esposti in mischia |
| ⛉ Ordine classico | fanteria davanti, arcieri dietro, cavalleria alle ali | arcieri al riparo · la cavalleria aggira i fianchi scoperti · senza cavalleria i fianchi sono scoperti |
| ▲ A cuneo | i più pesanti in punta, ventaglio dietro | +1 iniziativa · impeto: +1 al colpire per la prima linea nel 1° scontro · fianchi scoperti |
| ■ A quadrato | blocco chiuso, picchieri davanti, arcieri e comandante dentro | +2 CA contro la cavalleria · non si aggira · −1 al colpire in mischia · −2 iniziativa |
| ☰ Doppia linea | fanti leggeri davanti, arcieri in mezzo, riserva pesante dietro | riserva (vedi sopra) · fianchi coperti |
| ☾ A mezzaluna | centro arretrato, ali avanzate con la cavalleria | le ali aggirano · accerchiamento: dal 2° scontro le ali hanno +1 se si è più numerosi · −1 iniziativa |

Il computer sceglie lo schieramento al suo primo turno, in base al proprio esercito e a quello nemico. Per esempio sceglie il quadrato con i picchieri contro molta cavalleria, la mezzaluna se ha cavalleria. In allenamento la *Recluta* resta in linea.

**Battaglie simulate** (`node tools/simulate-formations.mjs 150 misto|base|cavalleria`): media delle vittorie di ogni schieramento contro tutti gli altri, a eserciti uguali.

| Esercito | linea | classico | cuneo | quadrato | doppia | mezzaluna |
|---|---|---|---|---|---|---|
| misto (fanti, arcieri, 2 cavalieri) | 33% | 54% | 57% | 50% | 46% | 57% |
| base (4 fanti, 2 arcieri) | 36% | 48% | 62% | 55% | 41% | 55% |
| cavalleria (4 cavalieri) | 60% | 42% | 47% | 66% | 33% | 45% |

Nessuno schieramento vince sempre:
- la mezzaluna batte il cuneo, che ha i fianchi scoperti;
- il quadrato è il migliore contro la cavalleria;
- la linea è debole quando ha arcieri da proteggere, ma è buona per un esercito tutto a cavallo.

- **Tattiche di battaglia**: **Attacca**, **Muovi** e **Ritirati**, come ordine a un gruppo selezionato o a tutto l'esercito.
- Per aggiungere schieramenti o tattiche basta una nuova voce in `FORMATIONS` / `TACTICS`.

Pedine della mappa: `/pedine.html`. Nella barra in alto le carte dello stesso tipo sono **impilate**. Passando il mouse sulla pila le carte si aprono a ventaglio; il numero (×3) seleziona tutti i plotoni di quel tipo. Passando il mouse su una carta se ne vede l'ingrandimento.

## Mura, assalto e assedio (`shared/siege.js`)

Nelle mappe **Città murata** e **Castello** le mura sono del Blu (nella campagna, di chi difende).
Quando il Rosso dà battaglia, il Blu sceglie: **campo aperto** (battaglia normale) o **ritirata dietro le mura**.
Se si ritira, il Rosso sceglie: **assalto alle mura** subito o **assedio**.

**Assalto.** Combattono solo **fanti e arcieri**, da entrambe le parti (cavalieri e comandanti restano
indietro), con un solo schieramento: **Assalta** / **Difendi** (si passa subito a potere o carta).
Le scale e le porte sono poche: **a ogni assalto salgono solo alcuni plotoni di fanti** (castello 3, città 3/4/5
per grandezza; prima la fanteria pesante), sostenuti da al massimo 2 plotoni di arcieri. Gli altri aspettano
l'assalto successivo. Se sugli spalti non resta nessun fante o arciere, le mura sono espugnate e i difensori si arrendono.

| Regola | Effetto |
|---|---|
| Plotoni all'assalto | castello 3, città 3/4/5 (+1 con l'ariete, +2 con la torre, +2 con la breccia), più 2 di arcieri |
| Dietro le mura | +2 CA in città, **+3 nel castello** (al posto del terreno); −1 con l'ariete, −2 con la breccia |
| Arcieri sulle mura | +2 al colpire (tiro dall'alto); niente con la torre d'assedio |
| Scalata con le scale | −2 al colpire nel primo scontro, −1 nei successivi (niente con la torre) |
| Arcieri dell'assediante | −1 (tiro verso i merli; niente con la torre) |
| Feriti dei difensori | guariscono a ogni turno d'assedio finché ci sono viveri |
| Cavalleria dei difensori | può fare la **sortita della cavalleria** |

**Assedio.** Si conta in giorni: un turno = 15 giorni. I viveri dipendono dalla forza della piazzaforte e
della guarnigione: castello 90 giorni, città 45/75/120 giorni per grandezza (fuori campagna 60), più mezzo
giorno per ogni uomo della guarnigione; può durare mesi. Finiti i viveri la fame uccide 1 uomo per plotone
a turno e dà −1 al colpire; dopo 45 giorni di fame i difensori si arrendono. Ogni turno, 1 probabilità su 3
che la dissenteria uccida un uomo nel campo degli assedianti.
**Vettovaglie del campo**: a ogni turno l'assediante paga 1 fiorino ogni 6 uomini (anche fra un assalto e l'altro);
se la cassa non basta, diserta un uomo per plotone. Chi non ce la fa può **togliere l'assedio**: leva il campo,
la piazzaforte resta ai difensori e le macchine restano sotto le mura (nella campagna l'esercito ripiega).

**Macchine d'assedio**: costano molto oro (nella campagna lo paga l'esercito che assedia, altrimenti c'è
una cassa di guerra di 250 fiorini); una alla volta, e costruirne una passa il turno.

| Macchina | Costo | Tempo | Effetto |
|---|---|---|---|
| Ariete | 40 | 15 giorni | Sfonda la porta: mura −1 CA, +1 plotone all'assalto (sulle mura si sale ancora con le scale) |
| Catapulta | 80 | 30 giorni | Uccide 1 difensore a turno; +1 al colpire nell'assalto |
| Torre d'assedio | 100 | 30 giorni | Niente scalata; annulla il tiro dall'alto degli arcieri sulle mura; +2 plotoni all'assalto |
| Trabucco | 150 | 45 giorni | Uccide 2 difensori a turno; dopo 2 turni apre una breccia (−2 CA alle mura, +2 plotoni all'assalto) |

Durante l'assedio l'assediante può costruire, assaltare, passare il turno o togliere l'assedio. L'assediato può restare
dietro le mura, fare la **sortita della cavalleria** (escono solo i cavalieri; se vincono lo scontro
incendiano la macchina in costruzione, poi rientrano) o la **sortita generale** (esce tutto
l'esercito e l'assedio finisce). Nella campagna, a fine battaglia, l'oro speso (macchine e vettovaglie) viene tolto
all'esercito e il diario riporta quanti giorni è durato l'assedio.
Le macchine pronte e non distrutte (la sortita della cavalleria che vince ne incendia una) passano al
vincitore e restano a sua disposizione: chi le porta con sé all'assedio successivo le ha pronte da subito.

Quanto è difficile prendere una piazzaforte: `node tools/simulate-siege.mjs [battaglie] [assalti] [filtro]`.
Con un esercito di ~150 uomini, entro 3 assalti:

| Piazzaforte | Senza macchine | Con l'ariete | Ariete, torre, catapulta | Anche il trabucco |
|---|---|---|---|---|
| Castello, primo giorno (4 plotoni) | ~25% | ~100% | ~100% | ~100% |
| Castello, giorno 40 (6 plotoni) | 0% | 0% | ~100% | ~100% |
| Castello, giorno 80 (8 plotoni) | 0% | 0% | ~5% | ~50% |
| Fortezza, primo giorno | 0% | 0% | ~95% | ~100% |

Dove l'assalto non basta restano la fame (mesi di assedio, pagando le vettovaglie) e il bombardamento.
Prima di queste regole un castello del primo giorno cadeva al primo assalto con 4 caduti.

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
5. **Cavalleria contro arcieri** (la cavalleria ha bonus e malus contro gli arcieri): subisce il malus
   a distanza (1° scontro) e usa il bonus in mischia (scontri 2 e 3). Gli arcieri non hanno bonus
   contro la cavalleria, solo il malus.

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
