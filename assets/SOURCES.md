# Generated assets

Every file in `assets/` that was not made by code. Prompts are copied exactly as they were sent.

| File | Tool and model | Prompt | Date |
|---|---|---|---|
| `textures/stained_south.webp` | Higgsfield, GPT Image 2.6 (`gpt_image_2_6`), 2k, high quality, 5:4; second of two variants (job 58ad4a16). Then by code: white area outside the arch made transparent, resized to 2048 × 1638, WebP quality 86. | Flat, perfectly front-on, orthographic design of an original art nouveau stained glass window with a round-arched top, the glass design filling the entire image edge to edge, glowing as if lit from behind by evening sun. Motif: a rising thermal spring. At the top center a radiant golden sun medallion with fine rays; below it slender water-lily stems and broad lily pads rising in flowing whiplash curves from rippling water bands; blossoms in amber, rose and cream; dragonflies; background glass in turquoise, deep cobalt and emerald with subtle streaky color variation and tiny bubbles in the cathedral glass. Every glass piece outlined by dark lead came lines of varying width. A border of small square jewel panes runs around the edge. Symmetrical, elegant, 1910 Central-European spa style. No text, no people, no birds, no animals other than dragonflies, no wall, no frame, no perspective, no reflections, no shadows: a pure flat window design. | 14 Dec 2026 |
| `textures/stained_north.webp` | Higgsfield, GPT Image 2.6 (`gpt_image_2_6`), 2k, high quality, 5:4; second of two variants (job 3db06658). Then by code: white area outside the arch made transparent, resized to 2048 × 1638, WebP quality 86. | Flat, perfectly front-on, orthographic design of an original art nouveau stained glass window with a round-arched top, the glass design filling the entire image edge to edge, glowing as if lit from behind at dusk. Motif: music and water. Tall stylized organ pipes rise like reeds from the bottom center, a fountain spray opens above them into a fan of curving droplets, framed by peacock-feather eyes in teal and gold; at the top a pale crescent moon and a few stars in deep violet-blue glass fading to rose and amber near the bottom. Every glass piece outlined by dark lead came lines of varying width; textured cathedral glass with streaky color variation and small bubbles. A border of small rectangular jewel panes around the edge. Symmetrical, elegant, 1910 Central-European spa style. No text, no people, no birds, no wall, no frame, no perspective, no reflections, no shadows: a pure flat window design. | 14 Dec 2026 |
| `audio/music_hall.mp3` | Higgsfield, ElevenLabs Music v2.5 (`elevenlabs_music_v2_5`), 180 s, instrumental (job 5b5ed2aa). Unchanged: 128 kbit/s MP3, 44.1 kHz stereo, −16.1 LUFS integrated, true peak −1.3 dBFS. | Slow, warm, dreamy ambient instrumental for quietly exploring an abandoned art nouveau thermal spa at golden hour. Soft felt piano with long sustain, a distant glassy celesta motif, warm low string pads and a gentle bowed bass, lots of space and soft hall reverb, sparse notes with long pauses. Melancholic but comforting, nostalgic, with a faint hint of mystery. Around 60 BPM, D minor drifting to F major and back. No drums, no percussion, no vocals, no sudden changes, steady low volume; the end flows back into the start so it can loop. | 14 Dec 2026 |

## Baked light (made by our own tools, no outside source)

Licence: ours, like the code. Bake again after changing the hall (see AGENTS.md, "Baked light").

