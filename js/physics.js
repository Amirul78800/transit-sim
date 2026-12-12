import {
  G, CONFIRMED_UDL_KPA, S2_DEFAULTS, PE_BENCHMARK, MAT_DATA, PLATE_MAT_DATA,
  POWERED_MODELS, CATALOG_MODELS, CONCRETE_GRADES
} from './data.js?v=20';

const isPosNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const round2 = (v) => Math.round(v * 100) / 100;

export function gentModulusMPa(shoreA) {
  const s = Math.min(99, Math.max(20, shoreA));
  return (0.0981 * (56.0 + 7.62336 * s)) / (0.137505 * (254.0 - 2.54 * s));
}

export function hertzLineContact(F_N, dia_mm, width_mm, matKey, shoreA = 95, nuOverride = null) {
  const R_mm = dia_mm / 2.0;
  const nu_c = 0.20;
  const E_c = 30000.0;

  let E_w, nu_w, E_star;
  if (matKey === 'pu') {
    E_w = gentModulusMPa(shoreA);
    nu_w = isPosNum(nuOverride) ? nuOverride : MAT_DATA.pu.nu;
    // Elastomer on concrete (E_c >> E_w): report standard uses rigid-substrate form E* = E / (1 - nu^2)
    E_star = E_w / (1.0 - nu_w * nu_w);
  } else {
    E_w = MAT_DATA[matKey].E;
    nu_w = MAT_DATA[matKey].nu;
    E_star = 1.0 / ((1 - nu_w * nu_w) / E_w + (1 - nu_c * nu_c) / E_c);
  }

  const b_mm = F_N > 0 ? Math.sqrt((4.0 * F_N * R_mm) / (Math.PI * width_mm * E_star)) : 0;
  const area_mm2 = 2.0 * b_mm * width_mm;
  const p_mean = area_mm2 > 0 ? F_N / area_mm2 : 0;
  const p_max = area_mm2 > 0 ? (2.0 * F_N) / (Math.PI * b_mm * width_mm) : 0;

  return { E_w, nu_w, E_star, b_mm, contactWidth_mm: 2.0 * b_mm, area_mm2, p_mean, p_max };
}

export function punchingShearCheck({ V_Ed_N, a1_mm, a2_mm, d_mm, f_ck, f_cu, rho_l, code = 'BS8110', beta = 1.0 }) {
  const u0_mm = 2.0 * (a1_mm + a2_mm);
  const hasD = isPosNum(d_mm);
  const hasConcrete = isPosNum(f_ck) && isPosNum(f_cu);
  const hasRho = isPosNum(rho_l);

  const v_Ed_0 = hasD ? (beta * V_Ed_N) / (u0_mm * d_mm) : null;
  let u1_mm = null;
  let v_Ed_1 = null;
  let v_Rd_max = null;
  let v_Rd_c = null;

  if (code === 'EC2') {
    if (hasD) {
      u1_mm = u0_mm + 4.0 * Math.PI * d_mm;
      v_Ed_1 = (beta * V_Ed_N) / (u1_mm * d_mm);
    }
    if (hasConcrete) {
      const nu = 0.6 * (1.0 - f_ck / 250.0);
      const f_cd = (0.85 * f_ck) / 1.5;
      v_Rd_max = 0.4 * nu * f_cd;
      if (hasD && hasRho) {
        const rho_eff = Math.min(0.02, rho_l);
        const k = Math.min(1.0 + Math.sqrt(200.0 / d_mm), 2.0);
        const v_min = 0.035 * Math.pow(k, 1.5) * Math.sqrt(f_ck);
        v_Rd_c = Math.max(0.12 * k * Math.pow(100.0 * rho_eff * f_ck, 1 / 3), v_min);
      }
    }
  } else {
    if (hasD) {
      u1_mm = u0_mm + 12.0 * d_mm;
      v_Ed_1 = (beta * V_Ed_N) / (u1_mm * d_mm);
    }
    if (hasConcrete) {
      v_Rd_max = Math.min(0.8 * Math.sqrt(f_cu), 5.0);
      if (hasD && hasRho) {
        const pct = Math.min(3.0, Math.max(0.15, rho_l * 100.0));
        const f_cu_eff = Math.min(40.0, f_cu);
        const depthFactor = Math.max(0.67, Math.pow(400.0 / d_mm, 0.25));
        v_Rd_c = ((0.79 * Math.pow(pct, 1 / 3) * depthFactor) / 1.25) * Math.pow(f_cu_eff / 25.0, 1 / 3);
      }
    }
  }

  const pass_u0 = (v_Ed_0 !== null && v_Rd_max !== null) ? (v_Ed_0 <= v_Rd_max) : null;
  const pass_u1 = (v_Ed_1 !== null && v_Rd_c !== null) ? (v_Ed_1 <= v_Rd_c) : null;
  const utilization = (v_Ed_0 !== null && v_Ed_1 !== null && v_Rd_max !== null && v_Rd_c !== null)
    ? Math.max(v_Ed_0 / v_Rd_max, v_Ed_1 / v_Rd_c)
    : null;

  return {
    code,
    perimeterLabel: code === 'EC2' ? '2.0d' : '1.5d',
    u0_mm, u1_mm,
    v_Ed_0, v_Rd_max, pass_u0,
    v_Ed_1, v_Rd_c, pass_u1,
    utilization
  };
}

export function methodBBending(loads_kN_pos_m, L_m) {
  const active = loads_kN_pos_m
    .filter(([, a]) => a > 1e-6 && a < L_m - 1e-6)
    .sort((x, y) => x[1] - y[1]);

  if (active.length === 0) return { RA_kN: 0, RB_kN: 0, a_crit_m: L_m / 2, M_max_kNm: 0 };

  const totalP = active.reduce((s, [p]) => s + p, 0);
  const RB = active.reduce((s, [p, a]) => s + p * a, 0) / L_m;
  const RA = totalP - RB;

  let bestA = L_m / 2;
  let bestM = 0;
  for (let i = 0; i < active.length; i++) {
    const [, a] = active[i];
    let mHere = RA * a;
    for (let j = 0; j < i; j++) mHere -= active[j][0] * (a - active[j][1]);
    if (mHere > bestM) {
      bestM = mHere;
      bestA = a;
    }
  }
  return { RA_kN: RA, RB_kN: RB, a_crit_m: bestA, M_max_kNm: bestM };
}

