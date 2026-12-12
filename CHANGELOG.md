# Changelog

All notable changes to `transit-sim` (`loadskatesim.amirulazhj.tech`) are documented in this file.

## [2.0.0] — 2026-12-12

Major usability, solver integrity, and standards overhaul following external structural PE, rigging lead, and open-source QA beta testing.

### Breaking / Default Behavior Changes
- **General Calculator Mode Default:** `/amr/` now starts in `General Calculator Mode` evaluating actual platform footprint area (`L × W`) instead of silently grading against Pentamaster's hardcoded `16.06 m²` overall bay envelope.
- **Separated Reference Case Studies:** `S2 rev.00.1` (`2× TS-10T + 4× CRQ-8`, `8,280 kg`) and `PE J2-ANA-1-1` (`83 kN` asymmetric FEA benchmark) are now explicit reference case-study presets with guardrail banners; the PE FEA `M_des` override no longer masks modified spans (`L != 2.80 m`), slab thicknesses (`h != 150 mm`), EC2 code, or `+1.0 kPa` M&E loads.
- **General Mode Defaults:** Equipment payload starts at `5,000 kg` (`min="500"`), optional transport skid mass unchecked (`0 kg`), and bottom tension rebar (`A_s,prov`, `fy`, concrete cover `c`) is directly editable.
- **Hardcoded Fallbacks Removed:** Clearing `Slab Thickness h` or `Concrete Grade` now properly switches affected structural cards to `PENDING` instead of silently substituting `150 mm / C25/30 / BRC B7`.
- **Dashboard Card Order:** `FLOOR DEFLECTION` is placed before `OVERALL RESULT & FIELD ACTION` (Card 10 on `/amr/`, Card 9 on `/mobile_base/`), with Plate checks included in the final verdict gate and actionable rigging notes displayed on `PASS`/`FAIL`.

### Fixed
- **Crash on Cleared `Slab Thickness h`:** Fixed `TypeError` (`zMax_mm.toFixed(1)` on `null`) in `renderAmrFormulaSteps()`.
- **Eurocode 2 (`EN 1992-1-1`) Consistency:** Added EC2 `1.35 G_k + 1.50 Q_k` load combinations, EC2 `K`-factor flexure, `0.6 f_ck` / `f_cd` bearing limits, `E_cm` modulus, `4.0d` overlapping punching perimeters against `1.0·v_Rd,c`, and dynamic Card 5 / Formula Drawer limit labels.
- **Spreader Plate Minimum Stiffness & Gate:** Removed narrow bogie-width clamp (`bogieWidth + 4h`) and added thin-sheet wheel-bridging stiffness floor (`t_req_bridge`) so thin/curling plates fail `OVERALL RESULT`.
- **Longitudinal Mode 3 Alignment:** Fixed `spanAlign: 'longitudinal'` to group actual coordinates per rig setup (`2/4/6/8/10-Skate`) so 100% of rig mass is preserved, and report out-of-span axles.
- **Deflection Yield/Crack Checks:** Prevented over-stressed yielded slabs (`M_des > M_ult`) from reporting `PASS` deflection and added serviceability cracking notes (`M_ser > M_cr`).
- **Dark-Mode Print & PDF Config Traceability:** Reset CSS custom properties + `.tree-node-root` to light colors in `@media print`, fixed card grid orphans at `<= 1024px`, added `#sfdBmdCanvas` aspect-ratio & `.eq-row` wrapping, and added `#printConfigSummary` so PDF exports preserve active code/model/span settings.
- **`/mobile_base/` Parity & Bugs:** Prevented initial `FAIL (Shear)` before slab thickness entry, exposed `A_s,prov` + `Card 8 Floor Deflection`, computed `M_des`/`M_ult`/`As_req` during span checks, and aligned Mode 1 formula prose.
- **Docs & UI Sync:** Updated `README.md`, bumped cache-busters to `?v=20`, synced `TC 30Ton` card header and `CUSTOM` follower/caster weight selection.

## [1.x] — 2026-11
- Initial release (`/` route selector, `/amr/` machine skate checks, `/mobile_base/` swivel caster checks), multi-point SFD/BMD plotter, Gent + Hertz elastomer contact math, live formula steps drawer, and Pentamaster Level 2 S2 Slab alignment (`rev.00.1` & `PE J2-ANA-1-1`).
