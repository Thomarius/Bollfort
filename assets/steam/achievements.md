# Bollfort’s Steam achievements, for Steamworks (AC5)

Written by `npx tsx tools/steamworks/src/write.ts achievements` from `config/achievements.json`
and `config/locale/`; a test fails when it is stale. Do not edit it by hand.

Entered in Steamworks → Stats & Achievements, the stats first, then the achievements in this
order (Steam’s order is the game’s). Every icon is 256 × 256 in
`assets/steam/achievements/`, the achieved one and its locked twin. A stat’s achievement names its stat and
range, so Steam shows its progress. Then the texts of the other languages: export the
localisation file Steamworks offers, and `write.ts achievement-texts --from` it (the tokens are
Steamworks’ own, matched by the English names); or type them from the tables below.

## Stats

| API name | Type | Display name | Default | Increment only | Set by |
| --- | --- | --- | --- | --- | --- |
| `castles_sealed` | INT | Castles sealed | 0 | yes | Client |
| `walls_destroyed` | INT | Walls destroyed | 0 | yes | Client |
| `towers_bought` | INT | Special towers bought (bitmask) | 0 | yes | Client |
| `towers_bought_count` | INT | Special towers bought | 0 | yes | Client |
| `ships_sunk` | INT | Ships sunk | 0 | yes | Client |
| `upgrades_taken` | INT | Upgrades taken (bitmask) | 0 | yes | Client |
| `upgrades_taken_count` | INT | Upgrades taken | 0 | yes | Client |

## Achievements (50)