// General Multi-Point Simply Supported Beam Solver (SFD + BMD per 1.0 m strip)
export function solveMultiPointBeam(loads, L_m) {
  const positiveLoads = loads.filter((l) => l.pEff_kNm > 0);
  const active = positiveLoads
    .filter((l) => l.x_m > 1e-6 && l.x_m < L_m - 1e-6)
    .sort((a, b) => a.x_m - b.x_m);
  const omittedLoads = positiveLoads.filter((l) => !(l.x_m > 1e-6 && l.x_m < L_m - 1e-6));

  if (active.length === 0 || !isPosNum(L_m)) {
    return {
      L_m: L_m || 0,
      RA_kNm: 0,
      RB_kNm: 0,
      V_max_kNm: 0,
      V_mid_kNm: 0,
      M_max_kNm: 0,
      x_Mmax_m: (L_m || 0) / 2,
      activeLoads: [],
      omittedLoads,
      knotMoments: [],
      sfdPoints: [[0, 0], [L_m || 1, 0]],
      bmdPoints: [[0, 0], [L_m || 1, 0]]
    };
  }

  const totalP = active.reduce((s, l) => s + l.pEff_kNm, 0);
  const RB_kNm = active.reduce((s, l) => s + l.pEff_kNm * l.x_m, 0) / L_m;
  const RA_kNm = totalP - RB_kNm;

  // Group nearly-coincident positions so SFD drops cleanly once per x-coordinate
  const groups = [];
  for (const l of active) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.x_m - l.x_m) < 1e-5) {
      last.pEff_kNm += l.pEff_kNm;
      last.P_kN += l.P_kN;
      last.items.push(l);
    } else {
      groups.push({ x_m: l.x_m, pEff_kNm: l.pEff_kNm, P_kN: l.P_kN, id: l.id, items: [l] });
    }
  }

  const sfdPoints = [[0, 0], [0, RA_kNm]];
  const bmdPoints = [[0, 0]];
  const knotMoments = [];

  let vCurr = RA_kNm;
  let mCurr = 0;
  let prevX = 0;
  let V_max_kNm = Math.max(Math.abs(RA_kNm), Math.abs(RB_kNm));
  let M_max_kNm = 0;
  let x_Mmax_m = L_m / 2;

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    mCurr += vCurr * (g.x_m - prevX);
    sfdPoints.push([g.x_m, vCurr]);
    bmdPoints.push([g.x_m, mCurr]);
    knotMoments.push({ x_m: g.x_m, M_kNm: mCurr, V_before: vCurr, V_after: vCurr - g.pEff_kNm, id: g.id, pEff_kNm: g.pEff_kNm });

    if (mCurr > M_max_kNm) {
      M_max_kNm = mCurr;
      x_Mmax_m = g.x_m;
    }

    vCurr -= g.pEff_kNm;
    sfdPoints.push([g.x_m, vCurr]);
    V_max_kNm = Math.max(V_max_kNm, Math.abs(vCurr));
    prevX = g.x_m;
  }

  mCurr += vCurr * (L_m - prevX);
  sfdPoints.push([L_m, vCurr], [L_m, 0]);
  bmdPoints.push([L_m, 0]);

  // Mid-segment interior shear (e.g., between outer SRS-6 and center TS-10T)
  let V_mid_kNm = 0;
  if (knotMoments.length >= 3) {
    V_mid_kNm = Math.max(Math.abs(knotMoments[0].V_after), Math.abs(knotMoments[knotMoments.length - 1].V_before));
  } else if (knotMoments.length === 1) {
    V_mid_kNm = Math.abs(knotMoments[0].V_before);
  }

  return {
    L_m,
    RA_kNm,
    RB_kNm,
    V_max_kNm,
    V_mid_kNm,
    M_max_kNm,
    x_Mmax_m,
    activeLoads: active,
    omittedLoads,
    knotMoments,
    sfdPoints,
    bmdPoints
  };
}

function evaluateSkateUnit({ nomSkate_kN, peakSkate_kN, nWheels, wheelsPerFork = 1, dia, width, pairWidth, matKey, shoreA, nuPU, chassisW, chassisL }) {
  const staticWheel_kN = nomSkate_kN / nWheels;
  const staticFork_kN = staticWheel_kN * wheelsPerFork;

  let peakFork_kN, peakWheel_kN;
  if (wheelsPerFork >= 2) {
    peakFork_kN = peakSkate_kN * 0.35;
    peakWheel_kN = peakFork_kN / wheelsPerFork;
  } else if (nWheels === 4) {
    peakFork_kN = peakSkate_kN * 0.35;
    peakWheel_kN = peakFork_kN;
  } else {
    const activeRollers = Math.max(2, Math.floor(nWheels * 0.50));
    peakWheel_kN = peakSkate_kN / activeRollers;
    peakFork_kN = peakWheel_kN;
  }

  const hertzStatic = hertzLineContact(staticWheel_kN * 1000, dia, width, matKey, shoreA, nuPU);
  const hertz = hertzLineContact(peakWheel_kN * 1000, dia, width, matKey, shoreA, nuPU);
  const patchW_mm = Math.max(50, pairWidth || width);
  const patchL_mm = Math.max(50, hertz.contactWidth_mm);

  return {
    nomSkate_kN,
    peakSkate_kN,
    staticFork_kN,
    peakFork_kN,
    staticWheel_kN,
    peakWheel_kN,
    nWheels,
    wheelsPerFork,
    dia,
    width,
    forkSpanW_mm: wheelsPerFork >= 2 ? (pairWidth || width) : width,
    hertzStatic,
    hertz,
    patchW_mm,
    patchL_mm,
    chassisW,
    chassisL
  };
}

