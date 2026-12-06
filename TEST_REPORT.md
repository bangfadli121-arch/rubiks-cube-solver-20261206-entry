# TEST_REPORT — entry-v8

Solver two-phase Kociemba dari nol (6 instansi 3 sumbu × {cube, inverse},
synchronised iterative deepening phase-1, bounded phase-2 IDA*, alokasi
budget per kubus dengan mitigasi kubus keras). Semua tes memakai kit checker
resmi (`node score.mjs`) atau model Cube kit (`kit/program/scorer/checker/cube.mjs`,
independen dari `entry-v8/cube.ts`).

## 1. Skor latihan (practice set kit) — TARGET TERCAPAI

Official scorer: **716.323** (total points 7163,2; avg 716,3; avg moves 18,80),
10/10 valid.

| kubus | par | langkah | poin |
|---|---|---|---|
| i001 | 16 | 19 | 767,3 |
| i002 | 14 | 20 | 592,0 |
| i003 | 15 | 19 | 698,6 |
| i004 | 14 | 19 | 634,3 |
| i005 | 16 | 19 | 767,3 |
| i006 | 14 | 19 | 634,3 |
| i007 | 16 | 20 | 712,0 |
| i008 | 15 | 18 | 755,6 |
| i009 | 15 | 19 | 698,6 |
| i010 | 15 | 16 | 903,1 |

Panjang **persis v5** (19,20,19,19,19,19,20,18,19,16). Runtime ~18 dtk di VM
ini (bangun tabel ~1,4 dtk + search ~16,5 dtk); budget 250M node total
(25M/kubus), throughput ~12–17 jt node/dtk.

## 2. Determinisme

Dua run `main.ts` penuh (kode final) ke direktori berbeda: `diff -r` bersih —
**byte-identik**. Tidak ada pembacaan wall clock di mana pun; semua budget
adalah node count.

## 3. Unit / selftest

- `cube.ts`: 500 sekuens acak cross-check vs model Cube kit (round-trip
  facelet, invers, perkalian, rotasi, composed move, nama move) — lolos.
  Dua bug ditemukan dan diperbaiki selama selftest: rotasi tidak bisa dibangun
  lewat `fromFacelets` (center berpindah) dan arah konjugasi yang benar
  adalah `s⁻¹·c·s`.
- `tables.ts`: tabel pruning BFS terisi penuh (0 unvisited); maks
  pTwistSlice 9, pFlipSlice 9, pTwistFlip 9, pCornSlice 14, pEdgeSlice 12.
  Dua bug diperbaiki: daftar move phase-2 dan ranking kombinasi slice
  (solved harus 0, bukan 494).
- `search.ts`: resume diuji langsung (lihat §5).

## 4. 100 scramble acak (seed 20261206, 16–18 langkah)

**100/100 terselesaikan dan valid** menurut model Cube kit. Panjang solusi:
min 10, mean 17,16, maks 20. Distribusi solusi pertama (kode final):
median 115.322 node, terburuk #27 di 7.472.418 node, 0 kubus di atas 10M
dalam set ini.

## 5. Kubus keras + mitigasi — TERBUKTI

Kubus keras ditemukan lewat scan seed lain: **seed 20261207 #36**,
scramble `R B2 U' L' D B2 U2 B' L' R2 B U L D' R2 L2 F B`.
Solusi pertama baru muncul di **17.112.483 node** (di atas ambang 10M),
panjang 20. Single shot 25M (base grant entry) menyelesaikannya — jadi
dalam budget entry, kubus ini selesai di fase A.

Tes mitigasi (set = kubus keras + practice i001–i009, base grant kecil
1,5M, chunk 3M, hard grant 12M, total 40M): **10/10 solved, terverifikasi
model kit**. Kubus keras mengambil tepat **1 hard grant** (1,5M + 3M + 3M +
12M = 19,5M node), selesai 20 langkah. Tanpa grant besar, kubus ini tidak
akan selesai dalam budget 40M (butuh 17,1M untuk solusi pertama).

Resume eksak: sesi yang dijalankan dalam chunk 1M sampai 10M total
memberikan hasil **identik** dengan sekali jalan 10M — (best, nodes, L, k, d)
cocok persis untuk i003 dan i007 (best 20, nodes 10.000.000). Dua bug resume
ditemukan dan diperbaiki selama pengujian ini: (1) `startPair` me-reset DFS
ke akar pasangan (L,k) di setiap `runChunk` — chunk mengulang enumerasi
pasangan yang sedang berjalan (bug yang sama dengan v7); diperbaiki dengan
flag `inPair` + `ensurePair`; (2) kandidat yang phase-2-nya terpotong batas
chunk diproses dua kali — diperbaiki dengan antrean `pending` (kandidat
disimpan dan dicoba ulang di awal chunk berikut, bukan di-enumerasi ulang).
Pengukuran: 0 phase-2 abort dalam tes resume (phase-2 jarang terpotong;
`pending` adalah jaring pengaman).

## 6. Batas repo & runtime

Repo `entry-v8/`: **~45 KB** (6 file: main.ts, cube.ts, tables.ts,
search.ts, README.md, LICENSE, TEST_REPORT.md) — jauh di bawah 1 MiB.
Runtime set latihan ~18 dtk di VM ini (batas 60 dtk; sandbox 1 CPU lebih
lambat tapi margin ~3x).

## 7. Catatan desain

- `par` TIDAK diketahui program saat grading (hanya ada di reference, bukan
  di /input). Alokator memakai estimasi par = 15 untuk semua kubus (tengah
  14–16). Ini hanya memengaruhi prioritas dan early-exit, dan aman: kubus
  yang sudah di cap-nya selalu berhenti; kubus par-16 di 16 langkah hanya
  terus mencari 15 (tidak pernah kekurangan budget).
- Plafon two-phase terkonfirmasi lagi: skor latihan v8 = v5 = 716.323.
  Yang baru di v8 vs v5 adalah mitigasi kubus keras (alokasi + resume eksak),
  bukan skor yang lebih tinggi.

## Verdict

**v8 layak menggantikan v5 sebagai entri live**: skor latihan identik
716.323, runtime sebanding (~18 dtk vs 15,6 dtk), deterministik, 100/100
scramble acak selesai, dan kubus keras (17,1M node ke solusi pertama)
terbukti tertangani dalam budget entry — risiko yang tidak dimiliki v5.
