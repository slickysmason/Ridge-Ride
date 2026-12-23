# Graphics upgrade (graphics-1)

New file: `graphics.js` (loaded right after `vendor/three.min.js`). It exposes `RidgeGraphics`:

- **Aerial-perspective fog** – replaces Three's fog shader chunks globally. Fog thins with height
  (mountain peaks stay crisp), shifts blue with distance and picks up a warm glow toward the sun.
  Driven by `RidgeGraphics.setSun(direction, color, strength)` from `setLighting()`.
- **Sky** – `RidgeGraphics.skyMaterial()`: sun disc + halo, horizon haze, crisp cumulus clouds lit from
  the sun side, slow drift (`setTime`). Same `high/low/cloud` uniforms as before.
- **Post-processing** – `createPostFX(renderer)`: 4x MSAA half-float scene buffer → bloom →
  light shafts (high/ultra) → ACES tone map → split-tone grade, saturation, vignette, dither.
  World draws wrap rendering in `fx.begin()` / `fx.end(camera, time)`. Grades per lighting preset
  live in `gradePresets` in `world.js`.
- **Grass** – `createGrass(scene, {heightAt, allow, colorAt})`: wind-animated instanced tufts streamed
  around the camera on Granite Pass, placed on the actual triangulated terrain (`terrainHeight`).
- `enhanceGround(material, strength)` – world-space colour variation for meadows/lawns.
- `gravelTexture()` – road shoulder.

Also in `world.js`: road wear shader (wheel paths, dusty edges, patches), finer meadow texture,
2048/4096 shadow maps on high/ultra, stronger key light vs. fill.

Quality levels: **low** = original path (no post, no grass). **medium** = post without light shafts,
lighter grass. **high/ultra** = everything. Adaptive detail drops levels automatically if frames are slow.
If the GPU lacks half-float render targets, post-processing switches itself off.

# Renderer upgrade (pro-1)

New file: `render-pro.js` (loaded right after `graphics.js`). Exposes `RidgePro`; `world.js` calls
`RidgePro.prepareScene()` once per frame for the classic scene and for the mapped scene
(Central Florida, Granite Pass World, Seminole).

- **Cascaded sun shadows** – `createCascades(renderer, scene, sun)` adds a zero-intensity "far
  cascade" light. A scene with exactly two shadow-casting directional lights is treated as a
  cascade pair by the patched `lights_fragment_begin` chunk (near cascade blended into far per
  pixel). Texel-snapped so shadows don't shimmer. The mapped worlds previously had no sun shadows.
- **Sky lighting (IBL)** – `createSkyEnvironment()` captures the sky shader into a PMREM
  environment map; rebuilt only when the sky changes. Dimmed in caves/tunnels.
- **PBR materials** – Lambert/Phong scenery gets `MeshStandardMaterial` twins that forward colour,
  maps, flags and `onBeforeCompile` to the original, so existing code that edits the original
  still works. Reverted on Low.
- **Slope-blended terrain** – meshes named `Earth terrain`, `Earth distant ground`, `Granite Summit
  distant terrain`: grass → dirt → rock by real slope, triplanar at two scales.
- **FXAA** – Medium renders without MSAA and anti-aliases with FXAA; High/Ultra keep 4x MSAA.
- **Guardrails** – `earth-world.js` surface(): W-beam rails on the outside of curves (curvature
  measured over ~25 m) on rural main roads (Florida) and non-city roads without sidewalks (Granite).
- **Trees** – three LOD levels: detailed / four-card middle / two-card billboard.
- **Jersey colour** – Scene tuning → Jersey colour; `rider.setKit(color)` recolours jersey,
  sleeves and frame live.

Debug (with `?debug-frames=1`): `RidgePro.debug.env/pbr/shadows = false` turn pieces off;
`__ridgeWorld.mapped()` returns the mapped world.

Quality: Low = original path. Medium = PBR + IBL + 1024/1024 cascades + FXAA.
High = 2048 near cascade + MSAA + light shafts. Ultra = 4096/2048.