| # | API name | Name | Description | Hidden | Progress stat | Min | Max | Icon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `FIRST_MATCH` | Breaking ground | Finish a match or a campaign level. | no |  |  |  | `FIRST_MATCH.png`, `FIRST_MATCH_locked.png` |
| 2 | `FIRST_WIN` | King of the castle | Win a match. | no |  |  |  | `FIRST_WIN.png`, `FIRST_WIN_locked.png` |
| 3 | `POCKET` | Pocket money | End a build phase holding a pocket: sealed ground with no castle in it. | no |  |  |  | `POCKET.png`, `POCKET_locked.png` |
| 4 | `JUST_IN_TIME` | Just in time | With no castle sealed, seal one with your overtime piece. | no |  |  |  | `JUST_IN_TIME.png`, `JUST_IN_TIME_locked.png` |
| 5 | `FIRST_BREACH` | Knock knock | Open a rival's sealed castle with one of your shots. | no |  |  |  | `FIRST_BREACH.png`, `FIRST_BREACH_locked.png` |
| 6 | `READ_THE_MANUAL` | Read the manual | Open every page of How to play. | no |  |  |  | `READ_THE_MANUAL.png`, `READ_THE_MANUAL_locked.png` |
| 7 | `FULL_ESTATE` | Four of a kind | End a build phase with all four castles of your island sealed. | no |  |  |  | `FULL_ESTATE.png`, `FULL_ESTATE_locked.png` |
| 8 | `LAND_GRAB` | Land grab | End a build phase holding 150 tiles of sealed ground. | no |  |  |  | `LAND_GRAB.png`, `LAND_GRAB_locked.png` |
| 9 | `EMPIRE` | Kingdom come | End a build phase holding 220 tiles of sealed ground. | no |  |  |  | `EMPIRE.png`, `EMPIRE_locked.png` |
| 10 | `SEAL_OF_APPROVAL` | Seal of approval | Have 200 castles sealed at the ends of build phases, in all. | no | `castles_sealed` | 0 | 200 | `SEAL_OF_APPROVAL.png`, `SEAL_OF_APPROVAL_locked.png` |
| 11 | `BIG_BARRAGE` | Bring the house down | Destroy 40 walls in one combat phase. | no |  |  |  | `BIG_BARRAGE.png`, `BIG_BARRAGE_locked.png` |
| 12 | `LIGHTS_OUT` | Lights out | A rival loses a life after a combat phase in which you destroyed more of their wall than anyone. | no |  |  |  | `LIGHTS_OUT.png`, `LIGHTS_OUT_locked.png` |
| 13 | `DEMOLITION_CREW` | Demolition crew | Destroy 2,500 walls, in all. | no | `walls_destroyed` | 0 | 2500 | `DEMOLITION_CREW.png`, `DEMOLITION_CREW_locked.png` |
| 14 | `SEASONED` | Seasoned | Win a match with every opposing bot at Level 5 or higher. | no |  |  |  | `SEASONED.png`, `SEASONED_locked.png` |
| 15 | `WARLORD` | Warlord | Win a match with every opposing bot at Level 8 or higher. | no |  |  |  | `WARLORD.png`, `WARLORD_locked.png` |
| 16 | `UNTOUCHABLE` | Untouchable | Finish a match without losing a life. | no |  |  |  | `UNTOUCHABLE.png`, `UNTOUCHABLE_locked.png` |
| 17 | `SOLE_SURVIVOR` | Sole survivor | Win before the last round by knocking everyone else out. | no |  |  |  | `SOLE_SURVIVOR.png`, `SOLE_SURVIVOR_locked.png` |
| 18 | `GOOD_NEIGHBOUR` | Good neighbour | Help seal a teammate's castle: your blocks in its wall at the end of a build phase. | no |  |  |  | `GOOD_NEIGHBOUR.png`, `GOOD_NEIGHBOUR_locked.png` |
| 19 | `IN_GOOD_COMPANY` | In good company | Win a team match. | no |  |  |  | `IN_GOOD_COMPANY.png`, `IN_GOOD_COMPANY_locked.png` |
| 20 | `SEASON_TICKET` | Season ticket | Play a tournament to its end. | no |  |  |  | `SEASON_TICKET.png`, `SEASON_TICKET_locked.png` |
| 21 | `CHAMPION` | Champion | Win a tournament. | no |  |  |  | `CHAMPION.png`, `CHAMPION_locked.png` |
| 22 | `INVINCIBLE` | Invincible | Win a tournament without losing a match. | no |  |  |  | `INVINCIBLE.png`, `INVINCIBLE_locked.png` |
| 23 | `SPECIAL_DELIVERY` | Special delivery | Buy a special tower. | no |  |  |  | `SPECIAL_DELIVERY.png`, `SPECIAL_DELIVERY_locked.png` |
| 24 | `ALL_TOWERS` | Tower of Babel | Buy each of the ten special towers at least once. | no | `towers_bought_count` | 0 | 10 | `ALL_TOWERS.png`, `ALL_TOWERS_locked.png` |
| 25 | `BIG_BANG` | Big bang | Destroy 4 walls with one Big Bertha shot, or in the campaign deal 4 hits to ships and soldiers with one. | no |  |  |  | `BIG_BANG.png`, `BIG_BANG_locked.png` |
| 26 | `HEAVYWEIGHT` | Heavyweight | Destroy 10 walls with the Biggest Bertha's shell, or in the campaign sink 2 ships with it. | no |  |  |  | `HEAVYWEIGHT.png`, `HEAVYWEIGHT_locked.png` |
| 27 | `ARCHITECT_ZONING` | Zoning laws | Own 3 Architects at once, no tile within reach of two of them. | no |  |  |  | `ARCHITECT_ZONING.png`, `ARCHITECT_ZONING_locked.png` |
| 28 | `HANDS_FREE` | Look, no hands! | Open a rival's sealed castle with a missile from your Drone Tower, or in the campaign sink a ship with one. | no |  |  |  | `HANDS_FREE.png`, `HANDS_FREE_locked.png` |
| 29 | `CHAIN_REACTION` | Chain reaction | Destroy 3 walls with one Lightning Tower strike, or in the campaign strike 3 ships and soldiers. | no |  |  |  | `CHAIN_REACTION.png`, `CHAIN_REACTION_locked.png` |
| 30 | `STRAIGHT_THROUGH` | Straight through | Clear 3 walls with one Laser Tower beam, or in the campaign pierce 3 ships and soldiers. | no |  |  |  | `STRAIGHT_THROUGH.png`, `STRAIGHT_THROUGH_locked.png` |
| 31 | `COLD_SHOULDER` | Cold shoulder | A rival loses a life in a build phase with a tile of theirs your Frost Cannon froze. | no |  |  |  | `COLD_SHOULDER.png`, `COLD_SHOULDER_locked.png` |
| 32 | `SWEET_DREAMS` | Sweet dreams | Put 3 guns to sleep with one Lullaby Tower shot. | no |  |  |  | `SWEET_DREAMS.png`, `SWEET_DREAMS_locked.png` |
| 33 | `BASS_DROP` | Bass drop | Clear 3 walls with one Subwoofer wave, or in the campaign strike 3 ships and soldiers. | no |  |  |  | `BASS_DROP.png`, `BASS_DROP_locked.png` |
| 34 | `ROCK_SOLID` | Rock solid | Own 3 Fortified Towers at once, each laid over at least 2 of your wall blocks. | no |  |  |  | `ROCK_SOLID.png`, `ROCK_SOLID_locked.png` |
| 35 | `TOWERING_VICTORY` | Towering victory | Win a match, or clear a campaign level, in which you bought 3 special towers. | no |  |  |  | `TOWERING_VICTORY.png`, `TOWERING_VICTORY_locked.png` |
| 36 | `AMONG_FRIENDS` | Among friends | Finish an online match or campaign level with another person at the table. | no |  |  |  | `AMONG_FRIENDS.png`, `AMONG_FRIENDS_locked.png` |
| 37 | `TUTORIAL` | Basic training | Finish the tutorial. | no |  |  |  | `TUTORIAL.png`, `TUTORIAL_locked.png` |
| 38 | `CAMPAIGN_TRAINING` | Sea legs | Finish the campaign's training. | no |  |  |  | `CAMPAIGN_TRAINING.png`, `CAMPAIGN_TRAINING_locked.png` |
| 39 | `LEVEL_CLEARED` | Hold the shore | Clear a campaign level. | no |  |  |  | `LEVEL_CLEARED.png`, `LEVEL_CLEARED_locked.png` |
| 40 | `CAMPAIGN_WON` | Victory at sea | Win a campaign. | no |  |  |  | `CAMPAIGN_WON.png`, `CAMPAIGN_WON_locked.png` |
| 41 | `CAMPAIGN_VETERAN` | Old salt | Win a campaign on Veteran or Legend. | no |  |  |  | `CAMPAIGN_VETERAN.png`, `CAMPAIGN_VETERAN_locked.png` |
| 42 | `CAMPAIGN_LEGEND` | Legendary | Win a campaign on Legend. | no |  |  |  | `CAMPAIGN_LEGEND.png`, `CAMPAIGN_LEGEND_locked.png` |
| 43 | `ALL_HANDS` | All hands on deck | Clear a campaign level together with another person. | no |  |  |  | `ALL_HANDS.png`, `ALL_HANDS_locked.png` |
| 44 | `FROST_SUNK` | Thaw | Sink a frost ship. | no |  |  |  | `FROST_SUNK.png`, `FROST_SUNK_locked.png` |
| 45 | `RETURN_TO_SENDER` | Return to sender | Sink a transport before it puts a soldier ashore. | no |  |  |  | `RETURN_TO_SENDER.png`, `RETURN_TO_SENDER_locked.png` |
| 46 | `KETTLED` | Kettled | Wall in 6 soldiers with one piece. | no |  |  |  | `KETTLED.png`, `KETTLED_locked.png` |
| 47 | `BROADSIDE` | Broadside | Sink 8 ships in one combat phase. | no |  |  |  | `BROADSIDE.png`, `BROADSIDE_locked.png` |
| 48 | `MIND_THE_MINE` | Mind the mine | Sink a ship with one of your sea mines. | no |  |  |  | `MIND_THE_MINE.png`, `MIND_THE_MINE_locked.png` |
| 49 | `DAVY_JONES` | Davy Jones's locker | Sink 300 ships, in all. | no | `ships_sunk` | 0 | 300 | `DAVY_JONES.png`, `DAVY_JONES_locked.png` |
| 50 | `FULLY_RIGGED` | Fully rigged | Take each of the six upgrades at least once. | no | `upgrades_taken_count` | 0 | 6 | `FULLY_RIGGED.png`, `FULLY_RIGGED_locked.png` |

