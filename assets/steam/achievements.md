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
| `players_outlasted` | INT | Players outlasted in battle royales | 0 | yes | Client |

## Achievements (57)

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
| 24 | `ALL_TOWERS` | Tower of Babel | Buy each of the twelve special towers at least once. | no | `towers_bought_count` | 0 | 12 | `ALL_TOWERS.png`, `ALL_TOWERS_locked.png` |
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
| 35 | `UP_IN_FLAMES` | Up in flames | Burn 4 walls with one Ring of Fire, or in the campaign sink 2 ships with one. | no |  |  |  | `UP_IN_FLAMES.png`, `UP_IN_FLAMES_locked.png` |
| 36 | `BOO` | Boo! | Open a rival's sealed castle with a ghost from your Haunted Tower, or in the campaign sink 2 ships with one ghost's strike. | no |  |  |  | `BOO.png`, `BOO_locked.png` |
| 37 | `TOWERING_VICTORY` | Towering victory | Win a match, or clear a campaign level, in which you bought 3 special towers. | no |  |  |  | `TOWERING_VICTORY.png`, `TOWERING_VICTORY_locked.png` |
| 38 | `AMONG_FRIENDS` | Among friends | Finish an online match or campaign level with another person at the table. | no |  |  |  | `AMONG_FRIENDS.png`, `AMONG_FRIENDS_locked.png` |
| 39 | `TUTORIAL` | Basic training | Finish the tutorial. | no |  |  |  | `TUTORIAL.png`, `TUTORIAL_locked.png` |
| 40 | `CAMPAIGN_TRAINING` | Sea legs | Finish the campaign's training. | no |  |  |  | `CAMPAIGN_TRAINING.png`, `CAMPAIGN_TRAINING_locked.png` |
| 41 | `LEVEL_CLEARED` | Hold the shore | Clear a campaign level. | no |  |  |  | `LEVEL_CLEARED.png`, `LEVEL_CLEARED_locked.png` |
| 42 | `CAMPAIGN_WON` | Victory at sea | Win a campaign. | no |  |  |  | `CAMPAIGN_WON.png`, `CAMPAIGN_WON_locked.png` |
| 43 | `CAMPAIGN_VETERAN` | Old salt | Win a campaign on Veteran or Legend. | no |  |  |  | `CAMPAIGN_VETERAN.png`, `CAMPAIGN_VETERAN_locked.png` |
| 44 | `CAMPAIGN_LEGEND` | Legendary | Win a campaign on Legend. | no |  |  |  | `CAMPAIGN_LEGEND.png`, `CAMPAIGN_LEGEND_locked.png` |
| 45 | `ALL_HANDS` | All hands on deck | Clear a campaign level together with another person. | no |  |  |  | `ALL_HANDS.png`, `ALL_HANDS_locked.png` |
| 46 | `FROST_SUNK` | Thaw | Sink a frost ship. | no |  |  |  | `FROST_SUNK.png`, `FROST_SUNK_locked.png` |
| 47 | `RETURN_TO_SENDER` | Return to sender | Sink a transport before it puts a soldier ashore. | no |  |  |  | `RETURN_TO_SENDER.png`, `RETURN_TO_SENDER_locked.png` |
| 48 | `KETTLED` | Kettled | Wall in 6 soldiers with one piece. | no |  |  |  | `KETTLED.png`, `KETTLED_locked.png` |
| 49 | `BROADSIDE` | Broadside | Sink 8 ships in one combat phase. | no |  |  |  | `BROADSIDE.png`, `BROADSIDE_locked.png` |
| 50 | `MIND_THE_MINE` | Mind the mine | Sink a ship with one of your sea mines. | no |  |  |  | `MIND_THE_MINE.png`, `MIND_THE_MINE_locked.png` |
| 51 | `DAVY_JONES` | Davy Jones's locker | Sink 300 ships, in all. | no | `ships_sunk` | 0 | 300 | `DAVY_JONES.png`, `DAVY_JONES_locked.png` |
| 52 | `FULLY_RIGGED` | Fully rigged | Take each of the six upgrades at least once. | no | `upgrades_taken_count` | 0 | 6 | `FULLY_RIGGED.png`, `FULLY_RIGGED_locked.png` |
| 53 | `ROYALE_CUT` | Make the cut | Still be in after the first cut of a battle royale begun by 16 players or more. | no |  |  |  | `ROYALE_CUT.png`, `ROYALE_CUT_locked.png` |
| 54 | `ROYALE_FINAL_FIVE` | Final five | Be among the last 5 players left — in Duos, your team among the last 3 teams — in a battle royale begun by 16 players or more. | no |  |  |  | `ROYALE_FINAL_FIVE.png`, `ROYALE_FINAL_FIVE_locked.png` |
| 55 | `ROYALE_WIN` | Last castle standing | Win a battle royale in Solo begun by 16 players or more. | no |  |  |  | `ROYALE_WIN.png`, `ROYALE_WIN_locked.png` |
| 56 | `ROYALE_SIDE_BY_SIDE` | Side by side | Win a battle royale in Duos begun by 16 players or more, both partners still in. | no |  |  |  | `ROYALE_SIDE_BY_SIDE.png`, `ROYALE_SIDE_BY_SIDE_locked.png` |
| 57 | `ROYALE_OUTLASTED` | Survival of the fittest | Outlast 150 players in battle royales, in all. | no | `players_outlasted` | 0 | 150 | `ROYALE_OUTLASTED.png`, `ROYALE_OUTLASTED_locked.png` |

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
| `ALL_TOWERS` | Turmbau zu Babel | Kaufe jeden der zwölf Spezialtürme mindestens einmal. |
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
| `UP_IN_FLAMES` | In Flammen aufgegangen | Verbrenne mit einem Feuerring 4 Mauerblöcke, oder versenke mit einem in der Kampagne 2 Schiffe. |
| `BOO` | Buh! | Öffne mit einem Geist deines Spukturms die umschlossene Burg eines Gegners, oder versenke in der Kampagne mit dem Schlag eines Geistes 2 Schiffe. |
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
| `ROYALE_CUT` | Weiterkommen | Sei nach dem ersten Rauswurf eines Battle Royale mit mindestens 16 Spielern noch dabei. |
| `ROYALE_FINAL_FIVE` | Unter den letzten Fünf | Sei unter den letzten 5 Spielern – in Duos dein Team unter den letzten 3 Teams – in einem Battle Royale mit mindestens 16 Spielern. |
| `ROYALE_WIN` | Letzte Bastion | Gewinne ein Battle Royale in Solo mit mindestens 16 Spielern. |
| `ROYALE_SIDE_BY_SIDE` | Seite an Seite | Gewinnt ein Battle Royale in Duos mit mindestens 16 Spielern, beide noch dabei. |
| `ROYALE_OUTLASTED` | Das Gesetz des Stärkeren | Überdauere in Battle Royales insgesamt 150 Spieler. |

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
| `ALL_TOWERS` | Tour de Babel | Achète chacune des douze tours spéciales au moins une fois. |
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
| `UP_IN_FLAMES` | Parti en fumée | Brûle 4 murs avec un seul Anneau de feu, ou en campagne coule 2 navires avec un seul. |
| `BOO` | Bouh ! | Ouvre le château encerclé d’un rival avec un fantôme de ta Tour hantée, ou en campagne coule 2 navires d’un seul coup de fantôme. |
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
| `ROYALE_CUT` | Passer la coupe | Sois encore en lice après la première coupe d’un battle royale commencé à 16 joueurs ou plus. |
| `ROYALE_FINAL_FIVE` | Les cinq derniers | Sois parmi les 5 derniers joueurs – en Duos, ton équipe parmi les 3 dernières équipes – dans un battle royale commencé à 16 joueurs ou plus. |
| `ROYALE_WIN` | Dernier château debout | Gagne un battle royale en Solo commencé à 16 joueurs ou plus. |
| `ROYALE_SIDE_BY_SIDE` | Côte à côte | Gagne un battle royale en Duos commencé à 16 joueurs ou plus, les deux partenaires encore en lice. |
| `ROYALE_OUTLASTED` | La loi du plus fort | Survis à 150 joueurs dans des battle royales, au total. |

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
| `ALL_TOWERS` | Torre de Babel | Compra cada una de las doce torres especiales al menos una vez. |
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
| `UP_IN_FLAMES` | Pasto de las llamas | Quema 4 muros con un solo Anillo de fuego, o en la campaña hunde 2 barcos con uno. |
| `BOO` | ¡Bu! | Abre el castillo cercado de un rival con un fantasma de tu Torre encantada, o en la campaña hunde 2 barcos con el golpe de un solo fantasma. |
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
| `ROYALE_CUT` | Pasar el corte | Sigue en pie tras el primer corte de un battle royale empezado por 16 jugadores o más. |
| `ROYALE_FINAL_FIVE` | Los cinco últimos | Queda entre los 5 últimos jugadores – en Dúos, tu equipo entre los 3 últimos equipos – en un battle royale empezado por 16 jugadores o más. |
| `ROYALE_WIN` | El último castillo en pie | Gana un battle royale en Solo empezado por 16 jugadores o más. |
| `ROYALE_SIDE_BY_SIDE` | Codo con codo | Ganad un battle royale en Dúos empezado por 16 jugadores o más, los dos todavía en pie. |
| `ROYALE_OUTLASTED` | La ley del más fuerte | Sobrevive a 150 jugadores en battle royales, en total. |

