# Schools on the Leaders tab

The Team column uses the school shown on the selected player's card. Rows without enough evidence display **Unverified**. Select a heading to sort, then select it again to reverse the order. Unknown values sort last in either direction. The rank column retains the original row number or the tied rank for tackles for loss.

## Coverage

These counts cover recorded rows. Players can appear in several categories. Tackles for loss reuses Defense and is counted only once.

| Season | Rows with a school | Added in the card review | Still unverified |
| --- | ---: | ---: | ---: |
| 2026 | 1,423 of 2,016 | 1,404 | 593 |
| 2027 | 2,101 of 2,153 | 1,701 | 52 |

Every captured passing, rushing, receiving, kicking and punting row has a school in both seasons. Gaps are confined to these categories.

| Season | Category | Rows with a school | Limit |
| --- | --- | ---: | --- |
| 2026 | Defense | 51 of 400 | The selection often advanced before the logo loaded. The name, logo and background can change in different frames. |
| 2026 | Kick return | 81 of 313 | Each still shows just one selected player's card. |
| 2026 | Punt return | 11 of 23 | Two stills show two selected players. Some other players appear on other lists. |
| 2027 | Blocking | 331 of 369 | Some transcribed rows could not be matched reliably to distinct cards. |
| 2027 | Kick return | 251 of 265 | Some names and stats appear merged or duplicated. |

## Evidence and rebuilding

The [2026 review](../data/seasons/2026/inputs/leader-schools.csv) and [2027 review](../data/seasons/2027/inputs/leader-schools.csv) contain additions to the original team labels. The source names refer to the local recordings and photos under `2026/Individual Stats` and `2027`. The video frame is the zero-based index in decoded order. A still has an empty frame field.

The review combined text recognition, school logo matching and visual checks of cards, nearby frames and repeated passes. Position, stat lines and recording order helped disambiguate abbreviated or misread names. A 2026 returner could also be matched to another category in that season when the abbreviated name, position, games played and nonzero snap count matched and identified one school. In that case the source points to the supporting card. No school carries over from another season.

For future seasons, add an optional `data/seasons/<year>/inputs/leader-schools.csv` with the same header. Use the one-based row in the original category before interactive sorting. The season build checks the name, position, recorded sort statistic and value, validates the school against that season's teams and rejects attempts to overwrite an existing label. Rebuild the season after editing the CSV. For new recordings, pause on each selected player until the school logo and name settle.

## 2027 transcription issues to review

This update preserves the original names, rows and statistics. Review these entries before using the lists to count players or total their production.

- In `IMG_5611.MOV`, kick return rows 2 and 3 show R.Brockel and R.Brockelge with 21 returns for 563 yards. The matching card shows R.Brockel of Utah State.
- In the same video, rows 112 and 113 list K.Carnegie and K.Catnegie with 13 returns for 351 yards. The matching card shows K.Carnegie of Northern Illinois.
- Rows 202 and 203 list T.Acho and T.Achotte with 242 yards. The Georgia card supports T.Acho with 9 returns. The other row lists 93.
- In `IMG_5607.MOV`, Rutgers lineman D.Senda appears to have 818 snaps. Blocking row 33 lists 8,184.
