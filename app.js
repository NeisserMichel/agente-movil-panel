(function () {
  const CFG = window.AGENTE_MOVIL_CONFIG || {};
  const WORKING_CAPITAL = Number(CFG.WORKING_CAPITAL || 50000);
  const BANK_LIMIT = Number(CFG.BANK_DAILY_LIMIT || 30000);
  const TIER_LIMITS = { 1: 2000, 2: 3500, 3: 5000 };
  const IS_LIVE = Boolean(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);

  const sb = IS_LIVE ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;

  const state = {
    isLive: IS_LIVE,
    authMode: 'login',
    profile: null,
    role: 'operator',
    selectedAgentId: 'AG-005',
    pendingVoucherOpId: null,
    nextOpId: 1005,
    agents: [
      { id: 'AG-001', code: 'AG-001', business_name: 'Farmacia Santa Rosa', owner_name: 'José Quispe', owner_dni: '41234567', owner_email: 'santarosa@demo.pe', district: 'San Marcos', commission_rate: 0.002, credit_tier: 3, daily_limit: 5000, previous_day_due: 0, today_used: 3800, is_blocked: false },
      { id: 'AG-002', code: 'AG-002', business_name: 'Bodega El Progreso', owner_name: 'María Díaz', owner_dni: '42345678', owner_email: 'progreso@demo.pe', district: 'Huasmín', commission_rate: 0.002, credit_tier: 3, daily_limit: 5000, previous_day_due: 4120, today_used: 2900, is_blocked: false },
      { id: 'AG-003', code: 'AG-003', business_name: 'Multiservicios Plaza', owner_name: 'Luis Rojas', owner_dni: '43456789', owner_email: 'plaza@demo.pe', district: 'Sorochuco', commission_rate: 0.002, credit_tier: 3, daily_limit: 5000, previous_day_due: 0, today_used: 4200, is_blocked: false },
      { id: 'AG-004', code: 'AG-004', business_name: 'Botica Salud Total', owner_name: 'Ana Vargas', owner_dni: '44567890', owner_email: 'salud@demo.pe', district: 'Bambamarca', commission_rate: 0.002, credit_tier: 3, daily_limit: 5000, previous_day_due: 3650, today_used: 3100, is_blocked: false },
      { id: 'AG-005', code: 'AG-005', business_name: 'Agente BN Mercado Celendín', owner_name: 'Pedro Chávez', owner_dni: '45678901', owner_email: 'celendin@demo.pe', district: 'Celendín', commission_rate: 0.003, credit_tier: 1, daily_limit: 2000, previous_day_due: 0, today_used: 1200, is_blocked: false },
    ],
    operations: [
      { id: 1001, agent_id: 'AG-005', op_type: 'deposito', dest_bank: 'BCP', account_number: '191-98451230-0-45', recipient_name: 'CARLOS MENDOZA SILVA', amount: 1200, commission_rate: 0.003, commission_amount: 3.60, status: 'completado', created_at: new Date().toISOString(), voucher_path: 'VCH-88412.jpg' },
      { id: 1002, agent_id: 'AG-001', op_type: 'deposito', dest_bank: 'BCP', account_number: '193-44120987-0-11', recipient_name: 'DISTRIBUIDORA NORTE SAC', amount: 3800, commission_rate: 0.002, commission_amount: 7.60, status: 'completado', created_at: new Date().toISOString(), voucher_path: 'VCH-88439.jpg' },
      { id: 1003, agent_id: 'AG-002', op_type: 'deposito', dest_bank: 'BBVA', account_number: '0011-0234-0200451289', recipient_name: 'ELENA TORRES SALAZAR', amount: 1500, commission_rate: 0.002, commission_amount: 3.00, status: 'pendiente', created_at: new Date().toISOString(), voucher_path: null },
      { id: 1004, agent_id: 'AG-005', op_type: 'deposito', dest_bank: 'Interbank', account_number: '200-3004128901', recipient_name: 'FERRETERIA CAJAMARCA EIRL', amount: 650, commission_rate: 0.003, commission_amount: 1.95, status: 'pendiente', created_at: new Date().toISOString(), voucher_path: null },
    ],
    supportMessages: [
      { id: 1, agent_id: 'AG-005', sender_role: 'agent', sender_name: 'Agente BN Mercado Celendín', message: 'Hola soporte, tengo una consulta sobre una transferencia.', image_path: null, read_at: null, created_at: new Date().toISOString() },
    ],
    nextSupportId: 2,
    supportAgentId: 'AG-005',
    supportSignedUrls: {},
  };

  const money = n => 'S/ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtTime = iso => {
    try { return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }); }
    catch { return ''; }
  };
  const getAgent = id => state.agents.find(a => a.id === id);

  let toastTimer;
  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3000);
  }

  function beepAlert() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } catch (_) {}
  }

  // Ocultar botón de descarga si ya está abierto dentro del APK y revisar actualizaciones
  let latestApkUrl = 'https://github.com/NeisserMichel/agente-movil-panel/releases/latest/download/AgenteMovil.apk';
  if (navigator.userAgent.includes('AgenteMovilAPK')) {
    const dlBox = document.getElementById('apkDownloadBox');
    if (dlBox) dlBox.classList.add('hidden');
  }

  async function checkAppUpdate() {
    if (!window.AndroidBridge || typeof window.AndroidBridge.getVersionCode !== 'function') return;
    try {
      const currentCode = Number(window.AndroidBridge.getVersionCode() || 0);
      const res = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const info = await res.json();
      if (info && Number(info.versionCode) > currentCode) {
        latestApkUrl = info.apkUrl || latestApkUrl;
        document.getElementById('updateVersionLabel').textContent = `Versión ${info.versionName || info.versionCode} lista para instalar`;
        document.getElementById('updateNotes').textContent = info.notes || 'Hay una versión más reciente de AgenteMóvil con mejoras.';
        document.getElementById('updateModal').classList.remove('hidden');
      }
    } catch (_) {}
  }

  const updateDownloadBtn = document.getElementById('updateDownloadBtn');
  if (updateDownloadBtn) {
    updateDownloadBtn.addEventListener('click', () => {
      if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
        window.AndroidBridge.openExternalUrl(latestApkUrl);
      } else {
        window.location.href = latestApkUrl;
      }
    });
  }
  const updateLaterBtn = document.getElementById('updateLaterBtn');
  if (updateLaterBtn) {
    updateLaterBtn.addEventListener('click', () => {
      document.getElementById('updateModal').classList.add('hidden');
    });
  }

  checkAppUpdate();
  setInterval(checkAppUpdate, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkAppUpdate();
  });

  window.copyText = function (val, label) {
    const str = String(val);
    if (window.AndroidBridge && typeof window.AndroidBridge.copyText === 'function') {
      window.AndroidBridge.copyText(str);
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(str).catch(() => {});
    }
    showToast(`Copiado ${label}: ${str}`);
  };

  // Botón de ojo para mostrar/ocultar contraseña
  const togglePassBtn = document.getElementById('togglePassBtn');
  if (togglePassBtn) {
    togglePassBtn.addEventListener('click', () => {
      const input = document.getElementById('authPass');
      const eyeOpen = document.getElementById('eyeOpen');
      const eyeClosed = document.getElementById('eyeClosed');
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      eyeOpen.classList.toggle('hidden', isHidden);
      eyeClosed.classList.toggle('hidden', !isHidden);
    });
  }

  function setRole(role) {
    state.role = role;
    document.querySelectorAll('.role-tab').forEach(btn => {
      const active = btn.dataset.role === role;
      btn.className = 'role-tab px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ' +
        (active ? 'bg-brandBlue text-white shadow-sm' : 'text-slate-600 hover:text-brandBlue');
    });
    ['operator', 'agent', 'admin'].forEach(r => {
      document.getElementById('view-' + r).classList.toggle('hidden', r !== role);
    });
    renderAll();
  }

  document.querySelectorAll('.role-tab').forEach(btn => btn.addEventListener('click', () => setRole(btn.dataset.role)));

  async function loadLiveData() {
    if (!state.isLive) return;
    const [{ data: agents }, { data: ops }, supRes] = await Promise.all([
      sb.from('agents').select('*').order('created_at', { ascending: true }),
      sb.from('operations').select('*').order('id', { ascending: true }).limit(200),
      sb.from('support_messages').select('*').order('id', { ascending: true }).limit(300),
    ]);
    state.agents = agents || [];
    state.operations = ops || [];
    if (!supRes.error) {
      state.supportMessages = supRes.data || [];
    }
    if (state.profile.role === 'agent') {
      const mine = state.agents[0];
      if (!mine) {
        document.getElementById('unlinkedAgentBox').classList.remove('hidden');
        document.getElementById('view-agent').classList.add('hidden');
        return;
      }
      document.getElementById('unlinkedAgentBox').classList.add('hidden');
      state.selectedAgentId = mine.id;
      state.supportAgentId = mine.id;
    } else if (state.agents.length) {
      if (!getAgent(state.selectedAgentId)) state.selectedAgentId = state.agents[0].id;
      if (!getAgent(state.supportAgentId)) state.supportAgentId = state.agents[0].id;
    }
    renderAll();
  }

  function getNotifMode() {
    return localStorage.getItem('am_notif_mode') || 'varon';
  }

  function playWebSound(mode) {
    if (mode === 'silencio') return;
    if (mode === 'varon' || mode === 'mujer') {
      try {
        const a = new Audio(`./sounds/notif_${mode}.mp3`);
        a.play().catch(() => beepAlert());
        return;
      } catch (_) {}
    }
    beepAlert();
  }

  function previewNotifSound(mode) {
    if (window.AndroidBridge && typeof window.AndroidBridge.playSoundMode === 'function') {
      window.AndroidBridge.playSoundMode(mode);
    } else {
      playWebSound(mode);
    }
  }

  function sendOrderAlert(title, body) {
    const mode = getNotifMode();
    if (window.AndroidBridge && typeof window.AndroidBridge.notifyOrderWithMode === 'function') {
      window.AndroidBridge.notifyOrderWithMode(title, body, mode);
    } else if (window.AndroidBridge && typeof window.AndroidBridge.notifyOrder === 'function') {
      window.AndroidBridge.notifyOrder(title, body);
    } else {
      playWebSound(mode);
      if ('Notification' in window) {
        if (Notification.permission === 'granted') {
          new Notification(title, { body, icon: './logo.jpeg' });
        } else if (Notification.permission !== 'denied') {
          Notification.requestPermission().then(p => {
            if (p === 'granted') new Notification(title, { body, icon: './logo.jpeg' });
          });
        }
      }
    }
    showToast(`${title} · ${body}`);
  }

  // Tamaño de letra global (Normal 16px / Grande 19px / Muy grande 22px)
  const FONT_SIZE_MAP = { normal: '16px', grande: '19px', muy_grande: '22px' };
  function getFontSizeMode() {
    return localStorage.getItem('am_font_size') || 'grande';
  }
  function applyFontSize(mode) {
    document.documentElement.style.fontSize = FONT_SIZE_MAP[mode] || FONT_SIZE_MAP.grande;
  }
  applyFontSize(getFontSizeMode());

  // Modal de Configuraciones (Tamaño de letra + Voz de Varón / Voz de Mujer / Tono / Silencio)
  const settingsModal = document.getElementById('settingsModal');
  const openSettingsBtn = document.getElementById('openSettingsBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');

  if (openSettingsBtn && settingsModal) {
    openSettingsBtn.addEventListener('click', () => {
      const currentNotif = getNotifMode();
      document.querySelectorAll('input[name="notifMode"]').forEach(r => {
        r.checked = (r.value === currentNotif);
      });
      const currentFont = getFontSizeMode();
      document.querySelectorAll('input[name="fontSizeMode"]').forEach(r => {
        r.checked = (r.value === currentFont);
      });
      settingsModal.classList.remove('hidden');
    });
  }
  document.querySelectorAll('input[name="fontSizeMode"]').forEach(r => {
    r.addEventListener('change', () => {
      if (r.checked) applyFontSize(r.value);
    });
  });
  if (closeSettingsBtn && settingsModal) {
    closeSettingsBtn.addEventListener('click', () => {
      applyFontSize(getFontSizeMode());
      settingsModal.classList.add('hidden');
    });
  }
  document.querySelectorAll('.preview-sound-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      previewNotifSound(btn.dataset.preview);
    });
  });
  if (saveSettingsBtn && settingsModal) {
    saveSettingsBtn.addEventListener('click', () => {
      const checkedNotif = document.querySelector('input[name="notifMode"]:checked');
      const mode = checkedNotif ? checkedNotif.value : 'varon';
      localStorage.setItem('am_notif_mode', mode);

      const checkedFont = document.querySelector('input[name="fontSizeMode"]:checked');
      const fontMode = checkedFont ? checkedFont.value : 'grande';
      localStorage.setItem('am_font_size', fontMode);
      applyFontSize(fontMode);

      settingsModal.classList.add('hidden');
      const notifLabels = { varon: 'Voz de Varón', mujer: 'Voz de Mujer', tono: 'Tono del teléfono', silencio: 'Silencio' };
      const fontLabels = { normal: 'Normal', grande: 'Grande', muy_grande: 'Muy grande' };
      showToast(`Guardado: Letra ${fontLabels[fontMode] || fontMode} · ${notifLabels[mode] || mode}`);
      if (mode !== 'silencio') previewNotifSound(mode);
    });
  }

  const testNotifBtn = document.getElementById('testNotifBtn');
  if (testNotifBtn) {
    testNotifBtn.addEventListener('click', () => {
      sendOrderAlert('🔔 Notificación de Agente Móvil', 'BCP · S/ 850.00 — Prueba de alerta con sonido');
    });
  }

  function getOpVoucherPath(op) {
    if (!op) return null;
    if (op.voucher_path) return op.voucher_path;
    if (typeof op.notes === 'string' && op.notes.startsWith('VOUCHER:')) {
      return op.notes.slice(8);
    }
    return null;
  }

  function subscribeRealtime() {
    if (!state.isLive) return;
    sb.channel('mesa-b2b-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'operations' }, payload => {
        const isStaff = state.profile?.role === 'operator' || state.profile?.role === 'admin' || state.role === 'operator';
        if (isStaff) {
          const op = payload.new || {};
          const ag = getAgent(op.agent_id);
          const agName = ag ? ag.business_name : 'Agente';
          const isRetiro = op.op_type === 'retiro';
          sendOrderAlert(
            isRetiro ? `💵 Nuevo retiro por revisar de ${agName}` : `🔔 Nuevo depósito de ${agName}`,
            isRetiro
              ? `${op.dest_bank || ''} · ${money(op.amount)} — Revisar voucher y llegada de dinero`
              : `${op.dest_bank || ''} · ${money(op.amount)} — ${op.recipient_name || ''}`
          );
        }
        loadLiveData();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'operations' }, payload => {
        const op = payload.new || {};
        const prev = payload.old || {};
        const isAgentOwner = state.profile?.role === 'agent' && state.selectedAgentId === op.agent_id;
        if (isAgentOwner && op.status === 'completado' && prev.status !== 'completado') {
          if (op.op_type === 'retiro') {
            sendOrderAlert(
              '✅ Retiro confirmado — AgenteMóvil',
              `#${op.id} · ${op.dest_bank || ''} ${money(op.amount)} — Confirmado: el dinero llegó correctamente.`
            );
          } else {
            sendOrderAlert(
              '✅ Operación completada — AgenteMóvil',
              `#${op.id} · ${op.dest_bank || ''} ${money(op.amount)} (${op.recipient_name || ''}). Voucher listo.`
            );
          }
        } else if (isAgentOwner && op.status === 'rechazado' && prev.status !== 'rechazado') {
          if (op.op_type === 'retiro') {
            sendOrderAlert(
              '❌ Retiro no confirmado — AgenteMóvil',
              `#${op.id} · ${op.dest_bank || ''} ${money(op.amount)} — No llegó el dinero a la cuenta.`
            );
          } else {
            const reasonTxt = op.notes ? op.notes : 'Los datos no coinciden.';
            sendOrderAlert(
              '❌ Pedido NO realizado — AgenteMóvil',
              `#${op.id} · ${op.dest_bank || ''} ${money(op.amount)} — ${reasonTxt}`
            );
          }
        }
        loadLiveData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, () => loadLiveData())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'support_messages' }, payload => {
        const msg = payload.new || {};
        const mySide = getSupportMySide();
        if (msg.sender_role && msg.sender_role !== mySide) {
          const isModalOpen = !document.getElementById('supportModal')?.classList.contains('hidden');
          const viewingSame = isModalOpen && state.supportAgentId === msg.agent_id;
          if (viewingSame) {
            markSupportRead(msg.agent_id);
          } else {
            const ag = getAgent(msg.agent_id);
            const fromLabel = msg.sender_role === 'agent' ? (ag?.business_name || msg.sender_name || 'Agente') : 'Soporte Agente Móvil';
            sendOrderAlert(
              `💬 Mensaje de ${fromLabel}`,
              msg.message || '📷 Envió una captura de pantalla'
            );
          }
        }
        loadLiveData();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'support_messages' }, () => {
        loadLiveData();
      })
      .subscribe();
  }

  function renderOperator() {
    const pending = state.operations.filter(o => o.status === 'pendiente' || o.status === 'en_proceso');
    const completed = state.operations.filter(o => o.status === 'completado');
    const volToday = completed.reduce((s, o) => s + Number(o.amount), 0);
    const profitToday = completed.reduce((s, o) => s + Number(o.commission_amount), 0);
    const totalDue = state.agents.reduce((s, a) => s + Number(a.previous_day_due), 0);

    document.getElementById('op-kpi-pending').textContent = pending.length;
    document.getElementById('op-kpi-vol').textContent = money(volToday);
    document.getElementById('op-kpi-due').textContent = money(totalDue);
    document.getElementById('op-kpi-profit').textContent = money(profitToday);

    const qEl = document.getElementById('op-queue');
    if (!state.operations.length) {
      qEl.innerHTML = '<div class="text-xs text-slate-500 py-6 text-center">Sin operaciones registradas aún.</div>';
    } else {
      qEl.innerHTML = [...state.operations].reverse().map(op => {
        const ag = getAgent(op.agent_id);
        const isDone = op.status === 'completado';
        const isRejected = op.status === 'rechazado';
        const isService = op.op_type === 'pago_servicio';
        const isRetiro = op.op_type === 'retiro';
        const vPath = getOpVoucherPath(op);
        const badge = isDone
          ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-brandGreen font-semibold">${isRetiro ? '✓ Dinero confirmado' : '✓ Completado'}</span>`
          : isRejected
            ? `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-brandRed font-semibold">${isRetiro ? '✕ No llegó el dinero' : '✕ No realizado'}</span>`
            : '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">⏳ Pendiente</span>';
        const typeTag = isService
          ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-blue-100 text-brandBlue font-semibold">Pago servicio</span>'
          : isRetiro
            ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 font-semibold">💵 Retiro</span>'
            : '';

        if (isRetiro) {
          return `
            <div class="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-bold text-slate-900">#${op.id} · ${ag ? ag.business_name : op.agent_id}${typeTag} <span class="text-slate-500 font-normal">(${fmtTime(op.created_at)})</span></div>
                ${badge}
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div class="p-2 rounded-lg bg-white border border-slate-200">
                  <div class="text-slate-500">Banco / entidad destino</div>
                  <div class="font-bold text-slate-900 truncate">${op.dest_bank}</div>
                </div>
                <div class="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-1">
                  <div>
                    <div class="text-slate-500">Monto · Com. ${(Number(op.commission_rate)*100).toFixed(2)}%</div>
                    <div class="font-mono font-bold text-slate-900">${money(op.amount)} <span class="text-brandGreen font-semibold">(+${money(op.commission_amount)})</span></div>
                  </div>
                  <button type="button" onclick="copyText('${Number(op.amount).toFixed(2)}', 'Monto')" class="px-2 py-1 rounded bg-slate-100 border border-slate-300 text-slate-700 hover:border-brandBlue hover:text-brandBlue cursor-pointer shrink-0 font-medium">Copiar</button>
                </div>
                <div class="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-1">
                  <div class="min-w-0">
                    <div class="text-slate-500">Voucher enviado</div>
                    <div class="font-mono text-slate-800 truncate">${vPath ? 'Adjunto' : 'Sin archivo'}</div>
                  </div>
                  ${vPath ? `<button type="button" onclick="openVoucher('${vPath}')" class="px-2.5 py-1 rounded bg-blue-50 border border-brandBlue text-brandBlue hover:bg-blue-100 cursor-pointer shrink-0 font-semibold">📄 Ver</button>` : ''}
                </div>
              </div>
              ${isDone || isRejected
                ? `<div class="flex items-center justify-between text-slate-500"><span>${isRejected ? 'Estado: No llegó el dinero a la cuenta.' : 'Estado: Llegada de dinero confirmada.'}</span>${vPath ? `<button type="button" onclick="openVoucher('${vPath}')" class="text-brandBlue font-semibold hover:underline cursor-pointer">Ver voucher</button>` : ''}</div>`
                : `<div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button type="button" onclick="completeOp(${op.id}, '${vPath || ''}')" class="px-3 py-1.5 rounded-lg bg-brandGreen hover:opacity-95 text-white font-semibold cursor-pointer">✅ Sí llegó el dinero</button>
                    <button type="button" onclick="rejectOp(${op.id}, 'No llegó el dinero')" class="px-3 py-1.5 rounded-lg bg-brandRed hover:opacity-95 text-white font-semibold cursor-pointer">❌ No llegó el dinero</button>
                  </div>`
              }
            </div>
          `;
        }

        return `
          <div class="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="font-bold text-slate-900">#${op.id} · ${ag ? ag.business_name : op.agent_id}${typeTag} <span class="text-slate-500 font-normal">(${fmtTime(op.created_at)})</span></div>
              ${badge}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div class="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-1">
                <div class="min-w-0">
                  <div class="text-slate-500">${op.dest_bank} · ${isService ? 'RUC / DNI depositante' : 'Cuenta/CCI'}</div>
                  <div class="font-mono font-bold text-slate-900 truncate">${op.account_number}</div>
                </div>
                <button type="button" onclick="copyText('${op.account_number}', '${isService ? 'RUC/DNI' : 'Cuenta'}')" class="px-2 py-1 rounded bg-slate-100 border border-slate-300 text-slate-700 hover:border-brandBlue hover:text-brandBlue cursor-pointer shrink-0 font-medium">Copiar</button>
              </div>
              <div class="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-1">
                <div class="min-w-0">
                  <div class="text-slate-500">${isService ? 'Empresa' : 'Titular'}</div>
                  <div class="font-bold text-slate-900 truncate">${op.recipient_name}</div>
                </div>
                <button type="button" onclick="copyText('${op.recipient_name}', '${isService ? 'Empresa' : 'Titular'}')" class="px-2 py-1 rounded bg-slate-100 border border-slate-300 text-slate-700 hover:border-brandBlue hover:text-brandBlue cursor-pointer shrink-0 font-medium">Copiar</button>
              </div>
              <div class="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-1">
                <div>
                  <div class="text-slate-500">Monto · Com. ${(Number(op.commission_rate)*100).toFixed(2)}%</div>
                  <div class="font-mono font-bold text-slate-900">${money(op.amount)} <span class="text-brandGreen font-semibold">(+${money(op.commission_amount)})</span></div>
                </div>
                <button type="button" onclick="copyText('${Number(op.amount).toFixed(2)}', 'Monto')" class="px-2 py-1 rounded bg-slate-100 border border-slate-300 text-slate-700 hover:border-brandBlue hover:text-brandBlue cursor-pointer shrink-0 font-medium">Copiar</button>
              </div>
            </div>
            ${isDone
              ? `<div class="flex items-center justify-between text-slate-500"><span>Voucher: <span class="font-mono text-slate-800">${vPath || 'Sin archivo'}</span></span>${vPath && state.isLive ? `<button type="button" onclick="openVoucher('${vPath}')" class="text-brandBlue font-semibold hover:underline cursor-pointer">Ver voucher</button>` : ''}</div>`
              : isRejected
                ? `<div class="text-brandRed font-medium">Motivo: ${escapeHtml(op.notes || 'Los datos enviados no coinciden')}</div>`
                : `<div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button type="button" onclick="pickVoucherAndComplete(${op.id})" class="px-3 py-1.5 rounded-lg bg-brandGreen hover:opacity-95 text-white font-semibold cursor-pointer">📎 Subir voucher y Completar</button>
                    <button type="button" onclick="completeOp(${op.id}, null)" class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer font-medium">Completar sin foto</button>
                    <button type="button" onclick="openRejectOpModal(${op.id})" class="px-3 py-1.5 rounded-lg bg-brandRed hover:opacity-95 text-white font-semibold cursor-pointer">❌ No realizado</button>
                  </div>`
            }
          </div>
        `;
      }).join('');
    }

    const semEl = document.getElementById('op-semaphore');
    semEl.innerHTML = state.agents.map(ag => {
      const due = Number(ag.previous_day_due);
      const hasDue = due > 0;
      return `
        <div class="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
          <div class="flex items-center justify-between gap-2">
            <div class="font-bold text-slate-900 truncate">${ag.business_name}</div>
            <span class="font-mono font-bold ${hasDue ? 'text-amber-600' : 'text-brandGreen'}">${hasDue ? money(due) : 'Al día'}</span>
          </div>
          <div class="text-slate-500">${ag.district} · Tasa ${(Number(ag.commission_rate)*100).toFixed(2)}% ${ag.is_blocked ? '· <strong class="text-brandRed">BLOQUEADO</strong>' : ''}</div>
          ${hasDue ? `
            <div class="flex flex-wrap gap-1.5 pt-1">
              <button type="button" onclick="approveDeposit('${ag.id}', ${due})" class="px-2.5 py-1 rounded-lg bg-brandBlue hover:opacity-95 text-white font-semibold cursor-pointer">✓ Confirmar abono BN</button>
              <button type="button" onclick="applyNoonPenalty('${ag.id}')" class="px-2.5 py-1 rounded-lg border border-brandRed text-brandRed bg-rose-50 font-semibold hover:bg-rose-100 cursor-pointer">Corte 12:01 (+${(Number(ag.commission_rate)*100).toFixed(1)}%)</button>
            </div>
          ` : ''}
        </div>
      `;
    }).join('') || '<div class="text-xs text-slate-500">Sin agentes registrados aún.</div>';
  }

  function renderAgent() {
    const selBar = document.getElementById('demoAgentSelectorBar');
    if (state.isLive && state.profile?.role === 'agent') {
      selBar.classList.add('hidden');
    } else {
      selBar.classList.remove('hidden');
      document.getElementById('agentSelector').innerHTML = state.agents.map(a =>
        `<option value="${a.id}" ${a.id === state.selectedAgentId ? 'selected' : ''}>${a.business_name} (${a.district})</option>`
      ).join('');
    }

    const ag = getAgent(state.selectedAgentId) || state.agents[0];
    if (!ag) return;

    const avail = Math.max(0, Number(ag.daily_limit) - Number(ag.today_used));
    const pct = Math.min(100, (Number(ag.today_used) / Number(ag.daily_limit)) * 100);

    document.getElementById('agentStatusBadge').innerHTML = ag.is_blocked
      ? '<span class="text-brandRed">⛔ Suspendido (12:01 p. m.)</span>'
      : '<span class="text-brandGreen">● Activo para operar</span>';
    document.getElementById('agentBlockedBanner').classList.toggle('hidden', !ag.is_blocked);
    document.getElementById('f-submit').disabled = ag.is_blocked;
    document.getElementById('f-submit').classList.toggle('opacity-50', ag.is_blocked);

    document.getElementById('ag-kpi-avail').textContent = money(avail);
    document.getElementById('ag-limit-bar').style.width = pct + '%';
    document.getElementById('ag-kpi-limit-sub').textContent = `Usado ${money(ag.today_used)} de ${money(ag.daily_limit)}`;
    document.getElementById('ag-kpi-due').textContent = money(ag.previous_day_due);
    document.getElementById('ag-kpi-rate').textContent = (Number(ag.commission_rate) * 100).toFixed(2) + '%';
    document.getElementById('ag-kpi-tier').textContent = `Escalera Nivel ${ag.credit_tier} (Tope ${money(ag.daily_limit)}/día)`;

    const myOps = state.operations.filter(o => o.agent_id === ag.id).reverse();
    document.getElementById('ag-history').innerHTML = myOps.length ? myOps.map(op => {
      const isRetiro = op.op_type === 'retiro';
      const vPath = getOpVoucherPath(op);
      const statusEl = op.status === 'completado'
        ? (isRetiro
            ? `<div class="flex items-center gap-1.5 flex-wrap justify-end">
                <span class="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-brandGreen font-semibold">✅ Dinero confirmado</span>
                ${vPath ? `<button type="button" onclick="openVoucher('${vPath}', 'Voucher Retiro #${op.id}')" class="px-2 py-1 rounded-lg bg-blue-50 border border-brandBlue text-brandBlue font-semibold cursor-pointer">📄 Ver</button>` : ''}
              </div>`
            : `<button type="button" onclick="openVoucher('${vPath || ''}', 'Voucher #${op.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-brandGreen font-semibold cursor-pointer">📄 Ver Voucher</button>`)
        : op.status === 'rechazado'
          ? `<div class="flex items-center gap-1.5 flex-wrap justify-end">
              <span class="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-brandRed font-semibold">${isRetiro ? '❌ No llegó el dinero' : '❌ No realizado'}</span>
              ${isRetiro && vPath ? `<button type="button" onclick="openVoucher('${vPath}', 'Voucher Retiro #${op.id}')" class="px-2 py-1 rounded-lg bg-blue-50 border border-brandBlue text-brandBlue font-semibold cursor-pointer">📄 Ver</button>` : ''}
            </div>`
          : `<div class="flex items-center gap-1.5 flex-wrap justify-end">
              <span class="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 font-semibold">${isRetiro ? '⏳ En revisión' : '⏳ En cola de Keyla'}</span>
              ${isRetiro && vPath ? `<button type="button" onclick="openVoucher('${vPath}', 'Voucher Retiro #${op.id}')" class="px-2 py-1 rounded-lg bg-blue-50 border border-brandBlue text-brandBlue font-semibold cursor-pointer">📄 Ver</button>` : ''}
            </div>`;
      const subtitle = isRetiro
        ? `Retiro · ${money(op.amount)} (Com. ${money(op.commission_amount)})`
        : `${op.account_number} · ${money(op.amount)} (Com. ${money(op.commission_amount)})`;
      const rejectNoteHtml = (op.status === 'rechazado' && !isRetiro && op.notes)
        ? `<div class="text-brandRed font-medium mt-0.5">Motivo: ${escapeHtml(op.notes)}</div>`
        : '';
      return `
        <div class="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <div class="font-bold text-slate-900">#${op.id} · ${op.dest_bank}${isRetiro ? ' — Retiro' : ' — ' + op.recipient_name}</div>
            <div class="text-slate-500 font-mono">${subtitle}</div>
            ${rejectNoteHtml}
          </div>
          <div>${statusEl}</div>
        </div>
      `;
    }).join('') : '<div class="text-xs text-slate-500 py-4 text-center">Sin pedidos enviados aún.</div>';
  }

  function renderAdmin() {
    const completed = state.operations.filter(o => o.status === 'completado');
    const profitToday = completed.reduce((s, o) => s + Number(o.commission_amount), 0);
    const street = state.agents.reduce((s, a) => s + Number(a.previous_day_due) + Number(a.today_used), 0);
    const freeCap = Math.max(0, WORKING_CAPITAL - street);

    document.getElementById('ad-kpi-free').textContent = `Disponible en cuentas: ${money(freeCap)}`;
    document.getElementById('ad-kpi-street').textContent = money(street);
    document.getElementById('ad-kpi-today').textContent = money(profitToday);
    document.getElementById('ad-kpi-month').textContent = money(profitToday * 30);

    const banks = ['BCP', 'BBVA', 'Interbank', 'Scotiabank'];
    const bankTotals = { BCP: 0, BBVA: 0, Interbank: 0, Scotiabank: 0 };
    completed.forEach(o => { if (bankTotals[o.dest_bank] !== undefined) bankTotals[o.dest_bank] += Number(o.amount); });

    document.getElementById('ad-bank-bars').innerHTML = banks.map(b => {
      const used = bankTotals[b];
      const pct = Math.min(100, (used / BANK_LIMIT) * 100);
      const warn = pct >= 75;
      return `
        <div class="space-y-1 text-xs">
          <div class="flex justify-between">
            <span class="font-semibold text-slate-800">${b} ${warn ? '<span class="text-brandRed font-bold">⚠ Cerca del tope diario</span>' : ''}</span>
            <span class="font-mono tabular-nums text-slate-600">${money(used)} / ${money(BANK_LIMIT)} (${pct.toFixed(0)}%)</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full transition-all ${warn ? 'bg-brandRed' : 'bg-brandBlue'}" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    document.getElementById('ad-agents-tbody').innerHTML = state.agents.map(ag => `
      <tr class="border-b border-slate-200 hover:bg-slate-50">
        <td class="py-2.5 pr-3">
          <div class="font-bold text-slate-900">${ag.business_name}</div>
          <div class="text-slate-500">${ag.owner_name} · ${ag.district} · ${ag.owner_email}</div>
        </td>
        <td class="py-2.5 pr-3 font-mono font-bold text-brandGreen">${(Number(ag.commission_rate)*100).toFixed(2)}%</td>
        <td class="py-2.5 pr-3 font-mono text-slate-700">Nivel ${ag.credit_tier} (${money(ag.daily_limit)})</td>
        <td class="py-2.5 pr-3 font-mono text-slate-700">${money(ag.today_used)}</td>
        <td class="py-2.5 pr-3 font-mono ${Number(ag.previous_day_due) > 0 ? 'text-amber-600 font-bold' : 'text-slate-500'}">${money(ag.previous_day_due)}</td>
        <td class="py-2.5 pr-3">${ag.is_blocked ? '<span class="text-brandRed font-bold">Bloqueado</span>' : '<span class="text-brandGreen font-semibold">Activo</span>'}</td>
        <td class="py-2.5 text-right whitespace-nowrap space-x-1">
          ${ag.credit_tier < 3 ? `<button type="button" onclick="upgradeTier('${ag.id}')" class="px-2 py-1 rounded border border-slate-300 bg-white hover:border-brandBlue hover:text-brandBlue cursor-pointer font-medium">⬆ Subir nivel</button>` : ''}
          <button type="button" onclick="toggleBlock('${ag.id}', ${!ag.is_blocked})" class="px-2 py-1 rounded border border-slate-300 bg-white hover:border-brandRed hover:text-brandRed cursor-pointer font-medium">${ag.is_blocked ? 'Desbloquear' : 'Bloquear'}</button>
        </td>
      </tr>
    `).join('');
  }

  function renderAll() {
    renderOperator();
    renderAgent();
    renderAdmin();
    updateSupportBadge();
    const sm = document.getElementById('supportModal');
    if (sm && !sm.classList.contains('hidden')) {
      renderSupport();
    }
  }

  window.pickVoucherAndComplete = function (opId) {
    state.pendingVoucherOpId = opId;
    document.getElementById('voucherFileInput').click();
  };

  document.getElementById('voucherFileInput').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !state.pendingVoucherOpId) return;
    const opId = state.pendingVoucherOpId;
    state.pendingVoucherOpId = null;

    if (state.isLive) {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `op-${opId}-${Date.now()}.${ext}`;
      const { error: upErr } = await sb.storage.from('vouchers').upload(path, file, { upsert: true });
      if (upErr) return showToast('Error subiendo voucher: ' + upErr.message);
      await window.completeOp(opId, path);
    } else {
      await window.completeOp(opId, file.name);
    }
  });

  window.completeOp = async function (id, voucherPath) {
    if (state.isLive) {
      const { error } = await sb.rpc('complete_operation', { p_operation_id: id, p_voucher_path: voucherPath || null });
      if (error) return showToast('Error: ' + error.message);
      showToast(`✅ Operación #${id} confirmada y guardada.`);
      return loadLiveData();
    }
    const op = state.operations.find(o => o.id === id);
    if (!op || op.status === 'completado' || op.status === 'rechazado') return;
    op.status = 'completado';
    if (voucherPath) op.voucher_path = voucherPath;
    else if (!op.voucher_path) op.voucher_path = 'VCH-' + Math.floor(10000 + Math.random() * 89999) + '.jpg';
    const ag = getAgent(op.agent_id);
    if (ag) {
      if (op.op_type === 'retiro') {
        ag.today_used = Math.max(0, Number(ag.today_used) - (Number(op.amount) - Number(op.commission_amount)));
      } else {
        ag.today_used += Number(op.amount) + Number(op.commission_amount);
      }
    }
    showToast(op.op_type === 'retiro' ? `✅ Retiro #${id} confirmado: el dinero llegó.` : `Operación #${id} completada.`);
    renderAll();
  };

  const rejectOpModal = document.getElementById('rejectOpModal');
  const rejectOpSubtitle = document.getElementById('rejectOpSubtitle');
  const rejectReasonPreset = document.getElementById('rejectReasonPreset');
  const rejectReasonCustom = document.getElementById('rejectReasonCustom');
  const confirmRejectOpBtn = document.getElementById('confirmRejectOpBtn');
  const cancelRejectOpBtn = document.getElementById('cancelRejectOpBtn');
  const closeRejectOpBtn = document.getElementById('closeRejectOpBtn');
  let pendingRejectOpId = null;

  function closeRejectModal() {
    pendingRejectOpId = null;
    if (rejectOpModal) rejectOpModal.classList.add('hidden');
  }

  window.openRejectOpModal = function (id) {
    pendingRejectOpId = id;
    if (rejectOpSubtitle) rejectOpSubtitle.textContent = `Pedido #${id} · Se notificará al agente de inmediato`;
    if (rejectReasonPreset) rejectReasonPreset.value = 'Los datos enviados no coinciden';
    if (rejectReasonCustom) {
      rejectReasonCustom.value = '';
      rejectReasonCustom.classList.add('hidden');
    }
    if (rejectOpModal) rejectOpModal.classList.remove('hidden');
  };

  if (rejectReasonPreset && rejectReasonCustom) {
    rejectReasonPreset.addEventListener('change', () => {
      const isCustom = rejectReasonPreset.value === 'otro';
      rejectReasonCustom.classList.toggle('hidden', !isCustom);
      if (isCustom) rejectReasonCustom.focus();
    });
  }
  if (cancelRejectOpBtn) cancelRejectOpBtn.addEventListener('click', closeRejectModal);
  if (closeRejectOpBtn) closeRejectOpBtn.addEventListener('click', closeRejectModal);
  if (confirmRejectOpBtn) {
    confirmRejectOpBtn.addEventListener('click', async () => {
      if (!pendingRejectOpId) return;
      const opId = pendingRejectOpId;
      let reason = rejectReasonPreset ? rejectReasonPreset.value : 'Los datos enviados no coinciden';
      if (reason === 'otro') {
        reason = (rejectReasonCustom?.value || '').trim() || 'Los datos enviados no coinciden';
      }
      closeRejectModal();
      await window.rejectOp(opId, reason);
    });
  }

  window.rejectOp = async function (id, reason = 'Los datos enviados no coinciden') {
    if (state.isLive) {
      const { error } = await sb.rpc('reject_operation', { p_operation_id: id, p_reason: reason });
      if (error) {
        if (error.message && error.message.includes('reject_operation')) {
          return showToast('Ejecuta supabase/migration_v1_4.sql en Supabase SQL Editor para activar el rechazo.');
        }
        return showToast('Error: ' + error.message);
      }
      showToast(`❌ Operación #${id} marcada: ${reason}`);
      return loadLiveData();
    }
    const op = state.operations.find(o => o.id === id);
    if (!op || op.status === 'completado' || op.status === 'rechazado') return;
    op.status = 'rechazado';
    op.notes = reason;
    showToast(`❌ Operación #${id} marcada: ${reason}`);
    renderAll();
  };

  const voucherViewerModal = document.getElementById('voucherViewerModal');
  const voucherViewerTitle = document.getElementById('voucherViewerTitle');
  const voucherViewerBody = document.getElementById('voucherViewerBody');
  const voucherViewerImg = document.getElementById('voucherViewerImg');
  const voucherViewerPdfBox = document.getElementById('voucherViewerPdfBox');
  const voucherViewerPdf = document.getElementById('voucherViewerPdf');
  const voucherZoomBtn = document.getElementById('voucherZoomBtn');
  const voucherExternalLink = document.getElementById('voucherExternalLink');
  const closeVoucherViewerBtn = document.getElementById('closeVoucherViewerBtn');
  let voucherZoomed = false;

  function applyVoucherZoomState() {
    if (!voucherViewerImg || !voucherViewerBody || !voucherZoomBtn) return;
    if (voucherZoomed) {
      voucherViewerBody.classList.remove('items-center', 'justify-center');
      voucherViewerBody.classList.add('items-start', 'justify-start');
      voucherViewerImg.className = 'w-full max-w-3xl h-auto mx-auto rounded-lg shadow-2xl cursor-zoom-out';
      voucherZoomBtn.textContent = '📐 Ajustar completo';
    } else {
      voucherViewerBody.classList.remove('items-start', 'justify-start');
      voucherViewerBody.classList.add('items-center', 'justify-center');
      voucherViewerImg.className = 'max-w-full max-h-full w-auto h-auto object-contain rounded-lg shadow-2xl cursor-zoom-in';
      voucherZoomBtn.textContent = '🔍 Ampliar';
    }
  }

  function showVoucherInModal(url, title = 'Voucher completo', isPdf = false) {
    if (!voucherViewerModal) {
      window.open(url, '_blank');
      return;
    }
    if (voucherViewerTitle) voucherViewerTitle.textContent = title;
    if (voucherExternalLink) voucherExternalLink.href = url;
    voucherZoomed = false;

    if (isPdf) {
      if (voucherViewerImg) voucherViewerImg.classList.add('hidden');
      if (voucherZoomBtn) voucherZoomBtn.classList.add('hidden');
      if (voucherViewerPdfBox) voucherViewerPdfBox.classList.remove('hidden');
      if (voucherViewerPdf) voucherViewerPdf.src = url;
    } else {
      if (voucherViewerPdfBox) voucherViewerPdfBox.classList.add('hidden');
      if (voucherViewerPdf) voucherViewerPdf.src = '';
      if (voucherZoomBtn) voucherZoomBtn.classList.remove('hidden');
      if (voucherViewerImg) {
        voucherViewerImg.classList.remove('hidden');
        voucherViewerImg.src = url;
      }
      applyVoucherZoomState();
    }
    voucherViewerModal.classList.remove('hidden');
  }

  if (closeVoucherViewerBtn && voucherViewerModal) {
    closeVoucherViewerBtn.addEventListener('click', () => {
      voucherViewerModal.classList.add('hidden');
      if (voucherViewerImg) voucherViewerImg.src = '';
      if (voucherViewerPdf) voucherViewerPdf.src = '';
    });
  }
  if (voucherZoomBtn) {
    voucherZoomBtn.addEventListener('click', () => {
      voucherZoomed = !voucherZoomed;
      applyVoucherZoomState();
    });
  }
  if (voucherViewerImg) {
    voucherViewerImg.addEventListener('click', () => {
      voucherZoomed = !voucherZoomed;
      applyVoucherZoomState();
    });
  }

  window.openVoucher = async function (path, title = 'Voucher completo') {
    if (!path) return showToast('Esta operación se completó sin foto de voucher.');
    const isPdf = /\.pdf(\?|$)/i.test(path);
    if (path.startsWith('blob:') || path.startsWith('data:') || path.startsWith('http')) {
      return showVoucherInModal(path, title, isPdf);
    }
    if (!state.isLive) return showToast(`Voucher demo: ${path}`);
    showToast('Cargando voucher...');
    const { data, error } = await sb.storage.from('vouchers').createSignedUrl(path, 3600);
    if (error) return showToast('No se pudo abrir el voucher: ' + error.message);
    showVoucherInModal(data.signedUrl, title, isPdf);
  };

  window.approveDeposit = async function (agentId, amount) {
    if (state.isLive) {
      const { error } = await sb.rpc('confirm_agent_deposit', { p_agent_id: agentId, p_amount: amount });
      if (error) return showToast('Error: ' + error.message);
      showToast('Abono BN confirmado.');
      return loadLiveData();
    }
    const ag = getAgent(agentId);
    if (!ag) return;
    ag.previous_day_due = 0;
    ag.is_blocked = false;
    showToast(`Abono BN confirmado para ${ag.business_name}.`);
    renderAll();
  };

  window.applyNoonPenalty = async function (agentId) {
    if (state.isLive) {
      const { error } = await sb.rpc('apply_noon_penalty', { p_agent_id: agentId });
      if (error) return showToast('Error: ' + error.message);
      showToast('Corte 12:01 p. m. aplicado y agente bloqueado.');
      return loadLiveData();
    }
    const ag = getAgent(agentId);
    if (!ag || ag.previous_day_due <= 0) return;
    const pen = +(ag.previous_day_due * ag.commission_rate).toFixed(2);
    ag.previous_day_due = +(ag.previous_day_due + pen).toFixed(2);
    ag.is_blocked = true;
    showToast(`Corte 12:01 aplicado: +${money(pen)} y bloqueado.`);
    renderAll();
  };

  window.upgradeTier = async function (agentId) {
    if (state.isLive) {
      const { error } = await sb.rpc('admin_upgrade_tier', { p_agent_id: agentId });
      if (error) return showToast('Error: ' + error.message);
      showToast('Escalera de crédito actualizada.');
      return loadLiveData();
    }
    const ag = getAgent(agentId);
    if (!ag || ag.credit_tier >= 3) return;
    ag.credit_tier += 1;
    ag.daily_limit = TIER_LIMITS[ag.credit_tier];
    showToast(`${ag.business_name} subió a Nivel ${ag.credit_tier}.`);
    renderAll();
  };

  window.toggleBlock = async function (agentId, blocked) {
    if (state.isLive) {
      const { error } = await sb.rpc('set_agent_blocked', { p_agent_id: agentId, p_blocked: blocked });
      if (error) return showToast('Error: ' + error.message);
      showToast(blocked ? 'Agente bloqueado.' : 'Agente desbloqueado.');
      return loadLiveData();
    }
    const ag = getAgent(agentId);
    if (!ag) return;
    ag.is_blocked = blocked;
    showToast(`${ag.business_name} ${blocked ? 'bloqueado' : 'reactivado'}.`);
    renderAll();
  };

  document.getElementById('agentSelector').addEventListener('change', e => {
    state.selectedAgentId = e.target.value;
    renderAgent();
  });

  document.getElementById('f-amount').addEventListener('input', () => {
    const ag = getAgent(state.selectedAgentId);
    const val = parseFloat(document.getElementById('f-amount').value || 0);
    document.getElementById('f-comm').textContent = money(val * (ag ? Number(ag.commission_rate) : 0.003));
  });

  const fTypeSelect = document.getElementById('f-type');
  const fBankSelect = document.getElementById('f-bank');
  const fBankWalletOpt = document.getElementById('f-bank-wallet-opt');
  const fBankOtherOpt = document.getElementById('f-bank-other-opt');
  const fBankOtherWrap = document.getElementById('f-bank-other-wrap');
  const fBankOtherLabel = document.getElementById('f-bank-other-label');
  const fBankOtherInput = document.getElementById('f-bank-other');
  const fBankLabel = document.getElementById('f-bank-label');
  const fAccountWrap = document.getElementById('f-account-wrap');
  const fAccountLabel = document.getElementById('f-account-label');
  const fAccountInput = document.getElementById('f-account');
  const fRecipientWrap = document.getElementById('f-recipient-wrap');
  const fRecipientLabel = document.getElementById('f-recipient-label');
  const fRecipientInput = document.getElementById('f-recipient');
  const fRetiroVoucherWrap = document.getElementById('f-retiro-voucher-wrap');
  const fRetiroVoucherInput = document.getElementById('f-retiro-voucher');

  function updateOtherBankField() {
    const isDeposito = !fTypeSelect || fTypeSelect.value === 'deposito';
    if (fBankOtherOpt) {
      fBankOtherOpt.hidden = !isDeposito;
      fBankOtherOpt.disabled = !isDeposito;
    }
    if (fBankWalletOpt) {
      fBankWalletOpt.hidden = !isDeposito;
      fBankWalletOpt.disabled = !isDeposito;
    }
    if (!isDeposito && fBankSelect && (fBankSelect.value === 'Otros' || fBankSelect.value === 'Otras billeteras')) {
      fBankSelect.value = 'BCP';
    }
    const bankVal = fBankSelect ? fBankSelect.value : 'BCP';
    const isOtherBank = isDeposito && bankVal === 'Otros';
    const isOtherWallet = isDeposito && bankVal === 'Otras billeteras';
    const showCustom = isOtherBank || isOtherWallet;

    if (fBankOtherWrap) fBankOtherWrap.classList.toggle('hidden', !showCustom);
    if (fBankOtherLabel) {
      fBankOtherLabel.textContent = isOtherWallet
        ? '¿Qué billetera digital necesitas?'
        : '¿Qué banco o caja necesitas?';
    }
    if (fBankOtherInput) {
      fBankOtherInput.required = showCustom;
      fBankOtherInput.placeholder = isOtherWallet
        ? 'Ej: Agora, IzipayYA, Bim, Tunki, Lukita'
        : 'Ej: Caja Piura, Caja Arequipa, Banco Pichincha';
      if (!showCustom) fBankOtherInput.value = '';
    }

    if (isDeposito) {
      const isWallet = bankVal === 'Yape' || bankVal === 'Plin' || isOtherWallet;
      if (fAccountLabel) fAccountLabel.textContent = isWallet ? 'N° de celular' : 'N° de Cuenta o CCI';
      if (fAccountInput) fAccountInput.placeholder = isWallet ? 'Ej: 987 654 321' : 'Ej: 191-23456789-0-12';
      if (fRecipientLabel) fRecipientLabel.textContent = isWallet ? 'Nombre del destinatario' : 'Titular de la cuenta';
    }
  }

  function updateOpFormLabels() {
    const val = fTypeSelect ? fTypeSelect.value : 'deposito';
    const isService = val === 'pago_servicio';
    const isRetiro = val === 'retiro';

    if (fBankLabel) {
      fBankLabel.textContent = isRetiro
        ? 'Banco o entidad de destino'
        : (isService ? 'Banco para pagar' : 'Banco o billetera destino');
    }

    if (isRetiro) {
      if (fAccountWrap) fAccountWrap.classList.add('hidden');
      if (fRecipientWrap) fRecipientWrap.classList.add('hidden');
      if (fAccountInput) fAccountInput.required = false;
      if (fRecipientInput) fRecipientInput.required = false;
      if (fRetiroVoucherWrap) fRetiroVoucherWrap.classList.remove('hidden');
      if (fRetiroVoucherInput) fRetiroVoucherInput.required = true;
    } else {
      if (fAccountWrap) fAccountWrap.classList.remove('hidden');
      if (fRecipientWrap) fRecipientWrap.classList.remove('hidden');
      if (fAccountInput) fAccountInput.required = true;
      if (fRecipientInput) fRecipientInput.required = true;
      if (fRetiroVoucherWrap) fRetiroVoucherWrap.classList.add('hidden');
      if (fRetiroVoucherInput) {
        fRetiroVoucherInput.required = false;
        fRetiroVoucherInput.value = '';
      }

      if (isService) {
        if (fRecipientLabel) fRecipientLabel.textContent = 'Nombre completo de la empresa';
        if (fRecipientInput) fRecipientInput.placeholder = 'Ej: HIDRANDINA S.A. / MOVISTAR';
        if (fAccountLabel) fAccountLabel.textContent = 'RUC o DNI del depositante';
        if (fAccountInput) fAccountInput.placeholder = 'Ej: 20123456789 o 45678912';
        if (fRecipientWrap) { fRecipientWrap.classList.remove('order-2'); fRecipientWrap.classList.add('order-1'); }
        if (fAccountWrap) { fAccountWrap.classList.remove('order-1'); fAccountWrap.classList.add('order-2'); }
      } else {
        if (fAccountLabel) fAccountLabel.textContent = 'N° de Cuenta o CCI';
        if (fAccountInput) fAccountInput.placeholder = 'Ej: 191-23456789-0-12';
        if (fRecipientLabel) fRecipientLabel.textContent = 'Titular de la cuenta';
        if (fRecipientInput) fRecipientInput.placeholder = 'Ej: CARLOS MENDOZA SILVA';
        if (fAccountWrap) { fAccountWrap.classList.remove('order-2'); fAccountWrap.classList.add('order-1'); }
        if (fRecipientWrap) { fRecipientWrap.classList.remove('order-1'); fRecipientWrap.classList.add('order-2'); }
      }
    }

    updateOtherBankField();
  }
  if (fTypeSelect) {
    fTypeSelect.addEventListener('change', updateOpFormLabels);
    updateOpFormLabels();
  }
  if (fBankSelect) {
    fBankSelect.addEventListener('change', updateOtherBankField);
  }

  const newOpForm = document.getElementById('newOpForm');
  const confirmOrderModal = document.getElementById('confirmOrderModal');
  const confirmOrderSummary = document.getElementById('confirmOrderSummary');
  const confirmOrderSendBtn = document.getElementById('confirmOrderSendBtn');
  const confirmOrderCancelBtn = document.getElementById('confirmOrderCancelBtn');
  const orderSentModal = document.getElementById('orderSentModal');
  const orderSentDetails = document.getElementById('orderSentDetails');
  const closeOrderSentBtn = document.getElementById('closeOrderSentBtn');
  let pendingOrderPayload = null;
  let pendingRetiroFile = null;

  if (closeOrderSentBtn && orderSentModal) {
    closeOrderSentBtn.addEventListener('click', () => orderSentModal.classList.add('hidden'));
  }

  function showOrderSentAlert(payload, voucherName) {
    const isService = payload.p_op_type === 'pago_servicio';
    const isRetiro = payload.p_op_type === 'retiro';
    if (orderSentDetails) {
      if (isRetiro) {
        orderSentDetails.innerHTML = `
          <div class="font-bold text-slate-900">Retiro · ${escapeHtml(payload.p_dest_bank)} · ${escapeHtml(money(payload.p_amount))}</div>
          <div class="text-slate-600 mt-0.5">Voucher: ${escapeHtml(voucherName || 'Adjunto')}</div>
          <div class="text-slate-500 mt-0.5">En revisión para confirmar llegada del dinero.</div>
        `;
      } else {
        orderSentDetails.innerHTML = `
          <div class="font-bold text-slate-900">${escapeHtml(payload.p_dest_bank)} · ${escapeHtml(money(payload.p_amount))}</div>
          <div class="text-slate-600 mt-0.5">${isService ? 'Empresa: ' : ''}${escapeHtml(payload.p_recipient_name)}</div>
          <div class="font-mono text-slate-500 mt-0.5 break-all">${isService ? 'RUC/DNI: ' : ''}${escapeHtml(payload.p_account_number)}</div>
        `;
      }
    }
    if (orderSentModal) orderSentModal.classList.remove('hidden');
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  async function executeOrderSubmission(payload, retiroFile) {
    const isRetiro = payload.p_op_type === 'retiro';
    if (state.isLive) {
      const rpcPayload = { ...payload };
      if (isRetiro && retiroFile) {
        const ext = (retiroFile.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
        const path = `retiro-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}.${ext || 'jpg'}`;
        const { error: upErr } = await sb.storage.from('vouchers').upload(path, retiroFile, { upsert: true });
        if (upErr) return showToast('Error subiendo voucher: ' + upErr.message);
        rpcPayload.p_notes = 'VOUCHER:' + path;
      }
      const { error } = await sb.rpc('create_operation', rpcPayload);
      if (error) {
        if (error.message && error.message.includes('operations_dest_bank_check')) {
          return showToast('Ejecuta supabase/migration_retiros.sql en Supabase SQL Editor para permitir Yape, Plin, billeteras u otros bancos.');
        }
        return showToast(error.message);
      }
      newOpForm.reset();
      updateOpFormLabels();
      document.getElementById('f-comm').textContent = 'S/ 0.00';
      showToast('✅ Pedido enviado.');
      showOrderSentAlert(payload, retiroFile?.name);
      return loadLiveData();
    }
    const ag = getAgent(state.selectedAgentId);
    if (ag.is_blocked) return showToast('Cuenta bloqueada.');
    if (!isRetiro && ag.today_used + payload.p_amount > ag.daily_limit) return showToast('Excede tu tope diario disponible.');
    state.operations.push({
      id: state.nextOpId++,
      agent_id: ag.id,
      op_type: payload.p_op_type,
      dest_bank: payload.p_dest_bank,
      account_number: payload.p_account_number,
      recipient_name: payload.p_recipient_name,
      amount: payload.p_amount,
      commission_rate: ag.commission_rate,
      commission_amount: +(payload.p_amount * ag.commission_rate).toFixed(2),
      status: 'pendiente',
      created_at: new Date().toISOString(),
      voucher_path: isRetiro && retiroFile ? retiroFile.name : null,
    });
    newOpForm.reset();
    updateOpFormLabels();
    document.getElementById('f-comm').textContent = 'S/ 0.00';
    showToast('✅ Pedido enviado.');
    showOrderSentAlert(payload, retiroFile?.name);
    renderAll();
  }

  newOpForm.addEventListener('submit', e => {
    e.preventDefault();
    const opType = document.getElementById('f-type').value;
    const isRetiro = opType === 'retiro';
    const isService = opType === 'pago_servicio';
    const retiroFile = isRetiro ? (fRetiroVoucherInput?.files?.[0] || null) : null;

    if (isRetiro && !retiroFile) {
      return showToast('Adjunta la foto o PDF del voucher para enviar el retiro.');
    }

    const rawBank = document.getElementById('f-bank').value;
    const isCustomEntry = rawBank === 'Otros' || rawBank === 'Otras billeteras';
    const customBank = fBankOtherInput ? fBankOtherInput.value.trim().toUpperCase() : '';
    if (isCustomEntry && !customBank) {
      return showToast(rawBank === 'Otras billeteras'
        ? 'Escribe el nombre de la billetera digital que necesitas.'
        : 'Escribe el nombre del banco o caja que necesitas.');
    }
    const resolvedBank = isCustomEntry ? customBank : rawBank;

    const payload = {
      p_op_type: opType,
      p_dest_bank: resolvedBank,
      p_account_number: isRetiro ? 'RETIRO' : document.getElementById('f-account').value.trim(),
      p_recipient_name: isRetiro ? 'RETIRO CON VOUCHER' : document.getElementById('f-recipient').value.trim().toUpperCase(),
      p_amount: parseFloat(document.getElementById('f-amount').value),
    };
    if (!state.isLive) {
      const ag = getAgent(state.selectedAgentId);
      if (ag.is_blocked) return showToast('Cuenta bloqueada.');
      if (!isRetiro && ag.today_used + payload.p_amount > ag.daily_limit) return showToast('Excede tu tope diario disponible.');
    }
    pendingOrderPayload = payload;
    pendingRetiroFile = retiroFile;
    const typeLabels = {
      deposito: 'Depósito / Transf.',
      retiro: 'Retiro (cliente transfiere)',
      pago_servicio: 'Pago de servicio',
    };
    const commText = document.getElementById('f-comm').textContent || 'S/ 0.00';
    const detailRows = isRetiro
      ? `
        <div class="flex justify-between gap-2"><span class="text-slate-500">Voucher adjunto:</span><span class="font-semibold text-slate-900 text-right break-all">${escapeHtml(retiroFile.name)}</span></div>
      `
      : isService
        ? `
          <div class="flex justify-between gap-2"><span class="text-slate-500">Empresa:</span><span class="font-semibold text-slate-900 text-right">${escapeHtml(payload.p_recipient_name)}</span></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">RUC / DNI depositante:</span><span class="font-mono font-bold text-slate-900 text-right break-all">${escapeHtml(payload.p_account_number)}</span></div>
        `
        : `
          <div class="flex justify-between gap-2"><span class="text-slate-500">Cuenta / CCI:</span><span class="font-mono font-bold text-slate-900 text-right break-all">${escapeHtml(payload.p_account_number)}</span></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Titular:</span><span class="font-semibold text-slate-900 text-right">${escapeHtml(payload.p_recipient_name)}</span></div>
        `;
    const bankLabel = isRetiro ? 'Banco / entidad destino:' : (isService ? 'Banco para pagar:' : 'Banco:');
    confirmOrderSummary.innerHTML = `
      <div class="flex justify-between gap-2"><span class="text-slate-500">Tipo:</span><span class="font-semibold text-slate-900 text-right">${escapeHtml(typeLabels[payload.p_op_type] || payload.p_op_type)}</span></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">${bankLabel}</span><span class="font-semibold text-slate-900 text-right">${escapeHtml(payload.p_dest_bank)}</span></div>
      ${detailRows}
      <div class="flex justify-between gap-2 pt-1.5 border-t border-slate-200"><span class="text-slate-600 font-semibold">Monto:</span><span class="font-mono font-bold text-brandBlue text-sm">${escapeHtml(money(payload.p_amount))}</span></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">Comisión:</span><span class="font-mono font-semibold text-brandGreen">${escapeHtml(commText)}</span></div>
    `;
    confirmOrderModal.classList.remove('hidden');
  });

  if (confirmOrderCancelBtn && confirmOrderModal) {
    confirmOrderCancelBtn.addEventListener('click', () => {
      pendingOrderPayload = null;
      pendingRetiroFile = null;
      confirmOrderModal.classList.add('hidden');
    });
  }

  if (confirmOrderSendBtn && confirmOrderModal) {
    confirmOrderSendBtn.addEventListener('click', async () => {
      if (!pendingOrderPayload) return;
      const payload = pendingOrderPayload;
      const retiroFile = pendingRetiroFile;
      pendingOrderPayload = null;
      pendingRetiroFile = null;
      confirmOrderSendBtn.disabled = true;
      confirmOrderSendBtn.textContent = 'Enviando...';
      try {
        confirmOrderModal.classList.add('hidden');
        await executeOrderSubmission(payload, retiroFile);
      } finally {
        confirmOrderSendBtn.disabled = false;
        confirmOrderSendBtn.textContent = '✅ Sí, enviar pedido';
      }
    });
  }

  document.getElementById('agReportDepositBtn').addEventListener('click', async () => {
    const ag = getAgent(state.selectedAgentId);
    if (!ag || Number(ag.previous_day_due) <= 0) return showToast('No tienes saldo pendiente de ayer.');
    if (state.isLive) {
      const { error } = await sb.rpc('report_settlement', { p_amount: Number(ag.previous_day_due) });
      if (error) return showToast(error.message);
    }
    showToast(`Aviso de depósito BN (${money(ag.previous_day_due)}) enviado a Keyla.`);
  });

  document.getElementById('newAgentForm').addEventListener('submit', async e => {
    e.preventDefault();
    const params = {
      p_business_name: document.getElementById('na-business').value.trim(),
      p_owner_name: document.getElementById('na-owner').value.trim(),
      p_owner_dni: document.getElementById('na-dni').value.trim(),
      p_owner_email: document.getElementById('na-email').value.trim().toLowerCase(),
      p_district: document.getElementById('na-district').value.trim(),
      p_commission_rate: parseFloat(document.getElementById('na-rate').value),
    };
    if (state.isLive) {
      const { error } = await sb.rpc('admin_create_agent', params);
      if (error) return showToast('Error: ' + error.message);
      e.target.reset();
      document.getElementById('na-district').value = 'Celendín';
      showToast('Agente creado en Supabase (Nivel 1: S/ 2,000/día).');
      return loadLiveData();
    }
    const id = 'AG-00' + (state.agents.length + 1);
    state.agents.push({
      id, code: id, business_name: params.p_business_name, owner_name: params.p_owner_name,
      owner_dni: params.p_owner_dni, owner_email: params.p_owner_email, district: params.p_district,
      commission_rate: params.p_commission_rate, credit_tier: 1, daily_limit: 2000,
      previous_day_due: 0, today_used: 0, is_blocked: false,
    });
    e.target.reset();
    document.getElementById('na-district').value = 'Celendín';
    showToast('Agente creado en Nivel 1.');
    renderAll();
  });

  document.getElementById('rolloverDayBtn').addEventListener('click', async () => {
    if (!confirm('¿Cerrar la jornada de hoy? El volumen usado hoy pasará a saldo pendiente de liquidar antes de las 12:00 m. de mañana.')) return;
    if (state.isLive) {
      const { error } = await sb.rpc('admin_rollover_day');
      if (error) return showToast('Error: ' + error.message);
      showToast('Jornada cerrada en Supabase.');
      return loadLiveData();
    }
    state.agents.forEach(a => { a.previous_day_due += a.today_used; a.today_used = 0; });
    showToast('Jornada cerrada.');
    renderAll();
  });

  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const rows = [['ID', 'Fecha_Hora', 'Agente', 'Distrito', 'Banco', 'Cuenta_CCI', 'Titular', 'Monto_Transito_PEN', 'Tasa', 'Comision_Ganada_PEN', 'Estado', 'Voucher']];
    state.operations.forEach(op => {
      const ag = getAgent(op.agent_id);
      rows.push([op.id, op.created_at, ag?.business_name || op.agent_id, ag?.district || '', op.dest_bank, op.account_number, op.recipient_name, Number(op.amount).toFixed(2), (Number(op.commission_rate)*100).toFixed(2)+'%', Number(op.commission_amount).toFixed(2), op.status, op.voucher_path || '']);
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = `agente_movil_SUNAT_PLAFT_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    showToast('Reporte CSV SUNAT / PLAFT descargado.');
  });

  document.getElementById('simIncomingBtn').addEventListener('click', () => {
    const ag = state.agents[Math.floor(Math.random() * state.agents.length)];
    if (!ag) return;
    const amt = [450, 780, 1100, 1450][Math.floor(Math.random() * 4)];
    const bank = ['BCP', 'BBVA', 'Interbank'][Math.floor(Math.random() * 3)];
    state.operations.push({
      id: state.nextOpId++, agent_id: ag.id, op_type: 'deposito', dest_bank: bank,
      account_number: '191-' + Math.floor(10000000 + Math.random() * 89999999) + '-0-12',
      recipient_name: 'COMERCIALIZADORA CELENDIN SAC', amount: amt,
      commission_rate: ag.commission_rate, commission_amount: +(amt * ag.commission_rate).toFixed(2),
      status: 'pendiente', created_at: new Date().toISOString(), voucher_path: null,
    });
    beepAlert();
    showToast(`🔔 Nuevo pedido de ${ag.business_name} por ${money(amt)}`);
    renderAll();
  });

  document.getElementById('tabLogin').addEventListener('click', () => {
    state.authMode = 'login';
    document.getElementById('tabLogin').className = 'flex-1 py-2 rounded-lg bg-brandBlue text-white font-semibold cursor-pointer transition';
    document.getElementById('tabRegister').className = 'flex-1 py-2 rounded-lg text-slate-600 font-medium cursor-pointer transition';
    document.getElementById('regNameWrap').classList.add('hidden');
    document.getElementById('authSubmitBtn').textContent = 'Ingresar';
  });

  document.getElementById('tabRegister').addEventListener('click', () => {
    state.authMode = 'register';
    document.getElementById('tabRegister').className = 'flex-1 py-2 rounded-lg bg-brandBlue text-white font-semibold cursor-pointer transition';
    document.getElementById('tabLogin').className = 'flex-1 py-2 rounded-lg text-slate-600 font-medium cursor-pointer transition';
    document.getElementById('regNameWrap').classList.remove('hidden');
    document.getElementById('authSubmitBtn').textContent = 'Crear cuenta';
  });

  document.getElementById('authForm').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = document.getElementById('authError');
    errEl.classList.add('hidden');
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPass').value;
    const fullName = document.getElementById('authName').value.trim();

    if (state.authMode === 'register') {
      const { error } = await sb.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
      if (error) { errEl.textContent = error.message; errEl.classList.remove('hidden'); return; }
      showToast('Cuenta creada correctamente.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) { errEl.textContent = 'Credenciales incorrectas: ' + error.message; errEl.classList.remove('hidden'); return; }
    }
    bootLiveSession();
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    if (sb) await sb.auth.signOut();
    location.reload();
  });

  // =========================================================================
  // CHAT DE SOPORTE (Mensajes, Capturas y Confirmación de Lectura / Visto)
  // =========================================================================
  const supportModal = document.getElementById('supportModal');
  const openSupportBtn = document.getElementById('openSupportBtn');
  const closeSupportBtn = document.getElementById('closeSupportBtn');
  const supportUnreadBadge = document.getElementById('supportUnreadBadge');
  const supportAgentBar = document.getElementById('supportAgentBar');
  const supportAgentSelect = document.getElementById('supportAgentSelect');
  const supportMessagesEl = document.getElementById('supportMessages');
  const supportSubtitle = document.getElementById('supportSubtitle');
  const supportForm = document.getElementById('supportForm');
  const supportTextInput = document.getElementById('supportTextInput');
  const supportImageInput = document.getElementById('supportImageInput');
  const supportAttachBtn = document.getElementById('supportAttachBtn');
  const supportAttachPreview = document.getElementById('supportAttachPreview');
  const supportAttachName = document.getElementById('supportAttachName');
  const supportAttachClear = document.getElementById('supportAttachClear');
  const supportSendBtn = document.getElementById('supportSendBtn');
  let pendingSupportFile = null;
  let markingSupportRead = false;

  function getSupportMySide() {
    if (state.isLive) return state.profile?.role === 'agent' ? 'agent' : 'staff';
    return state.role === 'agent' ? 'agent' : 'staff';
  }

  function getActiveSupportAgentId() {
    if (getSupportMySide() === 'agent') return state.selectedAgentId;
    if (state.supportAgentId && getAgent(state.supportAgentId)) return state.supportAgentId;
    return state.agents[0]?.id || null;
  }

  function updateSupportBadge() {
    if (!supportUnreadBadge) return;
    const mySide = getSupportMySide();
    let unread = 0;
    if (mySide === 'agent') {
      const agId = state.selectedAgentId;
      unread = state.supportMessages.filter(m => m.agent_id === agId && m.sender_role === 'staff' && !m.read_at).length;
    } else {
      unread = state.supportMessages.filter(m => m.sender_role === 'agent' && !m.read_at).length;
    }
    if (unread > 0) {
      supportUnreadBadge.textContent = unread > 99 ? '99+' : String(unread);
      supportUnreadBadge.classList.remove('hidden');
    } else {
      supportUnreadBadge.classList.add('hidden');
    }
  }

  async function markSupportRead(agentId) {
    if (!agentId || markingSupportRead) return;
    const mySide = getSupportMySide();
    const unreadFromOther = state.supportMessages.filter(
      m => m.agent_id === agentId && m.sender_role !== mySide && !m.read_at
    );
    if (!unreadFromOther.length) return;

    const nowIso = new Date().toISOString();
    unreadFromOther.forEach(m => { m.read_at = nowIso; });
    updateSupportBadge();

    if (state.isLive) {
      markingSupportRead = true;
      try {
        await sb.rpc('mark_support_read', { p_agent_id: agentId });
      } catch (_) {}
      finally {
        markingSupportRead = false;
      }
    }
  }

  async function ensureSupportImageUrl(path) {
    if (!path) return null;
    if (path.startsWith('blob:') || path.startsWith('data:') || path.startsWith('http')) return path;
    if (state.supportSignedUrls[path]) return state.supportSignedUrls[path];
    if (!state.isLive) return null;
    const { data, error } = await sb.storage.from('vouchers').createSignedUrl(path, 3600);
    if (!error && data?.signedUrl) {
      state.supportSignedUrls[path] = data.signedUrl;
      return data.signedUrl;
    }
    return null;
  }

  window.openSupportImage = async function (path) {
    if (!path) return;
    await window.openVoucher(path, 'Captura de Soporte');
  };

  function renderSupport() {
    if (!supportMessagesEl) return;
    const mySide = getSupportMySide();
    const activeAgId = getActiveSupportAgentId();
    if (activeAgId) state.supportAgentId = activeAgId;

    if (supportAgentBar && supportAgentSelect) {
      if (mySide === 'staff') {
        supportAgentBar.classList.remove('hidden');
        supportAgentSelect.innerHTML = state.agents.map(ag => {
          const unread = state.supportMessages.filter(m => m.agent_id === ag.id && m.sender_role === 'agent' && !m.read_at).length;
          const badgeTxt = unread > 0 ? ` (${unread} nuevo${unread > 1 ? 's' : ''})` : '';
          return `<option value="${ag.id}" ${ag.id === activeAgId ? 'selected' : ''}>${escapeHtml(ag.business_name)}${badgeTxt}</option>`;
        }).join('');
        const agObj = getAgent(activeAgId);
        if (supportSubtitle) supportSubtitle.textContent = agObj ? `Conversación con ${agObj.business_name}` : 'Selecciona un agente';
      } else {
        supportAgentBar.classList.add('hidden');
        if (supportSubtitle) supportSubtitle.textContent = 'Mesa de ayuda · Mensajes y capturas';
      }
    }

    const thread = state.supportMessages.filter(m => m.agent_id === activeAgId);
    if (!thread.length) {
      supportMessagesEl.innerHTML = '<div class="text-center text-slate-500 py-8">No hay mensajes aún. Escribe o adjunta una captura para iniciar el chat de soporte.</div>';
    } else {
      supportMessagesEl.innerHTML = thread.map(m => {
        const isMine = m.sender_role === mySide;
        const alignCls = isMine ? 'items-end' : 'items-start';
        const bubbleCls = isMine
          ? 'bg-emerald-600 text-white rounded-2xl rounded-br-sm'
          : 'bg-white border border-slate-200 text-slate-900 rounded-2xl rounded-bl-sm';
        const senderLabel = isMine
          ? 'Tú'
          : (m.sender_role === 'staff' ? (m.sender_name || 'Soporte') : (m.sender_name || 'Agente'));
        const seenHtml = isMine
          ? (m.read_at
              ? `<span class="text-sky-200 font-bold ml-1.5">✓✓ Visto ${fmtTime(m.read_at)}</span>`
              : `<span class="text-white/75 ml-1.5">✓ Enviado</span>`)
          : '';
        const imgPath = m.image_path;
        let imgHtml = '';
        if (imgPath) {
          const cachedUrl = (imgPath.startsWith('blob:') || imgPath.startsWith('data:') || imgPath.startsWith('http'))
            ? imgPath
            : state.supportSignedUrls[imgPath];
          if (cachedUrl) {
            imgHtml = `<div class="mt-1.5"><img src="${cachedUrl}" alt="Captura" onclick="openSupportImage('${escapeHtml(imgPath)}')" class="max-h-48 rounded-lg border border-black/10 cursor-pointer object-contain bg-black/5" /></div>`;
          } else {
            imgHtml = `<div class="mt-1.5"><button type="button" onclick="openSupportImage('${escapeHtml(imgPath)}')" class="px-2.5 py-1 rounded-lg ${isMine ? 'bg-white/20 text-white' : 'bg-blue-50 text-brandBlue border border-brandBlue/30'} font-semibold cursor-pointer">🖼️ Ver captura</button></div>`;
            ensureSupportImageUrl(imgPath).then(url => {
              if (url && supportModal && !supportModal.classList.contains('hidden')) renderSupport();
            });
          }
        }
        return `
          <div class="flex flex-col ${alignCls}">
            <div class="max-w-[85%] px-3 py-2 shadow-sm ${bubbleCls}">
              <div class="text-[11px] font-bold ${isMine ? 'text-emerald-100' : 'text-brandBlue'} mb-0.5">${escapeHtml(senderLabel)}</div>
              ${m.message ? `<div class="whitespace-pre-wrap break-words leading-snug">${escapeHtml(m.message)}</div>` : ''}
              ${imgHtml}
              <div class="text-[10px] mt-1 text-right ${isMine ? 'text-white/80' : 'text-slate-400'}">
                ${fmtTime(m.created_at)}${seenHtml}
              </div>
            </div>
          </div>
        `;
      }).join('');
      supportMessagesEl.scrollTop = supportMessagesEl.scrollHeight;
    }

    if (activeAgId) {
      markSupportRead(activeAgId);
    }
  }

  function clearSupportAttachment() {
    pendingSupportFile = null;
    if (supportImageInput) supportImageInput.value = '';
    if (supportAttachPreview) supportAttachPreview.classList.add('hidden');
  }

  if (openSupportBtn && supportModal) {
    openSupportBtn.addEventListener('click', () => {
      if (getSupportMySide() === 'staff') {
        const unreadMsg = state.supportMessages.find(m => m.sender_role === 'agent' && !m.read_at);
        if (unreadMsg) state.supportAgentId = unreadMsg.agent_id;
      } else {
        state.supportAgentId = state.selectedAgentId;
      }
      supportModal.classList.remove('hidden');
      renderSupport();
    });
  }

  if (closeSupportBtn && supportModal) {
    closeSupportBtn.addEventListener('click', () => {
      supportModal.classList.add('hidden');
    });
  }

  if (supportAgentSelect) {
    supportAgentSelect.addEventListener('change', () => {
      state.supportAgentId = supportAgentSelect.value;
      renderSupport();
    });
  }

  if (supportAttachBtn && supportImageInput) {
    supportAttachBtn.addEventListener('click', () => supportImageInput.click());
    supportImageInput.addEventListener('change', e => {
      const file = e.target.files?.[0] || null;
      pendingSupportFile = file;
      if (file && supportAttachPreview && supportAttachName) {
        supportAttachName.textContent = `📷 ${file.name}`;
        supportAttachPreview.classList.remove('hidden');
      } else {
        clearSupportAttachment();
      }
    });
  }

  if (supportAttachClear) {
    supportAttachClear.addEventListener('click', clearSupportAttachment);
  }

  if (supportForm) {
    supportForm.addEventListener('submit', async e => {
      e.preventDefault();
      const text = (supportTextInput?.value || '').trim();
      const file = pendingSupportFile;
      if (!text && !file) return;

      const agId = getActiveSupportAgentId();
      if (!agId) return showToast('No hay un agente seleccionado para el chat.');

      supportSendBtn.disabled = true;
      supportSendBtn.textContent = '...';
      try {
        if (state.isLive) {
          let imagePath = null;
          if (file) {
            const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
            const path = `soporte/sup-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}.${ext || 'jpg'}`;
            const { error: upErr } = await sb.storage.from('vouchers').upload(path, file, { upsert: true });
            if (upErr) return showToast('Error subiendo captura: ' + upErr.message);
            imagePath = path;
          }
          const { error } = await sb.rpc('send_support_message', {
            p_agent_id: agId,
            p_message: text || null,
            p_image_path: imagePath,
          });
          if (error) {
            if (error.message && error.message.includes('send_support_message')) {
              return showToast('Ejecuta supabase/migration_v1_4.sql en Supabase SQL Editor para activar el chat de Soporte.');
            }
            return showToast('Error enviando mensaje: ' + error.message);
          }
          supportTextInput.value = '';
          clearSupportAttachment();
          await loadLiveData();
          renderSupport();
        } else {
          const mySide = getSupportMySide();
          const ag = getAgent(agId);
          const localUrl = file ? URL.createObjectURL(file) : null;
          state.supportMessages.push({
            id: state.nextSupportId++,
            agent_id: agId,
            sender_role: mySide,
            sender_name: mySide === 'agent' ? (ag?.business_name || 'Agente') : (state.role === 'admin' ? 'Gerencia' : 'Keyla (Soporte)'),
            message: text || null,
            image_path: localUrl,
            read_at: null,
            created_at: new Date().toISOString(),
          });
          supportTextInput.value = '';
          clearSupportAttachment();
          updateSupportBadge();
          renderSupport();
        }
      } finally {
        supportSendBtn.disabled = false;
        supportSendBtn.textContent = 'Enviar';
      }
    });
  }

  async function bootLiveSession() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      document.getElementById('authScreen').classList.remove('hidden');
      document.getElementById('appShell').classList.add('hidden');
      return;
    }
    const { data: prof } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
    state.profile = prof || { email: session.user.email, full_name: session.user.email, role: 'agent' };

    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('logoutBtn').classList.remove('hidden');
    document.getElementById('simIncomingBtn').classList.add('hidden');

    const mb = document.getElementById('modeBadge');
    mb.textContent = 'EN VIVO · SUPABASE';
    mb.className = 'px-2 py-0.5 rounded-full text-xs font-bold bg-brandGreen text-white';
    document.getElementById('userSubtitle').textContent = `${state.profile.full_name || state.profile.email} · Rol: ${state.profile.role.toUpperCase()}`;

    if (state.profile.role === 'agent') {
      document.getElementById('roleSwitcher').classList.add('hidden');
      setRole('agent');
    } else if (state.profile.role === 'operator') {
      document.getElementById('roleSwitcher').classList.add('hidden');
      setRole('operator');
    } else {
      setRole('admin');
    }

    await loadLiveData();
    subscribeRealtime();
  }

  if (state.isLive) {
    bootLiveSession();
  } else {
    document.getElementById('appShell').classList.remove('hidden');
    setRole('operator');
  }
})();