## schinese

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | 破土动工 | 完成一场对局或一个战役关卡。 |
| `FIRST_WIN` | 城堡之王 | 赢得一场对局。 |
| `POCKET` | 零花钱 | 在建造阶段结束时拥有一块飞地：没有城堡的围合领地。 |
| `JUST_IN_TIME` | 千钧一发 | 在没有任何城堡被围合时，用加时方块围合一座。 |
| `FIRST_BREACH` | 咚咚咚 | 用你的射击打开对手一座已围合的城堡。 |
| `READ_THE_MANUAL` | 认真读说明书 | 打开“玩法说明”的每一页。 |
| `FULL_ESTATE` | 四城齐全 | 建造阶段结束时，你岛上的四座城堡全部已围合。 |
| `LAND_GRAB` | 圈地 | 建造阶段结束时拥有150格已围合的领地。 |
| `EMPIRE` | 天下归一 | 建造阶段结束时拥有220格已围合的领地。 |
| `SEAL_OF_APPROVAL` | 盖章认证 | 累计在建造阶段结束时围合200座城堡。 |
| `BIG_BARRAGE` | 地动山摇 | 在一个战斗阶段内摧毁40段城墙。 |
| `LIGHTS_OUT` | 熄灯 | 在一个战斗阶段中你摧毁对手城墙最多，随后该对手失去一条生命。 |
| `DEMOLITION_CREW` | 拆迁队 | 累计摧毁2,500段城墙。 |
| `SEASONED` | 身经百战 | 在所有对手机器人都在5级或更高时赢得一场对局。 |
| `WARLORD` | 军阀 | 在所有对手机器人都在8级或更高时赢得一场对局。 |
| `UNTOUCHABLE` | 毫发无伤 | 不失去一条生命完成一场对局。 |
| `SOLE_SURVIVOR` | 唯一幸存者 | 在最后一回合之前淘汰所有其他人获胜。 |
| `GOOD_NEIGHBOUR` | 好邻居 | 帮队友围合城堡：建造阶段结束时，其城墙中有你的方块。 |
| `IN_GOOD_COMPANY` | 良朋相伴 | 赢得一场组队对局。 |
| `SEASON_TICKET` | 季票 | 打完一整场锦标赛。 |
| `CHAMPION` | 冠军 | 赢得一场锦标赛。 |
| `INVINCIBLE` | 所向无敌 | 一场不输地赢得一场锦标赛。 |
| `SPECIAL_DELIVERY` | 特快专递 | 购买一座特殊塔。 |
| `ALL_TOWERS` | 巴别塔 | 十二种特殊塔每种至少购买一次。 |
| `BIG_BANG` | 大爆炸 | 用大贝尔塔一发摧毁4段城墙，或在战役中一发对船和士兵造成4次命中。 |
| `HEAVYWEIGHT` | 重量级 | 用超级贝尔塔的炮弹摧毁10段城墙，或在战役中用它击沉2艘船。 |
| `ARCHITECT_ZONING` | 城市规划 | 同时拥有3座建筑师，且没有任何格子同时在其中两座的范围内。 |
| `HANDS_FREE` | 看，不用手！ | 用无人机塔的导弹打开对手一座已围合的城堡，或在战役中用它击沉一艘船。 |
| `CHAIN_REACTION` | 连锁反应 | 用闪电塔一击摧毁3段城墙，或在战役中击中3个船和士兵。 |
| `STRAIGHT_THROUGH` | 一穿到底 | 用激光塔一道光束清除3段城墙，或在战役中贯穿3个船和士兵。 |
| `COLD_SHOULDER` | 冷眼相待 | 你的冰霜炮冻结了对手的格子，对手在该建造阶段失去一条生命。 |
| `SWEET_DREAMS` | 美梦 | 用摇篮曲塔一发让3门炮入睡。 |
| `BASS_DROP` | 重低音 | 用低音炮一道声波清除3段城墙，或在战役中击中3个船和士兵。 |
| `ROCK_SOLID` | 坚如磐石 | 同时拥有3座堡垒塔，每座至少覆盖你的2个墙块。 |
| `UP_IN_FLAMES` | 付之一炬 | 用一个火环烧毁4段城墙，或在战役中用一个火环击沉2艘船。 |
| `BOO` | 吓！ | 用闹鬼塔的幽灵打开对手一座已围合的城堡，或在战役中用一个幽灵的一击击沉2艘船。 |
| `TOWERING_VICTORY` | 高塔之胜 | 赢得一场对局或通过一个战役关卡，期间购买了3座特殊塔。 |
| `AMONG_FRIENDS` | 朋友之间 | 与另一位真人同桌，完成一场在线对局或战役关卡。 |
| `TUTORIAL` | 新兵训练 | 完成教程。 |
| `CAMPAIGN_TRAINING` | 初涉海战 | 完成战役训练。 |
| `LEVEL_CLEARED` | 守住海岸 | 通过一个战役关卡。 |
| `CAMPAIGN_WON` | 海上大捷 | 赢得一场战役。 |
| `CAMPAIGN_VETERAN` | 老水手 | 在老兵或传奇难度下赢得一场战役。 |
| `CAMPAIGN_LEGEND` | 传奇 | 在传奇难度下赢得一场战役。 |
| `ALL_HANDS` | 全员就位 | 与另一位真人一起通过一个战役关卡。 |
| `FROST_SUNK` | 解冻 | 击沉一艘冰霜船。 |
| `RETURN_TO_SENDER` | 原路退回 | 在运兵船让士兵登陆之前将其击沉。 |
| `KETTLED` | 瓮中捉鳖 | 用一个方块围住6名士兵。 |
| `BROADSIDE` | 舷侧齐射 | 在一个战斗阶段内击沉8艘船。 |
| `MIND_THE_MINE` | 小心水雷 | 用你的一颗水雷击沉一艘船。 |
| `DAVY_JONES` | 葬身海底 | 累计击沉300艘船。 |
| `FULLY_RIGGED` | 全副武装 | 六种升级每种至少选择一次。 |
| `ROYALE_CUT` | 挺过淘汰 | 在16人或以上开局的大逃杀中，挺过第一次淘汰。 |
| `ROYALE_FINAL_FIVE` | 最后五强 | 在16人或以上开局的大逃杀中，成为最后剩下的5人之一（双人模式中，你的队伍成为最后3队之一）。 |
| `ROYALE_WIN` | 最后的城堡 | 在16人或以上开局的单人大逃杀中获胜。 |
| `ROYALE_SIDE_BY_SIDE` | 并肩作战 | 在16人或以上开局的双人大逃杀中获胜，且两人都未出局。 |
| `ROYALE_OUTLASTED` | 适者生存 | 在大逃杀中累计比150名玩家坚持得更久。 |

