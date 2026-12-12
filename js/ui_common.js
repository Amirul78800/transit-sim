import { CONFIRMED_UDL_KPA, G } from './data.js?v=20';

export const optNum = (el) => {
  const v = parseFloat(el.value);
  return Number.isFinite(v) && v > 0 ? v : null;
};

export function initTheme(btnEl, onChange) {
  let theme = localStorage.getItem('transit_sim_theme');
  if (!theme) {
    theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  }
  const apply = (t) => {
    if (t === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
      if (btnEl) btnEl.innerHTML = '🌙 Dark Mode';
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (btnEl) btnEl.innerHTML = '☀️ Light Mode';
    }
  };
  apply(theme);
  if (btnEl) {
    btnEl.addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('transit_sim_theme', theme);
      apply(theme);
      if (onChange) onChange(theme);
    });
  }
  return () => theme;
}

export function bindPresetGroup(selector, callback) {
  const buttons = document.querySelectorAll(`${selector} .btn-preset`);
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('active'));
      if (btn.innerText.trim().toLowerCase() !== 'clear') btn.classList.add('active');
      callback(btn);
    });
  });
}

export function setCardStatus(card, badge, state, badgeText) {
  card.className = `dash-card card-${state}`;
  badge.className = `status-badge status-${state}`;
  badge.innerText = badgeText;
}

export function readSharedSlabInputs(dom, designCode) {
  const hSlab = optNum(dom.inputSlabDepth);
  const rhoPct = optNum(dom.inputRhoL);
  const spanL = optNum(dom.inputSpanL);
  const pAllowFloor = optNum(dom.inputFloorStress);
  const udlLimit_kPa = optNum(dom.inputUdlLimit) || CONFIRMED_UDL_KPA;
  const asProv_mm2_m = dom.inputAsProv ? optNum(dom.inputAsProv) : null;
  const fy_MPa = dom.inputFy ? optNum(dom.inputFy) : null;
  const coverRaw = dom.inputCover ? parseFloat(dom.inputCover.value) : 20;
  const cover_mm = Number.isFinite(coverRaw) && coverRaw >= 5 ? coverRaw : 20;
  const overallArea_m2 = dom.inputOverallArea ? optNum(dom.inputOverallArea) : null;

  return {
    plateEnabled: dom.checkPlateEnable.checked,
    B_plate: parseFloat(dom.inputPlateWidth.value),
    L_plate: parseFloat(dom.inputPlateLength.value),
    t_plate: parseFloat(dom.inputPlateThick.value),
    plateMatKey: dom.selectPlateSteel.value,
    concreteGradeKey: dom.selectConcreteGrade.value || null,
    pAllowFloor,
    hSlab,
    dSlab: null,
    rhoL: rhoPct ? rhoPct / 100.0 : null,
    asProv_mm2_m,
    fy_MPa,
    cover_mm,
    overallArea_m2,
    designCode,
    spanL,
    udlLimit_kPa
  };
}