## german

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | Erster Spatenstich | Spiele ein Spiel oder ein Level der Kampagne zu Ende. |
| `FIRST_WIN` | Burgherr | Gewinne ein Spiel. |
| `POCKET` | Taschengeld | Beende eine Bauphase mit einer Tasche: umschlossenem Land ohne Burg. |
| `JUST_IN_TIME` | Auf den letzten Drücker | Hast du keine Burg umschlossen, umschließe eine mit deinem Teil in der Nachspielzeit. |
| `FIRST_BREACH` | Klopf, klopf | Öffne mit einem deiner Schüsse die umschlossene Burg eines Gegners. |
| `READ_THE_MANUAL` | Wer lesen kann … | Öffne jede Seite der Spielregeln. |
| `FULL_ESTATE` | Alle viere | Beende eine Bauphase mit allen vier Burgen deiner Insel umschlossen. |
| `LAND_GRAB` | Landnahme | Beende eine Bauphase mit 150 umschlossenen Feldern. |
| `EMPIRE` | Königreich | Beende eine Bauphase mit 220 umschlossenen Feldern. |
| `SEAL_OF_APPROVAL` | Gütesiegel | Habe am Ende von Bauphasen insgesamt 200 Burgen umschlossen. |
| `BIG_BARRAGE` | Kein Stein auf dem anderen | Zerstöre 40 Mauerblöcke in einer Kampfphase. |
| `LIGHTS_OUT` | Licht aus | Ein Gegner verliert ein Leben nach einer Kampfphase, in der du mehr von seiner Mauer zerstört hast als alle anderen. |
| `DEMOLITION_CREW` | Fachbetrieb für Rückbau | Zerstöre insgesamt 2.500 Mauerblöcke. |
| `SEASONED` | Abgebrüht | Gewinne ein Spiel, in dem jeder gegnerische Bot mindestens Stufe 5 hat. |
| `WARLORD` | Feldherr | Gewinne ein Spiel, in dem jeder gegnerische Bot mindestens Stufe 8 hat. |
| `UNTOUCHABLE` | Unantastbar | Spiele ein Spiel zu Ende, ohne ein Leben zu verlieren. |
| `SOLE_SURVIVOR` | Allein auf weiter Flur | Gewinne vor der letzten Runde, weil alle anderen raus sind. |
| `GOOD_NEIGHBOUR` | Gute Nachbarschaft | Hilf, die Burg eines Partners zu umschließen: deine Blöcke in ihrer Mauer am Ende einer Bauphase. |
| `IN_GOOD_COMPANY` | In guter Gesellschaft | Gewinne ein Teamspiel. |
| `SEASON_TICKET` | Dauerkarte | Spiele ein Turnier bis zum Ende. |
| `CHAMPION` | Pokalheld | Gewinne ein Turnier. |
| `INVINCIBLE` | Ungeschlagen | Gewinne ein Turnier, ohne ein Spiel zu verlieren. |
| `SPECIAL_DELIVERY` | Sonderlieferung | Kaufe einen Spezialturm. |
| `ALL_TOWERS` | Turmbau zu Babel | Kaufe jeden der zehn Spezialtürme mindestens einmal. |
| `BIG_BANG` | Urknall | Zerstöre mit einem Schuss der Dicken Bertha 4 Mauerblöcke, oder erziele damit in der Kampagne 4 Treffer auf Schiffe und Soldaten. |
| `HEAVYWEIGHT` | Schwergewicht | Zerstöre mit der Granate der Allerdicksten Bertha 10 Mauerblöcke, oder versenke mit ihr in der Kampagne 2 Schiffe. |
| `ARCHITECT_ZONING` | Bebauungsplan | Besitze 3 Baumeister zugleich, kein Feld in Reichweite von zweien. |
| `HANDS_FREE` | Freihändig | Öffne mit einer Rakete deines Drohnenturms die umschlossene Burg eines Gegners, oder versenke mit einer in der Kampagne ein Schiff. |
| `CHAIN_REACTION` | Kettenreaktion | Zerstöre mit einem Schlag des Blitzturms 3 Mauerblöcke, oder triff in der Kampagne 3 Schiffe und Soldaten. |
| `STRAIGHT_THROUGH` | Voller Durchblick | Räume mit einem Strahl des Laserturms 3 Mauerblöcke weg, oder durchbohre in der Kampagne 3 Schiffe und Soldaten. |
| `COLD_SHOULDER` | Kalte Schulter | Ein Gegner verliert ein Leben in einer Bauphase, in der deine Frostkanone ein Feld von ihm eingefroren hat. |
| `SWEET_DREAMS` | Schlaf, Kindlein, schlaf | Schicke mit einem Schuss des Schlafturms 3 Kanonen schlafen. |
| `BASS_DROP` | Mit Wumms | Räume mit einer Welle des Subwoofers 3 Mauerblöcke weg, oder triff in der Kampagne 3 Schiffe und Soldaten. |
| `ROCK_SOLID` | Felsenfest | Besitze 3 Wehrtürme zugleich, jeden auf mindestens 2 deiner Mauerblöcke gesetzt. |
| `TOWERING_VICTORY` | Turmhoch überlegen | Gewinne ein Spiel oder schaffe ein Level der Kampagne, in dem du 3 Spezialtürme gekauft hast. |
| `AMONG_FRIENDS` | Unter Freunden | Spiele ein Online-Spiel oder ein Level der Kampagne mit einer weiteren Person am Tisch zu Ende. |
| `TUTORIAL` | Grundausbildung | Spiele das Tutorial zu Ende. |
| `CAMPAIGN_TRAINING` | Seefest | Schließe das Training der Kampagne ab. |
| `LEVEL_CLEARED` | Die Küste gehalten | Schaffe ein Level der Kampagne. |
| `CAMPAIGN_WON` | Sieg zur See | Gewinne eine Kampagne. |
| `CAMPAIGN_VETERAN` | Alter Seebär | Gewinne eine Kampagne auf Veteran oder Legende. |
| `CAMPAIGN_LEGEND` | Legendär | Gewinne eine Kampagne auf Legende. |
| `ALL_HANDS` | Alle Mann an Deck | Schaffe ein Level der Kampagne gemeinsam mit einer weiteren Person. |
| `FROST_SUNK` | Tauwetter | Versenke ein Frostschiff. |
| `RETURN_TO_SENDER` | Zurück an den Absender | Versenke einen Truppentransporter, bevor er einen Soldaten an Land setzt. |
| `KETTLED` | Eingekesselt | Mauere mit einem Teil 6 Soldaten ein. |
| `BROADSIDE` | Breitseite | Versenke in einer Kampfphase 8 Schiffe. |
| `MIND_THE_MINE` | Vorsicht, Mine! | Versenke ein Schiff mit einer deiner Seeminen. |
| `DAVY_JONES` | Ab auf den Meeresgrund | Versenke insgesamt 300 Schiffe. |
| `FULLY_RIGGED` | Voll getakelt | Wähle jede der sechs Verbesserungen mindestens einmal. |

