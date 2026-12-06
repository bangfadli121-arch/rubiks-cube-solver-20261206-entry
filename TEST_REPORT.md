# TEST_REPORT — entry-v10 (Rubik's Cube Solver, 6 Des 2026)

Arsitektur: Two-Phase Kociemba murni TypeScript, 6 instansi (3 orientasi
sumbu × {kubus, invers}), budget node count (tanpa wall clock).

## Hasil utama (practice set, kit checker resmi `score.mjs`)

| | v10 | v8 (live) |
|---|---|---|
| **Skor latihan** | **726.090** | 716.323 |
| Rata-rata langkah | 18,60 | 19,10 |
| Langkah per kubus | 19,19,19,19,19,19,19,18,19,16 | 19,20,19,19,19,19,20,18,19,16 |
| Runtime seluruh set | ~50 dtk | ~18 dtk |

**v10 mengalahkan v8 sebesar 9.767 poin.** Perbaikan: i002 20→19,
i007 20→19. i010 16 (sama dengan v8). Semua 10 solusi valid menurut
checker kit.

## Verifikasi

- **Determinisme:** 2 run `main.ts` pada practice set menghasilkan
  `solution.txt` yang byte-identik (`diff -r` kosong).
- **Runtime:** ~50 dtk total (tabel + pencarian) < 60 dtk. Throughput
  terukur ~1,5–1,65 jt node/dtk.
- **Repo:** 42.579 byte (6 file) — jauh di bawah batas 1 MiB.
- **Tabel:** build ~3 dtk (2,8–3,2 dtk standalone; 4,98 dtk saat mesin
  berbeban), RAM tabel ~9,8 MB, heap ~11 MB, RSS ~131 MB (< 512 MB).
  Target spek "<150 ms" TIDAK tercapai — angka spek salah; yang benar
  ~3 dtk untuk 5 tabel pruning + 6 tabel move (total ~10,3 MB).
  Pruning max depths terisi penuh: 9/9/9/14/12 (sama dengan v8).
- **Self-test** (`v10-test/selftest.mjs`): 20 pass, 0 fail — model kubus
  vs kit (500 sekuens), round-trip facelets (200), koordinat (20.000
  state), move tables vs model (300 sekuens), rotasi (200 scramble).
- **Solve test** (`v10-test/solvetest.mjs`): 8 pass, 0 fail — kubus
  mudah (0/1/3/4 langkah), i001, resume pola-sama 2x identik,
  chunked vs sekali jalan panjang best sama, 5 scramble acak valid.
- **Invers** (`v10-test/invtest.mjs`): 2 pass, 0 fail — round-trip
  facelets + inversi (20 kubus acak), i001 via invers → 19 langkah,
  solusi terverifikasi kit.

## Benchmark spek: 10 acakan 18-langkah

`v10-test/bench10.mjs` (seed 20261206, 7M node/kubus, 6 sumbu):
**10/10 terselesaikan, rata-rata 17,30 langkah**, total waktu 58,9 dtk
(pencarian saja; kubus 18-langkah lebih berat dari practice set).

## 100 scramble acak (16–18 langkah, seed 20261206)

`v10-test/validate100.mjs` (base 2M node/kubus, 6 sumbu):
**100/100 terselesaikan pada base grant, 0 butuh hard grant,
0 solusi tidak valid.** Panjang solusi: rata-rata 17,18, min 9,
median 18, max 20. Max node/kubus 2M.

## Temuan penting selama build

1. **Bug rotasi (fatal, sudah diperbaiki).** Rotasi facelet + re-parse
   (`fromFaceletsLoose`) menghasilkan kubie TIDAK VALID (paritas
   corner/edge tidak cocok: 0 vs 1) karena center ikut berpindah —
   sumbu rotasi tidak pernah menemukan solusi sama sekali (best tetap
   22). Perbaikan: rotasi + **relabel warna** (`faceMap`) agar center
   kembali standar, lalu parse dengan `fromFacelets`; solusi dipetakan
   balik dengan `mapMovesBack`. Setelah perbaikan, sumbu rotasi
   menemukan solusi (i006 orig:A → 19 langkah pada 500k node).
2. **Kubus invers adalah tuas terbesar.** i001: kubus asli mentok 20
   (habis, L1≤13; L1=14 dicoba: 90M node, tetap 20), kubus invers
   menemukan 19 pada <500k node. v8 hampir pasti mendapat 19-nya dari
   invers.
3. **Alokator worst-first > gain poin.** Alokator gain marjinal membuat
   kubus 21 langkah kelaparan (gain 21→20 < gain 20→19) sementara
   kubus 18 langkah disiram budget. Worst-first (best terbesar dulu):
   6 sumbu 667.388 → 687.565 (1 sumbu) → 712.089 (6 sumbu, rotasi
   rusak) → **726.090** (6 sumbu, rotasi diperbaiki).
4. **L1=14 tidak membantu.** i001 dengan MAX_L1=14: 90M node, tetap 20.
   Plafon bukan di kedalaman phase-1, melainkan di keragaman instansi
   (rotasi + invers).
5. **Solusi terbaik ditemukan dini.** i001 (asli/invers): best final
   tercapai dalam 500k node pertama; sisa node hanya untuk membuktikan
   tidak ada yang lebih baik (exhaustion 6–7M). Karena itu alokasi
   merata ke 6 instansi lebih efektif daripada pendalaman 1 instansi.

## Batasan yang diketahui

- Throughput ~1,6 jt node/dtk (jauh di bawah klaim v8 ~12–17 jt/dtk,
  yang tidak bisa direproduksi dari angka yang tercatat). Budget total
  70M node ≈ 47 dtk pencarian + ~3 dtk tabel ≈ 50 dtk — masih aman
  di bawah 60 dtk, tapi tanpa banyak margin bila CPU grader lebih
  lambat dari VM ini.
- Chunked vs sekali jalan dapat menemukan solusi berbeda dengan panjang
  sama (urutan drain antrean pending). Determinisme yang dijamin adalah
  pola panggilan yang sama → hasil sama (terverifikasi 2x).
- Tabel pruning di-generate saat startup (bukan disimpan di repo);
  klaim spek "<150 ms" tidak realistis untuk tabel sebesar ini.