export function updateSharedSlabOutputs(dom, inputs, res) {
  const udlTon = (inputs.udlLimit_kPa / G).toFixed(2);
  dom.lblHeaderSub.innerText = `Floor Rating: ${inputs.udlLimit_kPa.toFixed(2)} kN/m² (${udlTon} t/m²) · ${inputs.designCode === 'EC2' ? 'Eurocode 2' : 'BS 8110-1'}`;
  if (dom.lblUdlTonHint) dom.lblUdlTonHint.innerText = `= ${udlTon} t/m²`;
  dom.lblPlateWidth.innerText = `${inputs.B_plate} mm`;
  dom.lblPlateLength.innerText = `${inputs.L_plate.toLocaleString()} mm`;
  dom.lblPlateThick.innerText = `${inputs.t_plate} mm`;
  dom.plateControls.style.display = inputs.plateEnabled ? 'block' : 'none';

  dom.lblRecWidth.innerText = res.B_code_min ? `${res.B_code_min.toFixed(0)} mm` : 'Pending h';
  dom.lblRecThick.innerText = `${res.t_req.toFixed(1)} mm`;
  dom.lblPlateHandlingWeight.innerText = `${res.singlePlateMass.toFixed(1)} kg`;
  if (res.singlePlateMass <= 20) {
    dom.lblHandlingBadge.innerText = '1-Man Carry';
    dom.lblHandlingBadge.style.color = 'var(--pass)';
  } else if (res.singlePlateMass <= 45) {
    dom.lblHandlingBadge.innerText = '2-Man Lift';
    dom.lblHandlingBadge.style.color = 'var(--warn)';
  } else {
    dom.lblHandlingBadge.innerText = 'Forklift Required';
    dom.lblHandlingBadge.style.color = 'var(--fail)';
  }

  // Mode 1: Surface Contact Pressure (Gent + Hertz + ULS Factor & Rigid Patch)
  const isPeActive = Boolean(res.calcModel === 'pe' && res.peData);
  const primaryP1 = (isPeActive && !(inputs.plateEnabled && res.isRigid))
    ? res.rigidPatch_uls_MPa
    : res.contactPressure_mean_MPa;
  dom.valPressure.innerText = `${primaryP1.toFixed(2)} MPa`;
  const statStr = res.contactPressure_static_mean_MPa != null
    ? `Stat: ${res.contactPressure_static_mean_MPa.toFixed(2)} | Peak: ${res.contactPressure_mean_MPa.toFixed(2)}`
    : `Max: ${res.contactPressure_max_MPa.toFixed(2)}`;
  const ulsLimStr = res.mode1UlsLimit_MPa != null ? res.mode1UlsLimit_MPa.toFixed(1) : '—';
  const ulsStr = (res.contactPressure_uls_MPa != null && !(inputs.plateEnabled && res.isRigid))
    ? ` | ${res.gammaULS.toFixed(2)}×: ${res.contactPressure_uls_MPa.toFixed(2)}/${ulsLimStr} | Patch: ${res.rigidPatch_uls_MPa.toFixed(2)}`
    : '';
  if (res.mode1Limit_MPa !== null) {
    dom.subPressure.innerText = `${statStr}${ulsStr} | Limit: ${res.mode1Limit_MPa.toFixed(1)} MPa`;
    setCardStatus(dom.cardPressure, dom.badgePressure, res.isMode1Pass ? 'pass' : 'fail', res.isMode1Pass ? 'PASS' : 'FAIL');
  } else {
    dom.subPressure.innerText = `${statStr}${ulsStr} | Limit: — (Select Grade or P_allow)`;
    setCardStatus(dom.cardPressure, dom.badgePressure, 'info', 'PENDING LIMIT');
  }

  // Mode 2: Punching Shear (BS 8110-1 Cl. 3.7.7 / EC2 Cl. 6.4) + Qk Reference
  const perimLbl = res.punch.perimeterLabel || (res.punch.code === 'EC2' ? '2.0d' : '1.5d');
  const perimDist = res.effectiveDSlab ? ((res.punch.code === 'EC2' ? 2.0 : 1.5) * res.effectiveDSlab).toFixed(0) : '—';
  dom.tagPunchCode.innerText = res.punch.code === 'EC2'
    ? `EC2 Cl.6.4 (2.0d=${perimDist}mm)`
    : `BS 8110 Cl.3.7.7 (1.5d=${perimDist}mm)`;

  if (!res.hasHSlab) {
    dom.valPunch.innerText = '—';
    dom.subPunch.innerText = 'Enter slab thickness h to evaluate punching shear';
    setCardStatus(dom.cardPunch, dom.badgePunch, 'info', 'PENDING h');
  } else if (res.v_face_MPa != null && res.punch.v_Ed_1 != null) {
    dom.valPunch.innerText = `${res.v_face_MPa.toFixed(2)} MPa`;
    const faceLimStr = res.punch.v_Rd_max != null ? res.punch.v_Rd_max.toFixed(2) : '—';
    const isRigidPlate = Boolean(inputs.plateEnabled && res.isRigid);
    const qkStr = (!isRigidPlate && res.qkPeakVal_kN != null)
      ? ` | Qk: ${res.qkPeakVal_kN.toFixed(2)}/${res.qkPeakLimit_kN.toFixed(1)} kN`
      : '';

    let perimText;
    if (isRigidPlate) {
      const vcLim = res.punch.v_Rd_c != null ? res.punch.v_Rd_c.toFixed(2) : '—';
      perimText = `${perimLbl}: ${res.punch.v_Ed_1.toFixed(3)} ≤ ${vcLim} MPa (Plate)`;
    } else {
      const vcRef = res.perimLimit_MPa != null ? res.perimLimit_MPa.toFixed(2) : '—';
      const ovlTxt = res.v_overlap_MPa != null ? ` / Ovl: ${res.v_overlap_MPa.toFixed(3)}` : '';
      perimText = `${perimLbl}: ${res.punch.v_Ed_1.toFixed(3)}${ovlTxt} ≤ ${vcRef} MPa`;
    }
    dom.subPunch.innerText = `Face ≤ ${faceLimStr} | ${perimText}${qkStr}`;

    if (res.isMode2Pass === false) {
      const why = res.isMode2FacePass === false
        ? 'FAIL (FACE)'
        : (res.isMode2PerimPass === false || res.punch.pass_u1 === false)
          ? `FAIL (${perimLbl} SHEAR)`
          : `FAIL (Qk > ${res.qkPeakLimit_kN.toFixed(1)} kN)`;
      setCardStatus(dom.cardPunch, dom.badgePunch, 'fail', why);
    } else if (!res.concrete) {
      setCardStatus(dom.cardPunch, dom.badgePunch, 'info', 'PENDING GRADE');
    } else if (res.punch.v_Rd_c === null) {
      setCardStatus(dom.cardPunch, dom.badgePunch, 'info', 'PENDING REBAR');
    } else {
      const pct = res.punch.v_Rd_max ? (res.v_face_MPa / res.punch.v_Rd_max) * 100 : 0;
      setCardStatus(dom.cardPunch, dom.badgePunch, 'pass', `PASS (${pct.toFixed(0)}% FACE)`);
    }
  }

  // Mode 3: ULS Bending + Flexural Rebar Capacity (M_des vs M_ult)
  if (!res.hasSpanL) {
    dom.valBending.innerText = '—';
    dom.subBending.innerText = 'Enter span L to compute slab bending';
    setCardStatus(dom.cardBending, dom.badgeBending, 'info', 'PENDING SPAN L');
  } else if (res.M_des_kNm != null && res.M_ult_kNm != null) {
    dom.valBending.innerText = `${res.M_des_kNm.toFixed(2)} kNm/m`;
    const asStr = res.As_req_mm2_m != null ? ` | As: ${res.As_req_mm2_m.toFixed(1)}/${res.asProv_mm2_m.toFixed(0)} mm²/m` : '';
    dom.subBending.innerText = `M_ult: ${res.M_ult_kNm.toFixed(2)}${asStr} | M_LL: ${res.M_imposed_max.toFixed(2)} (${res.bendingOrientation})`;
    const pctM = (res.M_des_kNm / res.M_ult_kNm) * 100;
    setCardStatus(
      dom.cardBending, dom.badgeBending,
      res.isMode3Pass ? 'pass' : 'fail',
      res.isMode3Pass ? `PASS (${pctM.toFixed(0)}% CAP)` : `FAIL (${pctM.toFixed(0)}% CAP)`
    );
  } else if (res.M_imposed_max != null) {
    dom.valBending.innerText = `${res.M_imposed_max.toFixed(2)} kNm/m`;
    const vText = (res.V_imposed_max != null && res.V_UDL_benchmark != null)
      ? ` | V: ${res.V_imposed_max.toFixed(2)}/${res.V_UDL_benchmark.toFixed(2)} kN/m`
      : '';
    const extraNote = (!res.hasHSlab || !res.hasAsProv) ? ' | Add h & As for M_des/M_ult' : '';
    dom.subBending.innerText = `M_LL vs M_ref: ${res.M_UDL_benchmark.toFixed(2)}${vText} (${res.bendingOrientation})${extraNote}`;
    const pctM = (res.M_imposed_max / res.M_UDL_benchmark) * 100;
    setCardStatus(
      dom.cardBending, dom.badgeBending,
      res.isMode3Pass ? 'pass' : 'fail',
      res.isMode3Pass ? `PASS (${pctM.toFixed(0)}%)` : `FAIL (+${(pctM - 100).toFixed(0)}%)`
    );
  }

  // Floor UDL (Actual Platform Area in General Mode; Overall Envelope only when Case Study / > plat.area)
  const useOverall = Boolean(res.useOverallActive && res.overallUdl_kPa != null);
  const shownArea = useOverall ? res.overallArea_m2 : res.plat.area;
  const shownUdl = useOverall ? res.overallUdl_kPa : res.udl_kPa;
  dom.tagUdlArea.innerText = `${shownArea.toFixed(2)} m²${useOverall ? ' Overall' : ''}`;
  dom.valUdl.innerText = `${shownUdl.toFixed(2)} kN/m²`;
  dom.subUdl.innerText = useOverall
    ? `Skid (${res.plat.area.toFixed(2)} m²): ${res.udl_kPa.toFixed(2)} kPa | Overall Cap: ${res.overallAllow_kN.toFixed(1)} kN (${udlTon} t/m²)`
    : `${res.udl_ton.toFixed(2)} t/m² (Limit: ${res.udlLimit_kPa.toFixed(2)} kN/m² / ${udlTon} t/m²)`;
  if (res.isUdlPass) {
    const margin = ((res.udlLimit_kPa - shownUdl) / res.udlLimit_kPa) * 100;
    setCardStatus(dom.cardUdl, dom.badgeUdl, 'pass', `PASS (${margin.toFixed(0)}% MARGIN)`);
  } else {
    const over = ((shownUdl - res.udlLimit_kPa) / res.udlLimit_kPa) * 100;
    setCardStatus(dom.cardUdl, dom.badgeUdl, 'fail', `FAIL (+${over.toFixed(1)}%)`);
  }

  // Floor Deflection (Serviceability BS 8110-1 Pt. 2)
  if (dom.cardDeflection && dom.valDeflection && dom.subDeflection && dom.badgeDeflection) {
    if (!res.deflection) {
      dom.valDeflection.innerText = '—';
      const miss = [];
      if (!res.hasSpanL) miss.push('Span L');
      if (!res.hasHSlab) miss.push('Slab h');
      if (!res.concrete) miss.push('Concrete Grade');
      dom.subDeflection.innerText = `Enter ${miss.join(', ') || 'slab inputs'} to compute δ_LL & δ_total`;
      setCardStatus(dom.cardDeflection, dom.badgeDeflection, 'info', 'PENDING');
    } else {
      const df = res.deflection;
      dom.valDeflection.innerText = `LL ${df.delta_LL_mm.toFixed(2)} mm | Tot ${df.delta_total_mm.toFixed(2)} mm`;
      const crackTxt = df.isYielded
        ? ' · SLAB YIELDED (M_des > M_ult!)'
        : df.isCrackedNote
          ? ` · Cracked (M_ser ${df.M_ser_kNm.toFixed(1)} > M_cr ${df.M_cr_kNm.toFixed(1)})`
          : '';
      dom.subDeflection.innerText = `δ_DL: ${df.delta_DL_mm.toFixed(2)} mm | L/500 ≤ ${df.limitLL_mm.toFixed(2)} | L/250 ≤ ${df.limitTotal_mm.toFixed(2)} mm${crackTxt}`;
      const badgeTxt = df.isYielded
        ? 'FAIL (YIELDED)'
        : df.isPass
          ? `PASS (${((df.delta_LL_mm / df.limitLL_mm) * 100).toFixed(0)}% L/500)`
          : 'FAIL (DEFLECTION)';
      setCardStatus(dom.cardDeflection, dom.badgeDeflection, df.isPass ? 'pass' : 'fail', badgeTxt);
    }
  }

  // Spreader Plate
  if (!inputs.plateEnabled) {
    dom.valRigidity.innerText = 'OFF';
    dom.subRigidity.innerText = 'Bare wheels on floor';
    setCardStatus(dom.cardRigidity, dom.badgeRigidity, 'info', 'NO PLATE');
  } else if (res.isPlateUndersized) {
    dom.valRigidity.innerText = 'UNDERSIZED';
    dom.subRigidity.innerText = `Plate < unit (${res.governing.chassisW}×${res.governing.chassisL} mm)`;
    setCardStatus(dom.cardRigidity, dom.badgeRigidity, 'fail', 'PLATE TOO SMALL');
  } else if (res.isCurling) {
    dom.valRigidity.innerText = 'CURLING';
    dom.subRigidity.innerText = `t = ${inputs.t_plate} < ${res.t_req.toFixed(1)} mm (increase plate thickness)`;
    setCardStatus(dom.cardRigidity, dom.badgeRigidity, 'fail', 'EDGE LIFT-OFF');
  } else if (res.isSpreadOK === true) {
    dom.valRigidity.innerText = 'RIGID';
    dom.subRigidity.innerText = `t ≥ ${res.t_req.toFixed(1)} mm | Spread ${res.bottomSpread_mm.toFixed(0)} mm`;
    setCardStatus(dom.cardRigidity, dom.badgeRigidity, 'pass', 'PASS (≥ 2h)');
  } else if (res.isSpreadOK === false) {
    dom.valRigidity.innerText = 'NARROW';
    dom.subRigidity.innerText = `B = ${inputs.B_plate} < 2h (${res.B_code_min} mm)`;
    setCardStatus(dom.cardRigidity, dom.badgeRigidity, 'warn', 'BELOW 2h');
  } else {
    dom.valRigidity.innerText = 'RIGID';
    dom.subRigidity.innerText = `t = ${inputs.t_plate} ≥ ${res.t_req.toFixed(1)} mm`;
    setCardStatus(dom.cardRigidity, dom.badgeRigidity, 'info', 'PENDING h');
  }

  // Overall Result + Actionable Field Guidance
  const failed = [];
  const pending = [];
  if (res.isUdlPass === false) failed.push('UDL');
  if (res.isMode1Pass === false) failed.push('Surface'); else if (res.isMode1Pass === null) pending.push('Surface');
  if (res.isMode2Pass === false) failed.push('Shear'); else if (res.isMode2Pass === null) pending.push('Shear');
  if (res.isMode3Pass === false) failed.push('Bending'); else if (res.isMode3Pass === null) pending.push('Bending');
  if (dom.cardDeflection) {
    if (res.isDeflectionPass === false) failed.push('Defl'); else if (res.isDeflectionPass === null) pending.push('Defl');
  }
  if (res.isPlatePass === false) failed.push('Plate');

  if (failed.length > 0) {
    const actions = [];
    if (failed.includes('Surface') || failed.includes('Shear')) actions.push('add rigid spreader plates or more skates/casters');
    if (failed.includes('Bending') || failed.includes('Defl')) actions.push('route over beams, extend frame > span, or shore slab');
    if (failed.includes('UDL')) actions.push('enlarge footprint / verify bay UDL');
    if (failed.includes('Plate')) actions.push('use thicker/larger steel runner plates');
    const pendTxt = pending.length > 0 ? ` · Pending: ${pending.join(', ')}` : '';
    dom.valVerdict.innerText = `FAIL (${failed.join(', ')})`;
    dom.subVerdict.innerText = `Action: ${actions.join('; ')}${pendTxt}`;
    setCardStatus(dom.cardVerdict, dom.badgeVerdict, 'fail', 'FAIL');
  } else if (pending.length > 0) {
    dom.valVerdict.innerText = 'PARTIAL PASS';
    dom.subVerdict.innerText = `Pending Building Inputs: ${pending.join(', ')} (verify slab drawings before move)`;
    setCardStatus(dom.cardVerdict, dom.badgeVerdict, 'warn', 'PENDING INPUT');
  } else {
    dom.valVerdict.innerText = 'ALL PASS';
    dom.subVerdict.innerText = 'Proceed with site checks: follow primary beam lines, joint sills & level skates';
    setCardStatus(dom.cardVerdict, dom.badgeVerdict, 'pass', 'PASS');
  }
}
