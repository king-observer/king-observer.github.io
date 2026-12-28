// 노리밋 텍사스 홀덤 규칙 엔진. 화면·통신과 무관한 순수 함수: apply(상태, 동작) -> 새 상태
(function (root) {
  const MAX = 9, STREET = ['프리플랍', '플랍', '턴', '리버'];
  const HAND = ['하이 카드', '원 페어', '투 페어', '트리플', '스트레이트', '플러시', '풀 하우스', '포 카드', '스트레이트 플러시'];
  const fail = m => { throw new Error(m); };
  const sum = a => a.reduce((x, y) => x + y, 0);
  function rnd(n) { // 치우침 없는 난수
    const lim = Math.floor(4294967296 / n) * n, b = new Uint32Array(1);
    do root.crypto.getRandomValues(b); while (b[0] >= lim);
    return b[0] % n;
  }
  function shuffle() { // 카드 = 0..51, 숫자 = c%13 (0이 2, 12가 A), 무늬 = c/13
    const d = [...Array(52).keys()];
    for (let i = 51; i > 0; i--) { const j = rnd(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }
  function five(cs) {
    const r = cs.map(c => c % 13).sort((a, b) => b - a), n = {};
    r.forEach(x => n[x] = (n[x] || 0) + 1);
    const g = Object.keys(n).map(Number).sort((a, b) => n[b] - n[a] || b - a), k = g.map(x => n[x]);
    const fl = cs.every(c => (c / 13 | 0) === (cs[0] / 13 | 0));
    let st = -1;
    if (g.length === 5) { if (r[0] - r[4] === 4) st = r[0]; else if (r[0] === 12 && r[1] === 3) st = 3; }
    const t = st >= 0 && fl ? 8 : k[0] === 4 ? 7 : k[0] === 3 && k[1] === 2 ? 6 : fl ? 5 : st >= 0 ? 4 : k[0] === 3 ? 3 : k[0] === 2 && k[1] === 2 ? 2 : k[0] === 2 ? 1 : 0;
    return [t, ...(st >= 0 ? [st] : g)];
  }
  function cmp(a, b) { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; } return 0; }
  function best(cs) {
    let m = null;
    const go = (i, p) => { if (p.length === 5) { const s = five(p); if (!m || cmp(s, m) > 0) m = s; return; } for (let j = i; j < cs.length; j++) go(j + 1, [...p, cs[j]]); };
    go(0, []); return m;
  }
  const handName = s => s[0] === 8 && s[1] === 12 ? '로열 플러시' : HAND[s[0]];

  const live = s => s.players.filter(p => p.inHand && !p.folded);
  const pot = s => sum(s.players.map(p => p.total || 0));
  const by = (s, id) => s.players.find(p => p.id === id);
  function nextSeat(s, i, ok) { const n = s.players.length; for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (ok(s.players[j])) return j; } return -1; }
  const canAct = p => p.inHand && !p.folded && p.stack > 0;

  function create(o) {
    const s = { id: o.id, title: o.title, mode: o.mode === 'real' ? 'real' : 'app', sb: o.sb, bb: o.bb, start: o.start, host: o.pid, players: [], hand: 0, phase: 'lobby', street: 0, board: [], deck: [], button: -1, turn: null, cur: 0, minRaise: o.bb, seq: 0, last: '', result: null, at: o.at || 0 };
    if (!(Number.isInteger(o.sb) && o.sb > 0 && Number.isInteger(o.bb) && o.bb >= o.sb)) fail('블라인드를 확인해 주세요. 빅 블라인드는 스몰 블라인드 이상이어야 합니다.');
    if (!(Number.isInteger(o.start) && o.start >= o.bb * 2)) fail('시작 칩은 빅 블라인드의 2배 이상이어야 합니다.');
    return join(s, o);
  }
  function join(s, a) {
    const nm = String(a.name || '').trim().slice(0, 10);
    if (!nm) fail('이름을 입력해 주세요.');
    if (by(s, a.pid)) return s;
    if (s.players.length >= MAX) fail('자리가 모두 찼습니다. (최대 9명)');
    if (s.players.some(p => p.name === nm)) fail('같은 이름이 이미 있습니다. 다른 이름을 써 주세요.');
    s.players.push({ id: a.pid, name: nm, stack: s.start, buy: s.start, bet: 0, total: 0, folded: false, inHand: false, acted: false, faced: 0, cards: [], act: '' });
    s.last = nm + ' 참가'; return s;
  }
  function put(p, n) { n = Math.min(n, p.stack); p.stack -= n; p.bet += n; p.total += n; return n; }
  const playing = s => s.phase === 'bet' || s.phase === 'pick';

  function deal(s) {
    if (playing(s)) fail('아직 진행 중인 판이 있습니다.');
    const ok = p => p.stack > 0;
    if (s.players.filter(ok).length < 2) fail('칩이 있는 사람이 2명 이상이어야 시작할 수 있습니다.');
    s.hand++; s.phase = 'bet'; s.street = 0; s.board = []; s.result = null; s.deck = s.mode === 'app' ? shuffle() : [];
    for (const p of s.players) Object.assign(p, { bet: 0, total: 0, folded: false, inHand: p.stack > 0, acted: false, faced: 0, act: '', cards: [] });
    s.button = nextSeat(s, s.button, ok);
    const two = s.players.filter(ok).length === 2;
    const a = two ? s.button : nextSeat(s, s.button, ok), b = nextSeat(s, a, ok);
    s.sbSeat = a; s.bbSeat = b;
    if (s.mode === 'app') for (let r = 0; r < 2; r++) { let i = s.button; for (let k = live(s).length; k--;) { i = nextSeat(s, i, p => p.inHand); s.players[i].cards.push(s.deck.pop()); } }
    put(s.players[a], s.sb); put(s.players[b], s.bb);
    s.players[a].act = 'SB'; s.players[b].act = 'BB';
    s.cur = s.bb; s.minRaise = s.bb; s.last = s.hand + '번째 판 시작';
    advance(s, b); return s;
  }
  function pending(s) {
    const L = live(s), A = L.filter(canAct);
    // 행동할 수 있는 사람이 한 명뿐이고 남보다 적게 내지 않았으면 더 물을 것이 없다
    if (A.length === 1 && A[0].bet >= Math.max(0, ...L.filter(p => p !== A[0]).map(p => p.bet))) return () => false;
    return p => canAct(p) && (!p.acted || p.bet < s.cur);
  }
  function options(s, id) {
    const p = by(s, id);
    if (s.phase !== 'bet' || s.turn !== id || !p) return null;
    const call = Math.min(p.stack, Math.max(0, s.cur - p.bet)), all = p.bet + p.stack;
    const others = live(s).some(q => q !== p && q.stack > 0);
    const open = !p.acted || s.cur - p.faced >= s.minRaise; // 불완전 올인 레이즈는 베팅을 다시 열지 않는다
    const raise = others && open && all > s.cur;
    return { call, raise, min: Math.min(all, s.cur + s.minRaise), max: all, first: s.cur === 0 };
  }
  function advance(s, from) {
    if (live(s).length === 1) { refund(s); return finish(s); }
    const need = pending(s), i = nextSeat(s, from, need);
    if (i >= 0) { s.turn = s.players[i].id; return s; }
    s.turn = null; refund(s);
    const run = live(s).filter(canAct).length < 2;
    if (s.street === 3 || (run && s.mode === 'real')) return finish(s);
    street(s);
    return run ? advanceRun(s) : advance(s, s.button);
  }
  function street(s) {
    s.street++; s.cur = 0; s.minRaise = s.bb;
    for (const p of s.players) { p.bet = 0; p.acted = false; p.faced = 0; if (p.inHand && !p.folded && p.stack > 0) p.act = ''; }
    if (s.mode === 'app') { s.deck.pop(); for (let k = s.street === 1 ? 3 : 1; k--;) s.board.push(s.deck.pop()); }
  }
  function advanceRun(s) { while (s.street < 3) street(s); return finish(s); }
  function refund(s) { // 아무도 받지 않은 초과 베팅은 돌려준다
    const b = s.players.filter(p => p.inHand).sort((x, y) => y.bet - x.bet);
    const d = b.length > 1 ? b[0].bet - b[1].bet : 0;
    if (d > 0) { b[0].bet -= d; b[0].total -= d; b[0].stack += d; }
  }
  function pots(s) {
    const L = live(s), lv = [...new Set(L.map(p => p.total))].filter(x => x > 0).sort((a, b) => a - b), out = [];
    let pre = 0;
    for (const l of lv) {
      const amount = sum(s.players.map(p => Math.min(p.total, l) - Math.min(p.total, pre)));
      const who = L.filter(p => p.total >= l).map(p => p.id);
      out.push({ amount, who }); pre = l;
    }
    const rest = pot(s) - sum(out.map(o => o.amount));
    if (rest && out.length) out[out.length - 1].amount += rest;
    return out;
  }
  function finish(s) {
    s.turn = null; const L = live(s);
    if (L.length === 1) return pay(s, [{ amount: pot(s), win: [L[0].id] }], false);
    const P = pots(s);
    if (s.mode === 'real') { s.phase = 'pick'; s.pots = P; s.last = '승자를 선택해 주세요'; return s; }
    const sc = {}; L.forEach(p => sc[p.id] = best([...p.cards, ...s.board]));
    return pay(s, P.map(o => { let w = []; for (const id of o.who) { const c = w.length ? cmp(sc[id], sc[w[0]]) : 1; if (c > 0) w = [id]; else if (c === 0) w.push(id); } return { amount: o.amount, win: w, name: handName(sc[w[0]]) }; }), true);
  }
  function pay(s, R, show) {
    const n = s.players.length, order = id => (s.players.findIndex(p => p.id === id) - s.button - 1 + n) % n;
    for (const r of R) { // 나누고 남은 칩은 버튼 왼쪽부터 한 개씩
      const w = [...r.win].sort((a, b) => order(a) - order(b)), q = Math.floor(r.amount / w.length); let m = r.amount % w.length;
      for (const id of w) { by(s, id).stack += q + (m-- > 0 ? 1 : 0); }
    }
    s.phase = 'done'; s.turn = null; s.result = { pots: R, show };
    for (const p of s.players) { p.bet = 0; p.total = 0; }
    delete s.pots;
    s.last = [...new Set(R.flatMap(r => r.win))].map(id => by(s, id).name).join(', ') + ' 승리';
    s.players = s.players.filter((p, i) => { if (p.gone && i <= s.button) s.shift = (s.shift || 0) + 1; return !p.gone; });
    if (s.shift) { s.button -= s.shift; delete s.shift; }
    s.sbSeat = s.bbSeat = -1;
    return s;
  }
  function act(s, a) {
    const o = options(s, a.pid); if (!o) fail('지금은 차례가 아닙니다.');
    const i = s.players.findIndex(p => p.id === a.pid), p = s.players[i];
    if (a.move === 'fold') { p.folded = true; p.act = '폴드'; }
    else if (a.move === 'call') { put(p, o.call); p.act = !o.call ? '체크' : p.stack ? '콜' : '올인'; }
    else if (a.move === 'raise') {
      if (!o.raise) fail('지금은 레이즈할 수 없습니다.');
      const to = a.to;
      if (!Number.isInteger(to) || to < o.min || to > o.max) fail(`${o.min}에서 ${o.max} 사이로 입력해 주세요.`);
      put(p, to - p.bet);
      const up = to - s.cur; if (up >= s.minRaise) s.minRaise = up;
      p.act = !p.stack ? '올인' : o.first ? '베팅' : '레이즈'; s.cur = to;
    } else fail('알 수 없는 동작입니다.');
    p.acted = true; p.faced = s.cur; s.last = p.name + ' ' + p.act;
    return advance(s, i);
  }
  function leave(s, a) {
    const i = s.players.findIndex(p => p.id === a.target); if (i < 0) return s;
    const p = s.players[i];
    if (a.pid !== a.target && a.pid !== s.host) fail('방장만 할 수 있습니다.');
    if (s.phase === 'pick' && p.inHand && !p.folded) fail('승자를 정한 뒤에 나갈 수 있습니다.');
    if (s.host === p.id) { const h = s.players.find(q => q !== p && !q.gone); if (h) s.host = h.id; }
    s.last = p.name + ' 퇴장';
    if (playing(s) && p.inHand) { // 진행 중이면 폴드시키고 판이 끝난 뒤 자리를 치운다
      p.gone = true;
      if (!p.folded) { p.folded = true; p.act = '퇴장'; if (s.phase === 'bet' && (s.turn === p.id || live(s).length === 1)) advance(s, i); }
    } else {
      s.players.splice(i, 1);
      if (i <= s.button) s.button--;
      for (const k of ['sbSeat', 'bbSeat']) if (i < s[k]) s[k]--;
    }
    return s;
  }
  function apply(s0, a) {
    const s = JSON.parse(JSON.stringify(s0));
    if (a.seq != null && a.seq !== s.seq) fail('그사이 상황이 바뀌었습니다. 다시 눌러 주세요.');
    const undo = s.undo; delete s.undo;
    const me = by(s, a.pid);
    if (a.type !== 'join' && !me) fail('이 테이블에 앉아 있지 않습니다.');
    const hostOnly = () => { if (a.pid !== s.host) fail('방장만 할 수 있습니다.'); };
    let r = s;
    if (a.type === 'join') r = join(s, a);
    else if (a.type === 'deal') r = deal(s);
    else if (a.type === 'act') r = act(s, a);
    else if (a.type === 'foldfor') { hostOnly(); const id = s.turn; if (!id) fail('차례인 사람이 없습니다.'); r = act(s, { pid: id, move: options(s, id).call ? 'fold' : 'call' }); }
    else if (a.type === 'pick') {
      hostOnly(); if (s.phase !== 'pick') fail('승자를 고를 때가 아닙니다.');
      const R = s.pots.map((o, i) => { const w = [...new Set(a.win[i] || [])].filter(x => o.who.includes(x)); if (!w.length) fail('모든 팟의 승자를 선택해 주세요.'); return { amount: o.amount, win: w }; });
      r = pay(s, R, false);
    }
    else if (a.type === 'rebuy') { if (playing(s) && me.inHand) fail('판이 끝난 뒤에 충전할 수 있습니다.'); if (me.stack > 0) fail('칩이 남아 있으면 충전할 수 없습니다.'); me.stack = s.start; me.buy += s.start; s.last = me.name + ' 칩 충전'; }
    else if (a.type === 'blinds') { hostOnly(); if (playing(s)) fail('판이 끝난 뒤에 바꿀 수 있습니다.'); if (!(Number.isInteger(a.sb) && a.sb > 0 && Number.isInteger(a.bb) && a.bb >= a.sb)) fail('블라인드를 확인해 주세요.'); s.sb = a.sb; s.bb = a.bb; s.last = `블라인드 ${a.sb}/${a.bb}`; }
    else if (a.type === 'leave') r = leave(s, a);
    else if (a.type === 'undo') { hostOnly(); if (s.mode !== 'real' || !undo) fail('되돌릴 동작이 없습니다.'); r = JSON.parse(undo); r.last = '직전 동작 취소'; r.seq = s.seq; }
    else fail('알 수 없는 동작입니다.');
    if (r.mode === 'real' && ['act', 'foldfor', 'pick'].includes(a.type)) { const c = JSON.parse(JSON.stringify(s0)); delete c.undo; r.undo = JSON.stringify(c); }
    r.seq = s0.seq + 1; return r;
  }
  root.Poker = { create, apply, options, pots, pot, best, cmp, handName, live, STREET, MAX };
})(typeof window === 'undefined' ? globalThis : window);
