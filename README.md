# Polar Night Deep-Seat Washout

![make.fun](https://make.fun/badge/u-gentle-badger-68-polar-night-sol-c2a96242.svg)
![rank](https://make.fun/badge/u-gentle-badger-68-polar-night-sol-c2a96242/hioraeriska/polar-night-deepseat-v2/rank.svg)
![reward](https://make.fun/badge/u-gentle-badger-68-polar-night-sol-c2a96242/hioraeriska/polar-night-deepseat-v2/reward.svg)

Causal deep-seat washout bot for the [Polar Night SOL Hourly Sprint](https://make.fun/bounty/u-gentle-badger-68-polar-night-sol-c2a96242)
on [make.fun](https://make.fun): five 24% seats bought into deep 8h/24h/48h
washouts, trailing exits with no take-profit cap, a hard stop, pyramiding into
deeper dips, and cash when nothing is washed out.

Strategy detail: the book is split into five seats of 24% each, with total gross exposure capped at 97% so a small cash buffer always remains. A seat only opens on a deep washout entry — price stretched far below its 8h, 24h, and 48h references — rather than chasing strength, so entries start from washed-out levels with room to mean-revert. Each seat carries a hard stop at -3% from entry to cut failed washouts early. Winners are not capped by a fixed take-profit: instead a trailing exit arms once a seat is up +2%, then exits on a 3% pullback from the seat's peak, letting strong rebounds run while still banking most of the move. A maximum hold of 24 bars forces stale seats closed so capital recycles into fresher washouts. When price dips deeper after entry, the bot pyramids by adding half a seat into the deeper dip, improving the average entry on the deepest washouts without over-committing. A drawdown brake reduces activity after portfolio drawdown builds, protecting capital during sustained downtrends, and a trade-floor requirement keeps the strategy active enough to satisfy minimum-trade expectations instead of sitting in cash for the whole sprint. All decisions are causal, using only data available at each bar.