## russian

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | Первый камень | Заверши матч или уровень кампании. |
| `FIRST_WIN` | Царь горы | Выиграй матч. |
| `POCKET` | Карманные деньги | Закончи фазу стройки с карманом: огороженной землёй без замка внутри. |
| `JUST_IN_TIME` | В последний момент | Когда ни один замок не огорожен, огороди один фигурой добавочного времени. |
| `FIRST_BREACH` | Тук-тук | Пробей огороженный замок соперника своим выстрелом. |
| `READ_THE_MANUAL` | Читай инструкцию | Открой все страницы раздела «Как играть». |
| `FULL_ESTATE` | Каре замков | Закончи фазу стройки, огородив все четыре замка своего острова. |
| `LAND_GRAB` | Захват земель | Закончи фазу стройки, владея 150 клетками огороженной земли. |
| `EMPIRE` | Да приидет царствие | Закончи фазу стройки, владея 220 клетками огороженной земли. |
| `SEAL_OF_APPROVAL` | Знак качества | Огороди в сумме 200 замков к концу фаз стройки. |
| `BIG_BARRAGE` | Камня на камне | Разрушь 40 стен за одну фазу боя. |
| `LIGHTS_OUT` | Гаси свет | Соперник теряет жизнь после фазы боя, в которой ты разрушил его стен больше всех. |
| `DEMOLITION_CREW` | Бригада сноса | Разрушь в сумме 2 500 стен. |
| `SEASONED` | Бывалый | Выиграй матч, где все боты-соперники уровня 5 или выше. |
| `WARLORD` | Полководец | Выиграй матч, где все боты-соперники уровня 8 или выше. |
| `UNTOUCHABLE` | Неприкасаемый | Заверши матч, не потеряв ни одной жизни. |
| `SOLE_SURVIVOR` | Последний герой | Победи до последнего раунда, выбив всех остальных. |
| `GOOD_NEIGHBOUR` | Добрый сосед | Помоги огородить замок союзника: твои блоки в его стене в конце фазы стройки. |
| `IN_GOOD_COMPANY` | В хорошей компании | Выиграй командный матч. |
| `SEASON_TICKET` | Абонемент | Сыграй турнир до конца. |
| `CHAMPION` | Чемпион | Выиграй турнир. |
| `INVINCIBLE` | Непобедимый | Выиграй турнир, не проиграв ни одного матча. |
| `SPECIAL_DELIVERY` | Особая доставка | Купи особую башню. |
| `ALL_TOWERS` | Вавилонская башня | Купи каждую из двенадцати особых башен хотя бы раз. |
| `BIG_BANG` | Большой взрыв | Разрушь 4 стены одним выстрелом Толстой Берты или в кампании нанеси им 4 попадания по кораблям и солдатам. |
| `HEAVYWEIGHT` | Тяжеловес | Разрушь 10 стен снарядом Огромной Берты или в кампании потопи им 2 корабля. |
| `ARCHITECT_ZONING` | Генплан | Владей сразу 3 Архитекторами так, чтобы ни одна клетка не была в зоне двух из них. |
| `HANDS_FREE` | Смотри, без рук! | Пробей огороженный замок соперника ракетой своей Башни дронов или в кампании потопи ею корабль. |
| `CHAIN_REACTION` | Цепная реакция | Разрушь 3 стены одним ударом Башни молний или в кампании порази 3 цели среди кораблей и солдат. |
| `STRAIGHT_THROUGH` | Навылет | Снеси 3 стены одним лучом Лазерной башни или в кампании пронзи 3 цели среди кораблей и солдат. |
| `COLD_SHOULDER` | Холодный приём | Соперник теряет жизнь в фазе стройки, где твоя Ледяная пушка заморозила его клетку. |
| `SWEET_DREAMS` | Сладких снов | Усыпи 3 пушки одним выстрелом Башни колыбельной. |
| `BASS_DROP` | Бас-дроп | Снеси 3 стены одной волной Сабвуфера или в кампании порази 3 цели среди кораблей и солдат. |
| `ROCK_SOLID` | Как скала | Владей сразу 3 Укреплёнными башнями, каждая поверх не менее 2 твоих блоков стены. |
| `UP_IN_FLAMES` | Сгорело дотла | Сожги 4 стены одним Огненным кольцом или в кампании потопи им 2 корабля. |
| `BOO` | Бу! | Пробей огороженный замок соперника призраком своей Башни с призраками или в кампании потопи одним ударом призрака 2 корабля. |
| `TOWERING_VICTORY` | Башенная победа | Выиграй матч или пройди уровень кампании, купив 3 особые башни. |
| `AMONG_FRIENDS` | Среди друзей | Заверши онлайн-матч или уровень кампании вместе с другим человеком за столом. |
| `TUTORIAL` | Курс молодого бойца | Пройди обучение. |
| `CAMPAIGN_TRAINING` | Морские ноги | Пройди обучение кампании. |
| `LEVEL_CLEARED` | Держи берег | Пройди уровень кампании. |
| `CAMPAIGN_WON` | Победа на море | Выиграй кампанию. |
| `CAMPAIGN_VETERAN` | Морской волк | Выиграй кампанию на уровне «Ветеран» или «Легенда». |
| `CAMPAIGN_LEGEND` | Легендарный | Выиграй кампанию на уровне «Легенда». |
| `ALL_HANDS` | Свистать всех наверх | Пройди уровень кампании вместе с другим человеком. |
| `FROST_SUNK` | Оттепель | Потопи ледяной корабль. |
| `RETURN_TO_SENDER` | Вернуть отправителю | Потопи транспорт, пока он не высадил ни одного солдата. |
| `KETTLED` | В котле | Замуруй 6 солдат одной фигурой. |
| `BROADSIDE` | Бортовой залп | Потопи 8 кораблей за одну фазу боя. |
| `MIND_THE_MINE` | Осторожно, мина! | Потопи корабль одной из своих морских мин. |
| `DAVY_JONES` | К Дейви Джонсу | Потопи в сумме 300 кораблей. |
| `FULLY_RIGGED` | Полное вооружение | Возьми каждое из шести улучшений хотя бы раз. |
| `ROYALE_CUT` | Пройти отсев | Останься в игре после первого отсева в королевской битве, начатой 16 игроками или больше. |
| `ROYALE_FINAL_FIVE` | Последняя пятёрка | Окажись среди 5 последних игроков — в дуэтах твоя команда среди 3 последних команд — в королевской битве, начатой 16 игроками или больше. |
| `ROYALE_WIN` | Последний замок | Выиграй королевскую битву в соло, начатую 16 игроками или больше. |
| `ROYALE_SIDE_BY_SIDE` | Плечом к плечу | Выиграйте королевскую битву в дуэтах, начатую 16 игроками или больше, оба ещё в игре. |
| `ROYALE_OUTLASTED` | Выживает сильнейший | Переживи в королевских битвах в сумме 150 игроков. |