| File | How it was made | Prompt | Date |
|---|---|---|---|
| `lightmaps/greatHall/lamps-0.m.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `lamps` (all lamps at full power, direct and bounced), page 0: the multiplier M of the RGBM encoding (lossless grey WebP). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/lamps-0.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `lamps` (all lamps at full power, direct and bounced), page 0: the colour part of the RGBM encoding (WebP quality 92). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/lamps-1.m.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `lamps` (all lamps at full power, direct and bounced), page 1: the multiplier M of the RGBM encoding (lossless grey WebP). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/lamps-1.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `lamps` (all lamps at full power, direct and bounced), page 1: the colour part of the RGBM encoding (WebP quality 92). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/lightmap.json` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. what the baked light is: geometry fingerprint, pages, layers, encoding ranges, sun and sky at the bake. | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/probes.json` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light probes: 10 x 5 x 16 points, 9 spherical-harmonic numbers of r, g, b per point and layer (float32). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sky-0.m.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sky` (light of the photographed sky `golden_hour` through grimy glass, `b.bake.glass` 0.35 of it, direct and bounced), page 0: the multiplier M of the RGBM encoding (lossless grey WebP). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sky-0.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sky` (light of the photographed sky `golden_hour` through grimy glass, `b.bake.glass` 0.35 of it, direct and bounced), page 0: the colour part of the RGBM encoding (WebP quality 92). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sky-1.m.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sky` (light of the photographed sky `golden_hour` through grimy glass, `b.bake.glass` 0.35 of it, direct and bounced), page 1: the multiplier M of the RGBM encoding (lossless grey WebP). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sky-1.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sky` (light of the photographed sky `golden_hour` through grimy glass, `b.bake.glass` 0.35 of it, direct and bounced), page 1: the colour part of the RGBM encoding (WebP quality 92). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sun-0.m.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sun` (sunlight after at least one bounce), page 0: the multiplier M of the RGBM encoding (lossless grey WebP). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sun-0.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sun` (sunlight after at least one bounce), page 0: the colour part of the RGBM encoding (WebP quality 92). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sun-1.m.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sun` (sunlight after at least one bounce), page 1: the multiplier M of the RGBM encoding (lossless grey WebP). | (no prompt) | 15 Dec 2026 |
| `lightmaps/greatHall/sun-1.webp` | Made by our own code: `tools/export-zone.js` (the hall's geometry, fingerprint `d772b12c`), then `tools/bake/bake.py` (Blender 5.3 Cycles as the Python module `bpy`, on a rented RTX 4090 GPU (Runpod) via `tools/bake/remote.js`, 32 samples per texel, 512 per probe corner, Open Image Denoise; sky light from the game's HDR sky `golden_hour` = Poly Haven kloppenheim_06_puresky, CC0, turned and scaled like the game's sky, its sun taken out by `tools/bake/skyhdr.py`) and `tools/bake/encode.py`. baked light, layer `sun` (sunlight after at least one bounce), page 1: the colour part of the RGBM encoding (WebP quality 92). | (no prompt) | 15 Dec 2026 |

Notes for whoever uses these:
- The windows have an alpha channel: transparent outside the arch, so the arch shape can come from
  the texture on a rectangular pane. The glass is bright and saturated; multiply it down rather
  than up when it tints the sunlight.
- The music is not steady: single notes for the first ~48 s, a swell to a full peak between about
  84 s and 144 s, then single notes again. Its start and end are both quiet, so a 2–3 s crossfade
  loops it smoothly. Keep it well under the ambience in the mix.

## CC0 photo surfaces, decals and HDR skies (tools/cc0/fetch.py)

| File | Source | Licence | Used for | Date |
|---|---|---|---|---|
| `assets/surfaces/marble_white/albedo.webp` | Poly Haven: Marble 01 (https://polyhaven.com/a/marble_01) | CC0 1.0 | Kursaal columns, foyer walls, stair | 14 Dec 2026 |
| `assets/surfaces/marble_white/normal.webp` | Poly Haven: Marble 01 (https://polyhaven.com/a/marble_01) | CC0 1.0 | Kursaal columns, foyer walls, stair | 14 Dec 2026 |
| `assets/surfaces/marble_white/arm.webp` | Poly Haven: Marble 01 (https://polyhaven.com/a/marble_01) | CC0 1.0 | Kursaal columns, foyer walls, stair | 14 Dec 2026 |
| `assets/surfaces/terrazzo/albedo.webp` | Poly Haven: Terrazzo Tiles (https://polyhaven.com/a/terrazzo_tiles) | CC0 1.0 | Kursaal vestibule floor (1958) | 14 Dec 2026 |
| `assets/surfaces/terrazzo/normal.webp` | Poly Haven: Terrazzo Tiles (https://polyhaven.com/a/terrazzo_tiles) | CC0 1.0 | Kursaal vestibule floor (1958) | 14 Dec 2026 |
| `assets/surfaces/terrazzo/arm.webp` | Poly Haven: Terrazzo Tiles (https://polyhaven.com/a/terrazzo_tiles) | CC0 1.0 | Kursaal vestibule floor (1958) | 14 Dec 2026 |
| `assets/surfaces/velvet/albedo.webp` | Poly Haven: Velour Velvet (https://polyhaven.com/a/velour_velvet) | CC0 1.0 | seats, curtains, box hangings | 14 Dec 2026 |
| `assets/surfaces/velvet/normal.webp` | Poly Haven: Velour Velvet (https://polyhaven.com/a/velour_velvet) | CC0 1.0 | seats, curtains, box hangings | 14 Dec 2026 |
| `assets/surfaces/velvet/arm.webp` | Poly Haven: Velour Velvet (https://polyhaven.com/a/velour_velvet) | CC0 1.0 | seats, curtains, box hangings | 14 Dec 2026 |
| `assets/surfaces/damask/albedo.webp` | Poly Haven: Quatrefoil Jacquard Fabric (https://polyhaven.com/a/quatrefoil_jacquard_fabric) | CC0 1.0 | wall fabric in boxes and corridors | 14 Dec 2026 |
| `assets/surfaces/damask/normal.webp` | Poly Haven: Quatrefoil Jacquard Fabric (https://polyhaven.com/a/quatrefoil_jacquard_fabric) | CC0 1.0 | wall fabric in boxes and corridors | 14 Dec 2026 |
| `assets/surfaces/damask/arm.webp` | Poly Haven: Quatrefoil Jacquard Fabric (https://polyhaven.com/a/quatrefoil_jacquard_fabric) | CC0 1.0 | wall fabric in boxes and corridors | 14 Dec 2026 |
| `assets/surfaces/plaster_painted/albedo.webp` | Poly Haven: Painted Plaster Wall (https://polyhaven.com/a/painted_plaster_wall) | CC0 1.0 | walls | 14 Dec 2026 |
| `assets/surfaces/plaster_painted/normal.webp` | Poly Haven: Painted Plaster Wall (https://polyhaven.com/a/painted_plaster_wall) | CC0 1.0 | walls | 14 Dec 2026 |
| `assets/surfaces/plaster_painted/arm.webp` | Poly Haven: Painted Plaster Wall (https://polyhaven.com/a/painted_plaster_wall) | CC0 1.0 | walls | 14 Dec 2026 |
| `assets/surfaces/plaster_damaged/albedo.webp` | Poly Haven: Damaged Plaster (https://polyhaven.com/a/damaged_plaster) | CC0 1.0 | run-down walls, ceilings | 14 Dec 2026 |
| `assets/surfaces/plaster_damaged/normal.webp` | Poly Haven: Damaged Plaster (https://polyhaven.com/a/damaged_plaster) | CC0 1.0 | run-down walls, ceilings | 14 Dec 2026 |
| `assets/surfaces/plaster_damaged/arm.webp` | Poly Haven: Damaged Plaster (https://polyhaven.com/a/damaged_plaster) | CC0 1.0 | run-down walls, ceilings | 14 Dec 2026 |
| `assets/surfaces/paint_peeling/albedo.webp` | Poly Haven: Peeling Painted Wall (https://polyhaven.com/a/peeling_painted_wall) | CC0 1.0 | water-damaged walls near the flood line | 14 Dec 2026 |
| `assets/surfaces/paint_peeling/normal.webp` | Poly Haven: Peeling Painted Wall (https://polyhaven.com/a/peeling_painted_wall) | CC0 1.0 | water-damaged walls near the flood line | 14 Dec 2026 |
| `assets/surfaces/paint_peeling/arm.webp` | Poly Haven: Peeling Painted Wall (https://polyhaven.com/a/peeling_painted_wall) | CC0 1.0 | water-damaged walls near the flood line | 14 Dec 2026 |
| `assets/surfaces/wallpaper_decrepit/albedo.webp` | Poly Haven: Decrepit Wallpaper (https://polyhaven.com/a/decrepit_wallpaper) | CC0 1.0 | corridors, offices, backstage | 14 Dec 2026 |
| `assets/surfaces/wallpaper_decrepit/normal.webp` | Poly Haven: Decrepit Wallpaper (https://polyhaven.com/a/decrepit_wallpaper) | CC0 1.0 | corridors, offices, backstage | 14 Dec 2026 |
| `assets/surfaces/wallpaper_decrepit/arm.webp` | Poly Haven: Decrepit Wallpaper (https://polyhaven.com/a/decrepit_wallpaper) | CC0 1.0 | corridors, offices, backstage | 14 Dec 2026 |
| `assets/surfaces/stage_boards/albedo.webp` | Poly Haven: Old Wood Floor (https://polyhaven.com/a/old_wood_floor) | CC0 1.0 | stage floor | 14 Dec 2026 |
| `assets/surfaces/stage_boards/normal.webp` | Poly Haven: Old Wood Floor (https://polyhaven.com/a/old_wood_floor) | CC0 1.0 | stage floor | 14 Dec 2026 |
| `assets/surfaces/stage_boards/arm.webp` | Poly Haven: Old Wood Floor (https://polyhaven.com/a/old_wood_floor) | CC0 1.0 | stage floor | 14 Dec 2026 |
| `assets/surfaces/planks_dark/albedo.webp` | Poly Haven: Dark Wooden Planks (https://polyhaven.com/a/dark_wooden_planks) | CC0 1.0 | backstage, fly galleries, wings | 14 Dec 2026 |
| `assets/surfaces/planks_dark/normal.webp` | Poly Haven: Dark Wooden Planks (https://polyhaven.com/a/dark_wooden_planks) | CC0 1.0 | backstage, fly galleries, wings | 14 Dec 2026 |
| `assets/surfaces/planks_dark/arm.webp` | Poly Haven: Dark Wooden Planks (https://polyhaven.com/a/dark_wooden_planks) | CC0 1.0 | backstage, fly galleries, wings | 14 Dec 2026 |
| `assets/surfaces/carpet_dirty/albedo.webp` | Poly Haven: Dirty Carpet (https://polyhaven.com/a/dirty_carpet) | CC0 1.0 | aisles, corridors, balconies | 14 Dec 2026 |
| `assets/surfaces/carpet_dirty/normal.webp` | Poly Haven: Dirty Carpet (https://polyhaven.com/a/dirty_carpet) | CC0 1.0 | aisles, corridors, balconies | 14 Dec 2026 |
| `assets/surfaces/carpet_dirty/arm.webp` | Poly Haven: Dirty Carpet (https://polyhaven.com/a/dirty_carpet) | CC0 1.0 | aisles, corridors, balconies | 14 Dec 2026 |
| `assets/surfaces/tiles_dirty/albedo.webp` | Poly Haven: Dirty Tiles (https://polyhaven.com/a/dirty_tiles) | CC0 1.0 | baths, washrooms | 14 Dec 2026 |
| `assets/surfaces/tiles_dirty/normal.webp` | Poly Haven: Dirty Tiles (https://polyhaven.com/a/dirty_tiles) | CC0 1.0 | baths, washrooms | 14 Dec 2026 |
| `assets/surfaces/tiles_dirty/arm.webp` | Poly Haven: Dirty Tiles (https://polyhaven.com/a/dirty_tiles) | CC0 1.0 | baths, washrooms | 14 Dec 2026 |
| `assets/surfaces/iron_rusty/albedo.webp` | Poly Haven: Rusty Metal 02 (https://polyhaven.com/a/rusty_metal_02) | CC0 1.0 | fly tower ironwork, pipes, railings | 14 Dec 2026 |
| `assets/surfaces/iron_rusty/normal.webp` | Poly Haven: Rusty Metal 02 (https://polyhaven.com/a/rusty_metal_02) | CC0 1.0 | fly tower ironwork, pipes, railings | 14 Dec 2026 |
| `assets/surfaces/iron_rusty/arm.webp` | Poly Haven: Rusty Metal 02 (https://polyhaven.com/a/rusty_metal_02) | CC0 1.0 | fly tower ironwork, pipes, railings | 14 Dec 2026 |
| `assets/surfaces/concrete_old/albedo.webp` | Poly Haven: Chipped Concrete (https://polyhaven.com/a/chipped_concrete) | CC0 1.0 | cellars, service areas | 14 Dec 2026 |
| `assets/surfaces/concrete_old/normal.webp` | Poly Haven: Chipped Concrete (https://polyhaven.com/a/chipped_concrete) | CC0 1.0 | cellars, service areas | 14 Dec 2026 |
| `assets/surfaces/concrete_old/arm.webp` | Poly Haven: Chipped Concrete (https://polyhaven.com/a/chipped_concrete) | CC0 1.0 | cellars, service areas | 14 Dec 2026 |
| `assets/surfaces/gold_worn/albedo.webp` | ambientCG: Metal 048 A (https://ambientcg.com/view?id=Metal048A) | CC0 1.0 | gilding, brass (tinted per use) | 14 Dec 2026 |
| `assets/surfaces/gold_worn/normal.webp` | ambientCG: Metal 048 A (https://ambientcg.com/view?id=Metal048A) | CC0 1.0 | gilding, brass (tinted per use) | 14 Dec 2026 |
| `assets/surfaces/gold_worn/arm.webp` | ambientCG: Metal 048 A (https://ambientcg.com/view?id=Metal048A) | CC0 1.0 | gilding, brass (tinted per use) | 14 Dec 2026 |
| `assets/surfaces/moss/albedo.webp` | ambientCG: Moss 002 (https://ambientcg.com/view?id=Moss002) | CC0 1.0 | growth on wet stone and at the water line | 14 Dec 2026 |
| `assets/surfaces/moss/normal.webp` | ambientCG: Moss 002 (https://ambientcg.com/view?id=Moss002) | CC0 1.0 | growth on wet stone and at the water line | 14 Dec 2026 |
| `assets/surfaces/moss/arm.webp` | ambientCG: Moss 002 (https://ambientcg.com/view?id=Moss002) | CC0 1.0 | growth on wet stone and at the water line | 14 Dec 2026 |
| `assets/surfaces/cobbles/albedo.webp` | Poly Haven: Cobblestone Floor 01 (https://polyhaven.com/a/cobblestone_floor_01) | CC0 1.0 | the square and streets | 14 Dec 2026 |
| `assets/surfaces/cobbles/normal.webp` | Poly Haven: Cobblestone Floor 01 (https://polyhaven.com/a/cobblestone_floor_01) | CC0 1.0 | the square and streets | 14 Dec 2026 |
| `assets/surfaces/cobbles/arm.webp` | Poly Haven: Cobblestone Floor 01 (https://polyhaven.com/a/cobblestone_floor_01) | CC0 1.0 | the square and streets | 14 Dec 2026 |
| `assets/surfaces/roof_tiles/albedo.webp` | Poly Haven: Clay Roof Tiles (https://polyhaven.com/a/clay_roof_tiles) | CC0 1.0 | town roofs | 14 Dec 2026 |
| `assets/surfaces/roof_tiles/normal.webp` | Poly Haven: Clay Roof Tiles (https://polyhaven.com/a/clay_roof_tiles) | CC0 1.0 | town roofs | 14 Dec 2026 |
| `assets/surfaces/roof_tiles/arm.webp` | Poly Haven: Clay Roof Tiles (https://polyhaven.com/a/clay_roof_tiles) | CC0 1.0 | town roofs | 14 Dec 2026 |
| `assets/skies/golden_hour.webp` | Poly Haven: kloppenheim_06_puresky (https://polyhaven.com/a/kloppenheim_06_puresky) | CC0 1.0 | the main sky: low warm sun, soft clouds; bake light and reflections | 14 Dec 2026 |
| `assets/skies/sunset_clouds.webp` | Poly Haven: belfast_sunset_puresky (https://polyhaven.com/a/belfast_sunset_puresky) | CC0 1.0 | a later evening ambiance | 14 Dec 2026 |
| `assets/skies/dusk.webp` | Poly Haven: qwantani_dusk_2_puresky (https://polyhaven.com/a/qwantani_dusk_2_puresky) | CC0 1.0 | blue hour ambiance | 14 Dec 2026 |
| `assets/skies/overcast.webp` | Poly Haven: kloofendal_overcast_puresky (https://polyhaven.com/a/kloofendal_overcast_puresky) | CC0 1.0 | grey rainy-day ambiance | 14 Dec 2026 |
| `assets/surfaces/marble_floor/albedo.webp` | Poly Haven: Floor Tiles 06 (https://polyhaven.com/a/floor_tiles_06) | CC0 1.0 | Kursaal foyer floor: black and white marble squares, dirty | 14 Dec 2026 |
| `assets/surfaces/marble_floor/normal.webp` | Poly Haven: Floor Tiles 06 (https://polyhaven.com/a/floor_tiles_06) | CC0 1.0 | Kursaal foyer floor: black and white marble squares, dirty | 14 Dec 2026 |
| `assets/surfaces/marble_floor/arm.webp` | Poly Haven: Floor Tiles 06 (https://polyhaven.com/a/floor_tiles_06) | CC0 1.0 | Kursaal foyer floor: black and white marble squares, dirty | 14 Dec 2026 |
| `assets/surfaces/parquet/albedo.webp` | Poly Haven: Herringbone Parquet (https://polyhaven.com/a/herringbone_parquet) | CC0 1.0 | dress-circle corridor, bar, boxes | 14 Dec 2026 |
| `assets/surfaces/parquet/normal.webp` | Poly Haven: Herringbone Parquet (https://polyhaven.com/a/herringbone_parquet) | CC0 1.0 | dress-circle corridor, bar, boxes | 14 Dec 2026 |
| `assets/surfaces/parquet/arm.webp` | Poly Haven: Herringbone Parquet (https://polyhaven.com/a/herringbone_parquet) | CC0 1.0 | dress-circle corridor, bar, boxes | 14 Dec 2026 |
| `assets/surfaces/stucco/albedo.webp` | Poly Haven: White Stucco (https://polyhaven.com/a/white_stucco) | CC0 1.0 | ceilings, upper walls | 14 Dec 2026 |
| `assets/surfaces/stucco/normal.webp` | Poly Haven: White Stucco (https://polyhaven.com/a/white_stucco) | CC0 1.0 | ceilings, upper walls | 14 Dec 2026 |
| `assets/surfaces/stucco/arm.webp` | Poly Haven: White Stucco (https://polyhaven.com/a/white_stucco) | CC0 1.0 | ceilings, upper walls | 14 Dec 2026 |

## Printed matter (made by code: tools/print)

Every sheet (posters, programme, tickets, notices, cue sheet, music, score, newspaper, signs, labels,
photographs, the letter-board letters) is drawn and aged by our own code in a headless browser at
build time and packed into these atlases: `node tools/print/build.js`. The words, names, music and
pictures on them are invented for this game. The fonts below are only used to draw them; no font
file is published (they stay in `.cache/fonts`, fetched by `tools/print/fonts.js`).

| File | Source | Licence | Used for | Date |
|---|---|---|---|---|
| `assets/print/index.json` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | where each sheet is on the atlas pages, and its printed size | 14 Dec 2026 |
| `assets/print/print0.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 0: colour of the sheets, torn edges in alpha | 14 Dec 2026 |
| `assets/print/print0_n.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 0: normal map (folds, creases, emboss), roughness in alpha | 14 Dec 2026 |
| `assets/print/print1.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 1: colour of the sheets, torn edges in alpha | 14 Dec 2026 |
| `assets/print/print1_n.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 1: normal map (folds, creases, emboss), roughness in alpha | 14 Dec 2026 |
| `assets/print/print2.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 2: colour of the sheets, torn edges in alpha | 14 Dec 2026 |
| `assets/print/print2_n.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 2: normal map (folds, creases, emboss), roughness in alpha | 14 Dec 2026 |
| `assets/print/print3.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 3: colour of the sheets, torn edges in alpha | 14 Dec 2026 |
| `assets/print/print3_n.webp` | made by code: tools/print (sheets in tools/print/sheets, ageing in tools/print/lib/age.js) | our own work | atlas page 3: normal map (folds, creases, emboss), roughness in alpha | 14 Dec 2026 |

Fonts used to draw the sheets (Google Fonts repository, github.com/google/fonts, folder `ofl/<name>`;
SIL Open Font License 1.1; not shipped, only the printed result is): Abril Fatface, Alfa Slab One, Archivo, Bebas Neue, Bodoni Moda, Caveat, Cinzel, Cormorant Garamond, Courier Prime, Cutive Mono, EB Garamond, Federant, Fraunces, Holtwood One SC, Josefin Sans, Kalam, Libre Franklin, Limelight, Macondo, Marcellus, Monoton, Nothing You Could Do, Noto Music, Old Standard TT, Oswald, PT Serif, Playfair Display, Poiret One, Reenie Beanie, Righteous, Saira Stencil One, Source Serif 4, Staatliches, Stardos Stencil, UnifrakturMaguntia, Yeseva One.
The contact sheet of the build tool labels its pictures with the system font DejaVu Sans (not shipped either).

## CC0 models (tools/cc0/models.py)

Converted by glTF Transform: textures to WebP (512 or 1024 px), geometry simplified to a triangle budget and quantized, origin moved to the middle of the footprint on the floor. Unchanged otherwise.

| File | Source | Licence | Used for | Date |
|---|---|---|---|---|
| `assets/models/alarm_clock_01.glb.json` | Poly Haven: Alarm Clock 01 (https://polyhaven.com/a/alarm_clock_01) | CC0 1.0 | dressing rooms | 14 Dec 2026 |
| `assets/models/antique_ceramic_vase_01.glb.json` | Poly Haven: Antique Ceramic Vase 01 (https://polyhaven.com/a/antique_ceramic_vase_01) | CC0 1.0 | the foyer, the manager's office | 14 Dec 2026 |
| `assets/models/armchair_01.glb.json` | Poly Haven: Arm Chair 01 (https://polyhaven.com/a/ArmChair_01) | CC0 1.0 | foyer, boxes, the bar lounge | 14 Dec 2026 |
| `assets/models/binder_notebook.glb.json` | Poly Haven: Binder Notebook (https://polyhaven.com/a/binder_notebook) | CC0 1.0 | the stage manager's desk (the cue book) | 14 Dec 2026 |
| `assets/models/book_encyclopedia_set_01.glb.json` | Poly Haven: Book Encyclopedia Set 01 (https://polyhaven.com/a/book_encyclopedia_set_01) | CC0 1.0 | the music library, the manager's office | 14 Dec 2026 |
| `assets/models/brass_candleholders.glb.json` | Poly Haven: Brass Candleholders (https://polyhaven.com/a/brass_candleholders) | CC0 1.0 | foyer console, the bar, boxes | 14 Dec 2026 |
| `assets/models/brass_goblets.glb.json` | Poly Haven: Brass Goblets (https://polyhaven.com/a/brass_goblets) | CC0 1.0 | the bar | 14 Dec 2026 |
| `assets/models/brass_vase_01.glb.json` | Poly Haven: Brass Vase 01 (https://polyhaven.com/a/brass_vase_01) | CC0 1.0 | boxes, the bar | 14 Dec 2026 |
| `assets/models/brass_vase_03.glb.json` | Poly Haven: Brass Vase 03 (https://polyhaven.com/a/brass_vase_03) | CC0 1.0 | the foyer console | 14 Dec 2026 |
| `assets/models/cardboard_box_01.glb.json` | Poly Haven: Cardboard Box 01 (https://polyhaven.com/a/cardboard_box_01) | CC0 1.0 | the cloakroom, the box office | 14 Dec 2026 |
| `assets/models/cashregister_01.glb.json` | Poly Haven: Cash Register 01 (https://polyhaven.com/a/CashRegister_01) | CC0 1.0 | the 1958 ticket kiosk (cash drawer open) | 14 Dec 2026 |
| `assets/models/cassette_player.glb.json` | Poly Haven: Cassette Player (https://polyhaven.com/a/cassette_player) | CC0 1.0 | the stage manager's box (the 1970s radio) | 14 Dec 2026 |
| `assets/models/ceramic_vase_01.glb.json` | Poly Haven: Ceramic Vase 01 (https://polyhaven.com/a/ceramic_vase_01) | CC0 1.0 | foyer consoles, boxes | 14 Dec 2026 |
| `assets/models/ceramic_vase_02.glb.json` | Poly Haven: Ceramic Vase 02 (https://polyhaven.com/a/ceramic_vase_02) | CC0 1.0 | foyer, the stair landing | 14 Dec 2026 |
| `assets/models/chandelier_01.glb.json` | Poly Haven: Chandelier 01 (https://polyhaven.com/a/Chandelier_01) | CC0 1.0 | foyer (the brief's three), dress-circle bar | 14 Dec 2026 |
| `assets/models/chandelier_02.glb.json` | Poly Haven: Chandelier 02 (https://polyhaven.com/a/Chandelier_02) | CC0 1.0 | corridors, boxes | 14 Dec 2026 |
| `assets/models/chandelier_03.glb.json` | Poly Haven: Chandelier 03 (https://polyhaven.com/a/Chandelier_03) | CC0 1.0 | the foyer's fallen chandelier | 14 Dec 2026 |
| `assets/models/classicconsole_01.glb.json` | Poly Haven: Classic Console 01 (https://polyhaven.com/a/ClassicConsole_01) | CC0 1.0 | foyer console under the mirror wall | 14 Dec 2026 |
| `assets/models/desk_lamp_arm_01.glb.json` | Poly Haven: Desk Lamp Arm 01 (https://polyhaven.com/a/desk_lamp_arm_01) | CC0 1.0 | the stage manager's desk | 14 Dec 2026 |
| `assets/models/dining_chair_02.glb.json` | Poly Haven: Dining Chair 02 (https://polyhaven.com/a/dining_chair_02) | CC0 1.0 | the bar, the dress-circle bar | 14 Dec 2026 |
| `assets/models/dustpan.glb.json` | Poly Haven: Dustpan (https://polyhaven.com/a/dustpan) | CC0 1.0 | backstage | 14 Dec 2026 |
| `assets/models/fancy_picture_frame_01.glb.json` | Poly Haven: Fancy Picture Frame 01 (https://polyhaven.com/a/fancy_picture_frame_01) | CC0 1.0 | foyer walls, the manager's office | 14 Dec 2026 |
| `assets/models/fancy_picture_frame_02.glb.json` | Poly Haven: Fancy Picture Frame 02 (https://polyhaven.com/a/fancy_picture_frame_02) | CC0 1.0 | the dress-circle corridor | 14 Dec 2026 |
| `assets/models/folding_wooden_stool.glb.json` | Poly Haven: Folding Wooden Stool (https://polyhaven.com/a/folding_wooden_stool) | CC0 1.0 | wings, the pit | 14 Dec 2026 |
| `assets/models/greenchair_01.glb.json` | Poly Haven: Green Chair 01 (https://polyhaven.com/a/GreenChair_01) | CC0 1.0 | boxes, the manager's office | 14 Dec 2026 |
| `assets/models/hanging_industrial_lamp.glb.json` | Poly Haven: Hanging Industrial Lamp (https://polyhaven.com/a/hanging_industrial_lamp) | CC0 1.0 | stage work lights, fly tower | 14 Dec 2026 |
| `assets/models/hanging_picture_frame_02.glb.json` | Poly Haven: Hanging Picture Frame 02 (https://polyhaven.com/a/hanging_picture_frame_02) | CC0 1.0 | corridors, the green room | 14 Dec 2026 |
| `assets/models/hanging_picture_frame_03.glb.json` | Poly Haven: Hanging Picture Frame 03 (https://polyhaven.com/a/hanging_picture_frame_03) | CC0 1.0 | boxes, the manager's office | 14 Dec 2026 |
| `assets/models/industrial_wall_sconce.glb.json` | Poly Haven: Industrial Wall Sconce (https://polyhaven.com/a/industrial_wall_sconce) | CC0 1.0 | backstage, fly galleries | 14 Dec 2026 |
| `assets/models/jug_01.glb.json` | Poly Haven: Jug 01 (https://polyhaven.com/a/jug_01) | CC0 1.0 | the bar, the green room | 14 Dec 2026 |
| `assets/models/lantern_01.glb.json` | Poly Haven: Lantern 01 (https://polyhaven.com/a/Lantern_01) | CC0 1.0 | the pit, the cellar | 14 Dec 2026 |
| `assets/models/lantern_chandelier_01.glb.json` | Poly Haven: Lantern Chandelier 01 (https://polyhaven.com/a/lantern_chandelier_01) | CC0 1.0 | vestibule, portico | 14 Dec 2026 |
| `assets/models/lifebuoy.glb.json` | Poly Haven: Lifebuoy (https://polyhaven.com/a/lifebuoy) | CC0 1.0 | by the pit rail (the brief) | 14 Dec 2026 |
| `assets/models/lightbulb_01.glb.json` | Poly Haven: Lightbulb 01 (https://polyhaven.com/a/lightbulb_01) | CC0 1.0 | dressing-room mirrors, spares | 14 Dec 2026 |
| `assets/models/mantel_clock_01.glb.json` | Poly Haven: Mantel Clock 01 (https://polyhaven.com/a/mantel_clock_01) | CC0 1.0 | the manager's office, the cloakroom | 14 Dec 2026 |
| `assets/models/megaphone_01.glb.json` | Poly Haven: Megaphone 01 (https://polyhaven.com/a/Megaphone_01) | CC0 1.0 | the stage manager's box | 14 Dec 2026 |
| `assets/models/metal_jug.glb.json` | Poly Haven: Metal Jug (https://polyhaven.com/a/metal_jug) | CC0 1.0 | workshop, under the stage | 14 Dec 2026 |
| `assets/models/metal_office_desk.glb.json` | Poly Haven: Metal Office Desk (https://polyhaven.com/a/metal_office_desk) | CC0 1.0 | the stage manager's box, the 1958 office | 14 Dec 2026 |
| `assets/models/metal_stool_01.glb.json` | Poly Haven: Metal Stool 01 (https://polyhaven.com/a/metal_stool_01) | CC0 1.0 | the 1958 kiosk, the bar | 14 Dec 2026 |
| `assets/models/metal_trash_can.glb.json` | Poly Haven: Metal Trash Can (https://polyhaven.com/a/metal_trash_can) | CC0 1.0 | the stage door, the yard | 14 Dec 2026 |
| `assets/models/modified_thermos.glb.json` | Poly Haven: Modified Thermos (https://polyhaven.com/a/modified_thermos) | CC0 1.0 | the stage manager's box | 14 Dec 2026 |
| `assets/models/ornate_mirror_01.glb.json` | Poly Haven: Ornate Mirror 01 (https://polyhaven.com/a/ornate_mirror_01) | CC0 1.0 | dressing rooms, the cloakroom | 14 Dec 2026 |
| `assets/models/painted_wooden_chair_01.glb.json` | Poly Haven: Painted Wooden Chair 01 (https://polyhaven.com/a/painted_wooden_chair_01) | CC0 1.0 | backstage, dressing rooms | 14 Dec 2026 |
| `assets/models/painted_wooden_chair_02.glb.json` | Poly Haven: Painted Wooden Chair 02 (https://polyhaven.com/a/painted_wooden_chair_02) | CC0 1.0 | orchestra chairs, the stage manager's box | 14 Dec 2026 |
| `assets/models/painted_wooden_sofa.glb.json` | Poly Haven: Painted Wooden Sofa (https://polyhaven.com/a/painted_wooden_sofa) | CC0 1.0 | backstage bench | 14 Dec 2026 |
| `assets/models/painted_wooden_stool.glb.json` | Poly Haven: Painted Wooden Stool (https://polyhaven.com/a/painted_wooden_stool) | CC0 1.0 | dressing rooms | 14 Dec 2026 |
| `assets/models/plastic_thermos.glb.json` | Poly Haven: Plastic Thermos (https://polyhaven.com/a/plastic_thermos) | CC0 1.0 | the fly gallery, the pit | 14 Dec 2026 |
| `assets/models/pocket_watch.glb.json` | Poly Haven: Pocket Watch (https://polyhaven.com/a/pocket_watch) | CC0 1.0 | a token spot: the conductor's podium | 14 Dec 2026 |
| `assets/models/portable_cassette_player.glb.json` | Poly Haven: Portable Cassette Player (https://polyhaven.com/a/portable_cassette_player) | CC0 1.0 | dressing rooms | 14 Dec 2026 |
| `assets/models/postcard_set_01.glb.json` | Poly Haven: Postcard Set 01 (https://polyhaven.com/a/postcard_set_01) | CC0 1.0 | the kiosk's postcard rack | 14 Dec 2026 |
| `assets/models/round_spectacles.glb.json` | Poly Haven: Round Spectacles (https://polyhaven.com/a/round_spectacles) | CC0 1.0 | on the open score, the cue sheet | 14 Dec 2026 |
| `assets/models/round_wooden_table_01.glb.json` | Poly Haven: Round Wooden Table 01 (https://polyhaven.com/a/round_wooden_table_01) | CC0 1.0 | foyer café tables, the bar | 14 Dec 2026 |
| `assets/models/round_wooden_table_02.glb.json` | Poly Haven: Round Wooden Table 02 (https://polyhaven.com/a/round_wooden_table_02) | CC0 1.0 | the dress-circle bar | 14 Dec 2026 |
| `assets/models/rubber_boots.glb.json` | Poly Haven: Rubber Boots (https://polyhaven.com/a/rubber_boots) | CC0 1.0 | under the stage, by the pumps | 14 Dec 2026 |
| `assets/models/side_table_tall_01.glb.json` | Poly Haven: Side Table Tall 01 (https://polyhaven.com/a/side_table_tall_01) | CC0 1.0 | plant stand in the foyer, boxes | 14 Dec 2026 |
| `assets/models/small_wooden_table_01.glb.json` | Poly Haven: Small Wooden Table 01 (https://polyhaven.com/a/small_wooden_table_01) | CC0 1.0 | dressing rooms, the cloakroom | 14 Dec 2026 |
| `assets/models/sofa_01.glb.json` | Poly Haven: Sofa 01 (https://polyhaven.com/a/Sofa_01) | CC0 1.0 | foyer, the dress-circle corridor | 14 Dec 2026 |
| `assets/models/sofa_02.glb.json` | Poly Haven: Sofa 02 (https://polyhaven.com/a/sofa_02) | CC0 1.0 | the bar lounge | 14 Dec 2026 |
| `assets/models/standing_chalkboard_01.glb.json` | Poly Haven: Standing Chalkboard 01 (https://polyhaven.com/a/standing_chalkboard_01) | CC0 1.0 | the bar's menu board, the stage door | 14 Dec 2026 |
| `assets/models/standing_picture_frame_01.glb.json` | Poly Haven: Standing Picture Frame 01 (https://polyhaven.com/a/standing_picture_frame_01) | CC0 1.0 | dressing-room tables | 14 Dec 2026 |
| `assets/models/tea_set_01.glb.json` | Poly Haven: Tea Set 01 (https://polyhaven.com/a/tea_set_01) | CC0 1.0 | the bar, dressing rooms | 14 Dec 2026 |
| `assets/models/vintage_cabinet_01.glb.json` | Poly Haven: Vintage Cabinet 01 (https://polyhaven.com/a/vintage_cabinet_01) | CC0 1.0 | back of the bar | 14 Dec 2026 |
| `assets/models/vintage_grandfather_clock_01.glb.json` | Poly Haven: Vintage Grandfather Clock 01 (https://polyhaven.com/a/vintage_grandfather_clock_01) | CC0 1.0 | the foyer landing | 14 Dec 2026 |
| `assets/models/vintage_oil_lamp.glb.json` | Poly Haven: Vintage Oil Lamp (https://polyhaven.com/a/vintage_oil_lamp) | CC0 1.0 | cloakroom counter, dressing rooms | 14 Dec 2026 |
| `assets/models/vintage_radio_transceiver.glb.json` | Poly Haven: Vintage Radio Transceiver (https://polyhaven.com/a/vintage_radio_transceiver) | CC0 1.0 | the porter's lodge (a field radio someone left behind) | 14 Dec 2026 |
| `assets/models/vintage_suitcase.glb.json` | Poly Haven: Vintage Suitcase (https://polyhaven.com/a/vintage_suitcase) | CC0 1.0 | cloakroom, a musician's case left behind | 14 Dec 2026 |
| `assets/models/wall_clock.glb.json` | Poly Haven: Wall Clock (https://polyhaven.com/a/wall_clock) | CC0 1.0 | the stage manager's box (stopped at 21:47), backstage | 14 Dec 2026 |
| `assets/models/watering_can_metal_01.glb.json` | Poly Haven: Watering Can Metal 01 (https://polyhaven.com/a/watering_can_metal_01) | CC0 1.0 | the foyer's dead plants | 14 Dec 2026 |
| `assets/models/wicker_basket_01.glb.json` | Poly Haven: Wicker Basket 01 (https://polyhaven.com/a/wicker_basket_01) | CC0 1.0 | the cloakroom, the wardrobe | 14 Dec 2026 |
| `assets/models/wine_barrel_01.glb.json` | Poly Haven: Wine Barrel 01 (https://polyhaven.com/a/wine_barrel_01) | CC0 1.0 | the cellar bar store | 14 Dec 2026 |
| `assets/models/wine_bottles_01.glb.json` | Poly Haven: Wine Bottles 01 (https://polyhaven.com/a/wine_bottles_01) | CC0 1.0 | the bar counter and shelves | 14 Dec 2026 |
| `assets/models/wooden_bookshelf_worn.glb.json` | Poly Haven: Wooden Bookshelf Worn (https://polyhaven.com/a/wooden_bookshelf_worn) | CC0 1.0 | backstage, the music library | 14 Dec 2026 |
| `assets/models/wooden_broom.glb.json` | Poly Haven: Wooden Broom (https://polyhaven.com/a/wooden_broom) | CC0 1.0 | backstage, leaning on walls | 14 Dec 2026 |
| `assets/models/wooden_bucket_01.glb.json` | Poly Haven: Wooden Bucket 01 (https://polyhaven.com/a/wooden_bucket_01) | CC0 1.0 | under the leaks, the fly floor | 14 Dec 2026 |
| `assets/models/wooden_bucket_02.glb.json` | Poly Haven: Wooden Bucket 02 (https://polyhaven.com/a/wooden_bucket_02) | CC0 1.0 | the cellar, under the stage | 14 Dec 2026 |
| `assets/models/wooden_crate_01.glb.json` | Poly Haven: Wooden Crate 01 (https://polyhaven.com/a/wooden_crate_01) | CC0 1.0 | backstage, under the stage | 14 Dec 2026 |
| `assets/models/wooden_crate_02.glb.json` | Poly Haven: Wooden Crate 02 (https://polyhaven.com/a/wooden_crate_02) | CC0 1.0 | backstage, the fly floor | 14 Dec 2026 |
| `assets/models/wooden_ladder.glb.json` | Poly Haven: Wooden Ladder (https://polyhaven.com/a/wooden_ladder) | CC0 1.0 | the wings (climbing route), lamp changing | 14 Dec 2026 |
| `assets/models/wooden_ladder_02.glb.json` | Poly Haven: Wooden Ladder 02 (https://polyhaven.com/a/wooden_ladder_02) | CC0 1.0 | the fly floor, the foyer chandelier | 14 Dec 2026 |
| `assets/models/wooden_stool_01.glb.json` | Poly Haven: Wooden Stool 01 (https://polyhaven.com/a/wooden_stool_01) | CC0 1.0 | workshop, fly gallery | 14 Dec 2026 |
| `assets/models/wooden_stool_02.glb.json` | Poly Haven: Wooden Stool 02 (https://polyhaven.com/a/wooden_stool_02) | CC0 1.0 | backstage | 14 Dec 2026 |
| `assets/models/woodentable_01.glb.json` | Poly Haven: Wooden Table 01 (https://polyhaven.com/a/WoodenTable_01) | CC0 1.0 | props table in the wings | 14 Dec 2026 |
| `assets/models/index.json` | Written by tools/cc0/models.py: what each model above is, its size, mass and physics shape | ours, like the code | src/world/kit/models.js | 14 Dec 2026 |
| `assets/surfaces/sandstone_blocks/albedo.webp` | Poly Haven: Large Sandstone Blocks (https://polyhaven.com/a/large_sandstone_blocks) | CC0 1.0 | the baths block: steam wing and street front (cream sandstone, 1910) | 14 Dec 2026 |
| `assets/surfaces/sandstone_blocks/normal.webp` | Poly Haven: Large Sandstone Blocks (https://polyhaven.com/a/large_sandstone_blocks) | CC0 1.0 | the baths block: steam wing and street front (cream sandstone, 1910) | 14 Dec 2026 |
| `assets/surfaces/sandstone_blocks/arm.webp` | Poly Haven: Large Sandstone Blocks (https://polyhaven.com/a/large_sandstone_blocks) | CC0 1.0 | the baths block: steam wing and street front (cream sandstone, 1910) | 14 Dec 2026 |
| `assets/surfaces/brick_factory/albedo.webp` | Poly Haven: Factory Brick (https://polyhaven.com/a/factory_brick) | CC0 1.0 | the baths: boiler house, laundry and chimney | 14 Dec 2026 |
| `assets/surfaces/brick_factory/normal.webp` | Poly Haven: Factory Brick (https://polyhaven.com/a/factory_brick) | CC0 1.0 | the baths: boiler house, laundry and chimney | 14 Dec 2026 |
| `assets/surfaces/brick_factory/arm.webp` | Poly Haven: Factory Brick (https://polyhaven.com/a/factory_brick) | CC0 1.0 | the baths: boiler house, laundry and chimney | 14 Dec 2026 |
| `assets/surfaces/brick_red/albedo.webp` | Poly Haven: Red Brick 03 (https://polyhaven.com/a/red_brick_03) | CC0 1.0 | the Hôtel des Cures' red brick front (street, hotel) | 14 Dec 2026 |
| `assets/surfaces/brick_red/normal.webp` | Poly Haven: Red Brick 03 (https://polyhaven.com/a/red_brick_03) | CC0 1.0 | the Hôtel des Cures' red brick front (street, hotel) | 14 Dec 2026 |
| `assets/surfaces/brick_red/arm.webp` | Poly Haven: Red Brick 03 (https://polyhaven.com/a/red_brick_03) | CC0 1.0 | the Hôtel des Cures' red brick front (street, hotel) | 14 Dec 2026 |
| `assets/surfaces/granite_paving/albedo.webp` | Poly Haven: Granite Tile (https://polyhaven.com/a/granite_tile) | CC0 1.0 | Rue Tiède's sidewalks and curbs | 14 Dec 2026 |
| `assets/surfaces/granite_paving/normal.webp` | Poly Haven: Granite Tile (https://polyhaven.com/a/granite_tile) | CC0 1.0 | Rue Tiède's sidewalks and curbs | 14 Dec 2026 |
| `assets/surfaces/granite_paving/arm.webp` | Poly Haven: Granite Tile (https://polyhaven.com/a/granite_tile) | CC0 1.0 | Rue Tiède's sidewalks and curbs | 14 Dec 2026 |
| `assets/surfaces/wood_peeling/albedo.webp` | Poly Haven: Wood Peeling Paint Weathered (https://polyhaven.com/a/wood_peeling_paint_weathered) | CC0 1.0 | shopfronts, window frames and doors of Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/wood_peeling/normal.webp` | Poly Haven: Wood Peeling Paint Weathered (https://polyhaven.com/a/wood_peeling_paint_weathered) | CC0 1.0 | shopfronts, window frames and doors of Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/wood_peeling/arm.webp` | Poly Haven: Wood Peeling Paint Weathered (https://polyhaven.com/a/wood_peeling_paint_weathered) | CC0 1.0 | shopfronts, window frames and doors of Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/shutter_rusty/albedo.webp` | Poly Haven: Rusty Metal Shutter (https://polyhaven.com/a/rusty_metal_shutter) | CC0 1.0 | the shops' iron roll shutters on Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/shutter_rusty/normal.webp` | Poly Haven: Rusty Metal Shutter (https://polyhaven.com/a/rusty_metal_shutter) | CC0 1.0 | the shops' iron roll shutters on Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/shutter_rusty/arm.webp` | Poly Haven: Rusty Metal Shutter (https://polyhaven.com/a/rusty_metal_shutter) | CC0 1.0 | the shops' iron roll shutters on Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/corrugated_iron/albedo.webp` | Poly Haven: Worn Corrugated Iron (https://polyhaven.com/a/worn_corrugated_iron) | CC0 1.0 | the fire brigade's fence closing Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/corrugated_iron/normal.webp` | Poly Haven: Worn Corrugated Iron (https://polyhaven.com/a/worn_corrugated_iron) | CC0 1.0 | the fire brigade's fence closing Rue Tiède | 14 Dec 2026 |
| `assets/surfaces/corrugated_iron/arm.webp` | Poly Haven: Worn Corrugated Iron (https://polyhaven.com/a/worn_corrugated_iron) | CC0 1.0 | the fire brigade's fence closing Rue Tiède | 14 Dec 2026 |
