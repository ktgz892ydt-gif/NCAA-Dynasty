# Schools on the Leaders tab

Unmarked schools in the Team column are confirmed. Select **Inferred** beside a likely school to see why it was suggested. Rows without enough evidence display **Unverified**. Select a heading to sort, then select it again to reverse the order. Unknown values sort last in either direction. The rank column retains the original row number or the tied rank for tackles for loss.

## Coverage

These counts cover recorded rows. Players can appear in several categories. Tackles for loss reuses Defense and is counted only once.

| Season | Confirmed | Inferred | Unverified | Total |
| --- | ---: | ---: | ---: | ---: |
| 2026 | 1,424 | 66 | 526 | 2,016 |
| 2027 | 2,111 | 0 | 42 | 2,153 |

The confirmed totals include 1,405 schools added in the 2026 card review and 1,711 in 2027.

Every captured passing, rushing, receiving, kicking and punting row has a school in both seasons. Gaps are confined to these categories.

| Season | Category | Confirmed | Limit |
| --- | --- | ---: | --- |
| 2026 | Defense | 52 of 400 | The selection often advanced before the logo loaded. The name, logo and background can change in different frames. |
| 2026 | Kick return | 81 of 313 | Each still shows just one selected player's card. |
| 2026 | Punt return | 11 of 23 | Two stills show two selected players. Some other players appear on other lists. |
| 2027 | Blocking | 338 of 369 | Some transcribed rows could not be matched reliably to distinct cards. |
| 2027 | Kick return | 254 of 265 | Some names and stats appear merged or duplicated. |

## Inferred schools in 2026 Defense

The [inference log](../data/seasons/2026/inputs/leader-inferences.csv) identifies the player row and the zero-based name frame in each of two recordings. During the fast scroll in these recordings, the card background usually changed two frames after the lettering. The review compared the surname color at the listed frame with the background two frames later, using cards with verified schools as references.

- **Colors** covers 44 rows. Both passes pointed to the same distinctive school colors. At least five of the six closest reference cards in each pass shared that school. Similar colors and the delay between name and background changes can still cause mistakes.
- **Roster** covers 22 rows. The colors were consistent with a matching 2027 card, even when other schools shared those colors. The review used details such as name, hometown, position and jersey number. The last two columns point to the later card. A transfer could invalidate the match.

For example, J.Hayden appears in frames 159 and 276 of the two 2026 passes. The 2027 Purdue card in frame 4662 also shows JoJo Hayden, number 0 from Joliet, Illinois. Purdue remains inferred for 2026. D.Moon has independent same-season evidence for Western Michigan and remains confirmed.

The build stores the suggested school and basis in `teamInference` and leaves `team` empty. Ask Dynasty includes the label in player results and restricts school-specific queries to confirmed schools. To confirm a suggestion, move it from the inference log to the verified school CSV with its new evidence. The build rejects overlapping entries.

## Evidence and rebuilding

The [2026 review](../data/seasons/2026/inputs/leader-schools.csv) and [2027 review](../data/seasons/2027/inputs/leader-schools.csv) contain additions to the original team labels. The source names refer to the local recordings and photos under `2026/Individual Stats`, `2026/Game Video` and `2027`. The video frame is the zero-based index in decoded order. A still has an empty frame field.

The review combined text recognition, school logo matching and visual checks of cards, nearby frames and repeated passes. Position, stat lines and recording order helped disambiguate abbreviated or misread names. A 2026 returner could also be matched to another category in that season when the abbreviated name, position, games played and nonzero snap count matched and identified one school. In that case the source points to the supporting card. A later season alone cannot establish a school.

For future seasons, add an optional `data/seasons/<year>/inputs/leader-schools.csv` with the same header. Use the one-based row in the original category before interactive sorting. The season build checks the name, position, recorded sort statistic and value, validates the school against that season's teams and rejects attempts to overwrite an existing label. Rebuild the season after editing the CSV. For new recordings, pause on each selected player until the school logo and name settle.

## Repeat review

The 2026 Defense card for Domanick Moon in `IMG_5215.MOV` frame 697 matches Western Michigan’s linebacker in `IMG_5416.MOV` frame 2280 by full name, position, number 47, class and archetype. The Defense row also supplies the tackles for loss list.

In 2027, seven blocking and three kick return cards provided new schools. Nine of these rows had names merged with adjacent rows. The [card corrections](../data/seasons/2027/inputs/corrections.json) retain the original names and stat lines for comparison. The build applies each correction only after checking its matching school CSV entry and recorded values. Two cards also resolve statistics.

- Oregon State’s W.Larkins played 860 snaps. The original row had no snap count.
- Kentucky’s J.Patterson had 7 returns for 208 yards, averaging 29.7 yards. The original transcription read 71 returns.

Duke’s C.Dorris and James Madison’s D.Rawls both recorded 888 snaps and five sacks. Their positions and the order of the cards distinguish them. The C.Hix card matches 53 snaps in the source of kick return row 110. Row 109 has a different snap count and remains unverified. A school is assigned only once per confirmed card within a category.

## 2027 transcription issues to review

Some additional records appear to duplicate other rows. Review these entries before using the lists to count players or total their production.

- In `IMG_5611.MOV`, kick return rows 2 and 3 show R.Brockel and R.Brockelge with 21 returns for 563 yards. The matching card shows R.Brockel of Utah State.
- In the same video, rows 112 and 113 list K.Carnegie and K.Catnegie with 13 returns for 351 yards. The matching card shows K.Carnegie of Northern Illinois.
- Rows 202 and 203 list T.Acho and T.Achotte with 242 yards. The Georgia card supports T.Acho with 9 returns. The other row lists 93.
- In `IMG_5607.MOV`, Rutgers lineman D.Senda appears to have 818 snaps. Blocking row 33 lists 8,184.