// Shared Spreader Plate + Modes 1, 2, 3, Flexural Rebar & Deflection Evaluator
function evaluateSlabChecks({
  plat, grossMass, grossWeight_kN, phiDynamic,
  peakSupportLoad_kN, maxForkStatic_kN, maxForkLoad_kN, maxWheelStatic_kN, maxWheelLoad_kN, governing,
  plateEnabled, B_plate, L_plate, t_plate, plateMat,
  pAllowFloor, hSlab, dSlab, concrete, rhoL, designCode, spanL, udlLimit_kPa,
  baseCoords, beMode = 'bs8110', mode3Spec = null,
  calcModel = 'general', meLoadOn = false, peData = null, peFeaAllowed = false,
  peUse60x20Patch = false, peNote = null,
  useOverallUdl = true, overallArea_m2 = null,
  asProv_mm2_m = null, fy_MPa = null, cover_mm = 20, barDia_mm = 7
}) {
  const hasHSlab = isPosNum(hSlab);
  const h_mm = hasHSlab ? hSlab : null;
  const hSlab_m = hasHSlab ? h_mm / 1000.0 : null;
  const safeCover = (typeof cover_mm === 'number' && Number.isFinite(cover_mm) && cover_mm >= 5) ? cover_mm : 20;
  const safeBarDia = isPosNum(barDia_mm) ? barDia_mm : 7;

  // BS 8110-1 / EC2 depths: d_v = h - c (130 mm on 150 mm w/ 20 cover), flexural d = h - c - bar/2 (126.5 mm)
  const effectiveDSlab = hasHSlab ? (isPosNum(dSlab) ? Math.min(h_mm, dSlab) : Math.max(20, h_mm - safeCover)) : null;
  const dFlex_mm = hasHSlab ? Math.max(20, h_mm - safeCover - safeBarDia / 2.0) : null;
  const zMax_mm = dFlex_mm ? Math.floor(0.95 * dFlex_mm * 10) / 10 : null; // 120.1 mm on 150 mm S2

  const hasAsProv = isPosNum(asProv_mm2_m);
  const effectiveAsProv = hasAsProv ? asProv_mm2_m : null;
  const safeFy = isPosNum(fy_MPa) ? fy_MPa : (designCode === 'EC2' ? 500 : 460);

  const hasRhoL = isPosNum(rhoL);
  const effectiveRhoL = hasRhoL ? rhoL : ((hasAsProv && effectiveDSlab) ? (effectiveAsProv / (1000.0 * effectiveDSlab)) : null);
  const hasSpanL = isPosNum(spanL);
  const hasPAllow = isPosNum(pAllowFloor);
  const hasUdlLimit = isPosNum(udlLimit_kPa);

  const gammaDL = designCode === 'EC2' ? 1.35 : 1.40;
  const gammaLL = designCode === 'EC2' ? 1.50 : 1.60;
  const gammaULS = gammaLL;
  const singlePlateMass = (B_plate / 1000) * (L_plate / 1000) * (t_plate / 1000) * plateMat.rho;

  // UDL Checks: Actual Skid Platform area always primary in General Mode; Overall envelope only when explicitly provided > plat.area
  const hasPeActive = Boolean(calcModel === 'pe' && peData);
  const activeWeight_kN = hasPeActive ? peData.totalLoad_kN : grossWeight_kN;
  const udl_kPa = activeWeight_kN / plat.area;
  const udl_ton = (grossMass / 1000) / plat.area;
  const udlLimit_ton = hasUdlLimit ? udlLimit_kPa / G : null;
  const isSkidUdlPass = hasUdlLimit ? (udl_kPa <= udlLimit_kPa) : null;

  const useOverallActive = Boolean(useOverallUdl && isPosNum(overallArea_m2) && overallArea_m2 > plat.area);
  const effectiveOverallArea = useOverallActive ? overallArea_m2 : null;
  const overallUdl_kPa = effectiveOverallArea ? (activeWeight_kN / effectiveOverallArea) : null;
  const overallAllow_kN = (effectiveOverallArea && hasUdlLimit) ? (effectiveOverallArea * udlLimit_kPa) : null;
  const isOverallUdlPass = (overallUdl_kPa !== null && hasUdlLimit) ? (overallUdl_kPa <= udlLimit_kPa) : null;
  const isUdlPass = useOverallActive ? isOverallUdlPass : isSkidUdlPass;

  // Spreader Plate
  const B_code_min = hasHSlab ? 2 * h_mm : null;
  const bogieWidth = governing.chassisW;
  const isPlateUndersized = plateEnabled && (B_plate < bogieWidth || L_plate < governing.chassisL);
  const plateCapLimitW = hasHSlab ? (bogieWidth + 4 * h_mm) : B_plate;
  const effectivePlateCapW = Math.min(B_plate, plateCapLimitW);
  const plateContactL = Math.min(L_plate, Math.max(governing.chassisL, hasHSlab ? B_code_min : 0));

  const cantilever_c = (plateEnabled && !isPlateUndersized)
    ? Math.max(0, (effectivePlateCapW - bogieWidth) / 2)
    : 0;
  const pNominal_MPa = (peakSupportLoad_kN * 1000) / (effectivePlateCapW * plateContactL);

  const t_req_cantilever = (plateEnabled && cantilever_c > 0)
    ? (cantilever_c * Math.sqrt((3 * pNominal_MPa) / plateMat.sigma_allow))
    : 0;
  // Minimum bridging plate stiffness to prevent thin-sheet dimpling under local wheel loads (10 mm SS400 >= 6.0 mm min)
  const t_req_bridge = (plateEnabled && !isPlateUndersized)
    ? (6.0 * Math.sqrt(180.0 / plateMat.sigma_allow))
    : 0;
  const t_req = plateEnabled ? Math.max(t_req_cantilever, t_req_bridge) : 0;

  const isRigid = plateEnabled && !isPlateUndersized && (t_plate >= t_req);
  const isCurling = plateEnabled && !isPlateUndersized && (t_plate < t_req);
  const isPlatePass = plateEnabled ? (!isPlateUndersized && isRigid) : true;

  let Beff = bogieWidth;
  if (plateEnabled && !isPlateUndersized) {
    if (isRigid) {
      Beff = effectivePlateCapW;
    } else {
      const sr = t_req > 0 ? Math.max(0.05, Math.min(1.0, t_plate / t_req)) : 1.0;
      Beff = bogieWidth + 2 * cantilever_c * Math.pow(sr, 1.5);
    }
  }

  // Mode 1: Local Compression (Gent + Hertz + ULS Factor & Rigid Patch)
  let contactPressure_static_mean_MPa, contactPressure_mean_MPa, contactPressure_max_MPa;
  if (plateEnabled && isRigid) {
    const pStaticPlate = ((activeWeight_kN / Math.max(1, baseCoords.length)) * 1000) / (Beff * plateContactL);
    contactPressure_static_mean_MPa = pStaticPlate;
    contactPressure_mean_MPa = (peakSupportLoad_kN * 1000) / (Beff * plateContactL);
    contactPressure_max_MPa = contactPressure_mean_MPa;
  } else {
    contactPressure_static_mean_MPa = governing.hertzStatic ? governing.hertzStatic.p_mean : governing.hertz.p_mean;
    contactPressure_mean_MPa = governing.hertz.p_mean;
    contactPressure_max_MPa = governing.hertz.p_max;
  }
  const contactPressure_uls_MPa = gammaULS * contactPressure_mean_MPa;

  // Rigid Patch Benchmark (General uses combined fork cluster; Report rev.00.1 gov wheel 85x20; PE 6-Skate uses 60x20)
  const rigidPatchW_mm = (peUse60x20Patch)
    ? 60
    : ((calcModel === 'general' && governing.forkSpanW_mm) ? governing.forkSpanW_mm : (governing.width || 85));
  const rigidPatchL_mm = 20;
  const rigidPatchArea_mm2 = rigidPatchW_mm * rigidPatchL_mm;
  const rigidWheel_kN = hasPeActive
    ? peData.govWheelPeak_kN
    : (calcModel === 'general' ? Math.max(maxForkLoad_kN || 0, maxWheelLoad_kN || 0) : (governing.peakWheel_kN || maxWheelLoad_kN));
  const rigidPatch_unfactored_MPa = (plateEnabled && isRigid)
    ? contactPressure_mean_MPa
    : ((rigidWheel_kN * 1000) / rigidPatchArea_mm2);
  const rigidPatch_uls_MPa = gammaULS * rigidPatch_unfactored_MPa;

  const fcuVal = concrete ? concrete.f_cu : null;
  const fckVal = concrete ? concrete.f_ck : null;
  const concreteDryBearing_MPa = concrete
    ? (designCode === 'EC2' ? (0.6 * fckVal) : (0.4 * fcuVal))
    : null;
  const concreteUlsBearing_MPa = concrete
    ? (designCode === 'EC2' ? ((0.85 * fckVal) / 1.5) : (0.6 * fcuVal))
    : null;
  const mode1Limit_MPa = hasPAllow
    ? (concreteDryBearing_MPa !== null ? Math.min(pAllowFloor, concreteDryBearing_MPa) : pAllowFloor)
    : concreteDryBearing_MPa;
  const mode1UlsLimit_MPa = concreteUlsBearing_MPa !== null
    ? concreteUlsBearing_MPa
    : (hasPAllow ? 1.5 * pAllowFloor : null);

  const activeMode1CheckVal = (hasPeActive && !plateEnabled)
    ? rigidPatch_uls_MPa
    : contactPressure_mean_MPa;
  const isMode1Pass = (mode1Limit_MPa !== null && mode1UlsLimit_MPa !== null)
    ? ((activeMode1CheckVal <= mode1Limit_MPa) && (contactPressure_uls_MPa <= mode1UlsLimit_MPa))
    : null;
  const isMode1MaxPass = mode1Limit_MPa !== null ? (contactPressure_max_MPa <= mode1Limit_MPa) : null;

  // Mode 2: Punching Shear (BS 8110-1 Cl. 3.7.7 / EN 1992-1-1 Cl. 6.4) + EN 1991-1-1 Qk Reference
  const qkStaticLimit_kN = S2_DEFAULTS.qkStatic_kN;
  const qkPeakLimit_kN = S2_DEFAULTS.qkPeak_kN;
  const qkStaticVal_kN = isPosNum(maxForkStatic_kN) ? maxForkStatic_kN : (isPosNum(maxWheelStatic_kN) ? maxWheelStatic_kN : 0);
  const qkPeakVal_kN = hasPeActive ? peData.govWheelPeak_kN : maxForkLoad_kN;
  const isQkStaticPass = qkStaticVal_kN <= qkStaticLimit_kN;
  const isQkPeakPass = qkPeakVal_kN <= qkPeakLimit_kN;
  const isMode2QkPass = (plateEnabled && isRigid) ? true : (isQkStaticPass && isQkPeakPass);

  const punchPatchW_mm = (plateEnabled && isRigid) ? Beff : rigidPatchW_mm;
  const punchPatchL_mm = (plateEnabled && isRigid) ? plateContactL : rigidPatchL_mm;
  const shearWheelLoad_kN = (plateEnabled && isRigid) ? peakSupportLoad_kN : rigidWheel_kN;
  const F_ult_wheel_N = gammaULS * shearWheelLoad_kN * 1000;

  const P_face_mm = 2.0 * (punchPatchW_mm + punchPatchL_mm);
  const v_face_MPa = effectiveDSlab ? (F_ult_wheel_N / (P_face_mm * effectiveDSlab)) : null;

  const punch = punchingShearCheck({
    V_Ed_N: F_ult_wheel_N,
    a1_mm: punchPatchW_mm,
    a2_mm: punchPatchL_mm,
    d_mm: effectiveDSlab,
    f_ck: fckVal,
    f_cu: fcuVal,
    rho_l: effectiveRhoL,
    code: designCode,
    beta: 1.0
  });

  // Adjacent two-wheel overlapping perimeter (3.0d in BS 8110 -> u=1,720 mm @ 60x20; 4.0d in EC2)
  const perimFactor = designCode === 'EC2' ? 2.0 : 1.5;
  const overlapPatchW_mm = (calcModel === 'report' || peUse60x20Patch) ? 60 : (governing.width || 60);
  const u_overlap_mm = effectiveDSlab
    ? (2.0 * (rigidPatchL_mm + 2.0 * perimFactor * effectiveDSlab) + 2.0 * (overlapPatchW_mm + 2.0 * perimFactor * effectiveDSlab))
    : null;
  const v_overlap_MPa = (effectiveDSlab && u_overlap_mm) ? ((2.0 * F_ult_wheel_N) / (u_overlap_mm * effectiveDSlab)) : null;
  const halfVc_MPa = punch.v_Rd_c !== null ? (0.5 * punch.v_Rd_c) : null;
  const perimLimit_MPa = punch.v_Rd_c !== null ? (designCode === 'EC2' ? punch.v_Rd_c : halfVc_MPa) : null;

  const isMode2FacePass = (v_face_MPa !== null && punch.v_Rd_max !== null) ? (v_face_MPa <= punch.v_Rd_max) : null;
  const isMode2PerimPass = (punch.v_Ed_1 !== null && perimLimit_MPa !== null) ? (punch.v_Ed_1 <= perimLimit_MPa) : null;

  let isMode2Pass = null;
  if (hasHSlab) {
    if (plateEnabled && isRigid) {
      if (isMode2FacePass === false || punch.pass_u1 === false) isMode2Pass = false;
      else if (isMode2FacePass === true && punch.pass_u1 === true) isMode2Pass = true;
    } else {
      const qkFail = !hasPeActive && isMode2QkPass === false;
      if (isMode2FacePass === false || isMode2PerimPass === false || qkFail) isMode2Pass = false;
      else if (isMode2FacePass === true && isMode2PerimPass === true && (hasPeActive || isMode2QkPass === true)) isMode2Pass = true;
      else if (isMode2FacePass === null && isMode2PerimPass === null && !qkFail) isMode2Pass = null;
    }
  }

  const isSpreadOK = plateEnabled
    ? (hasHSlab ? (isRigid && B_plate >= B_code_min) : null)
    : false;
  const shearTopW_mm = (plateEnabled && isRigid) ? Beff : governing.patchW_mm;
  const bottomSpread_mm = hasHSlab ? (shearTopW_mm + 2 * h_mm) : null;

  // Mode 3: Bending, Shear, Flexural Rebar Check & Deflection
  const w_DL_kPa = hasHSlab ? ((hSlab_m * 24.0) + (meLoadOn ? S2_DEFAULTS.meHanging_kPa : 0.0)) : null;
  const M_DL_kNm = (hasSpanL && w_DL_kPa !== null) ? (w_DL_kPa * spanL * spanL) / 8.0 : null;
  const M_UDL_benchmark = (hasSpanL && hasUdlLimit) ? (udlLimit_kPa * 1.0 * spanL * spanL) / 8.0 : null;
  const V_UDL_benchmark = (hasSpanL && hasUdlLimit) ? (udlLimit_kPa * 1.0 * spanL) / 2.0 : null;

  let M_imposed_max = null;
  let V_imposed_max = null;
  let M_des_kNm = null;
  let M_ult_kNm = null;
  let K_flex = null;
  let z_flex_mm = zMax_mm;
  let As_req_mm2_m = null;
  let M_raw_max = null;
  let b_e_governing = null;
  let bendingOrientation = null;
  let beam = null;
  let beamAlt = null;
  let deflection = null;
  let peFeaUsed = false;

  if (dFlex_mm && zMax_mm && hasAsProv) {
    M_ult_kNm = (0.87 * safeFy * effectiveAsProv * zMax_mm) / 1e6;
  }

  let sweepDeflLoads = null;
  if (hasSpanL && mode3Spec) {
    const buildBeamLoads = (mode) => mode3Spec.rawLoads.map((ld) => {
      let be_m;
      if (ld.fixedBe_m) {
        be_m = ld.fixedBe_m;
      } else if (mode === 'bs8110') {
        be_m = round2(ld.b_skate_m + 2.4 * ld.x_m * Math.max(0, 1.0 - ld.x_m / spanL));
      } else {
        be_m = round2(ld.b_skate_m + (hasHSlab ? 2.0 * hSlab_m : 0.0));
      }
      be_m = Math.max(0.25, be_m);
      return {
        ...ld,
        be_m,
        pEff_kNm: ld.P_kN / be_m
      };
    });

    const primaryLoads = buildBeamLoads(beMode);
    const altLoads = buildBeamLoads(beMode === 'bs8110' ? '45deg' : 'bs8110');
    beam = solveMultiPointBeam(primaryLoads, spanL);
    beamAlt = solveMultiPointBeam(altLoads, spanL);

    M_imposed_max = beam.M_max_kNm;
    V_imposed_max = beam.V_max_kNm;
    const midLoad = primaryLoads.find((l) => l.isPrimaryMid) || primaryLoads[0];
    b_e_governing = midLoad ? midLoad.be_m : 1.0;
    M_raw_max = M_imposed_max * b_e_governing;
    bendingOrientation = beMode === 'bs8110' ? 'BS 8110 Cl. 3.5.2.2' : '45° Dispersion';
    sweepDeflLoads = beam.activeLoads;
  } else if (hasSpanL) {
    M_imposed_max = 0;
    M_raw_max = 0;
    b_e_governing = 1.0;
    bendingOrientation = 'Longitudinal';

    const totalDyn = grossWeight_kN * phiDynamic;
    const remLoad = Math.max(0, totalDyn - peakSupportLoad_kN) / Math.max(1, baseCoords.length - 1);

    for (let peakIdx = 0; peakIdx < baseCoords.length; peakIdx++) {
      const layout = baseCoords.map((c, idx) => ({
        ...c,
        P: idx === peakIdx ? peakSupportLoad_kN : remLoad
      }));

      for (let shift = -plat.length; shift <= spanL + 0.1; shift += 0.10) {
        const res = methodBBending(layout.map((c) => [c.P, c.x + shift]), spanL);
        if (res.M_max_kNm > 0) {
          const b_e = plat.width + 2.4 * res.a_crit_m * (1 - res.a_crit_m / spanL);
          const mStrip = res.M_max_kNm / b_e;
          if (mStrip > M_imposed_max) {
            M_imposed_max = mStrip; M_raw_max = res.M_max_kNm; b_e_governing = b_e;
            bendingOrientation = 'Longitudinal';
            sweepDeflLoads = layout.map((c) => ({ x_m: c.x + shift, pEff_kNm: c.P / b_e })).filter((l) => l.x_m > 1e-6 && l.x_m < spanL - 1e-6);
          }
        }
      }

      const railGroups = [
        { list: layout.filter((c) => c.y < plat.width / 2 - 1e-6), label: 'Single Rail' },
        { list: layout.filter((c) => Math.abs(c.y - plat.width / 2) <= 1e-6), label: 'Centerline' }
      ];
      for (const grp of railGroups) {
        if (grp.list.length === 0) continue;
        for (let shift = -plat.length; shift <= spanL + 0.1; shift += 0.10) {
          const res = methodBBending(grp.list.map((c) => [c.P, c.x + shift]), spanL);
          if (res.M_max_kNm > 0) {
            const b_load = grp.list[0].b;
            const b_e = Math.min(plat.width, b_load + 2.4 * res.a_crit_m * (1 - res.a_crit_m / spanL));
            const mStrip = res.M_max_kNm / b_e;
            if (mStrip > M_imposed_max) {
              M_imposed_max = mStrip; M_raw_max = res.M_max_kNm; b_e_governing = b_e;
              bendingOrientation = grp.label;
              sweepDeflLoads = grp.list.map((c) => ({ x_m: c.x + shift, pEff_kNm: c.P / b_e })).filter((l) => l.x_m > 1e-6 && l.x_m < spanL - 1e-6);
            }
          }
        }
      }

      for (let shift = -plat.width; shift <= spanL + 0.1; shift += 0.10) {
        const res = methodBBending(layout.map((c) => [c.P, c.y + shift]), spanL);
        if (res.M_max_kNm > 0) {
          const b_e = plat.length + 2.4 * res.a_crit_m * (1 - res.a_crit_m / spanL);
          const mStrip = res.M_max_kNm / b_e;
          if (mStrip > M_imposed_max) {
            M_imposed_max = mStrip; M_raw_max = res.M_max_kNm; b_e_governing = b_e;
            bendingOrientation = 'Transverse';
            sweepDeflLoads = layout.map((c) => ({ x_m: c.y + shift, pEff_kNm: c.P / b_e })).filter((l) => l.x_m > 1e-6 && l.x_m < spanL - 1e-6);
          }
        }
      }
    }
    V_imposed_max = M_imposed_max > 0 ? (M_imposed_max * 4.0) / spanL : 0;
  }

  if (hasSpanL && M_imposed_max !== null) {
    if (hasPeActive && peFeaAllowed && peData.feaMdes_kNm) {
      M_des_kNm = peData.feaMdes_kNm;
      peFeaUsed = true;
    } else if (M_DL_kNm !== null) {
      M_des_kNm = gammaDL * M_DL_kNm + gammaLL * M_imposed_max;
    }

    if (M_des_kNm !== null && dFlex_mm && concrete) {
      const fFlexComp = designCode === 'EC2' ? fckVal : fcuVal;
      const kDenom = designCode === 'EC2' ? 1.134 : 0.9;
      K_flex = (M_des_kNm * 1e6) / (fFlexComp * 1000.0 * dFlex_mm * dFlex_mm);
      const leverArmRaw = dFlex_mm * (0.5 + Math.sqrt(Math.max(0.0, 0.25 - K_flex / kDenom)));
      z_flex_mm = Math.min(zMax_mm, leverArmRaw);
      As_req_mm2_m = (M_des_kNm * 1e6) / (0.87 * safeFy * z_flex_mm);
    }

    // Serviceability Deflection (requires known slab h, span L, and concrete grade)
    if (hasHSlab && w_DL_kPa !== null && concrete) {
      const Ec_MPa = designCode === 'EC2'
        ? (22000.0 * Math.pow((fckVal + 8.0) / 10.0, 0.3))
        : (20000.0 + 200.0 * fcuVal);
      const I_mm4 = (1000.0 * Math.pow(h_mm, 3)) / 12.0;
      const EI_kNm2 = (Ec_MPa * 1e3) * (I_mm4 * 1e-12);
      const delta_DL_mm = ((5.0 * w_DL_kPa * Math.pow(spanL, 4)) / (384.0 * EI_kNm2)) * 1000.0;
      let delta_LL_mm = 0;
      (sweepDeflLoads || []).forEach((ld) => {
        const a = Math.min(ld.x_m, spanL - ld.x_m);
        delta_LL_mm += ((ld.pEff_kNm * a * (3.0 * spanL * spanL - 4.0 * a * a)) / (48.0 * EI_kNm2)) * 1000.0;
      });
      const delta_total_mm = delta_DL_mm + delta_LL_mm;
      const limitLL_mm = (spanL * 1000.0) / 500.0;
      const limitTotal_mm = (spanL * 1000.0) / 250.0;

      const f_ctm = 0.3 * Math.pow(fckVal, 2 / 3);
      const M_cr_kNm = (f_ctm * 1000.0 * h_mm * h_mm) / 6e6;
      const M_ser_kNm = M_DL_kNm + M_imposed_max;
      const isCrackedNote = M_ser_kNm > M_cr_kNm;
      const isYielded = (M_des_kNm !== null && M_ult_kNm !== null && M_des_kNm > M_ult_kNm);

      const isLLPass = !isYielded && (delta_LL_mm <= limitLL_mm);
      const isTotalPass = !isYielded && (delta_total_mm <= limitTotal_mm);
      deflection = {
        Ec_MPa,
        I_mm4,
        EI_kNm2,
        delta_DL_mm,
        delta_LL_mm,
        delta_total_mm,
        limitLL_mm,
        limitTotal_mm,
        M_cr_kNm,
        M_ser_kNm,
        isCrackedNote,
        isYielded,
        isLLPass,
        isTotalPass,
        isPass: isLLPass && isTotalPass
      };
    }
  }

  let isMode3MomentPass = null;
  if (hasSpanL && M_imposed_max !== null) {
    if (M_des_kNm !== null && M_ult_kNm !== null) {
      isMode3MomentPass = M_des_kNm <= M_ult_kNm;
    } else if (!hasAsProv && M_UDL_benchmark !== null) {
      // If user left rebar unknown, evaluate live imposed moment vs UDL floor benchmark
      isMode3MomentPass = M_imposed_max <= M_UDL_benchmark;
    }
  }
  const isMode3RebarPass = (As_req_mm2_m !== null && effectiveAsProv !== null)
    ? (As_req_mm2_m <= effectiveAsProv)
    : null;
  const isMode3ShearPass = (V_imposed_max !== null && V_UDL_benchmark !== null)
    ? (V_imposed_max <= V_UDL_benchmark)
    : null;

  let isMode3Pass = null;
  if (isMode3MomentPass !== null) {
    isMode3Pass = isMode3RebarPass !== null
      ? (isMode3MomentPass && isMode3RebarPass)
      : isMode3MomentPass;
  }

  const isDeflectionPass = deflection ? deflection.isPass : null;
  const gates = [isUdlPass, isMode1Pass, isMode2Pass, isMode3Pass, isDeflectionPass, isPlatePass];
  const allPass = gates.some((g) => g === false) ? false : gates.every((g) => g === true) ? true : null;

  return {
    hasHSlab, effectiveDSlab, dFlex_mm, zMax_mm,
    asProv_mm2_m: effectiveAsProv, fy_MPa: safeFy, cover_mm: safeCover, barDia_mm: safeBarDia,
    hasAsProv, hasRhoL, hasSpanL, hasPAllow,
    singlePlateMass, udl_kPa, udl_ton, udlLimit_kPa, udlLimit_ton,
    isSkidUdlPass, useOverallActive, overallArea_m2: effectiveOverallArea, overallUdl_kPa, overallAllow_kN, isOverallUdlPass, isUdlPass,
    gammaDL, gammaLL, gammaULS, B_code_min, t_req, isRigid, isCurling, isPlateUndersized, isPlatePass, Beff, shearTopW_mm,
    contactPressure_static_mean_MPa, contactPressure_mean_MPa, contactPressure_max_MPa, contactPressure_uls_MPa,
    rigidPatchW_mm, rigidPatchL_mm, rigidPatchArea_mm2, rigidPatch_unfactored_MPa, rigidPatch_uls_MPa,
    concreteDryBearing_MPa, concreteUlsBearing_MPa, mode1Limit_MPa, mode1UlsLimit_MPa, isMode1Pass, isMode1MaxPass,
    qkStaticLimit_kN, qkPeakLimit_kN, qkStaticVal_kN, qkPeakVal_kN,
    isQkStaticPass, isQkPeakPass, isMode2QkPass,
    punch, F_ult_wheel_N, P_face_mm, v_face_MPa, u_overlap_mm, v_overlap_MPa, halfVc_MPa, perimLimit_MPa,
    isMode2FacePass, isMode2PerimPass,
    shearLoad_ULS_N: F_ult_wheel_N, bottomSpread_mm, isSpreadOK,
    w_DL_kPa, M_DL_kNm, M_UDL_benchmark, V_UDL_benchmark, M_imposed_max, V_imposed_max,
    M_des_kNm, M_ult_kNm, K_flex, z_flex_mm, As_req_mm2_m,
    M_raw_max, b_e_governing, bendingOrientation, beam, beamAlt, beMode, deflection,
    peFeaUsed, peNote,
    isMode2Pass, isMode3MomentPass, isMode3RebarPass, isMode3ShearPass, isMode3Pass, isDeflectionPass, allPass
  };
}

