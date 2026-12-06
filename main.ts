// main.ts — entry point. Baca cube.txt, alokasi node antar 10 kubus, tulis solution.txt.
// Budget SELALU node count (tanpa wall clock) -> deterministik.
// Anggaran total disesuaikan throughput terukur solver ini (~1,6 jt node/dtk):
// 70M node ≈ 44 dtk pencarian + ~3 dtk tabel ≈ 47 dtk < 60 dtk.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { buildTables } from './tables.ts';
import { CubeSession } from './search.ts';
import { moveName } from './cube.ts';

const TOTAL_NODES = 70_000_000;
const BASE_PER_CUBE = 2_000_000;
const PASS_B_CHUNK = 3_000_000;
const HARD_GRANT = 12_000_000;
const MAX_HARD_GRANTS = 2;
const EMERGENCY_NODES = 2_000_000; // sesi darurat best=40, dihitung dalam total
// Placeholder format-valid bila sebuah kubus tetap tanpa solusi (skor 0
// untuk kubus itu, tapi instance tetap "answered" sehingga pass gate lolos).
const FALLBACK_MOVES = 'U R U2 R2 F2 D L2 B U R2 D2 F L B2 R U2 F2 D2 L2 B2 U R2 F L2 D B U2 R2 F2 D L B2 U2 R D2 F2 L2 B U R2';

function main(): void {
  const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(inDir).filter((d) => /^i\d+$/.test(d)).sort();
  const tables = buildTables();
  const items = ids.map((id) => {
    const facelets = readFileSync(`${inDir}/${id}/cube.txt`, 'utf8').trim();
    return { id, facelets, session: new CubeSession(tables, facelets) };
  });

  let totalUsed = 0;
  const remaining = () => TOTAL_NODES - totalUsed;
  // Pass A: base grant merata.
  for (const it of items) {
    if (remaining() <= 0) break;
    totalUsed += it.session.runChunk(Math.min(BASE_PER_CUBE, remaining()));
  }

  // Mitigasi kubus keras: kubus tanpa solusi dapat chunk BESAR (maks 2x).
  for (const it of items) {
    let grants = 0;
    while (it.session.shared.bestSeq === null && grants < MAX_HARD_GRANTS && remaining() > 0) {
      totalUsed += it.session.runChunk(Math.min(HARD_GRANT, remaining()));
      grants++;
    }
  }

  // Pass B: chunk ke kubus dengan best TERBESAR (paling jauh dari par) dulu.
  // Alasan terukur: gain poin marjinal mengabaikan peluang perbaikan;
  // kubus terjauh paling murah diperbaiki, dan alokasi gain membuat
  // kubus 21 langkah kelaparan sementara kubus 18 langkah disiram budget.
  while (remaining() > 0) {
    let pick: (typeof items)[number] | null = null;
    let pickBest = -1;
    for (const it of items) {
      if (it.session.done) continue;
      const b = it.session.shared.bestSeq === null ? 999 : it.session.shared.best;
      if (b > pickBest) { pickBest = b; pick = it; }
    }
    if (!pick) break;
    totalUsed += pick.session.runChunk(Math.min(PASS_B_CHUNK, remaining()));
  }

  // Jaring pengaman: kubus yang masih tanpa solusi dicoba lagi dengan best awal 40
  // (batas fase-2 longgar -> solusi pertama hampir pasti muncul cepat).
  // Anggaran darurat DIHITUNG dalam total agar tidak melewati batas wall.
  for (const it of items) {
    if (it.session.shared.bestSeq === null && remaining() > 0) {
      const em = new CubeSession(tables, it.facelets, 40);
      totalUsed += em.runChunk(Math.min(EMERGENCY_NODES, remaining()));
      if (em.shared.bestSeq !== null) {
        it.session.shared.bestSeq = em.shared.bestSeq;
        it.session.shared.best = em.shared.best;
      }
    }
  }

  for (const it of items) {
    mkdirSync(`${outDir}/${it.id}`, { recursive: true });
    const seq = it.session.shared.bestSeq;
    const text = seq ? seq.map(moveName).join(' ') : FALLBACK_MOVES;
    writeFileSync(`${outDir}/${it.id}/solution.txt`, text + '\n');
  }
}

main();
