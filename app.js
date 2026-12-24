/* 婷婷与琪琪 · 秘密花园 —— 前端 AES-GCM 解密与相册逻辑 */
'use strict';

const QUOTES = [
  '遇见你之后，时间有了意义。',
  '愿得一人心，白首不分离。',
  '这个世界很大，但有你就够了。',
  '从2016年的那个下午开始，我的每一天都有了归属。',
  '你是我明日的远方，也是我今生的故乡。',
  '喜欢是心动，爱你是我做过最坚定的决定。',
  '往后余生，风雪是你，平淡是你，清贫也是你。',
  '所有的巧合，都是我蓄谋已久的相遇。',
  '一屋两人，三餐四季，足矣。',
  '经营着我们的小日子，慢慢地一起变老。',
  '星星会照亮我们的路，就像你照亮我的世界。',
  '爱你不是某个瞬间，而是每一个正在发生的瞬间。'
];

const STORY_NODES = [
  { date: '2016-12-26', icon: '💞', title: '故事的开始', desc: '2016 年 12 月 26 日 14:00，我们相恋了。从此，时间有了意义。' },
  { date: '2021-12-17', icon: '📷', title: '留下第一张影像', desc: '从这一年起，我们把日子定格成照片。' },
  { date: '2023-06-01', icon: '🌿', title: '一起走过的一年', desc: '平凡又闪亮的日常，都藏在相册里。' },
  { date: '2025-07-28', icon: '👶', title: '星星来了', desc: '陈宇澜来到我们身边，家里多了一束光。' },
  { date: '2026-08-01', icon: '🌈', title: '现在的我们', desc: '三个人，继续把日子过成喜欢的样子。' }
];

const MILESTONES = [
  { date: '2025-07-28', title: '你好，星星' },
  { date: '2025-08-28', title: '满月啦' },
  { date: '2025-11-05', title: '百天纪念' },
  { date: '2026-01-28', title: '半岁啦' },
  { date: '2026-07-28', title: '第一个生日' },
  { date: '2026-08-01', title: '正在长大' }
];