## brazilian

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | Pedra fundamental | Termine uma partida ou um nível da campanha. |
| `FIRST_WIN` | Rei do castelo | Vença uma partida. |
| `POCKET` | Dinheiro de bolso | Termine uma fase de construção com um bolsão: terreno cercado sem castelo. |
| `JUST_IN_TIME` | Na hora H | Sem nenhum castelo cercado, cerque um com a peça da prorrogação. |
| `FIRST_BREACH` | Toc, toc | Abra o castelo cercado de um rival com um dos seus tiros. |
| `READ_THE_MANUAL` | Leia o manual | Abra todas as páginas de Como jogar. |
| `FULL_ESTATE` | Quadra | Termine uma fase de construção com os quatro castelos da sua ilha cercados. |
| `LAND_GRAB` | Corrida por terras | Termine uma fase de construção com 150 casas de terreno cercado. |
| `EMPIRE` | Construtor de impérios | Termine uma fase de construção com 220 casas de terreno cercado. |
| `SEAL_OF_APPROVAL` | Selo de aprovação | Tenha 200 castelos cercados ao fim das fases de construção, no total. |
| `BIG_BARRAGE` | Botar abaixo | Destrua 40 blocos de muralha numa fase de combate. |
| `LIGHTS_OUT` | Apagar as luzes | Um rival perde uma vida após uma fase de combate em que você destruiu mais da muralha dele que qualquer outro. |
| `DEMOLITION_CREW` | Equipe de demolição | Destrua 2.500 blocos de muralha, no total. |
| `SEASONED` | Experiente | Vença uma partida com todos os bots adversários no Nível 5 ou acima. |
| `WARLORD` | Senhor da guerra | Vença uma partida com todos os bots adversários no Nível 8 ou acima. |
| `UNTOUCHABLE` | Intocável | Termine uma partida sem perder nenhuma vida. |
| `SOLE_SURVIVOR` | Único sobrevivente | Vença antes da última rodada eliminando todos os outros. |
| `GOOD_NEIGHBOUR` | Bom vizinho | Ajude a cercar o castelo de um colega de equipe: blocos seus na muralha dele ao fim de uma fase de construção. |
| `IN_GOOD_COMPANY` | Em boa companhia | Vença uma partida em equipe. |
| `SEASON_TICKET` | Sócio-torcedor | Jogue um torneio até o fim. |
| `CHAMPION` | Campeão | Vença um torneio. |
| `INVINCIBLE` | Invencível | Vença um torneio sem perder nenhuma partida. |
| `SPECIAL_DELIVERY` | Entrega especial | Compre uma torre especial. |
| `ALL_TOWERS` | Torre de Babel | Compre cada uma das doze torres especiais pelo menos uma vez. |
| `BIG_BANG` | Big Bang | Destrua 4 blocos de muralha com um tiro da Grande Berta, ou na campanha cause 4 acertos em navios e soldados com um só. |
| `HEAVYWEIGHT` | Peso-pesado | Destrua 10 blocos de muralha com o projétil da Grandíssima Berta, ou na campanha afunde 2 navios com ele. |
| `ARCHITECT_ZONING` | Lei de zoneamento | Tenha 3 Arquitetos ao mesmo tempo, sem nenhuma casa ao alcance de dois deles. |
| `HANDS_FREE` | Olha, sem as mãos! | Abra o castelo cercado de um rival com um míssil da sua Torre de drones, ou na campanha afunde um navio com um. |
| `CHAIN_REACTION` | Reação em cadeia | Destrua 3 blocos de muralha com uma descarga da Torre de raios, ou na campanha atinja 3 navios e soldados. |
| `STRAIGHT_THROUGH` | De lado a lado | Destrua 3 blocos de muralha com um feixe da Torre laser, ou na campanha perfure 3 navios e soldados. |
| `COLD_SHOULDER` | Dar um gelo | Um rival perde uma vida numa fase de construção com uma casa dele congelada pelo seu Canhão de gelo. |
| `SWEET_DREAMS` | Bons sonhos | Ponha 3 canhões para dormir com um tiro da Torre de ninar. |
| `BASS_DROP` | Grave no talo | Destrua 3 blocos de muralha com uma onda do Subwoofer, ou na campanha atinja 3 navios e soldados. |
| `ROCK_SOLID` | Sólido como rocha | Tenha 3 Torres fortificadas ao mesmo tempo, cada uma sobre pelo menos 2 dos seus blocos de muralha. |
| `UP_IN_FLAMES` | Virou fumaça | Queime 4 blocos de muralha com um Anel de fogo, ou na campanha afunde 2 navios com um. |
| `BOO` | Buu! | Abra o castelo cercado de um rival com um fantasma da sua Torre assombrada, ou na campanha afunde 2 navios com o ataque de um só fantasma. |
| `TOWERING_VICTORY` | Vitória monumental | Vença uma partida, ou conclua um nível da campanha, em que você comprou 3 torres especiais. |
| `AMONG_FRIENDS` | Entre amigos | Termine uma partida online ou um nível da campanha com outra pessoa à mesa. |
| `TUTORIAL` | Treinamento básico | Termine o tutorial. |
| `CAMPAIGN_TRAINING` | Marinheiro de primeira viagem | Termine o treinamento da campanha. |
| `LEVEL_CLEARED` | Defenda a costa | Conclua um nível da campanha. |
| `CAMPAIGN_WON` | Vitória no mar | Vença uma campanha. |
| `CAMPAIGN_VETERAN` | Lobo do mar | Vença uma campanha na dificuldade Veterano ou Lenda. |
| `CAMPAIGN_LEGEND` | Lendário | Vença uma campanha na dificuldade Lenda. |
| `ALL_HANDS` | Todos ao convés | Conclua um nível da campanha junto com outra pessoa. |
| `FROST_SUNK` | Degelo | Afunde um navio de gelo. |
| `RETURN_TO_SENDER` | Devolva ao remetente | Afunde um transporte antes que ele desembarque um soldado. |
| `KETTLED` | Encurralados | Cerque 6 soldados com uma só peça. |
| `BROADSIDE` | Bordada | Afunde 8 navios numa fase de combate. |
| `MIND_THE_MINE` | Cuidado com a mina | Afunde um navio com uma das suas minas marítimas. |
| `DAVY_JONES` | Para o fundo do mar | Afunde 300 navios, no total. |
| `FULLY_RIGGED` | A todo pano | Escolha cada uma das seis melhorias pelo menos uma vez. |
| `ROYALE_CUT` | Passar do corte | Continue no jogo após o primeiro corte de um battle royale iniciado por 16 jogadores ou mais. |
| `ROYALE_FINAL_FIVE` | Os cinco finais | Esteja entre os 5 últimos jogadores – em Duplas, sua dupla entre as 3 últimas duplas – num battle royale iniciado por 16 jogadores ou mais. |
| `ROYALE_WIN` | O último castelo de pé | Vença um battle royale em Solo iniciado por 16 jogadores ou mais. |
| `ROYALE_SIDE_BY_SIDE` | Lado a lado | Vençam um battle royale em Duplas iniciado por 16 jogadores ou mais, os dois ainda no jogo. |
| `ROYALE_OUTLASTED` | A lei do mais forte | Sobreviva a 150 jogadores em battle royales, no total. |

