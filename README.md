# Spriteling Arena

Game arena plush 3D isometric auto-battler roguelite, dibangun dengan React + Three.js + Vite + Tailwind CSS. Karakter plush bertarung otomatis di arena; pemain memilih dan mengustomisasi karakter, lalu mengatur build lewat level up, toko, equipment, dan sinergi antar-wave.

## Fitur

- Menu utama dengan Quick Battle dan Customize & Play
- Studio kustomisasi dan pilih karakter
- Battle 3D isometric dengan HUD (HP, wave, gold, skill)
- Sistem wave dan boss
- Level up dengan pilihan upgrade
- Toko equipment, inventory, dan sinergi equipment
- Skill karakter termasuk ultimate
- Save system: run yang sedang berjalan bisa dilanjutkan (Continue), plus records persisten

## Menjalankan lokal

Repo ini memakai Bun (ada `bun.lock`):

```bash
bun install
bun run dev
```

Dev server jalan di port 3000. Script lain:

```bash
bun run build    # typecheck (tsc --noEmit) lalu vite build ke dist/
bun run preview  # pratinjau hasil build
bun run lint     # typecheck saja
bun run test     # tes unit combat engine + sistem (node:test via tsx)
```

Tidak butuh API key atau server backend; game berjalan sepenuhnya di browser.

## Struktur src

```
src/
  App.tsx                  # akar aplikasi, mengatur fase game dan modal
  main.tsx                 # entry point React
  index.css                # Tailwind + token tema
  components/              # UI: MainMenu, BattleHUD, CustomizationStudio,
                           # ShopModal, LevelUpModal, EquipmentInventoryModal, dll.
  game/
    combatEngine.ts        # mesin combat: unit, proyektil, wave, ekonomi, level up
    saveSystem.ts          # simpan/muat run dan records
    types.ts               # tipe bersama game
    audio.ts               # audio game
    data/                  # data karakter, musuh, wave, boss, equipment,
                           # sinergi, skill, upgrade, ekonomi, progresi
    scene/                 # renderer Three.js: arena, mesh/rig plush, VFX, tekstur
    combatEngine.test.ts   # tes combat engine
    phase2.test.ts         # tes ekonomi, equipment, sinergi, save, boss
```
