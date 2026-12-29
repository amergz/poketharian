/* Skrin chat AI + Tetapan AI. Kiraan & panggilan API dalam ai-engine.js.
   Semua teks (termasuk jawapan AI) dimasukkan melalui h()/textContent, bukan innerHTML.
   AI tidak boleh menulis data: rekod hanya disimpan apabila pengguna menekan Simpan pada kad.
   Awalan kunci storan ialah "poketai_" (BUKAN "poket_") supaya API key tidak masuk ke fail Backup. */
const AI_KEY = 'poketai_config';
const aiState = { log: [], draft: null, ctl: null, view: 'chat', message: '' };

function aiConfig() {
    let c = null; try { c = JSON.parse(localStorage.getItem(AI_KEY)); } catch { }
    c = c && typeof c === 'object' ? c : {};
    return { provider: PoketAI.PROVIDERS[c.provider] ? c.provider : 'gemini', keys: { ...c.keys }, models: { ...c.models }, consent: { ...c.consent } };
}
const aiSaveConfig = c => localStorage.setItem(AI_KEY, JSON.stringify(c));
const aiReady = c => !!(c.keys[c.provider] && c.consent[c.provider]);
function aiContext() {
    const cy = getCurrentPayCycle(parseLocalDateStr(getLocalYYYYMMDD()));
    return { today: getLocalYYYYMMDD(), transactions, expense: customExpenseCategories, income: customIncomeCategories, monthlyBudget: Number(appPlan.monthlyBudget) || 0, cycle: { start: getLocalYYYYMMDD(cy.start), end: getLocalYYYYMMDD(cy.end) } };
}
const aiIcon = (name, cls = '') => h('i', { class: `fas ${name} ${cls}`, 'aria-hidden': 'true' });
const aiEl = id => document.getElementById(id);

// ---------- Buka / tutup ----------
function openAiChat() {
    const m = aiEl('ai-modal');
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    aiState.view = aiReady(aiConfig()) || aiState.log.length ? 'chat' : 'settings';
    aiRender(); aiFitViewport();
    aiEl('ai-close').focus({ preventScroll: true });
}
function closeAiChat() {
    if (aiState.ctl) aiState.ctl.abort();
    aiEl('ai-modal').classList.add('hidden');
    document.body.style.overflow = '';
}
// Papan kekunci telefon menutup bahagian bawah skrin: ikut saiz kawasan yang benar-benar nampak
function aiFitViewport() {
    const v = window.visualViewport, m = aiEl('ai-modal'); if (!v || m.classList.contains('hidden')) return;
    const open = window.innerHeight - v.height > 120;
    m.style.height = open ? v.height + 'px' : ''; m.style.top = open ? v.offsetTop + 'px' : '';
}
if (window.visualViewport) { visualViewport.addEventListener('resize', aiFitViewport); visualViewport.addEventListener('scroll', aiFitViewport); }

function aiRender() {
    const settings = aiState.view === 'settings', c = aiConfig();
    aiEl('ai-title').textContent = settings ? 'Tetapan AI' : 'Pembantu AI';
    aiEl('ai-subtitle').textContent = settings ? 'Guna API key anda sendiri' : aiReady(c) ? PoketAI.PROVIDERS[c.provider].name : 'Belum disambungkan';
    aiEl('ai-settings-btn').setAttribute('aria-pressed', String(settings));
    aiEl('ai-composer').classList.toggle('hidden', settings);
    aiEl('ai-body').replaceChildren(settings ? aiSettingsView() : aiChatView());
    if (!settings) aiScroll();
}
function aiToggleSettings() { aiState.view = aiState.view === 'settings' ? 'chat' : 'settings'; aiRender(); }

