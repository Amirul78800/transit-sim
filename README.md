# Floor Loading Assessment Simulator (`transit-sim`) — v2.0.0

An interactive zero-build structural engineering simulator for evaluating heavy machinery rigging transport (**Powered / Towed Machine Skates / AMRs** and **Wheeled Mobile Bases**) across suspended concrete floor slabs under **BS 8110-1:1997** and **Eurocode 2 (EN 1992-1-1)**.

🌐 **Live Simulator:** [loadskatesim.amirulazhj.tech](https://loadskatesim.amirulazhj.tech/)  
👤 **Author:** [amirulazhj.tech](https://amirulazhj.tech/) · **GitHub:** [@Amirul78800](https://github.com/Amirul78800)

---

## Features & Routes (`v2.0.0`)

* **`/`** — Setup selector between **Machine Skates (Powered / Towed / AMR)** and **Wheeled Mobile Base (Casters)**.
* **`/amr/`** — Machine Skate Rigging Assessment (**Cards 1–10**):
  * **General Calculator Mode (Default):** Evaluates actual entered platform dimensions (`L × W`), adjustable equipment weights (`500–15,000 kg`), optional transport skid/subframe, editable bottom tension rebar (`A_s,prov`, `fy`, concrete cover `c`), and combined coaxial fork punching shear.
  * **Verified Reference Case Studies:** One-click toggles to load the Pentamaster Level 2 `150 mm` S2 slab benchmarks (**`S2 rev.00.1`** `6-Skate 2×TS-10T + 4×CRQ-8`, `8,280 kg / 81.23 kN` and **`PE J2-ANA-1-1`** `83 kN` asymmetric FEA benchmark) cleanly separated from general calculations.
  * **Rigid Setup Options:** `2-Skate`, `4-Pt`, `6-Skate`, `8-Pt`, and `10-Pt` rigs using `TS-10T` / `TC 30Ton` drive skates and `GST` / `SRS` / `CRQ` / `Custom` follower skates.
  * **Live Textbook Calculations Drawer:** Expands Sections 1–5 from symbolic equation → live substituted values → result matched 1-to-1 with Dashboard Cards 1–10.
* **`/mobile_base/`** — Heavy-duty swivel caster platform check (**Cards 1–9**) supporting `4`, `6`, or `8` single or twin-wheel casters (`Ø150–250 mm`, `Φ = 1.25–1.40`), editable rebar `A_s,prov`, and **Card 8 Floor Deflection** (`L/500`, `L/250`).

## Engineering Standards & Solvers

* **Platform / Envelope UDL & Load Cascade:** Gravity accumulation checked against design UDL rating in `kN/m²` and `t/m²` (`EN 1991-1-1 §6.3`), dynamic amplification (`Φ`), and `TR34` 3-point rocking (`35%` fork concentration).
* **Mode 1 — Surface Contact Bearing (`Gent + Hertz` & `Rigid Patch`):** Elastomer modulus `E_PU` from Shore A hardness & Poisson ratio `ν` (`0.49` / `0.50`) and Hertzian line contact `b = √(4FR / (π Lw E*))` plus rigid patch bearing checked against **BS 8110-1** (`0.4·f_cu` unfactored / `0.6·f_cu` ULS) and **EC2 Cl. 6.7** (`0.6·f_ck` / `f_cd`).
* **Mode 2 — Punching Shear & `Q_k` Check:** Checks loaded-face diagonal shear (`v_face <= 0.8√f_cu` BS 8110 / `v_Rd,max` EC2), control perimeter (`1.5d` BS 8110-1 Cl. 3.7.7 / `2.0d` EC2 Cl. 6.4), single & adjacent-wheel overlap perimeters, and `EN 1991-1-1` concentrated point loads (`Q_k = 4.5 / 7.0 kN`).
* **Mode 3 — Multi-Point Strip Bending, Rebar Capacity & SFD/BMD:** Solves exact simply supported `V(x)` and `M(x)` per `1.0 m` slab strip (`Transverse Strip` or full-rig `Longitudinal` axles) using `BS 8110-1 Cl. 3.5.2.2` or `45°` dispersion, ULS `γ_G M_DL + γ_Q M_LL` (`1.4/1.6` BS 8110 or `1.35/1.50` EC2) with optional `+1.0 kPa` M&E hanging DL, and `A_s,req <= A_s,prov` / `M_des <= M_ult`.
* **Serviceability Deflection (`BS 8110-1 Pt. 2` / `EC2`):** Evaluates dead, live, and total mid-span deflection against `L/500` and `L/250`, flagging cracking (`M_ser > M_cr`) and post-yield invalidation (`M_des > M_ult`).
* **Spreader Plate Rigidity & PDF Export Summary:** Cantilever + wheel-bridging minimum thickness `t_req` (`AISC Design Guide 1`) gated into Overall Result, plus a print-only active configuration summary with light-mode CSS overrides for clean Dark-Mode PDF exports.

## Running Locally & Contributing

This is a zero-build static ES-module web app (`wrangler.json` ready for Cloudflare Workers / Pages).

```bash
# 1. Serve locally
cd transit-sim
python3 -m http.server 8080

# 2. Run benchmark parity & v2.0.0 regression test suite (Node >= 20)
node tests/verify_reports.mjs
```

Contributions, engineering edge-case refinements, and Pull Requests are very welcome! See [CHANGELOG.md](CHANGELOG.md) or open an [issue](https://github.com/Amirul78800/transit-sim/issues).

## License

Released under the [MIT License](LICENSE).