const App = {
  items: [],
  masterKey: null,
  manifest: null,
  urlCache: new Map(),
  tab: 'home',
  filter: 'all',
  lbList: [],
  lbIndex: 0,
  io: null,
  feishuSid: null,
  feishuNonce: null,
  feishuDoc: null,
  mediaBase: '',
  mediaOnline: false,

  // ---------- 内网媒体来源 ----------
  mediaCfg() {
    return window.ALBUM_MEDIA || { DEFAULT_BASE: '', LOOPBACK_BASE: '', STORAGE_KEY: 'albumMediaBase' };
  },

  savedBase() {
    try { return (localStorage.getItem(this.mediaCfg().STORAGE_KEY) || '').trim(); }
    catch (e) { return ''; }
  },

  // 候选地址：同源（从家里电脑打开网页）> 用户设置 > 本机回环 > 配置默认
  baseCandidates() {
    const c = this.mediaCfg();
    const list = [];
    // 网页本身就由家里电脑提供 => 同源，最稳，不受浏览器内网拦截影响
    const same = this.sameOriginBase();
    if (same) list.push(same);
    const saved = this.savedBase();
    if (saved) list.push(saved);
    const host = location.hostname;
    const local = host === '127.0.0.1' || host === 'localhost' || host === '';
    if (local && c.LOOPBACK_BASE) list.push(c.LOOPBACK_BASE);
    if (c.DEFAULT_BASE) list.push(c.DEFAULT_BASE);
    if (!local && c.LOOPBACK_BASE) list.push(c.LOOPBACK_BASE);
    return [...new Set(list.map(x => x.replace(/\/+$/, '')))].filter(Boolean);
  },

  // 若当前页面就是内网服务提供的，直接拼同源媒体前缀
  sameOriginBase() {
    const c = this.mediaCfg();
    if (!c.TOKEN) return '';
    const port = String(c.PORT || 8788);
    const p = location.port || (location.protocol === 'https:' ? '443' : '80');
    if (p !== port) return '';
    const h = location.hostname;
    const priv = h === '127.0.0.1' || h === 'localhost' ||
      /^192\.168\./.test(h) || /^10\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h);
    if (!priv) return '';
    return location.origin + '/m/' + c.TOKEN;
  },

  async probe(base, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || this.mediaCfg().HEALTH_TIMEOUT || 4000);
    try {
      const r = await fetch(base + '/manifest.json', { cache: 'no-store', signal: ctl.signal });
      return r.ok;
    } catch (e) {
      return false;
    } finally {
      clearTimeout(t);
    }
  },

  setMediaState(text, cls) {
    const el = document.getElementById('mediaState');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'media-state' + (cls ? ' ' + cls : '');
  },

  // 启动时探测内网可达性，选出一个可用地址
  async detectMedia(silent) {
    const cands = this.baseCandidates();
    if (!cands.length) {
      this.mediaOnline = false;
      this.setMediaState('未配置媒体地址，点下方「媒体地址设置」填写', 'bad');
      return false;
    }
    if (!silent) this.setMediaState('正在连接家里的相册…', 'busy');
    for (const b of cands) {
      if (await this.probe(b)) {
        this.mediaBase = b;
        this.mediaOnline = true;
        this.setMediaState('已连接家里的相册 ✓', 'ok');
        return true;
      }
    }
    this.mediaBase = cands[0];
    this.mediaOnline = false;
    // 从公网网址打开时，浏览器禁止公网页面读内网，直接引导到内网网址
    if (!this.sameOriginBase() && location.hostname.endsWith('github.io')) {
      this.setMediaState('照片只在家里的电脑上，请连家里 WiFi 后按下面的方法打开 👇', 'bad');
      this.renderLanGuide();
      return false;
    }
    this.setMediaState('连不上家里的相册：请确认已连家里 WiFi，且那台电脑已启动「家庭相册服务」', 'bad');
    return false;
  },

  /* 微信/QQ 内置浏览器会拦截跳转到 IP 地址的链接，必须引导用户
     「复制链接 → 用手机自带浏览器打开」。这里给出可一键复制的引导卡。 */
  isWeChat() {
    return /MicroMessenger|QQ\/|QQBrowser/i.test(navigator.userAgent || '');
  },

  lanUrl() {
    return ((this.mediaCfg().DEFAULT_BASE || '').split('/m/')[0] || '') + '/';
  },

  async copyText(txt) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(txt);
        return true;
      }
    } catch (e) { /* 落到下面的兜底 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, txt.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  },

  renderLanGuide() {
    const hint = document.getElementById('lanHint');
    if (!hint) return;
    const lan = this.lanUrl();
    if (!lan || lan === '/') return;
    const wx = this.isWeChat();
    hint.innerHTML = `
      <div class="lan-guide">
        <div class="lg-url" id="lgUrl">${lan}</div>
        <button type="button" class="lg-copy" id="lgCopy">📋 复制网址</button>
        ${wx ? `<div class="lg-wx">
          <b>你现在在微信里，微信不允许直接打开这个网址。</b><br>
          ① 点上面「复制网址」<br>
          ② 点右上角 <b>⋯</b> → 选「<b>在浏览器打开</b>」<br>
          ③ 在浏览器地址栏粘贴网址并打开<br>
          ④ 若提示证书不安全，点「高级」→「继续访问」
        </div>` : `<div class="lg-wx">
          点上面「复制网址」，粘贴到浏览器地址栏打开。<br>
          若提示证书不安全，点「高级」→「继续访问」即可。
        </div>`}
        <div class="lg-note">密码：<b>xingxing2025</b>　·　必须先连家里的 WiFi</div>
        <a class="lg-try" href="${lan}">已经不在微信里？点这里直接打开 →</a>
      </div>`;
    const btn = document.getElementById('lgCopy');
    if (btn) {
      btn.addEventListener('click', async () => {
        const ok = await this.copyText(lan);
        btn.textContent = ok ? '✓ 已复制，去浏览器粘贴' : '请长按上面网址复制';
        btn.classList.toggle('done', ok);
        if (!ok) {
          const u = document.getElementById('lgUrl');
          if (u) {
            const r = document.createRange();
            r.selectNodeContents(u);
            const s = window.getSelection();
            s.removeAllRanges(); s.addRange(r);
          }
        }
        setTimeout(() => { btn.textContent = '📋 复制网址'; btn.classList.remove('done'); }, 4000);
      });
    }
  },

  offlineHTML() {
    const lan = this.lanUrl();
    return `<div class="offline-box"><b>📡 现在看不到照片</b>
      照片和视频只保存在家里的电脑上，没有上传到网络。<br>
      ${lan !== '/' ? `最简单的办法：连着家里 WiFi，用<b style="display:inline;font-size:14px">手机自带浏览器</b>打开 <code>${lan}</code><br>
      在微信里请先点右上角 ⋯ →「在浏览器打开」。<br>` : ''}
      也可以检查：① 手机/电脑连着<b style="display:inline;font-size:14px">家里的 WiFi</b>；
      ② 家里那台电脑开着，并已运行 <code>启动家庭相册.bat</code>。<br>
      弄好后点下面的按钮重试。<br>
      <button class="ghost-btn small" style="margin-top:18px" onclick="App.retryMedia()">重新连接</button>
      <button class="ghost-btn small" style="margin-top:18px" onclick="App.openMediaCfg()">媒体地址设置</button>
    </div>`;
  },

  async retryMedia() {
    const ok = await this.detectMedia();
    if (ok && this.masterKey) {
      this.renderHistory(); this.renderAlbum(); this.renderStats();
      this.renderAnniv(); this.renderStory();
    } else if (ok) {
      await this.unlock();
    }
  },

  openMediaCfg() {
    const m = document.getElementById('mediaModal');
    document.getElementById('mediaBaseInput').value = this.mediaBase || this.baseCandidates()[0] || '';
    document.getElementById('mediaTestResult').textContent = '';
    m.hidden = false;
  },

  async testMediaBase() {
    const v = document.getElementById('mediaBaseInput').value.trim().replace(/\/+$/, '');
    const out = document.getElementById('mediaTestResult');
    if (!v) { out.textContent = '请先填写地址'; return; }
    out.textContent = '测试中…';
    const ok = await this.probe(v, 6000);
    out.textContent = ok ? '连接成功 ✓ 可以保存' : '连不上：检查是否连家里 WiFi、服务是否已启动、地址是否抄全';
  },

  saveMediaBase() {
    const v = document.getElementById('mediaBaseInput').value.trim().replace(/\/+$/, '');
    try {
      if (v) localStorage.setItem(this.mediaCfg().STORAGE_KEY, v);
      else localStorage.removeItem(this.mediaCfg().STORAGE_KEY);
    } catch (e) { /* 隐私模式忽略 */ }
    this.mediaBase = v;
    document.getElementById('mediaModal').hidden = true;
    this.detectMedia();
  },

  resetMediaBase() {
    try { localStorage.removeItem(this.mediaCfg().STORAGE_KEY); } catch (e) { }
    document.getElementById('mediaBaseInput').value = this.mediaCfg().DEFAULT_BASE || '';
    document.getElementById('mediaTestResult').textContent = '已恢复默认地址，记得点保存';
  },

  async init() {
    document.getElementById('unlockBtn').addEventListener('click', () => this.unlock());
    document.getElementById('pwd').addEventListener('keydown', e => {
      if (e.key === 'Enter') this.unlock();
    });
    document.getElementById('refreshQuote').addEventListener('click', () => this.newQuote());
    document.getElementById('tabs').addEventListener('click', e => {
      const b = e.target.closest('button[data-tab]');
      if (b) this.switchTab(b.dataset.tab);
    });
    document.getElementById('todayBtn').addEventListener('click', () => {
      document.getElementById('datePick').value = this.localDate(new Date());
      this.renderHistory();
    });
    document.getElementById('datePick').addEventListener('change', () => this.renderHistory());
    const rndBtn = document.getElementById('randomDayBtn');
    if (rndBtn) rndBtn.addEventListener('click', () => this.pickRandomDay());
    const strip = document.getElementById('dayStrip');
    if (strip) strip.addEventListener('click', e => {
      const c = e.target.closest('.day-chip');
      if (!c) return;
      document.getElementById('datePick').value = new Date().getFullYear() + '-' + c.dataset.md;
      this.renderHistory();
    });
    document.querySelector('.filter-bar').addEventListener('click', e => {
      const c = e.target.closest('.chip');
      if (!c) return;
      document.querySelectorAll('.chip').forEach(x => x.classList.remove('active'));
      c.classList.add('active');
      this.filter = c.dataset.filter;
      this.renderAlbum();
    });
    document.getElementById('lbClose').addEventListener('click', () => this.closeLb());
    document.getElementById('lbPrev').addEventListener('click', () => this.lbMove(-1));
    document.getElementById('lbNext').addEventListener('click', () => this.lbMove(1));
    document.addEventListener('keydown', e => {
      if (document.getElementById('lightbox').hidden) return;
      if (e.key === 'Escape') this.closeLb();
      if (e.key === 'ArrowLeft') this.lbMove(-1);
      if (e.key === 'ArrowRight') this.lbMove(1);
    });
    document.getElementById('settingsBtn').addEventListener('click', () => this.openSettings());
    document.getElementById('cancelSettings').addEventListener('click', () => {
      document.getElementById('settingsModal').hidden = true;
    });
    document.getElementById('saveSettings').addEventListener('click', () => this.saveSettings());
    document.getElementById('quarkCard').addEventListener('click', () => this.openQuark());
    document.getElementById('feishuLoginBtn').addEventListener('click', () => this.feishuLogin());
    document.getElementById('feishuLogoutBtn').addEventListener('click', () => this.feishuLogout());
    window.addEventListener('message', e => this.onFeishuMessage(e));
    this.feishuSid = sessionStorage.getItem('feishuSid') || '';
    this.applyQuarkSetting();
    this.startTimer();
    this.newQuote();
    // 内网媒体地址相关按钮
    const mb = document.getElementById('mediaCfgBtn');
    if (mb) mb.addEventListener('click', () => this.openMediaCfg());
    const mt = document.getElementById('mediaTestBtn');
    if (mt) mt.addEventListener('click', () => this.testMediaBase());
    const ms = document.getElementById('mediaSaveBtn');
    if (ms) ms.addEventListener('click', () => this.saveMediaBase());
    const mr = document.getElementById('mediaResetBtn');
    if (mr) mr.addEventListener('click', () => this.resetMediaBase());
    const mc = document.getElementById('mediaCloseBtn');
    if (mc) mc.addEventListener('click', () => { document.getElementById('mediaModal').hidden = true; });
    this.showLanHint();
    this.detectMedia();
  },

  // 解锁页/设置里提示"家里 WiFi 直接打开这个网址"
  showLanHint() {
    const lan = this.lanUrl();
    if (lan === '/') return;
    const hint = document.getElementById('lanHint');
    const inLan = !!this.sameOriginBase();
    if (hint) {
      if (inLan) {
        hint.innerHTML = '正在从家里的电脑读取 ✓ 照片不出家门';
      } else if (location.hostname.endsWith('github.io')) {
        this.renderLanGuide();
      } else {
        hint.innerHTML = `家里 WiFi 下推荐直接打开 <code>${lan}</code>`;
      }
    }
    const mu = document.getElementById('lanUrlHint');
    if (mu) mu.textContent = lan;
  },

  async unlock() {
    const err = document.getElementById('lockError');
    err.textContent = '';
    if (!window.crypto || !crypto.subtle) {
      err.innerHTML = '当前网址不支持解密，请改用 <b>https://</b> 开头的家里相册网址打开';
      return;
    }
    const pwd = document.getElementById('pwd').value;
    if (!pwd) { err.textContent = '请输入密码'; return; }
    const btn = document.getElementById('unlockBtn');
    btn.disabled = true; btn.textContent = '解锁中…';
    try {
      if (!this.mediaBase || !this.mediaOnline) {
        const ok = await this.detectMedia(true);
        if (!ok) {
          err.textContent = '连不上家里的相册，请连家里 WiFi 并确认那台电脑已启动服务';
          return;
        }
      }
      const resp = await fetch(this.mediaBase + '/manifest.json', { cache: 'no-store' });
      if (!resp.ok) throw new Error('无法读取 manifest.json');
      this.manifest = await resp.json();

      const keyMaterial = await crypto.subtle.importKey('raw',
        new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveKey']);
      const kek = await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: this.b64buf(this.manifest.salt),
          iterations: 200000, hash: 'SHA-256' },
        keyMaterial, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);

      const masterRaw = await this.aesDecrypt(kek, this.b64buf(this.manifest.keyEnc));
      this.masterKey = await crypto.subtle.importKey('raw', masterRaw,
        { name: 'AES-GCM' }, false, ['decrypt']);

      const metaRaw = await this.aesDecrypt(this.masterKey, this.b64buf(this.manifest.metaEnc));
      const meta = JSON.parse(new TextDecoder().decode(metaRaw));
      this.items = meta.items || [];

      // 懒加载观察器
      this.io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          this.io.unobserve(el);
          const id = el.dataset.id;
          this.getURL(id).then(url => {
            if (!url) { el.classList.add('failed'); return; }
            const media = this.items.find(x => x.id === id || x.t === id || x.f === id);
            let node;
            if (media && media.kind === 'video' && el.dataset.t !== 'cover') {
              node = document.createElement('video');
              node.src = url; node.muted = true; node.playsInline = true;
              node.preload = 'metadata';
              const play = document.createElement('span');
              play.className = 'play'; play.textContent = '▶';
              el.appendChild(play);
            } else {
              node = document.createElement('img');
            }
            node.alt = media ? media.date : '';
            node.onload = () => node.classList.add('loaded');
            node.onerror = () => el.classList.add('failed');
            node.src = url;
            el.insertBefore(node, el.firstChild);
          });
        });
      }, { rootMargin: '400px' });

      document.getElementById('lock').hidden = true;
      document.getElementById('app').hidden = false;
      // 支持 URL 参数指定日期，例如 ?date=08-11&tab=history，方便分享
      const params = new URLSearchParams(location.search);
      const dparam = params.get('date');
      if (dparam && /^\d{2}-\d{2}$/.test(dparam)) {
        document.getElementById('datePick').value = new Date().getFullYear() + '-' + dparam;
      } else {
        document.getElementById('datePick').value = this.localDate(new Date());
      }
      this.renderHistory();
      this.renderAlbum();
      this.renderStats();
      this.renderAnniv();
      this.renderStory();
      this.switchTab(params.get('tab') || 'home');
    } catch (e) {
      if (e && (e.name === 'TypeError' || /fetch|network|Failed/i.test(String(e.message)))) {
        this.mediaOnline = false;
        this.setMediaState('与家里相册的连接中断，请检查 WiFi 与服务是否在运行', 'bad');
        err.textContent = '连接家里相册失败（不是密码问题），请连家里 WiFi 后重试';
      } else {
        err.textContent = '密码错误，或数据文件损坏';
      }
      console.error('unlock failed:', e);
    } finally {
      btn.disabled = false; btn.textContent = '解 锁';
    }
  },

  b64buf(b64) {
    const s = atob(b64);
    const a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a.buffer;
  },

  async aesDecrypt(key, buf) {
    const iv = buf.slice(0, 12);
    const ct = buf.slice(12);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  },

  async getURL(id) {
    if (this.urlCache.has(id)) return this.urlCache.get(id);
    try {
      const resp = await fetch(this.mediaBase + '/media/' + encodeURIComponent(id), { cache: 'force-cache' });
      if (!resp.ok) throw new Error('missing ' + id);
      const buf = await resp.arrayBuffer();
      const plain = await this.aesDecrypt(this.masterKey, buf);
      const item = this.items.find(x => x.id === id || x.t === id || x.f === id);
      const type = (item && item.kind === 'video' && id.endsWith('.enc') && !id.includes('c.enc'))
        ? 'video/mp4' : 'image/jpeg';
      const url = URL.createObjectURL(new Blob([plain], { type }));
      this.urlCache.set(id, url);
      return url;
    } catch (e) {
      if (e && e.name === 'TypeError') this.markOffline();
      return null;
    }
  },

  // 媒体连接断开：提示并允许重连（不清空已解密的缓存）
  markOffline() {
    if (!this.mediaOnline) return;
    this.mediaOnline = false;
    this.setMediaState('与家里相册的连接中断，请检查 WiFi 与服务是否在运行', 'bad');
    let bar = document.getElementById('offlineBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'offlineBar';
      bar.className = 'offline-bar';
      bar.innerHTML = `<span>📡 与家里相册的连接断了，照片暂时加载不出来</span>
        <button class="ghost-btn small" onclick="App.reconnect()">重新连接</button>`;
      document.body.appendChild(bar);
    }
    bar.hidden = false;
  },

  async reconnect() {
    const ok = await this.detectMedia();
    const bar = document.getElementById('offlineBar');
    if (ok) {
      if (bar) bar.hidden = true;
      document.querySelectorAll('.tile.failed').forEach(el => {
        el.classList.remove('failed');
        if (this.io) this.io.observe(el);
      });
    }
  },

  localDate(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'),
          day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  mdOf(dateStr) { return dateStr.slice(5, 10); },

  ageLabel(dateStr) {
    const b = new Date('2025-07-28T00:00:00');
    const d = new Date(dateStr.slice(0, 10) + 'T00:00:00');
    const days = Math.floor((d - b) / 86400000);
    if (days < 0) return '';
    let years = d.getFullYear() - b.getFullYear();
    let months = d.getMonth() - b.getMonth();
    if (d.getDate() < b.getDate()) months--;
    if (months < 0) { months += 12; years--; }
    if (years < 0) return '';
    if (years === 0 && months === 0) return `出生第 ${days + 1} 天`;
    if (years === 0) return `${months} 个月 · 第 ${days + 1} 天`;
    return `${years} 岁 ${months} 个月`;
  },

  makeTile(item, coverId) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.dataset.id = coverId || item.t || item.f;
    if (coverId) el.dataset.t = 'cover';
    el.dataset.itemId = item.id;
    if (item.kind === 'video' && !coverId) {
      const play = document.createElement('span');
      play.className = 'play'; play.textContent = '▶';
      el.appendChild(play);
      const badge = document.createElement('span');
      badge.className = 'badge'; badge.textContent = '视频';
      el.appendChild(badge);
    }
    el.addEventListener('click', () => this.openLb(item));
    this.io.observe(el);
    return el;
  },

  // 有回忆的月日统计（只算一次）
  dayCounts() {
    if (this._dayCounts) return this._dayCounts;
    const m = new Map();
    this.items.forEach(x => {
      const md = this.mdOf(x.date);
      m.set(md, (m.get(md) || 0) + 1);
    });
    this._dayCounts = m;
    return m;
  },

  // 日期快捷条：当前日期附近 + 回忆最多的日子
  renderDayStrip(md) {
    const strip = document.getElementById('dayStrip');
    if (!strip) return;
    const counts = this.dayCounts();
    const all = [...counts.keys()].sort();
    if (!all.length) { strip.innerHTML = ''; return; }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
    // 当前 md 前后最近的有回忆日期
    const idx = all.indexOf(md);
    const near = [];
    if (idx >= 0) {
      for (let i = Math.max(0, idx - 3); i <= Math.min(all.length - 1, idx + 3); i++) near.push(all[i]);
    } else {
      const after = all.filter(x => x > md).slice(0, 3);
      const before = all.filter(x => x < md).slice(-3);
      near.push(...before, ...after);
    }
    const list = [...new Set([...near, ...top])].sort();
    strip.innerHTML = list.map(k => {
      const [m, d] = k.split('-');
      return `<button class="day-chip${k === md ? ' on' : ''}" data-md="${k}">
        <b>${Number(m)}/${Number(d)}</b>${counts.get(k)} 条</button>`;
    }).join('');
    const on = strip.querySelector('.day-chip.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  },

  pickRandomDay() {
    const counts = this.dayCounts();
    const keys = [...counts.keys()];
    if (!keys.length) return;
    const cur = this.mdOf(document.getElementById('datePick').value || '');
    let md = cur;
    for (let i = 0; i < 12 && md === cur; i++) md = keys[Math.floor(Math.random() * keys.length)];
    document.getElementById('datePick').value = new Date().getFullYear() + '-' + md;
    this.renderHistory();
  },

  renderHistory() {
    const box = document.getElementById('historyYears');
    box.innerHTML = '';
    const dv = document.getElementById('datePick').value;
    if (!dv) return;
    const md = this.mdOf(dv);
    this.renderDayStrip(md);
    const matched = this.items.filter(x => this.mdOf(x.date) === md);
    const [y, m, d] = dv.split('-');
    document.getElementById('dateSummary').textContent =
      `${m}月${d}日 · 共 ${matched.length} 条回忆`;
    if (!matched.length) {
      box.innerHTML = `<div class="empty"><div class="empty-icon">🌙</div>
        <p>这一天还没有留下照片。<br>点上面的日期快捷条，或按「🎲 随机回忆」看看别的日子。</p></div>`;
      return;
    }
    const byYear = {};
    matched.forEach(x => {
      const yy = x.date.slice(0, 4);
      (byYear[yy] = byYear[yy] || []).push(x);
    });
    Object.keys(byYear).sort().reverse().forEach(yy => {
      const group = document.createElement('div');
      group.className = 'year-group';
      const yearsAgo = Number(dv.slice(0, 4)) - Number(yy);
      const head = document.createElement('div');
      head.className = 'group-head';
      const label = yearsAgo === 0 ? '今年' :
        yearsAgo === 1 ? '1 年前的今天' : `${yearsAgo} 年前的今天`;
      head.innerHTML = `<h3>${yy} 年</h3><span class="age-tag">${label}</span>
        <span class="line"></span><span class="count">${byYear[yy].length} 条</span>`;
      const grid = document.createElement('div');
      grid.className = 'grid';
      byYear[yy].forEach(it => grid.appendChild(this.makeTile(it)));
      group.appendChild(head); group.appendChild(grid);
      box.appendChild(group);
    });
  },

  renderAlbum() {
    const box = document.getElementById('albumMonths');
    box.innerHTML = '';
    let list = this.items.filter(x => x.date >= '2025-07-28');
    if (this.filter !== 'all') list = list.filter(x => x.kind === this.filter);
    document.getElementById('albumSummary').textContent =
      `${list.length} 条回忆 · ${list.filter(x => x.kind === 'video').length} 个视频`;
    if (!list.length) {
      box.innerHTML = `<div class="empty"><div class="empty-icon">⭐</div><p>暂无内容</p></div>`;
      return;
    }
    const byMonth = {};
    list.forEach(x => {
      const key = x.date.slice(0, 7);
      (byMonth[key] = byMonth[key] || []).push(x);
    });
    Object.keys(byMonth).sort().reverse().forEach(key => {
      const group = document.createElement('div');
      group.className = 'month-group';
      const [yy, mm] = key.split('-');
      const head = document.createElement('div');
      head.className = 'group-head';
      const age = this.ageLabel(key + '-01');
      head.innerHTML = `<h3>${yy} 年 ${Number(mm)} 月</h3>
        ${age ? `<span class="age-tag">${age}</span>` : ''}
        <span class="line"></span><span class="count">${byMonth[key].length} 条</span>`;
      const grid = document.createElement('div');
      grid.className = 'grid';
      byMonth[key].forEach(it => {
        const cover = (it.kind === 'video' && it.t) ? it.t : null;
        grid.appendChild(this.makeTile(it, cover));
      });
      group.appendChild(head); group.appendChild(grid);
      box.appendChild(group);
    });
  },

  /* ===== 家庭故事：统计 / 纪念日 / 时间线 / 里程碑 / 月度墙 ===== */
  photos() { return this.items.filter(x => x.kind === 'photo' && x.date); },

  pickNear(dateStr, pool, maxDays) {
    const target = new Date(dateStr + 'T00:00:00').getTime();
    let best = null, bestDiff = Infinity;
    for (const it of pool) {
      const diff = Math.abs(new Date(it.date.slice(0, 10) + 'T00:00:00').getTime() - target);
      if (diff < bestDiff) { bestDiff = diff; best = it; }
    }
    return bestDiff <= maxDays * 86400000 ? best : null;
  },

  pickInMonth(ym) {
    const pool = this.photos().filter(x => x.date.slice(0, 7) === ym);
    if (!pool.length) return null;
    const mid = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 15, 12).getTime();
    let best = pool[0], bestDiff = Infinity;
    for (const it of pool) {
      const diff = Math.abs(new Date(it.date.replace(' ', 'T')).getTime() - mid);
      if (diff < bestDiff) { bestDiff = diff; best = it; }
    }
    return best;
  },

  renderStats() {
    const box = document.getElementById('statsStrip');
    if (!box) return;
    const photos = this.photos().length;
    const videos = this.items.filter(x => x.kind === 'video').length;
    const start = new Date(2016, 11, 26, 14, 0, 0);
    const years = Math.floor((Date.now() - start) / (365.25 * 86400000));
    const y0 = this.items.length ? this.items.map(x => x.date.slice(0, 4)).sort()[0] : '';
    const y1 = this.items.length ? this.items.map(x => x.date.slice(0, 4)).sort().pop() : '';
    const cells = [
      { n: this.items.length, l: '条珍藏回忆' },
      { n: photos, l: '张照片' },
      { n: videos, l: '段视频' },
      { n: years + ' 年', l: '相恋时光' }
    ];
    box.innerHTML = cells.map(c => `<div class="stat-box">
      <span class="stat-num">${c.n}</span><span class="stat-label">${c.l}</span></div>`).join('');
  },

  renderAnniv() {
    const box = document.getElementById('annivRow');
    if (!box) return;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const next = (md) => {
      const [m, d] = md.split('-').map(Number);
      let t = new Date(today.getFullYear(), m - 1, d);
      if (t < today) t = new Date(today.getFullYear() + 1, m - 1, d);
      return { days: Math.round((t - today) / 86400000), year: t.getFullYear() };
    };
    const love = next('12-26');
    const star = next('07-28');
    const loveY = love.year - 2016;
    const starAge = star.year - 2025;
    box.innerHTML = `
      <div class="anniv-card"><span class="anniv-icon">💞</span><div class="anniv-info">
        <div class="anniv-name">相恋纪念日 · 12 月 26 日</div>
        <div class="anniv-days">第 ${loveY} 个年头 · 还有 <b>${love.days}</b> 天</div>
      </div></div>
      <div class="anniv-card"><span class="anniv-icon">🎂</span><div class="anniv-info">
        <div class="anniv-name">星星的生日 · 7 月 28 日</div>
        <div class="anniv-days">即将 ${starAge} 岁 · 还有 <b>${star.days}</b> 天</div>
      </div></div>`;
  },

  storyPhotoEl(item, cls) {
    const el = document.createElement('div');
    el.className = cls;
    el.dataset.id = (item.kind === 'video' && item.t) ? item.t : item.f;
    el.dataset.t = (item.kind === 'video' && item.t) ? 'cover' : '';
    el.title = item.date;
    el.style.cursor = 'pointer';
    el.addEventListener('click', () => this.openLb(item));
    this.io.observe(el);
    if (!this.storyItems.find(x => x.id === item.id)) this.storyItems.push(item);
    return el;
  },

  renderStory() {
    this.storyItems = [];
    const pool = this.photos();
    if (!pool.length) return;

    // 时间线
    const tl = document.getElementById('storyTimeline');
    tl.innerHTML = '';
    STORY_NODES.forEach(node => {
      const item = this.pickNear(node.date, pool, 400);
      const wrap = document.createElement('div');
      wrap.className = 'tl-item';
      const dateLabel = node.date.slice(0, 4) + ' 年 ' + Number(node.date.slice(5, 7)) + ' 月 ' + Number(node.date.slice(8, 10)) + ' 日';
      wrap.innerHTML = `<div class="tl-date">${dateLabel}</div>`;
      const card = document.createElement('div');
      card.className = 'tl-card';
      const text = document.createElement('div');
      text.className = 'tl-text';
      text.innerHTML = `<div class="tl-icon">${node.icon}</div>
        <div class="tl-title">${node.title}</div><div class="tl-desc">${node.desc}</div>`;
      card.appendChild(text);
      if (item) card.appendChild(this.storyPhotoEl(item, 'tl-photo'));
      wrap.appendChild(card);
      tl.appendChild(wrap);
    });

    // 里程碑
    const ms = document.getElementById('milestones');
    ms.innerHTML = '';
    MILESTONES.forEach(node => {
      const item = this.pickNear(node.date, pool, 75);
      if (!item) return;
      const card = document.createElement('div');
      card.className = 'ms-card';
      const photo = this.storyPhotoEl(item, 'ms-photo');
      const body = document.createElement('div');
      body.className = 'ms-body';
      const age = this.ageLabel(item.date.slice(0, 10));
      body.innerHTML = `<div class="ms-age">${age || ''}</div><div class="ms-title">${node.title}</div>`;
      card.appendChild(photo); card.appendChild(body);
      ms.appendChild(card);
    });

    // 月度墙
    const mw = document.getElementById('monthlyWall');
    mw.innerHTML = '';
    const months = [...new Set(pool.filter(x => x.date >= '2025-07-28').map(x => x.date.slice(0, 7)))].sort();
    months.forEach(ym => {
      const item = this.pickInMonth(ym);
      if (!item) return;
      const card = document.createElement('div');
      card.className = 'mw-card';
      const photo = this.storyPhotoEl(item, 'mw-photo');
      const cap = document.createElement('div');
      cap.className = 'mw-cap';
      const age = this.ageLabel(item.date.slice(0, 10));
      cap.innerHTML = `<div class="mw-month">${Number(ym.slice(0, 4))} 年 ${Number(ym.slice(5, 7))} 月</div>
        <div class="mw-age">${age || ''}</div>`;
      photo.appendChild(cap);
      card.appendChild(photo);
      mw.appendChild(card);
    });
  },

  switchTab(name) {
    this.tab = name;
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById('tab-' + name).classList.add('active');
    document.querySelectorAll('.tabs button').forEach(b =>
      b.classList.toggle('active', b.dataset.tab === name));
    if (name === 'doc') this.initFeishuDoc();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  feishuBase() {
    return (window.FEISHU_BACKEND || '').replace(/\/$/, '');
  },

  setDocError(msg) {
    const box = document.getElementById('docError');
    box.hidden = !msg;
    box.textContent = msg || '';
  },

  async checkFeishuSession() {
    const status = document.getElementById('docAuthStatus');
    const loginBtn = document.getElementById('feishuLoginBtn');
    const logoutBtn = document.getElementById('feishuLogoutBtn');
    const wrap = document.getElementById('docWrap');
    const base = this.feishuBase();
    if (!base) {
      status.textContent = '飞书签名服务尚未配置';
      loginBtn.disabled = true;
      wrap.hidden = true;
      return false;
    }
    if (!this.feishuSid) {
      status.textContent = '未登录 · 需要飞书账号才能编辑文档';
      loginBtn.hidden = false;
      logoutBtn.hidden = true;
      wrap.hidden = true;
      return false;
    }
    try {
      const resp = await fetch(base + '/api/session', {
        headers: { 'Authorization': 'Bearer ' + this.feishuSid }
      });
      const data = await resp.json();
      if (!data.ok) throw new Error('expired');
      status.textContent = '已登录：' + (data.name || '飞书用户');
      loginBtn.hidden = true;
      logoutBtn.hidden = false;
      return true;
    } catch (e) {
      sessionStorage.removeItem('feishuSid');
      this.feishuSid = '';
      status.textContent = '登录已过期，请重新用飞书登录';
      loginBtn.hidden = false;
      logoutBtn.hidden = true;
      wrap.hidden = true;
      return false;
    }
  },

  async initFeishuDoc() {
    this.setDocError('');
    const ok = await this.checkFeishuSession();
    if (!ok) return;
    const wrap = document.getElementById('docWrap');
    if (this.feishuDoc) { wrap.hidden = false; return; }
    const base = this.feishuBase();
    try {
      const url = location.origin + location.pathname;
      const resp = await fetch(base + '/api/config?url=' + encodeURIComponent(url), {
        headers: { 'Authorization': 'Bearer ' + this.feishuSid }
      });
      const data = await resp.json();
      if (!resp.ok || !data.signature) throw new Error(data.error || '无法获取飞书签名');
      await this.loadFeishuSdk();
      this.feishuDoc = new window.DocComponentSdk({
        src: data.docUrl,
        mount: document.getElementById('feishuDoc'),
        auth: {
          openId: data.openId, appId: data.appId, signature: data.signature,
          timestamp: data.timestamp, nonceStr: data.nonceStr, url: data.url,
          jsApiList: data.jsApiList, locale: data.locale
        },
        config: { extensions: { like: { disable: true } } },
        onAuthError: () => this.setDocError('飞书组件鉴权失败，请重新登录后再试。'),
        onError: code => this.setDocError('飞书文档加载失败，错误码：' + code)
      });
      this.feishuDoc.start().then(() => { wrap.hidden = false; })
        .catch(e => this.setDocError('文档启动失败：' + (e && e.message || e)));
    } catch (e) {
      this.setDocError('加载飞书文档失败：' + (e && e.message || e));
    }
  },

  loadFeishuSdk() {
    if (window.DocComponentSdk) return Promise.resolve();
    if (this._sdkPromise) return this._sdkPromise;
    this._sdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://sf1-scmcdn-cn.feishucdn.com/obj/feishu-static/docComponentSdk/lib/1.0.13.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('无法加载飞书组件库'));
      document.head.appendChild(s);
    });
    return this._sdkPromise;
  },

  feishuLogin() {
    const base = this.feishuBase();
    if (!base) { this.setDocError('飞书签名服务尚未配置'); return; }
    this.feishuNonce = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    const params = new URLSearchParams({ origin: location.origin, nonce: this.feishuNonce });
    const popup = window.open(base + '/auth/start?' + params.toString(), 'feishuLogin',
      'width=620,height=760,menubar=no,toolbar=no');
    if (!popup) this.setDocError('登录窗口被浏览器拦截，请允许弹出窗口后重试。');
    else {
      document.getElementById('docAuthStatus').textContent = '正在打开飞书登录…';
      this._loginPopup = popup;
    }
  },

  onFeishuMessage(e) {
    const base = this.feishuBase();
    if (!base) return;
    let baseOrigin = base;
    try { baseOrigin = new URL(base).origin; } catch (_) { /* keep raw */ }
    if (e.origin !== baseOrigin) return;
    const d = e.data;
    if (!d || d.type !== 'feishu-auth') return;
    if (d.nonce && d.nonce !== this.feishuNonce) return;
    if (!d.ok || !d.sid) return;
    sessionStorage.setItem('feishuSid', d.sid);
    this.feishuSid = d.sid;
    if (this._loginPopup && !this._loginPopup.closed) this._loginPopup.close();
    this.feishuNonce = null;
    this.initFeishuDoc();
  },

  async feishuLogout() {
    const base = this.feishuBase();
    if (base && this.feishuSid) {
      try {
        await fetch(base + '/api/logout', {
          method: 'POST', headers: { 'Authorization': 'Bearer ' + this.feishuSid }
        });
      } catch (e) { /* ignore */ }
    }
    sessionStorage.removeItem('feishuSid');
    this.feishuSid = '';
    if (this.feishuDoc && this.feishuDoc.destroy) {
      try { this.feishuDoc.destroy(); } catch (e) { /* ignore */ }
    }
    this.feishuDoc = null;
    document.getElementById('feishuDoc').innerHTML = '';
    document.getElementById('docWrap').hidden = true;
    document.getElementById('docAuthStatus').textContent = '已退出飞书';
    document.getElementById('feishuLoginBtn').hidden = false;
    document.getElementById('feishuLogoutBtn').hidden = true;
    this.setDocError('');
  },

  startTimer() {
    const start = new Date(2016, 11, 26, 14, 0, 0);
    const pad = n => String(n).padStart(2, '0');
    const tick = () => {
      const t = Math.max(0, new Date() - start);
      document.getElementById('t-d').textContent = Math.floor(t / 86400000);
      document.getElementById('t-h').textContent = pad(Math.floor(t / 3600000) % 24);
      document.getElementById('t-m').textContent = pad(Math.floor(t / 60000) % 60);
      document.getElementById('t-s').textContent = pad(Math.floor(t / 1000) % 60);
    };
    tick(); setInterval(tick, 1000);
  },

  newQuote() {
    const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    const el = document.getElementById('loveQuote');
    el.style.opacity = 0;
    setTimeout(() => { el.textContent = q; el.style.opacity = 1; }, 180);
    el.style.transition = 'opacity .18s';
  },

  async openLb(item) {
    if (this.tab === 'story') {
      this.lbList = (this.storyItems || []).slice();
    } else {
      this.lbList = this.items.filter(x => {
        if (this.tab === 'history') return this.mdOf(x.date) === this.mdOf(document.getElementById('datePick').value);
        if (this.tab === 'album') return x.date >= '2025-07-28' &&
          (this.filter === 'all' || x.kind === this.filter);
        return true;
      });
    }
    this.lbIndex = Math.max(0, this.lbList.findIndex(x => x.id === item.id));
    document.getElementById('lightbox').hidden = false;
    this.showLb();
  },

  async showLb() {
    const item = this.lbList[this.lbIndex];
    if (!item) return;
    const stage = document.getElementById('lbStage');
    stage.innerHTML = '<div style="color:#b6a9bb">解密中…</div>';
    const url = await this.getURL(item.f);
    if (!url) { stage.innerHTML = '<div style="color:#ff8095">无法解密此文件</div>'; return; }
    stage.innerHTML = '';
    let node;
    if (item.kind === 'video') {
      node = document.createElement('video');
      node.src = url; node.controls = true; node.autoplay = true;
      node.playsInline = true;
    } else {
      node = document.createElement('img');
      node.src = url;
    }
    stage.appendChild(node);
    document.getElementById('lbCaption').textContent =
      item.date + (this.ageLabel(item.date) ? ' · ' + this.ageLabel(item.date) : '');
    document.getElementById('lbCounter').textContent =
      `${this.lbIndex + 1} / ${this.lbList.length}`;
  },

  lbMove(step) {
    const n = this.lbList.length;
    this.lbIndex = (this.lbIndex + step + n) % n;
    this.showLb();
  },

  closeLb() {
    document.getElementById('lightbox').hidden = true;
    document.getElementById('lbStage').innerHTML = '';
    const v = document.querySelector('#lbStage video');
    if (v) v.pause();
  },

  openSettings() {
    document.getElementById('quarkUrl').value =
      localStorage.getItem('quarkShareUrl') || '';
    document.getElementById('settingsModal').hidden = false;
  },

  saveSettings() {
    const url = document.getElementById('quarkUrl').value.trim();
    if (url) localStorage.setItem('quarkShareUrl', url);
    else localStorage.removeItem('quarkShareUrl');
    document.getElementById('settingsModal').hidden = true;
    this.applyQuarkSetting();
  },

  applyQuarkSetting() {
    const url = localStorage.getItem('quarkShareUrl') || 'https://pan.quark.cn/s/0da52cd28ce0';
    const card = document.getElementById('quarkCard');
    if (url) {
      card.querySelector('.link-desc').textContent = '查看荣耀700等完整原图与视频 ↗';
      card.onclick = () => this.gotoQuark(url);
    }
  },

  gotoQuark(url) {
    // 微信内打开夸克链接会被拦截，先走引导页
    const ua = (navigator.userAgent || '').toLowerCase();
    if (ua.indexOf('micromessenger') !== -1) {
      window.open('open-external.html?url=' + encodeURIComponent(url), '_blank');
    } else {
      window.open(url, '_blank', 'noopener');
    }
  },

  openQuark() {
    const url = localStorage.getItem('quarkShareUrl') || 'https://pan.quark.cn/s/0da52cd28ce0';
    this.gotoQuark(url);
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