// AMR / Skate coordinates (1=2-Skates, 2=4-Point, 3=6-Point CRQ-8 CAD, 4=8-Point, 5=10-Point)
function buildSkateCoords(activeSetup, platL, platW, poweredChassisW, followerChassisW) {
  const coords = [];
  if (activeSetup === 1) {
    coords.push({ x: 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    coords.push({ x: platL - 0.30, y: platW / 2, b: poweredChassisW / 1000 });
  } else if (activeSetup === 2) {
    coords.push({ x: 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    coords.push({ x: platL - 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    coords.push({ x: platL / 2, y: 0.26, b: followerChassisW / 1000 });
    coords.push({ x: platL / 2, y: platW - 0.26, b: followerChassisW / 1000 });
  } else if (activeSetup === 3) {
    // CAD Plan Layout (Figure 1d/1e & PE J2-ANA-1-1):
    // 2x TS-10T centered on front & rear 2.20 m ends; 4x passive CRQ-8 along 3.80 m longitudinal side rails
    coords.push({ x: 0.30, y: platW / 2, b: poweredChassisW / 1000, role: 'frontPwr' });
    coords.push({ x: platL - 0.30, y: platW / 2, b: poweredChassisW / 1000, role: 'rearPwr' });
    // Front passive offset 330 mm behind front powered edge (0.60 + 0.33 = 0.93 m); Rear passive 650 mm inboard
    const frontPsvX = Math.min(platL * 0.42, 0.93);
    const rearPsvX = Math.max(platL * 0.58, platL - 0.65);
    coords.push({ x: frontPsvX, y: 0.26, b: followerChassisW / 1000, role: 'frontPsv' });
    coords.push({ x: frontPsvX, y: platW - 0.26, b: followerChassisW / 1000, role: 'frontPsv' });
    coords.push({ x: rearPsvX, y: 0.26, b: followerChassisW / 1000, role: 'rearPsv' });
    coords.push({ x: rearPsvX, y: platW - 0.26, b: followerChassisW / 1000, role: 'rearPsv' });
  } else if (activeSetup === 4) {
    coords.push({ x: 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    coords.push({ x: platL - 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    coords.push({ x: 0.30, y: 0.25, b: followerChassisW / 1000 });
    coords.push({ x: 0.30, y: platW - 0.25, b: followerChassisW / 1000 });
    coords.push({ x: platL / 2, y: 0.25, b: followerChassisW / 1000 });
    coords.push({ x: platL / 2, y: platW - 0.25, b: followerChassisW / 1000 });
    coords.push({ x: platL - 0.30, y: 0.25, b: followerChassisW / 1000 });
    coords.push({ x: platL - 0.30, y: platW - 0.25, b: followerChassisW / 1000 });
  } else {
    coords.push({ x: 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    coords.push({ x: platL - 0.30, y: platW / 2, b: poweredChassisW / 1000 });
    const xs = [0.45, 0.45 + (platL - 0.90) / 3, 0.45 + (2 * (platL - 0.90)) / 3, platL - 0.45];
    xs.forEach((xp) => {
      coords.push({ x: xp, y: 0.25, b: followerChassisW / 1000 });
      coords.push({ x: xp, y: platW - 0.25, b: followerChassisW / 1000 });
    });
  }
  return coords;
}

// Mobile Base Caster coordinates (numCasters = 4, 6, or 8)
function buildCasterCoords(numCasters, platL, platW, casterWidthM) {
  const coords = [];
  if (numCasters === 4) {
    coords.push({ x: 0.30, y: 0.25, b: casterWidthM });
    coords.push({ x: 0.30, y: platW - 0.25, b: casterWidthM });
    coords.push({ x: platL - 0.30, y: 0.25, b: casterWidthM });
    coords.push({ x: platL - 0.30, y: platW - 0.25, b: casterWidthM });
  } else if (numCasters === 6) {
    coords.push({ x: 0.30, y: 0.25, b: casterWidthM });
    coords.push({ x: 0.30, y: platW - 0.25, b: casterWidthM });
    coords.push({ x: platL / 2, y: 0.25, b: casterWidthM });
    coords.push({ x: platL / 2, y: platW - 0.25, b: casterWidthM });
    coords.push({ x: platL - 0.30, y: 0.25, b: casterWidthM });
    coords.push({ x: platL - 0.30, y: platW - 0.25, b: casterWidthM });
  } else {
    const xs = [0.35, 0.35 + (platL - 0.70) / 3, 0.35 + (2 * (platL - 0.70)) / 3, platL - 0.35];
    xs.forEach((xp) => {
      coords.push({ x: xp, y: 0.25, b: casterWidthM });
      coords.push({ x: xp, y: platW - 0.25, b: casterWidthM });
    });
  }
  return coords;
}

export function runPhysicsCalculations(inputs) {
  const {
    mPnm, mBase, addLoadPerFollower = 0,
    poweredModelKey, followerModelKey,
    followerUnitWeight, nFollowerWheels, dFollower, wFollower, matKey, shoreA, nuPU = null,
    platL = 3.80, platW = 2.20, skateBiasPct,
    plateEnabled, B_plate, L_plate, t_plate, plateMatKey,
    pAllowFloor, hSlab, dSlab, concreteGradeKey, rhoL, designCode = 'BS8110',
    spanL, udlLimit_kPa = CONFIRMED_UDL_KPA, beMode = 'bs8110',
    calcModel = 'general', meLoadOn = false, spanAlign = 'transverse3',
    overallArea_m2 = null, asProv_mm2_m = null, fy_MPa = null, cover_mm = 20, barDia_mm = 7,
    activeSetup
  } = inputs;

  const safePlatL = isPosNum(platL) ? Math.max(0.90, platL) : 3.80;
  const safePlatW = isPosNum(platW) ? Math.max(0.60, platW) : 2.20;
  const platArea = safePlatL * safePlatW;
  const plat = { length: safePlatL, width: safePlatW, area: platArea, label: `${safePlatL.toFixed(2)} × ${safePlatW.toFixed(2)} m (${platArea.toFixed(2)} m²)` };

  const poweredSpec = POWERED_MODELS[poweredModelKey] || POWERED_MODELS['TS-10T'];
  const followerSpec = CATALOG_MODELS[followerModelKey] || null;
  const concrete = (concreteGradeKey && CONCRETE_GRADES[concreteGradeKey]) ? CONCRETE_GRADES[concreteGradeKey] : null;
  const plateMat = PLATE_MAT_DATA[plateMatKey] || PLATE_MAT_DATA.ss400;

  const phiDynamic = 1.20;

  const totalPoweredTare = 2 * poweredSpec.unitTare;
  const numFollowers =
    activeSetup === 1 ? 0 :
    activeSetup === 2 ? 2 :
    activeSetup === 3 ? 4 :
    activeSetup === 4 ? 6 : 8;
  const totalSkates = 2 + numFollowers;

  const unitFollowerMass = Number.isFinite(followerUnitWeight) && followerUnitWeight >= 0
    ? followerUnitWeight
    : (followerSpec ? followerSpec.unitTare : 85);
  const totalFollowerTare = unitFollowerMass * numFollowers;
  const totalAdditionalLoad = (Number.isFinite(addLoadPerFollower) ? addLoadPerFollower : 0) * numFollowers;

  const grossMass = mPnm + mBase + totalPoweredTare + totalFollowerTare + totalAdditionalLoad;
  const grossWeight_kN = (grossMass * G) / 1000;

  // Report vs PE J2-ANA-1-1 Reaction Data
  let peData = null;
  let peNote = null;
  const peFeaAllowed = Boolean(
    calcModel === 'pe' &&
    activeSetup === 3 &&
    isPosNum(hSlab) && Math.abs(hSlab - 150) < 1 &&
    isPosNum(spanL) && Math.abs(spanL - 2.80) < 0.05 &&
    beMode === 'bs8110' &&
    designCode === 'BS8110' &&
    !meLoadOn
  );

  if (calcModel === 'pe') {
    if (activeSetup === 1) {
      const peScale = grossWeight_kN / 77.8914;
      peData = {
        totalLoad_kN: PE_BENCHMARK.grossLoad8_kN * peScale,
        govWheelPeak_kN: 20.0 * peScale,
        reactions: [40.0 * peScale, 40.0 * peScale],
        feaMdes_kNm: null
      };
      peNote = 'PE J2-ANA-1-1 benchmark active for 2-Skate (20.0 kN peak wheel scaled; Mode 3 uses live span solver).';
    } else if (activeSetup === 3) {
      const peScale = grossWeight_kN / 81.2268;
      const r = PE_BENCHMARK.reactions6_kN;
      peData = {
        totalLoad_kN: PE_BENCHMARK.grossLoad6_kN * peScale,
        govWheelPeak_kN: PE_BENCHMARK.govCornerPeak_kN * peScale,
        reactions: [
          r.frontPwr * peScale, r.rearPwr * peScale,
          r.frontPsv * peScale, r.frontPsv * peScale,
          r.rearPsv * peScale, r.rearPsv * peScale
        ],
        feaMdes_kNm: PE_BENCHMARK.mode3FeaMdes_kNm * peScale,
        feaAsReq_mm2: PE_BENCHMARK.mode3FeaAsReq_mm2 * peScale
      };
      peNote = peFeaAllowed
        ? 'PE J2-ANA-1-1 FEA benchmark active (h = 150 mm, L = 2.80 m, BS 8110, no +1 kPa M&E).'
        : 'PE frame reactions (Mode 1–2) active; Mode 3 switched to live analytical beam solver because slab/span/code or M&E differs from PE 150 mm / 2.80 m FEA baseline.';
    } else {
      peNote = `PE J2-ANA-1-1 only defines 2-Skate and 6-Skate benchmarks — using general analytical solver for ${totalSkates}-Skate rig.`;
    }
  }

  const nominalSkateLoad_kN = grossWeight_kN / totalSkates;
  const minBias = 1.0 / totalSkates;
  const defaultBias =
    activeSetup === 1 ? 0.60 :
    activeSetup === 2 ? 0.35 :
    activeSetup === 3 ? 0.20 :
    activeSetup === 4 ? 0.20 : 0.19;

  const effectiveBias = Math.max(minBias, skateBiasPct ? skateBiasPct / 100 : defaultBias);
  const peakSkateLoad_kN = (calcModel === 'pe' && peData && activeSetup === 3)
    ? (Math.max(...peData.reactions) * phiDynamic)
    : (grossWeight_kN * effectiveBias * phiDynamic);

  const powEval = evaluateSkateUnit({
    nomSkate_kN: nominalSkateLoad_kN,
    peakSkate_kN: grossWeight_kN * effectiveBias * phiDynamic,
    nWheels: poweredSpec.wheels,
    wheelsPerFork: poweredSpec.wheelsPerFork,
    dia: poweredSpec.dia,
    width: poweredSpec.width,
    pairWidth: poweredSpec.wheelsPerFork === 2 ? poweredSpec.width * 2 : poweredSpec.width,
    matKey: 'pu',
    shoreA: poweredSpec.shoreA,
    nuPU,
    chassisW: poweredSpec.chassisW,
    chassisL: poweredSpec.chassisL
  });

  if (calcModel === 'pe' && peData && activeSetup === 1) {
    powEval.peakWheel_kN = peData.govWheelPeak_kN;
    powEval.peakFork_kN = peData.govWheelPeak_kN;
    powEval.hertz = hertzLineContact(peData.govWheelPeak_kN * 1000, poweredSpec.dia, poweredSpec.width, 'pu', poweredSpec.shoreA, nuPU);
    powEval.patchL_mm = Math.max(50, powEval.hertz.contactWidth_mm);
  }

  let folEval = null;
  if (numFollowers > 0) {
    const folPeakSk = (calcModel === 'pe' && peData && activeSetup === 3)
      ? (Math.max(...peData.reactions) * phiDynamic)
      : (grossWeight_kN * effectiveBias * phiDynamic);
    folEval = evaluateSkateUnit({
      nomSkate_kN: nominalSkateLoad_kN,
      peakSkate_kN: folPeakSk,
      nWheels: nFollowerWheels,
      wheelsPerFork: followerSpec ? followerSpec.wheelsPerFork : 1,
      dia: dFollower,
      width: wFollower,
      pairWidth: followerSpec ? followerSpec.pairWidth : wFollower,
      matKey,
      shoreA,
      nuPU,
      chassisW: followerSpec ? followerSpec.chassisW : 520,
      chassisL: followerSpec ? followerSpec.chassisL : 810
    });
  }

  let governing = powEval;
  let governingIsPowered = true;
  if (folEval && (folEval.peakWheel_kN > powEval.peakWheel_kN || folEval.hertz.p_max > powEval.hertz.p_max)) {
    governing = folEval;
    governingIsPowered = false;
  }
  const maxWheelStatic_kN = folEval ? Math.max(powEval.staticWheel_kN, folEval.staticWheel_kN) : powEval.staticWheel_kN;
  const maxWheelLoad_kN = (calcModel === 'pe' && peData)
    ? peData.govWheelPeak_kN
    : (folEval ? Math.max(powEval.peakWheel_kN, folEval.peakWheel_kN) : powEval.peakWheel_kN);
  const maxForkStatic_kN = folEval ? Math.max(powEval.staticFork_kN, folEval.staticFork_kN) : powEval.staticFork_kN;
  const maxForkLoad_kN = folEval ? Math.max(powEval.peakFork_kN, folEval.peakFork_kN) : powEval.peakFork_kN;

  const baseCoords = buildSkateCoords(
    activeSetup, plat.length, plat.width,
    poweredSpec.chassisW, followerSpec ? followerSpec.chassisW : 520
  );

  // Mode 3 Governing Span Line-up ('transverse3' conservative envelope or 'longitudinal' full-rig axle stations)
  let mode3Spec = null;
  if (isPosNum(spanL)) {
    const midX = spanL / 2.0;
    const halfSpanSide = plat.width / 2.0;
    const powWidth_m = poweredSpec.chassisW / 1000.0;
    const psvWidth_m = followerSpec ? (followerSpec.chassisW / 1000.0) : 0.52;
    const psvBeFixed_m = (calcModel === 'report' && followerSpec && followerSpec.series === 'SRS')
      ? (followerSpec.beFallback_m || 1.00)
      : null;
    const fSkate = (calcModel === 'report' || calcModel === 'pe') ? round2(nominalSkateLoad_kN) : nominalSkateLoad_kN;
    const rawLoads = [];

    if (spanAlign === 'longitudinal') {
      // Group actual activeSetup coordinates by X-axle station so 100% of rig mass is preserved on every setup
      const shiftX = (spanL - plat.length) / 2.0;
      const stations = [];
      baseCoords.forEach((c, idx) => {
        const hit = stations.find((st) => Math.abs(st.rawX - c.x) < 0.05);
        const tag = c.role === 'frontPwr' || idx === 0 ? 'P1' : (c.role === 'rearPwr' || idx === 1 ? 'P2' : 'Axle');
        if (hit) {
          hit.count += 1;
          hit.hasPowered = hit.hasPowered || (idx < 2);
        } else {
          stations.push({ rawX: c.x, count: 1, tag, hasPowered: idx < 2 });
        }
      });
      stations.sort((a, b) => a.rawX - b.rawX);
      let midIdx = 0;
      let bestDist = Infinity;
      stations.forEach((st, i) => {
        const xm = st.rawX + shiftX;
        const d = Math.abs(xm - midX);
        if (d < bestDist) { bestDist = d; midIdx = i; }
      });
      stations.forEach((st, i) => {
        const lbl = st.count > 1 ? `${st.count}× Follower` : (st.hasPowered ? (poweredModelKey || 'TS-10T') : 'Follower');
        const id = st.hasPowered ? st.tag : `F${i + 1}`;
        rawLoads.push({
          id,
          label: lbl,
          x_m: st.rawX + shiftX,
          P_kN: st.count * fSkate,
          b_skate_m: plat.width,
          isPrimaryMid: i === midIdx
        });
      });
    } else if (activeSetup === 1) {
      rawLoads.push({
        id: 'P1', label: poweredModelKey || 'TS-10T', x_m: midX, P_kN: fSkate,
        b_skate_m: powWidth_m, isPrimaryMid: true
      });
    } else if (activeSetup === 2) {
      rawLoads.push({
        id: 'F1', label: 'Follower', x_m: midX - halfSpanSide, P_kN: fSkate,
        b_skate_m: psvWidth_m, fixedBe_m: psvBeFixed_m
      });
      rawLoads.push({
        id: 'F2', label: 'Follower', x_m: midX + halfSpanSide, P_kN: fSkate,
        b_skate_m: psvWidth_m, fixedBe_m: psvBeFixed_m, isPrimaryMid: true
      });
    } else {
      rawLoads.push({
        id: 'C1', label: followerSpec ? followerSpec.series : 'CRQ-8',
        x_m: midX - halfSpanSide, P_kN: fSkate,
        b_skate_m: psvWidth_m, fixedBe_m: psvBeFixed_m
      });
      rawLoads.push({
        id: 'P1', label: poweredModelKey || 'TS-10T',
        x_m: midX, P_kN: fSkate,
        b_skate_m: powWidth_m, isPrimaryMid: true
      });
      rawLoads.push({
        id: 'C2', label: followerSpec ? followerSpec.series : 'CRQ-8',
        x_m: midX + halfSpanSide, P_kN: fSkate,
        b_skate_m: psvWidth_m, fixedBe_m: psvBeFixed_m
      });
    }
    mode3Spec = { rawLoads };
  }

  const peUse60x20Patch = Boolean(calcModel === 'pe' && peData && activeSetup === 3);

  const slab = evaluateSlabChecks({
    plat, grossMass, grossWeight_kN, phiDynamic,
    peakSupportLoad_kN: peakSkateLoad_kN,
    maxForkStatic_kN,
    maxForkLoad_kN,
    maxWheelStatic_kN,
    maxWheelLoad_kN,
    governing,
    plateEnabled, B_plate, L_plate, t_plate, plateMat,
    pAllowFloor, hSlab, dSlab, concrete, rhoL, designCode, spanL, udlLimit_kPa,
    baseCoords, beMode, mode3Spec,
    calcModel, meLoadOn, peData, peFeaAllowed, peUse60x20Patch, peNote,
    useOverallUdl: true,
    overallArea_m2,
    asProv_mm2_m,
    fy_MPa,
    cover_mm,
    barDia_mm
  });

  return {
    plat, poweredSpec, followerSpec, concrete, plateMat,
    grossMass, grossWeight_kN, totalPoweredTare,
    unitFollowerMass, totalFollowerTare,
    addLoadPerFollower: Number.isFinite(addLoadPerFollower) ? addLoadPerFollower : 0,
    totalAdditionalLoad,
    numFollowers, totalSkates,
    effectiveBias, phiDynamic, calcModel, meLoadOn, spanAlign, peData,
    nominalSkateLoad_kN, peakSkateLoad_kN,
    powEval, folEval, governing, governingIsPowered,
    maxWheelStatic_kN, maxWheelLoad_kN, maxForkStatic_kN, maxForkLoad_kN,
    ...slab
  };
}

export function runMobileBaseCalculations(inputs) {
  const {
    mPnm, mFrame,
    numCasters = 6,
    wheelsPerCaster = 2, // 1 = Single, 2 = Twin-Wheel
    casterUnitMass = 24,
    dCaster = 200,
    wCaster = 50,
    matKey = 'pu',
    shoreA = 95,
    nuPU = null,
    platL = 3.80,
    platW = 2.40,
    casterBiasPct,
    phiDynamic = 1.30,
    plateEnabled, B_plate, L_plate, t_plate, plateMatKey,
    pAllowFloor, hSlab, dSlab, concreteGradeKey, rhoL, designCode = 'BS8110',
    spanL, udlLimit_kPa = CONFIRMED_UDL_KPA,
    asProv_mm2_m = null, fy_MPa = null, cover_mm = 20, barDia_mm = 7
  } = inputs;

  const safePlatL = isPosNum(platL) ? Math.max(0.90, platL) : 3.80;
  const safePlatW = isPosNum(platW) ? Math.max(0.60, platW) : 2.40;
  const platArea = safePlatL * safePlatW;
  const plat = { length: safePlatL, width: safePlatW, area: platArea, label: `${safePlatL.toFixed(2)} × ${safePlatW.toFixed(2)} m (${platArea.toFixed(2)} m²)` };

  const concrete = (concreteGradeKey && CONCRETE_GRADES[concreteGradeKey]) || null;
  const plateMat = PLATE_MAT_DATA[plateMatKey] || PLATE_MAT_DATA.ss400;

  const totalCasterMass = numCasters * casterUnitMass;
  const grossMass = mPnm + mFrame + totalCasterMass;
  const grossWeight_kN = (grossMass * G) / 1000;
  const totalWheels = numCasters * wheelsPerCaster;

  // Caster Load Sharing
  const nominalCasterLoad_kN = grossWeight_kN / numCasters;
  const staticWheelLoad_kN = nominalCasterLoad_kN / wheelsPerCaster;

  const minBias = 1.0 / numCasters;
  const defaultBias = numCasters === 4 ? 0.35 : (numCasters === 6 ? 0.25 : 0.20);
  const effectiveBias = Math.max(minBias, casterBiasPct ? casterBiasPct / 100 : defaultBias);

  const peakCasterLoad_kN = grossWeight_kN * effectiveBias * phiDynamic;
  const peakWheelLoad_kN = peakCasterLoad_kN / wheelsPerCaster;

  // Mode 1 Hertz contact on single wheel; Mode 2 punching shear on combined fork patch
  const hertzStatic = hertzLineContact(staticWheelLoad_kN * 1000, dCaster, wCaster, matKey, shoreA, nuPU);
  const hertz = hertzLineContact(peakWheelLoad_kN * 1000, dCaster, wCaster, matKey, shoreA, nuPU);
  const forkSpanW_mm = wheelsPerCaster === 2 ? (2 * wCaster + 20) : wCaster;
  const patchW_mm = Math.max(50, forkSpanW_mm);
  const patchL_mm = Math.max(50, hertz.contactWidth_mm);

  const chassisW_mm = Math.max(120, forkSpanW_mm + 40);
  const chassisL_mm = Math.max(180, dCaster + 40);

  const governing = {
    peakSkate_kN: peakCasterLoad_kN,
    peakFork_kN: peakCasterLoad_kN,
    peakWheel_kN: peakWheelLoad_kN,
    width: wCaster,
    forkSpanW_mm,
    hertzStatic,
    hertz,
    patchW_mm,
    patchL_mm,
    chassisW: chassisW_mm,
    chassisL: chassisL_mm
  };

  const baseCoords = buildCasterCoords(numCasters, plat.length, plat.width, chassisW_mm / 1000);

  const slab = evaluateSlabChecks({
    plat, grossMass, grossWeight_kN, phiDynamic,
    peakSupportLoad_kN: peakCasterLoad_kN,
    maxForkStatic_kN: nominalCasterLoad_kN,
    maxForkLoad_kN: peakCasterLoad_kN,
    maxWheelStatic_kN: staticWheelLoad_kN,
    maxWheelLoad_kN: peakWheelLoad_kN,
    governing,
    plateEnabled, B_plate, L_plate, t_plate, plateMat,
    pAllowFloor, hSlab, dSlab, concrete, rhoL, designCode, spanL, udlLimit_kPa,
    baseCoords,
    calcModel: 'general',
    useOverallUdl: false,
    asProv_mm2_m,
    fy_MPa,
    cover_mm,
    barDia_mm
  });

  return {
    plat, concrete, plateMat,
    numCasters, wheelsPerCaster, totalWheels,
    casterUnitMass, totalCasterMass,
    grossMass, grossWeight_kN,
    effectiveBias, phiDynamic,
    nominalCasterLoad_kN, peakCasterLoad_kN,
    staticWheelLoad_kN, peakWheelLoad_kN,
    governing,
    ...slab
  };
}