## french

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | Premier coup de pioche | Termine une partie ou un niveau de campagne. |
| `FIRST_WIN` | Seigneur du château | Gagne une partie. |
| `POCKET` | Argent de poche | Termine une phase de construction avec une poche : du terrain encerclé sans château. |
| `JUST_IN_TIME` | Juste à temps | Sans aucun château encerclé, encercles-en un avec ta pièce de prolongation. |
| `FIRST_BREACH` | Toc toc | Ouvre le château encerclé d’un rival avec un de tes tirs. |
| `READ_THE_MANUAL` | Lis le mode d’emploi | Ouvre chaque page de Comment jouer. |
| `FULL_ESTATE` | Carré de châteaux | Termine une phase de construction avec les quatre châteaux de ton île encerclés. |
| `LAND_GRAB` | Accaparement | Termine une phase de construction avec 150 cases de terrain encerclé. |
| `EMPIRE` | Que ton règne vienne | Termine une phase de construction avec 220 cases de terrain encerclé. |
| `SEAL_OF_APPROVAL` | Label de qualité | Encercle 200 châteaux en fin de phase de construction, au total. |
| `BIG_BARRAGE` | Faire tomber les murs | Détruis 40 murs en une phase de combat. |
| `LIGHTS_OUT` | Extinction des feux | Un rival perd une vie après une phase de combat où tu as détruit plus de son mur que quiconque. |
| `DEMOLITION_CREW` | Équipe de démolition | Détruis 2 500 murs, au total. |
| `SEASONED` | Aguerri | Gagne une partie où chaque bot adverse est au niveau 5 ou plus. |
| `WARLORD` | Seigneur de guerre | Gagne une partie où chaque bot adverse est au niveau 8 ou plus. |
| `UNTOUCHABLE` | Intouchable | Termine une partie sans perdre de vie. |
| `SOLE_SURVIVOR` | Seul survivant | Gagne avant la dernière manche en éliminant tous les autres. |
| `GOOD_NEIGHBOUR` | Bon voisin | Aide à encercler le château d’un coéquipier : tes blocs dans son mur à la fin d’une phase de construction. |
| `IN_GOOD_COMPANY` | En bonne compagnie | Gagne une partie en équipe. |
| `SEASON_TICKET` | Abonné | Joue un tournoi jusqu’au bout. |
| `CHAMPION` | Champion | Gagne un tournoi. |
| `INVINCIBLE` | Invincible | Gagne un tournoi sans perdre une partie. |
| `SPECIAL_DELIVERY` | Livraison spéciale | Achète une tour spéciale. |
| `ALL_TOWERS` | Tour de Babel | Achète chacune des dix tours spéciales au moins une fois. |
| `BIG_BANG` | Big bang | Détruis 4 murs d’un seul tir de la Grosse Bertha, ou en campagne inflige 4 coups aux navires et soldats d’un seul tir. |
| `HEAVYWEIGHT` | Poids lourd | Détruis 10 murs avec l’obus de la Très Grosse Bertha, ou en campagne coule 2 navires avec. |
| `ARCHITECT_ZONING` | Plan d’urbanisme | Possède 3 Architectes à la fois, sans case à portée de deux d’entre eux. |
| `HANDS_FREE` | Sans les mains ! | Ouvre le château encerclé d’un rival avec un missile de ta Tour à drones, ou en campagne coule un navire avec. |
| `CHAIN_REACTION` | Réaction en chaîne | Détruis 3 murs d’un seul coup de la Tour à éclairs, ou en campagne frappe 3 navires et soldats. |
| `STRAIGHT_THROUGH` | De part en part | Rase 3 murs d’un seul rayon de la Tour laser, ou en campagne transperce 3 navires et soldats. |
| `COLD_SHOULDER` | Froid glacial | Un rival perd une vie dans une phase de construction où ton Canon de givre a gelé une de ses cases. |
| `SWEET_DREAMS` | Fais de beaux rêves | Endors 3 canons d’un seul tir de la Tour berceuse. |
| `BASS_DROP` | Grosses basses | Rase 3 murs d’une seule onde du Subwoofer, ou en campagne frappe 3 navires et soldats. |
| `ROCK_SOLID` | Solide comme un roc | Possède 3 Tours fortifiées à la fois, chacune posée sur au moins 2 de tes blocs de mur. |
| `TOWERING_VICTORY` | Victoire de haut vol | Gagne une partie, ou réussis un niveau de campagne, où tu as acheté 3 tours spéciales. |
| `AMONG_FRIENDS` | Entre amis | Termine une partie en ligne ou un niveau de campagne avec une autre personne à la table. |
| `TUTORIAL` | Classes | Termine le tutoriel. |
| `CAMPAIGN_TRAINING` | Pied marin | Termine l’entraînement de la campagne. |
| `LEVEL_CLEARED` | Tenir la côte | Réussis un niveau de campagne. |
| `CAMPAIGN_WON` | Victoire en mer | Gagne une campagne. |
| `CAMPAIGN_VETERAN` | Vieux loup de mer | Gagne une campagne en Vétéran ou Légende. |
| `CAMPAIGN_LEGEND` | Légendaire | Gagne une campagne en Légende. |
| `ALL_HANDS` | Tout le monde sur le pont | Réussis un niveau de campagne avec une autre personne. |
| `FROST_SUNK` | Dégel | Coule un navire de givre. |
| `RETURN_TO_SENDER` | Retour à l’envoyeur | Coule un transport avant qu’il ne débarque un soldat. |
| `KETTLED` | Encerclés | Emmure 6 soldats avec une seule pièce. |
| `BROADSIDE` | Bordée | Coule 8 navires en une phase de combat. |
| `MIND_THE_MINE` | Attention, mine ! | Coule un navire avec une de tes mines marines. |
| `DAVY_JONES` | Par le fond | Coule 300 navires, au total. |
| `FULLY_RIGGED` | Toutes voiles dehors | Prends chacune des six améliorations au moins une fois. |