## ukrainian

| API name | Name | Description |
| --- | --- | --- |
| `FIRST_MATCH` | Перший камінь | Заверши матч або рівень кампанії. |
| `FIRST_WIN` | Цар гори | Виграй матч. |
| `POCKET` | Кишенькові гроші | Заверши фазу будівництва з кишенею: оточеною землею без замку. |
| `JUST_IN_TIME` | Саме вчасно | Коли жоден замок не оточено, оточи один фігурою додаткового часу. |
| `FIRST_BREACH` | Тук-тук | Відкрий оточений замок суперника одним зі своїх пострілів. |
| `READ_THE_MANUAL` | Читай інструкцію | Відкрий кожну сторінку «Як грати». |
| `FULL_ESTATE` | Каре | Заверши фазу будівництва, коли всі чотири замки твого острова оточені. |
| `LAND_GRAB` | Захоплення земель | Заверши фазу будівництва, тримаючи 150 клітинок оточеної землі. |
| `EMPIRE` | Ціле королівство | Заверши фазу будівництва, тримаючи 220 клітинок оточеної землі. |
| `SEAL_OF_APPROVAL` | Знак якості | Загалом май 200 оточених замків наприкінці фаз будівництва. |
| `BIG_BARRAGE` | Усе вщент | Зруйнуй 40 блоків муру за одну фазу бою. |
| `LIGHTS_OUT` | Гасіть світло | Суперник утрачає життя після фази бою, у якій ти зруйнував більше його муру, ніж будь-хто. |
| `DEMOLITION_CREW` | Бригада зносу | Зруйнуй загалом 2 500 блоків муру. |
| `SEASONED` | Досвідчений | Виграй матч, коли кожен бот-суперник має рівень 5 або вище. |
| `WARLORD` | Воєначальник | Виграй матч, коли кожен бот-суперник має рівень 8 або вище. |
| `UNTOUCHABLE` | Недоторканний | Заверши матч, не втративши жодного життя. |
| `SOLE_SURVIVOR` | Єдиний, хто вижив | Переможи до останнього раунду, вибивши з гри всіх інших. |
| `GOOD_NEIGHBOUR` | Добрий сусід | Допоможи оточити замок товариша по команді: твої блоки в його мурі наприкінці фази будівництва. |
| `IN_GOOD_COMPANY` | У доброму товаристві | Виграй командний матч. |
| `SEASON_TICKET` | Абонемент | Зіграй турнір до кінця. |
| `CHAMPION` | Чемпіон | Виграй турнір. |
| `INVINCIBLE` | Непереможний | Виграй турнір, не програвши жодного матчу. |
| `SPECIAL_DELIVERY` | Особлива доставка | Купи особливу вежу. |
| `ALL_TOWERS` | Вавилонська вежа | Купи кожну з дванадцяти особливих веж хоча б раз. |
| `BIG_BANG` | Великий вибух | Зруйнуй 4 блоки муру одним пострілом Великої Берти або в кампанії завдай ним кораблям і піхотинцям 4 удари. |
| `HEAVYWEIGHT` | Важка вага | Зруйнуй 10 блоків муру снарядом Найбільшої Берти або в кампанії потопи ним 2 кораблі. |
| `ARCHITECT_ZONING` | Містобудівні норми | Май одночасно Архітекторів: 3, і щоб жодна клітинка не була в досяжності двох із них. |
| `HANDS_FREE` | Дивись, без рук! | Відкрий оточений замок суперника ракетою зі своєї Вежі дронів або в кампанії потопи такою ракетою корабель. |
| `CHAIN_REACTION` | Ланцюгова реакція | Зруйнуй 3 блоки муру одним ударом Вежі блискавок або в кампанії вразь ним кораблі й піхотинців: 3 цілі. |
| `STRAIGHT_THROUGH` | Наскрізь | Зруйнуй 3 блоки муру одним променем Лазерної вежі або в кампанії пронизай ним кораблі й піхотинців: 3 цілі. |
| `COLD_SHOULDER` | Холодний прийом | Суперник утрачає життя у фазі будівництва, коли його клітинку заморозила твоя Крижана гармата. |
| `SWEET_DREAMS` | Солодких снів | Приспи 3 гармати одним пострілом Вежі колискової. |
| `BASS_DROP` | Бас-дроп | Зруйнуй 3 блоки муру однією хвилею Сабвуфера або в кампанії вразь нею кораблі й піхотинців: 3 цілі. |
| `ROCK_SOLID` | Як скеля | Май одночасно 3 Укріплені вежі, кожну поверх щонайменше 2 блоків твого муру. |
| `UP_IN_FLAMES` | Згоріло дотла | Спали 4 блоки муру одним Вогняним кільцем або в кампанії потопи ним 2 кораблі. |
| `BOO` | Бу! | Відкрий оточений замок суперника привидом зі своєї Вежі з привидами або в кампанії потопи 2 кораблі одним ударом привида. |
| `TOWERING_VICTORY` | Перемога на висоті | Виграй матч або пройди рівень кампанії, купивши в ньому 3 особливі вежі. |
| `AMONG_FRIENDS` | Серед друзів | Заверши онлайн-матч або рівень кампанії з іншою людиною за столом. |
| `TUTORIAL` | Курс молодого бійця | Пройди навчання. |
| `CAMPAIGN_TRAINING` | Морська хода | Пройди навчання кампанії. |
| `LEVEL_CLEARED` | Утримай берег | Пройди рівень кампанії. |
| `CAMPAIGN_WON` | Перемога на морі | Виграй кампанію. |
| `CAMPAIGN_VETERAN` | Морський вовк | Виграй кампанію на складності «Ветеран» або «Легенда». |
| `CAMPAIGN_LEGEND` | Легендарний | Виграй кампанію на складності «Легенда». |
| `ALL_HANDS` | Свистати всіх нагору | Пройди рівень кампанії разом з іншою людиною. |
| `FROST_SUNK` | Відлига | Потопи крижаний корабель. |
| `RETURN_TO_SENDER` | Повернути відправникові | Потопи транспорт, перш ніж він висадить на берег піхотинця. |
| `KETTLED` | У котлі | Оточи муром 6 піхотинців однією фігурою. |
| `BROADSIDE` | Бортовий залп | Потопи 8 кораблів за одну фазу бою. |
| `MIND_THE_MINE` | Обережно, міна | Потопи корабель однією зі своїх морських мін. |
| `DAVY_JONES` | Скриня Деві Джонса | Потопи загалом 300 кораблів. |
| `FULLY_RIGGED` | Повне оснащення | Візьми кожне з шести покращень хоча б раз. |
| `ROYALE_CUT` | Пройти виліт | Залишися в грі після першого вильоту в королівській битві, яку почали 16 гравців або більше. |
| `ROYALE_FINAL_FIVE` | Остання п’ятірка | Будь серед 5 останніх гравців — у дуетах твоя команда серед 3 останніх команд — у королівській битві, яку почали 16 гравців або більше. |
| `ROYALE_WIN` | Останній замок | Переможи в королівській битві соло, яку почали 16 гравців або більше. |
| `ROYALE_SIDE_BY_SIDE` | Пліч-о-пліч | Переможіть у королівській битві в дуетах, яку почали 16 гравців або більше, обоє ще в грі. |
| `ROYALE_OUTLASTED` | Виживає найсильніший | Переживи в королівських битвах загалом 150 гравців. |