// ---------- Chat ----------
const AI_CHIPS = [
    { label: 'Belanja bulan ini', query: { type: 'expense', period: { kind: 'this_month' }, groupBy: 'category', compare: true } },
    { label: 'Trend 6 bulan', query: { type: 'expense', period: { kind: 'last_n_months', n: 6 }, groupBy: 'month' } },
    { label: 'Belanja terbesar', query: { type: 'expense', period: { kind: 'this_month' }, groupBy: 'record' } },
    { label: 'Mana boleh jimat?', send: 'Mana saya boleh jimat bulan ini?' }
];
function aiChatView() {
    const log = h('div', { id: 'ai-log', class: 'ai-log', role: 'log', 'aria-live': 'polite' });
    if (!aiState.log.length) log.append(h('div', { class: 'ai-welcome' }, h('span', { class: 'ai-orb' }, aiIcon('fa-robot')), h('h4', {}, 'Tulis belanja atau tanya apa sahaja'),
        h('p', {}, 'Contoh: "nasi ayam 8.50, minyak 40 semalam" atau "berapa belanja makan 3 bulan lepas?"')));
    for (const x of aiState.log) log.append(x.node);
    return log;
}
function aiScroll() { const b = aiEl('ai-body'); b.scrollTop = b.scrollHeight; }
// history = teks ringkas untuk konteks AI; tiada = tidak dihantar pada mesej berikutnya
function aiPush(role, node, history) {
    const row = h('div', { class: 'ai-row ai-' + role }, node), item = { role, node: row, history };
    if (!aiState.log.length) aiEl('ai-log')?.replaceChildren();
    aiState.log.push(item);
    aiEl('ai-log')?.append(row); aiScroll();
    return item;
}
// Teks AI: perenggan & senarai "- " sahaja
function aiText(text) {
    const box = h('div', { class: 'ai-bubble' }); let ul = null;
    for (const raw of String(text).split('\n')) {
        const line = raw.replace(/\*\*|__|^#+\s*/g, '').trim(); if (!line) { ul = null; continue; }
        const li = line.match(/^[-*•]\s+(.*)/);
        if (li) { if (!ul) box.append(ul = h('ul')); ul.append(h('li', {}, li[1])); } else { ul = null; box.append(h('p', {}, line)); }
    }
    return box;
}
const aiSay = (text, history = text) => aiPush('bot', aiText(text), history);
function aiHistory() {
    return aiState.log.filter(x => x.history).slice(-8).map(x => ({ role: x.role === 'user' ? 'user' : 'assistant', content: x.history.slice(0, 1200) }));
}
function aiBusy(on) {
    aiEl('ai-send').disabled = on; aiEl('ai-send').classList.toggle('hidden', on); aiEl('ai-stop').classList.toggle('hidden', !on);
    document.querySelectorAll('#ai-chips button').forEach(b => { b.disabled = on; });
    aiEl('ai-typing')?.remove();
    if (on) { aiEl('ai-log')?.append(h('div', { id: 'ai-typing', class: 'ai-row ai-bot' }, h('div', { class: 'ai-bubble ai-typing', role: 'status', 'aria-label': 'AI sedang menaip' }, h('span'), h('span'), h('span')))); aiScroll(); }
}
async function aiSend(text) {
    text = String(text || '').trim(); if (!text || aiState.ctl) return;
    const c = aiConfig();
    if (!aiReady(c)) { aiState.view = 'settings'; aiRender(); return; }
    const history = aiHistory(), ctx = aiContext(), ctl = new AbortController();
    const opts = { provider: c.provider, key: c.keys[c.provider], model: c.models[c.provider], signal: ctl.signal };
    aiPush('user', h('div', { class: 'ai-bubble' }, text), text);
    aiState.ctl = ctl; aiBusy(true);
    try {
        const r = await PoketAI.interpret(opts, ctx, history, text);
        if (r.intent === 'record') aiShowDraft(r, text);
        else if (r.intent === 'query') aiShowQuery(r.query, r.reply);
        else if (r.intent === 'status') aiShowStatus(r.status);
        else if (r.intent === 'analysis') {
            const a = PoketAI.analysisData(r.query, ctx);
            if (!a.count) aiSay(`Tiada rekod belanja untuk ${a.range.label.toLowerCase()}, jadi belum ada apa-apa untuk dianalisis.`);
            else {
                const answer = await PoketAI.explain(opts, text, a.data);
                aiShowQuery({ ...r.query, type: 'expense', keyword: '', groupBy: 'category', compare: true }, '');
                const box = aiText(answer), odd = PoketAI.unverifiedAmounts(answer, a.data);
                if (odd.length) box.append(h('p', { class: 'ai-note' }, aiIcon('fa-circle-info'), ` ${odd.map(x => 'RM ' + x).join(', ')} ialah anggaran AI, bukan jumlah daripada rekod anda.`));
                aiPush('bot', box, answer);
            }
        } else aiSay(r.reply);
    } catch (e) {
        if (!(e instanceof PoketAI.AIError)) console.error(e);
        if (e.code !== 'cancelled') aiShowError(e instanceof PoketAI.AIError ? e : { message: 'Ada masalah semasa memproses jawapan. Cuba lagi.' }, text);
    } finally { aiState.ctl = null; aiBusy(false); aiScroll(); }
}
function aiShowError(e, text) {
    const setup = ['key', 'model', 'balance'].includes(e.code);
    const box = h('div', { class: 'ai-bubble ai-error', role: 'alert' }, h('p', {}, e.message));
    box.append(h('button', { type: 'button', class: 'ai-btn ai-btn-soft', onclick: () => { if (setup) { aiState.view = 'settings'; aiRender(); } else { aiEl('ai-input').value = text; aiEl('ai-input').focus(); } } }, setup ? 'Buka Tetapan AI' : 'Tulis semula'));
    aiPush('bot', box);
}

// ---------- Kad rekod (draf) ----------
function aiShowDraft(r, message) {
    if (r.replaceDraft && aiState.draft && !aiState.draft.done) aiState.draft.close('Digantikan dengan draf baharu di bawah.');
    const items = r.records.map(x => ({ ...x })), host = h('div', { class: 'ai-card' });
    const item = aiPush('bot', h('div', { class: 'ai-stack' }, r.reply ? aiText(r.reply) : null, host), 'x');
    const draft = { done: false, close(note) { draft.done = true; host.replaceChildren(h('p', { class: 'ai-note' }, note)); item.history = '[Draf dibatalkan]'; } };
    aiState.draft = draft;
    const describe = () => JSON.stringify(items.map(({ type, amount, category, text, date }) => ({ type, amount, category, text, date })));
    const render = () => {
        item.history = `[Draf BELUM disimpan: ${describe()}]`;
        if (!items.length) return draft.close('Draf dibuang. Tiada apa disimpan.');
        const missing = items.some(x => !x.category), total = items.reduce((a, x) => a + (x.type === 'expense' ? 1 : -1) * PoketAI.cents(x.amount), 0);
        host.replaceChildren(h('div', { class: 'ai-card-head' }, h('b', {}, `Semak ${items.length} rekod`), h('span', { class: 'ai-pill' }, 'Belum disimpan')),
            ...items.map((x, i) => aiDraftRow(x, () => { items.splice(i, 1); render(); }, render)),
            items.length > 1 ? h('div', { class: 'ai-total' }, h('span', {}, items.every(x => x.type === items[0].type) ? 'Jumlah' : total >= 0 ? 'Belanja bersih' : 'Pendapatan bersih'), h('b', {}, PoketAI.money(Math.abs(total)))) : '',
            missing ? h('p', { class: 'ai-warn' }, 'Pilih kategori sebelum simpan.') : '',
            h('div', { class: 'ai-actions' }, h('button', { type: 'button', class: 'ai-btn', disabled: missing, onclick: save }, aiIcon('fa-check'), ' Simpan'), h('button', { type: 'button', class: 'ai-btn ai-btn-ghost', onclick: () => draft.close('Draf dibuang. Tiada apa disimpan.') }, 'Buang')));
    };
    const save = () => {
        if (draft.done || items.some(x => !x.category || !(x.amount > 0) || !PoketAI.isDate(x.date))) return;
        const ids = aiCommit(items); if (!ids) return;
        draft.done = true; item.history = `[Sudah disimpan: ${describe()}]`;
        const undo = h('button', { type: 'button', class: 'ai-btn ai-btn-ghost', onclick: () => {
            if (!aiUndo(ids)) return;
            item.history = '[Rekod dibatalkan selepas disimpan]'; host.replaceChildren(h('p', { class: 'ai-note' }, 'Dibatalkan. Rekod telah dikeluarkan.'));
        } }, aiIcon('fa-rotate-left'), ' Batalkan');
        host.replaceChildren(h('div', { class: 'ai-card-head' }, h('b', {}, `${items.length} rekod disimpan`), h('span', { class: 'ai-pill ai-pill-ok' }, aiIcon('fa-check'), ' Siap')),
            ...items.map(x => h('div', { class: 'ai-line' }, aiIcon(getCategoryIcon(x.type, x.category), 'ai-line-icon'), h('span', { class: 'ai-grow' }, x.text || x.category, h('small', {}, `${x.category} • ${PoketAI.dateLabel(x.date)}`)), h('b', { class: x.type === 'income' ? 'ai-in' : '' }, (x.type === 'income' ? '+' : '') + PoketAI.money(PoketAI.cents(x.amount))))), h('div', { class: 'ai-actions' }, undo));
        aiScroll();
    };
    render(); aiScroll();
}
function aiDraftRow(x, remove, rerender) {
    const list = x.type === 'income' ? customIncomeCategories : customExpenseCategories;
    const text = h('input', { type: 'text', maxlength: '80', 'aria-label': 'Keterangan', onchange: e => { x.text = e.target.value.trim(); rerender(); } }); text.value = x.text;
    const amount = h('input', { type: 'number', inputmode: 'decimal', min: '0.01', step: '0.01', 'aria-label': 'Jumlah RM', onchange: e => { const n = PoketAI.cents(e.target.value) / 100; if (n > 0) { x.amount = n; x.checkAmount = false; } rerender(); } }); amount.value = x.amount.toFixed(2);
    const date = h('input', { type: 'date', 'aria-label': 'Tarikh', onchange: e => { if (PoketAI.isDate(e.target.value)) { x.date = e.target.value; x.checkDate = false; } rerender(); } }); date.value = x.date;
    const cat = h('select', { 'aria-label': 'Kategori', class: x.category ? '' : 'ai-missing', onchange: e => { x.category = e.target.value; rerender(); } }, x.category ? null : h('option', { value: '' }, 'Pilih kategori'), list.map(c => h('option', { value: c }, c))); cat.value = x.category;
    const type = h('button', { type: 'button', class: 'ai-type ' + (x.type === 'income' ? 'ai-in' : 'ai-out'), 'aria-label': `Jenis: ${PoketAI.TYPE_LABEL[x.type]}. Tekan untuk tukar`, onclick: () => { x.type = x.type === 'income' ? 'expense' : 'income'; if (!(x.type === 'income' ? customIncomeCategories : customExpenseCategories).includes(x.category)) x.category = ''; rerender(); } }, x.type === 'income' ? 'Masuk' : 'Belanja');
    const notes = [x.checkAmount && 'Semak jumlah: angka ini tiada dalam mesej anda.', x.checkDate && 'Semak tarikh.', PoketAI.isDuplicate(x, transactions) && 'Rekod yang sama sudah wujud. Buang jika berganda.'].filter(Boolean);
    return h('div', { class: 'ai-draft' },
        h('div', { class: 'ai-draft-top' }, h('span', { class: 'ai-tile' }, aiIcon(x.category ? getCategoryIcon(x.type, x.category) : 'fa-question')), text, h('button', { type: 'button', class: 'ai-x', 'aria-label': 'Buang ' + (x.text || 'rekod'), onclick: remove }, aiIcon('fa-xmark'))),
        h('div', { class: 'ai-draft-grid' }, h('label', { class: 'ai-rm' }, h('span', {}, 'RM'), amount), type, cat, date),
        notes.map(n => h('p', { class: 'ai-warn' }, n)));
}
function aiWriteTx(next) {
    const before = transactions;
    try { localStorage.setItem('poket_tx', JSON.stringify(next)); transactions = next; }
    catch { transactions = before; alert('Tidak dapat simpan (storan peranti penuh). Tiada rekod diubah.'); return false; }
    refreshData(); return true;
}
function aiCommit(items) {
    let id = Math.max(Date.now(), ...transactions.map(t => (Number(t.id) || 0) + 1));
    const add = items.map(x => ({ id: id++, date: x.date, category: x.category, text: x.text || x.category, amount: x.amount, type: x.type, fromSavings: false, isBill: false, isDebtPayment: false, debtId: null, savingsAccountId: null }));
    if (!aiWriteTx([...transactions, ...add])) return null;
    showBudgetToast();
    return add.map(t => t.id);
}
function aiUndo(ids) {
    // Rekod mungkin telah dipautkan kepada hutang/simpanan selepas diedit; buang kesannya sekali
    const gone = transactions.filter(t => ids.includes(t.id));
    if (!aiWriteTx(transactions.filter(t => !ids.includes(t.id)))) return false;
    gone.forEach(t => { removeDebtPaymentByTxId(t.id); syncSavingsTransferFromTx(t, { type: 'none' }); });
    refreshData(); return true;
}

// ---------- Kad statistik ----------
function aiShowQuery(query, reply) {
    const q = PoketAI.normalizeQuery(query, aiContext()), r = PoketAI.runQuery({ ...q, unknownCategories: query.unknownCategories || q.unknownCategories }, aiContext()), m = PoketAI.money;
    const subject = [PoketAI.TYPE_LABEL[r.type], r.categories.length ? r.categories.join(', ') : '', r.keyword ? `"${r.keyword}"` : ''].filter(Boolean).join(' · ');
    const card = h('div', { class: 'ai-card' }, h('div', { class: 'ai-card-head' }, h('b', {}, subject), h('span', { class: 'ai-pill' }, r.range.label)),
        h('div', { class: 'ai-big' }, m(r.total)), h('p', { class: 'ai-note' }, `${PoketAI.rangeLabel(r.range.from, r.range.to)} · ${r.count} rekod${r.average ? ` · purata ${m(r.average.amount)}/${r.average.per}` : ''}`));
    if (r.unknownCategories.length) card.append(h('p', { class: 'ai-warn' }, `Kategori ${r.unknownCategories.map(x => `"${x}"`).join(', ')} tiada dalam app, jadi ia tidak ditapis.`));
    if (!r.count) card.append(h('p', {}, 'Tiada rekod untuk tempoh ini.'));
    else if (r.rows.length > 1 || r.groupBy === 'record') {
        const max = Math.max(...r.rows.map(x => x.amount), 1), limit = r.groupBy === 'day' ? 31 : r.groupBy === 'month' ? 24 : 10, list = h('div', { class: 'ai-bars' });
        const draw = n => list.replaceChildren(...r.rows.slice(0, n).map(x => h('div', { class: 'ai-bar' },
            h('div', { class: 'ai-bar-top' }, x.category ? aiIcon(getCategoryIcon(r.type, x.category), 'ai-line-icon') : null, h('span', { class: 'ai-grow' }, x.label, x.sub ? h('small', {}, x.sub) : null), h('b', {}, m(x.amount)), r.groupBy === 'category' && r.total ? h('small', { class: 'ai-pct' }, Math.round(x.amount / r.total * 100) + '%') : null),
            h('div', { class: 'ai-track', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.max(1, x.amount / max * 100)}%` })))));
        draw(limit); card.append(list);
        if (r.rows.length > limit) card.append(h('button', { type: 'button', class: 'ai-btn ai-btn-soft', onclick: e => { draw(r.rows.length); e.currentTarget.remove(); } }, `Tunjuk semua ${r.rows.length}`));
    }
    if (r.compare) {
        const c = r.compare, up = c.diff > 0, good = r.type === 'expense' ? !up : up;
        card.append(h('div', { class: 'ai-compare' }, h('p', {}, c.prevCount ? h('b', { class: !c.diff ? '' : good ? 'ai-in' : 'ai-out' }, c.diff ? `${up ? 'Naik' : 'Turun'} ${m(Math.abs(c.diff))}${c.percent === null ? '' : ` (${Math.abs(c.percent).toFixed(0)}%)`}` : 'Tiada perubahan') : h('b', {}, 'Tiada rekod sebelum ini untuk dibandingkan')),
            h('small', {}, `${PoketAI.rangeLabel(c.now.from, c.now.to)}: ${m(c.nowTotal)}`), h('small', {}, `${PoketAI.rangeLabel(c.prev.from, c.prev.to)}: ${m(c.prevTotal)}`)));
    }
    aiPush('bot', h('div', { class: 'ai-stack' }, reply ? aiText(reply) : null, card), `[App memaparkan: ${subject}, ${r.range.label} (${r.range.from} hingga ${r.range.to}), jumlah ${m(r.total)}]`);
}
// Baki dipaparkan terus dari app; nama akaun & hutang tidak dihantar kepada AI.
function aiShowStatus(kind) {
    const m = n => PoketAI.money(PoketAI.cents(n)), line = (a, b, cls = '') => h('div', { class: 'ai-line' }, h('span', { class: 'ai-grow' }, a), h('b', { class: cls }, b));
    let title, rows;
    if (kind === 'savings') { title = 'Akaun simpanan'; rows = savingsAccounts.map(a => line(a.name || 'Akaun', m(a.amount))); if (rows.length > 1) rows.push(line('Jumlah', m(savingsAccounts.reduce((s, a) => s + (Number(a.amount) || 0), 0)))); if (!rows.length) rows = [h('p', {}, 'Belum ada akaun simpanan.')]; }
    else if (kind === 'debts') { title = 'Baki hutang'; rows = debts.map(d => line(d.name || 'Hutang', m(getDebtCurrentBalance(d)))); if (rows.length > 1) rows.push(line('Jumlah', m(debts.reduce((s, d) => s + getDebtCurrentBalance(d), 0)))); if (!rows.length) rows = [h('p', {}, 'Tiada hutang direkodkan.')]; }
    else { const f = calculateFinance(); title = 'Baki bajet'; rows = [line('Baki belanja hari ini', m(f.balance), f.balance < 0 ? 'ai-out' : 'ai-in'), line('Telah belanja hari ini', m(f.spentToday)), line('Baki keseluruhan kitaran', m(f.remaining), f.remaining < 0 ? 'ai-out' : ''), line('Hari berbaki', String(f.daysRem))]; }
    aiPush('bot', h('div', { class: 'ai-card' }, h('div', { class: 'ai-card-head' }, h('b', {}, title)), rows), `[App memaparkan ${title}]`);
}

// ---------- Tetapan ----------
function aiSettingsView() {
    const cfg = aiConfig(); let provider = cfg.provider;
    const wrap = h('form', { class: 'ai-settings', autocomplete: 'off' });
    const draw = () => {
        const P = PoketAI.PROVIDERS[provider], saved = cfg.keys[provider] || '';
        const status = h('p', { class: 'ai-status', role: 'status', 'aria-live': 'polite' });
        const say = (t, ok) => { status.textContent = t; status.className = 'ai-status ' + (ok === true ? 'ai-in' : ok === false ? 'ai-out' : ''); };
        const key = h('input', { id: 'ai-key', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: saved ? `Tersimpan (…${saved.slice(-4)}). Isi untuk tukar` : 'Tampal API key di sini' });
        const show = h('button', { type: 'button', class: 'ai-x', 'aria-label': 'Tunjuk key', 'aria-pressed': 'false', onclick: () => { const on = key.type === 'password'; key.type = on ? 'text' : 'password'; show.setAttribute('aria-pressed', String(on)); show.replaceChildren(aiIcon(on ? 'fa-eye-slash' : 'fa-eye')); } }, aiIcon('fa-eye'));
        const current = cfg.models[provider] || P.model;
        const model = h('select', { id: 'ai-model' }, [...new Set([P.model, current])].map(x => h('option', { value: x }, x + (x === P.model ? ' (disyorkan)' : '')))); model.value = current;
        const consent = h('input', { type: 'checkbox', id: 'ai-consent' }); consent.checked = !!cfg.consent[provider];
        const save = h('button', { type: 'submit', class: 'ai-btn' }, 'Simpan & uji');
        wrap.onsubmit = async e => {
            e.preventDefault();
            const value = key.value.trim() || saved;
            if (!value) return say('Masukkan API key dahulu.', false);
            if (/[^\x21-\x7e]/.test(value)) return say('API key ini mengandungi ruang atau aksara tidak sah.', false);
            if (!consent.checked) return say('Tandakan persetujuan untuk teruskan.', false);
            save.disabled = true; say('Menguji sambungan…');
            try {
                const models = await PoketAI.listModels({ provider, key: value });
                const next = aiConfig(); next.provider = provider; next.keys[provider] = value; next.models[provider] = model.value; next.consent[provider] = getLocalYYYYMMDD();
                aiSaveConfig(next); Object.assign(cfg, next);
                key.value = ''; key.placeholder = `Tersimpan (…${value.slice(-4)}). Isi untuk tukar`;
                const pick = model.value; model.replaceChildren(...[...new Set([P.model, pick, ...models])].map(x => h('option', { value: x }, x + (x === P.model ? ' (disyorkan)' : '')))); model.value = pick;
                aiEl('ai-subtitle').textContent = P.name;
                say(models.length && !models.includes(pick) ? `Key sah, tetapi model ${pick} tiada dalam akaun ini. Pilih model lain dan simpan semula.` : 'Key sah dan disimpan. Tutup tetapan untuk mula chat.', !(models.length && !models.includes(pick)));
            } catch (err) { say(err instanceof PoketAI.AIError ? err.message + ' Key belum disimpan.' : 'Key tidak dapat disimpan pada peranti ini.', false); }
            finally { save.disabled = false; }
        };
        wrap.replaceChildren(
            h('fieldset', {}, h('legend', {}, 'Penyedia AI'), h('div', { class: 'ai-providers' }, Object.entries(PoketAI.PROVIDERS).map(([id, p]) => h('label', { class: id === provider ? 'on' : '' }, (() => { const r = h('input', { type: 'radio', name: 'ai-provider', value: id, onchange: () => { provider = id; draw(); wrap.querySelector(`input[value="${id}"]`).focus(); } }); r.checked = id === provider; return r; })(), h('span', {}, p.name, cfg.keys[id] ? h('small', {}, 'Key tersimpan') : null))))),
            h('div', { class: 'ai-field' }, h('label', { for: 'ai-key' }, 'API key'), h('div', { class: 'ai-key' }, key, show), h('a', { href: P.keyUrl, target: '_blank', rel: 'noopener noreferrer' }, `Dapatkan key ${P.name}`)),
            h('div', { class: 'ai-field' }, h('label', { for: 'ai-model' }, 'Model'), model),
            h('div', { class: 'ai-privacy' }, h('b', {}, 'Data yang dihantar'), h('ul', {}, h('li', {}, `Mesej anda dan nama kategori dihantar ke ${P.name}.`), h('li', {}, 'Untuk analisis: jumlah ikut kategori dan bulan, bajet, serta 10 rekod belanja terbesar.'), h('li', {}, 'Senarai akaun simpanan dan hutang tidak dihantar.'),
                provider === 'gemini' ? h('li', {}, 'Pada pelan percuma, Google menyatakan data digunakan untuk menambah baik produknya.') : h('li', {}, 'Data diproses mengikut terma DeepSeek.'), h('li', {}, 'Key disimpan dalam peranti ini dan tidak dimasukkan ke fail Backup.')),
                h('label', { class: 'ai-check' }, consent, h('span', {}, `Saya setuju data ini dihantar ke ${P.name}`))),
            status, h('div', { class: 'ai-actions' }, save, saved ? h('button', { type: 'button', class: 'ai-btn ai-btn-ghost ai-out', onclick: () => {
                if (!confirm(`Padam key ${P.name} dari peranti ini?`)) return;
                const next = aiConfig(); delete next.keys[provider]; delete next.consent[provider]; aiSaveConfig(next); cfg.keys = next.keys; cfg.consent = next.consent; draw();
                aiEl('ai-subtitle').textContent = 'Guna API key anda sendiri';
            } }, 'Padam key') : null));
    };
    draw(); return wrap;
}

// ---------- Sambungan butang ----------
(function initAiChat() {
    const input = aiEl('ai-input'), grow = () => { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; };
    const submit = () => { const t = input.value; if (!t.trim() || aiState.ctl) return; input.value = ''; grow(); aiSend(t); };
    input.addEventListener('input', grow);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    aiEl('ai-form').addEventListener('submit', e => { e.preventDefault(); submit(); });
    aiEl('ai-stop').addEventListener('click', () => aiState.ctl && aiState.ctl.abort());
    aiEl('ai-chips').append(...AI_CHIPS.map(c => h('button', { type: 'button', onclick: () => {
        if (aiState.ctl) return;
        if (c.send) return aiSend(c.send);
        aiPush('user', h('div', { class: 'ai-bubble' }, c.label), c.label); aiShowQuery(c.query, ''); // dikira dalam app, tanpa AI
    } }, c.label)));
    aiEl('ai-modal').addEventListener('keydown', e => { if (e.key === 'Escape') closeAiChat(); });
})();