## spanish

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | Primera piedra | Termina una partida o un nivel de campaña. |
| `FIRST_WIN` | Rey del castillo | Gana una partida. |
| `POCKET` | Dinero de bolsillo | Termina una fase de construcción con un bolsillo: terreno cercado sin castillo dentro. |
| `JUST_IN_TIME` | Justo a tiempo | Sin ningún castillo cercado, cerca uno con tu pieza de prórroga. |
| `FIRST_BREACH` | Toc, toc | Abre el castillo cercado de un rival con uno de tus disparos. |
| `READ_THE_MANUAL` | Lee el manual | Abre todas las páginas de Cómo jugar. |
| `FULL_ESTATE` | Póker de castillos | Termina una fase de construcción con los cuatro castillos de tu isla cercados. |
| `LAND_GRAB` | Acaparador | Termina una fase de construcción con 150 casillas de terreno cercado. |
| `EMPIRE` | Venga a nosotros tu reino | Termina una fase de construcción con 220 casillas de terreno cercado. |
| `SEAL_OF_APPROVAL` | Sello de calidad | Ten 200 castillos cercados al final de fases de construcción, en total. |
| `BIG_BARRAGE` | Echar la casa abajo | Destruye 40 muros en una fase de combate. |
| `LIGHTS_OUT` | Se apagan las luces | Un rival pierde una vida tras una fase de combate en la que destruiste más muro suyo que nadie. |
| `DEMOLITION_CREW` | Equipo de demolición | Destruye 2500 muros, en total. |
| `SEASONED` | Curtido | Gana una partida con todos los bots rivales en el nivel 5 o superior. |
| `WARLORD` | Señor de la guerra | Gana una partida con todos los bots rivales en el nivel 8 o superior. |
| `UNTOUCHABLE` | Intocable | Termina una partida sin perder ninguna vida. |
| `SOLE_SURVIVOR` | Único superviviente | Gana antes de la última ronda eliminando a todos los demás. |
| `GOOD_NEIGHBOUR` | Buen vecino | Ayuda a cercar el castillo de un compañero: bloques tuyos en su muro al final de una fase de construcción. |
| `IN_GOOD_COMPANY` | En buena compañía | Gana una partida por equipos. |
| `SEASON_TICKET` | Abono de temporada | Juega un torneo hasta el final. |
| `CHAMPION` | Campeón | Gana un torneo. |
| `INVINCIBLE` | Invencible | Gana un torneo sin perder ninguna partida. |
| `SPECIAL_DELIVERY` | Envío especial | Compra una torre especial. |
| `ALL_TOWERS` | Torre de Babel | Compra cada una de las diez torres especiales al menos una vez. |
| `BIG_BANG` | Big bang | Destruye 4 muros con un disparo de la Gran Berta, o en la campaña inflige 4 impactos a barcos y soldados con uno. |
| `HEAVYWEIGHT` | Peso pesado | Destruye 10 muros con el obús de la Grandísima Berta, o en la campaña hunde 2 barcos con él. |
| `ARCHITECT_ZONING` | Plan urbanístico | Ten 3 Arquitectos a la vez, sin ninguna casilla al alcance de dos de ellos. |
| `HANDS_FREE` | ¡Mira, sin manos! | Abre el castillo cercado de un rival con un misil de tu Torre de drones, o en la campaña hunde un barco con uno. |
| `CHAIN_REACTION` | Reacción en cadena | Destruye 3 muros con un golpe de la Torre de rayos, o en la campaña alcanza 3 barcos y soldados. |
| `STRAIGHT_THROUGH` | De parte a parte | Arrasa 3 muros con un rayo de la Torre láser, o en la campaña atraviesa 3 barcos y soldados. |
| `COLD_SHOULDER` | Recibimiento glacial | Un rival pierde una vida en una fase de construcción con una casilla suya congelada por tu Cañón de escarcha. |
| `SWEET_DREAMS` | Dulces sueños | Duerme 3 cañones con un solo disparo de la Torre de nana. |
| `BASS_DROP` | Bajo a tope | Arrasa 3 muros con una onda del Subwoofer, o en la campaña alcanza 3 barcos y soldados. |
| `ROCK_SOLID` | Sólido como una roca | Ten 3 Torres fortificadas a la vez, cada una sobre al menos 2 de tus bloques de muro. |
| `TOWERING_VICTORY` | Victoria por todo lo alto | Gana una partida, o supera un nivel de campaña, en la que compraste 3 torres especiales. |
| `AMONG_FRIENDS` | Entre amigos | Termina una partida en línea o un nivel de campaña con otra persona en la mesa. |
| `TUTORIAL` | Instrucción básica | Termina el tutorial. |
| `CAMPAIGN_TRAINING` | Pies de marinero | Termina el entrenamiento de la campaña. |
| `LEVEL_CLEARED` | Defiende la costa | Supera un nivel de campaña. |
| `CAMPAIGN_WON` | Victoria en el mar | Gana una campaña. |
| `CAMPAIGN_VETERAN` | Lobo de mar | Gana una campaña en Veterano o Leyenda. |
| `CAMPAIGN_LEGEND` | Legendario | Gana una campaña en Leyenda. |
| `ALL_HANDS` | Todos a cubierta | Supera un nivel de campaña junto con otra persona. |
| `FROST_SUNK` | Deshielo | Hunde un barco de hielo. |
| `RETURN_TO_SENDER` | Devuelto al remitente | Hunde un transporte antes de que desembarque un soldado. |
| `KETTLED` | Acorralados | Encierra a 6 soldados con una sola pieza. |
| `BROADSIDE` | Andanada | Hunde 8 barcos en una fase de combate. |
| `MIND_THE_MINE` | Ojo con la mina | Hunde un barco con una de tus minas marinas. |
| `DAVY_JONES` | Al fondo del mar | Hunde 300 barcos, en total. |
| `FULLY_RIGGED` | A toda vela | Elige cada una de las seis mejoras al menos una vez. |
