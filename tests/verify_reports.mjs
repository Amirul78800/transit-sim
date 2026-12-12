import assert from 'node:assert/strict';
import {
  gentModulusMPa,
  hertzLineContact,
  runPhysicsCalculations,
  runMobileBaseCalculations
} from '../js/physics.js';
import { APP_VERSION, CATALOG_MODELS, CASE_STUDY_PRESETS } from '../js/data.js';
import { renderAmrFormulaSteps } from '../js/renderer.js';

const approx = (actual, expected, tol = 0.015, label = '') => {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} ± ${tol}, got ${actual}`
  );
};

assert.equal(APP_VERSION, '2.0.0', 'Major version must be 2.0.0');

const crq = CATALOG_MODELS['CRQ-8'];
const caseS2 = CASE_STUDY_PRESETS.s2_rev00_1;
const s2Base = {
  ...caseS2,
  followerUnitWeight: crq.unitTare,
  nFollowerWheels: crq.wheels,
  dFollower: crq.dia,
  wFollower: crq.width,
  matKey: 'pu',
  shoreA: 95,
  plateEnabled: false,
  B_plate: 610,
  L_plate: 2440,
  t_plate: 10,
  plateMatKey: 'ss400',
  rhoL: null,
  dSlab: null
};

// 1. Gent Modulus & Poisson Ratio E*
const E_pu = gentModulusMPa(95);
approx(E_pu, 43.83, 0.01, 'Gent E (95A)');
const hz49 = hertzLineContact(3385, 130, 85, 'pu', 95, 0.49);
const hz50 = hertzLineContact(3385, 130, 85, 'pu', 95, 0.50);
approx(hz49.E_star, 57.68, 0.01, 'E* (nu=0.49)');
approx(hz50.E_star, 58.44, 0.01, 'E* (nu=0.50)');

// 2. Case Study Primary — Level 2 S2 Slab (rev.00.1: 2x TS-10T + 4x CRQ-8)
const rep = runPhysicsCalculations({ ...s2Base });
approx(rep.grossMass, 8280, 0.1, 'Report grossMass');
approx(rep.grossWeight_kN, 81.23, 0.01, 'Report F_total');
approx(rep.udl_kPa, 9.72, 0.01, 'Report skid UDL');
approx(rep.overallUdl_kPa, 5.06, 0.01, 'Report PNM overall UDL (16.06 m^2)');
approx(rep.overallAllow_kN, 120.45, 0.01, 'Report PNM overall allowable load');
assert.equal(rep.isUdlPass, true, 'Report overall UDL PASS');

approx(rep.nominalSkateLoad_kN, 13.54, 0.01, 'Report equal 1/6 skate load');
approx(rep.powEval.staticWheel_kN, 3.38, 0.01, 'Report TS-10T static wheel');
approx(rep.powEval.peakWheel_kN, 6.82, 0.01, 'Report TS-10T peak wheel');
approx(rep.folEval.staticWheel_kN, 1.69, 0.01, 'Report CRQ-8 static wheel');
approx(rep.folEval.peakWheel_kN, 3.41, 0.01, 'Report CRQ-8 peak wheel');
approx(rep.folEval.peakFork_kN, 6.82, 0.01, 'Report CRQ-8 dual fork cluster');

// Mode 1: Gent + Hertz + 1.6x ULS (TS-10T 65/85 & CRQ-8 57.5/60)
approx(rep.powEval.hertzStatic.area_mm2, 1285, 2.0, 'TS-10T static A_Hertz');
approx(rep.powEval.hertz.area_mm2, 1824, 2.0, 'TS-10T peak A_Hertz');
approx(rep.powEval.hertzStatic.p_mean, 2.63, 0.015, 'TS-10T static P_mean');
approx(rep.powEval.hertz.p_mean, 3.74, 0.015, 'TS-10T peak P_mean');
approx(rep.powEval.hertz.p_mean * 1.6, 5.98, 0.02, 'TS-10T 1.6x ULS P_mean');

approx(rep.folEval.hertzStatic.area_mm2, 718, 2.0, 'CRQ-8 static A_Hertz');
approx(rep.folEval.hertz.area_mm2, 1019, 2.0, 'CRQ-8 peak A_Hertz');
approx(rep.folEval.hertzStatic.p_mean, 2.36, 0.015, 'CRQ-8 static P_mean');
approx(rep.folEval.hertz.p_mean, 3.35, 0.015, 'CRQ-8 peak P_mean');
approx(rep.folEval.hertz.p_mean * 1.6, 5.36, 0.02, 'CRQ-8 1.6x ULS P_mean');
approx(rep.rigidPatch_unfactored_MPa, 4.01, 0.02, 'Report Rigid Patch (85x20) unfactored');
approx(rep.rigidPatch_uls_MPa, 6.42, 0.02, 'Report Rigid Patch (85x20) 1.6x ULS');
assert.equal(rep.isMode1Pass, true, 'Report Mode 1 PASS');

// Mode 2: BS 8110-1 Cl. 3.7.7 (d_v = 130 mm)
approx(rep.effectiveDSlab, 130, 0.1, 'BS 8110 d_v = 130 mm');
approx(rep.F_ult_wheel_N / 1000, 10.92, 0.02, 'Report Mode 2 F_ult');
approx(rep.v_face_MPa, 0.40, 0.015, 'Report Mode 2 Face Shear (0.40 MPa)');
approx(rep.punch.v_Ed_1, 0.047, 0.002, 'Report Mode 2 1.5d Single Wheel (0.047 MPa)');
approx(rep.v_overlap_MPa, 0.098, 0.002, 'Report Mode 2 1.5d Adjacent Overlap (0.098 MPa)');
approx(rep.punch.v_Rd_c, 0.59, 0.01, 'Report vc (0.59 MPa)');
approx(rep.halfVc_MPa, 0.30, 0.01, 'Report 0.5*vc (0.30 MPa)');
assert.equal(rep.isMode2Pass, true, 'Report Mode 2 PASS');

// Mode 3: BS 8110-1 Cl. 3.5.2.2 + 1.4 DL + 1.6 LL + BRC Mesh B7
approx(rep.b_e_governing, 2.28, 0.01, 'BS 8110 be_mid (2.28 m)');
approx(rep.beam.V_max_kNm, 14.64, 0.015, 'Report Mode 3 V_LL');
approx(rep.beam.M_max_kNm, 7.66, 0.015, 'Report Mode 3 M_LL');
approx(rep.M_DL_kNm, 3.53, 0.01, 'Report Mode 3 M_DL (3.60 kPa)');
approx(rep.M_des_kNm, 17.20, 0.015, 'Report Mode 3 M_des');
approx(rep.M_ult_kNm, 18.50, 0.015, 'BRC Mesh B7 M_ult');
approx(rep.As_req_mm2_m, 357.8, 0.25, 'BRC Mesh B7 As_req');
assert.equal(rep.isMode3Pass, true, 'Report Mode 3 PASS');

// Deflection: BS 8110-1 Part 2
approx(rep.deflection.EI_kNm2, 7312.5, 0.5, 'Slab EI');
approx(rep.deflection.delta_DL_mm, 0.39, 0.01, 'Report delta_DL');
approx(rep.deflection.delta_LL_mm, 0.83, 0.015, 'Report delta_LL');
approx(rep.deflection.delta_total_mm, 1.22, 0.015, 'Report delta_total');
assert.equal(rep.isDeflectionPass, true, 'Report Deflection PASS');
assert.equal(rep.allPass, true, 'Report Overall ALL PASS');

// 3. Case Study — PE Structural Report Model (J2-ANA-1-1)
const pe = runPhysicsCalculations({ ...s2Base, calcModel: 'pe' });
approx(pe.peData.totalLoad_kN, 83.0, 0.1, 'PE Frame Load (83 kN)');
approx(pe.overallUdl_kPa, 5.17, 0.01, 'PE Overall UDL');
approx(pe.maxWheelLoad_kN, 7.40, 0.01, 'PE Governing Wheel (7.4 kN)');
approx(pe.rigidPatch_uls_MPa, 9.87, 0.02, 'PE Rigid Patch (60x20, 1.6x)');
approx(pe.v_face_MPa, 0.57, 0.03, 'PE Mode 2 Face Shear (~0.57/0.6 MPa)');
approx(pe.punch.v_Ed_1, 0.053, 0.002, 'PE Mode 2 1.5d Shear (~0.053 MPa)');
approx(pe.M_des_kNm, 15.30, 0.01, 'PE Mode 3 FEA M_des');
approx(pe.As_req_mm2_m, 319, 1.5, 'PE Mode 3 As_req');
assert.equal(pe.peFeaUsed, true, 'PE FEA benchmark applies on S2 baseline');
assert.equal(pe.allPass, true, 'PE Model ALL PASS');

// 4. v2.0.0 General Calculator Mode & Bug-Fix Assertions
const genDefault = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'general',
  overallArea_m2: null,
  mPnm: 5000,
  mBase: 0
});
assert.equal(genDefault.useOverallActive, false, 'General mode must evaluate actual plat.area');
approx(genDefault.udl_kPa, 6.78, 0.02, 'General 5t rig actual UDL (8.36 m^2)');
assert.equal(genDefault.isUdlPass, true, 'General 5t rig UDL PASS');
assert.equal(genDefault.allPass, true, 'General 5t default ALL PASS');

const smallCnc = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'general',
  overallArea_m2: null,
  platL: 2.00,
  platW: 1.50,
  mPnm: 4500,
  mBase: 0
});
approx(smallCnc.udl_kPa, 17.27, 0.02, 'Small 3.0 m^2 CNC skid UDL');
assert.equal(smallCnc.isUdlPass, false, 'General mode must FAIL 17.27 kN/m^2 UDL');

// Bug 1: Clearing hSlab must not crash formula renderer or fake 150 mm results
const hCleared = runPhysicsCalculations({ ...s2Base, calcModel: 'general', overallArea_m2: null, hSlab: null });
assert.equal(hCleared.hasHSlab, false);
assert.equal(hCleared.effectiveDSlab, null);
assert.equal(hCleared.M_ult_kNm, null);
assert.equal(hCleared.isMode2Pass, null);
assert.equal(hCleared.isDeflectionPass, null);
const formulaEl = { innerHTML: '' };
renderAmrFormulaSteps(formulaEl, { ...s2Base, hSlab: null }, hCleared);
assert.ok(formulaEl.innerHTML.includes('Pending'), 'Cleared hSlab formula steps render safely');

// Bug 2: PE mode must NOT override 6.0 m / 200 mm / C30/37 / EC2 slab with 15.3 kNm/m FEA
const peModified = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'pe',
  mPnm: 4500,
  mBase: 0,
  hSlab: 200,
  concreteGradeKey: 'C30/37',
  spanL: 6.0,
  designCode: 'EC2'
});
assert.equal(peModified.peFeaUsed, false, 'PE FEA override blocked on 6.0m/200mm/EC2 slab');
assert.ok(peModified.M_des_kNm > 30, 'Live EC2 M_des computed cleanly instead of frozen 15.3');
assert.equal(peModified.isMode3Pass, false, 'Over-stressed 6.0 m B7 slab fails properly even in PE mode');
assert.equal(peModified.deflection.isYielded, true, 'Deflection flagged yielded when M_des > M_ult');
assert.equal(peModified.isDeflectionPass, false, 'Yielded slab deflection fails');

// PE on 4-Pt & 2-Skate patch width
const pe4Pt = runPhysicsCalculations({ ...s2Base, calcModel: 'pe', activeSetup: 2, skateBiasPct: 35 });
assert.equal(pe4Pt.peData, null);
assert.ok(pe4Pt.peNote && pe4Pt.peNote.includes('4-Skate'), 'PE note explains 4-Pt fallback');
const pe2Sk = runPhysicsCalculations({ ...s2Base, calcModel: 'pe', activeSetup: 1, skateBiasPct: 60 });
assert.equal(pe2Sk.rigidPatchW_mm, 85, 'PE 2-Skate keeps TS-10T 85 mm tread width');
approx(pe2Sk.powEval.peakWheel_kN, 20.0, 0.1, 'PE 2-Skate powEval peak wheel syncs to 20.0 kN');

// Bug 3: Eurocode 2 consistency
const ec2Run = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'general',
  overallArea_m2: null,
  designCode: 'EC2',
  concreteGradeKey: 'C20/25',
  pAllowFloor: null
});
assert.equal(ec2Run.gammaDL, 1.35, 'EC2 gamma_G = 1.35');
assert.equal(ec2Run.gammaLL, 1.50, 'EC2 gamma_Q = 1.50');
approx(ec2Run.mode1Limit_MPa, 12.0, 0.05, 'EC2 dry limit 0.6*f_ck = 12.0 MPa on C20/25');
approx(ec2Run.mode1UlsLimit_MPa, 11.33, 0.05, 'EC2 f_cd = 11.33 MPa on C20/25');
approx(ec2Run.punch.v_Rd_max, 2.50, 0.02, 'EC2 C20/25 v_Rd,max = 2.50 MPa');
assert.equal(ec2Run.punch.perimeterLabel, '2.0d');

const noLimit = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'general',
  overallArea_m2: null,
  concreteGradeKey: null,
  pAllowFloor: null
});
assert.equal(noLimit.mode1Limit_MPa, null);
assert.equal(noLimit.isMode1Pass, null, 'Mode 1 pending when both concrete grade and P_allow omitted');

// Bug 4: Spreader Plate stiffness & Overall Verdict Gate
const thinPlywood = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'general',
  overallArea_m2: null,
  plateEnabled: true,
  plateMatKey: 'plywood',
  B_plate: 1220,
  L_plate: 2440,
  t_plate: 2
});
assert.equal(thinPlywood.isCurling, true, '2 mm plywood must curl');
assert.ok(thinPlywood.t_req >= 18, '2 mm plywood t_req bridging threshold enforced');
assert.equal(thinPlywood.isPlatePass, false);
assert.equal(thinPlywood.allPass, false, 'Curling plate must fail overall verdict');

const smallPlate = runPhysicsCalculations({
  ...s2Base,
  calcModel: 'general',
  overallArea_m2: null,
  plateEnabled: true,
  B_plate: 300,
  L_plate: 300,
  t_plate: 10
});
assert.equal(smallPlate.isPlateUndersized, true);
assert.equal(smallPlate.allPass, false, 'Undersized plate must fail overall verdict');

// Bug 5: Longitudinal Alignment preserves 100% rig load on 4-Pt & 10-Pt
for (const setupId of [2, 3, 4, 5]) {
  const longRun = runPhysicsCalculations({
    ...s2Base,
    calcModel: 'general',
    overallArea_m2: null,
    activeSetup: setupId,
    spanL: 6.0,
    spanAlign: 'longitudinal'
  });
  const totalOnBeam = longRun.beam.activeLoads.reduce((s, l) => s + l.P_kN, 0);
  approx(totalOnBeam, longRun.grossWeight_kN, 0.1, `Longitudinal setup ${setupId} preserves 100% gross load`);
}

// 5. Legacy regression: +1.0 kPa M&E, 45deg, SRS-6 Lw=30 mm, Mobile Base initial pending & loaded
const withMe = runPhysicsCalculations({ ...s2Base, meLoadOn: true });
assert.equal(withMe.isMode3MomentPass, false, '+1.0 kPa M&E pushes 2.8m B7 over M_ult');

const deg45 = runPhysicsCalculations({ ...s2Base, beMode: '45deg' });
approx(deg45.b_e_governing, 0.90, 0.01, '45deg TS-10T be = 0.90 m');

const srs = CATALOG_MODELS['SRS-6'];
const srsRun = runPhysicsCalculations({
  ...s2Base,
  followerModelKey: 'SRS-6',
  followerUnitWeight: srs.unitTare,
  nFollowerWheels: srs.wheels,
  dFollower: srs.dia,
  wFollower: srs.width,
  addLoadPerFollower: 12,
  nuPU: 0.50
});
approx(srsRun.folEval.hertzStatic.p_mean, 3.36, 0.015, 'SRS-6 static P_mean (Lw=30)');
approx(srsRun.folEval.hertz.p_mean, 4.77, 0.015, 'SRS-6 peak P_mean (Lw=30)');

// Mobile Base: blank Building Spec greets with PENDING (not FAIL Shear)
const mbInit = runMobileBaseCalculations({
  mPnm: 5000, mFrame: 700, numCasters: 6, wheelsPerCaster: 2,
  platL: 3.80, platW: 2.40, hSlab: null, spanL: null, concreteGradeKey: null, pAllowFloor: null
});
assert.equal(mbInit.isUdlPass, true, 'Mobile Base 5t default UDL passes');
assert.equal(mbInit.isMode1Pass, null, 'Mobile Base Mode 1 pending when limits unknown');
assert.equal(mbInit.isMode2Pass, null, 'Mobile Base Mode 2 pending before slab h entered');
assert.equal(mbInit.isMode3Pass, null, 'Mobile Base Mode 3 pending before span L entered');
assert.equal(mbInit.isDeflectionPass, null, 'Mobile Base Deflection pending');

const mbLoaded = runMobileBaseCalculations({
  mPnm: 5000, mFrame: 700, numCasters: 6, wheelsPerCaster: 2,
  platL: 3.80, platW: 2.40, hSlab: 150, concreteGradeKey: 'C25/30',
  asProv_mm2_m: 385, fy_MPa: 460, spanL: 3.0, pAllowFloor: 12.0, udlLimit_kPa: 7.50
});
assert.ok(mbLoaded.M_des_kNm > 0 && mbLoaded.M_ult_kNm > 0 && mbLoaded.deflection !== null, 'Mobile Base computes M_des, M_ult, and Deflection');

console.log('ALL V2.0.0 BENCHMARK PARITY, EDGE-CASE FIXES & REGRESSION CHECKS PASSED!');
