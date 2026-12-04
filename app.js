/* I-Tube — 「오늘의 주인공」 재생기
   영상 클립 5개를 선택에 따라 이어 붙이고, 대사창·선택지·추천을 그 위에 그린다. */
(() => {
  'use strict';

  // ───────────── 이야기 데이터 ─────────────
  // lines[].t 는 그 대사가 뜨는 영상 시각(초). 문자열 대신 함수면 시청자 이름을 받아 문장을 만든다.
  const STORY = {
    intro: {
      src: 'assets/video/intro.mp4', step: 0, preload: ['midA', 'midB'],
      lines: [
        { t: 5.6, text: n => n.name ? `왔구나, ${n.name}. 기다리고 있었어.` : '왔구나. 기다리고 있었어.' },
        { t: 8.6, text: '모두가 똑같은 영상을 보는 건 이제 지겹지 않아?' },
        { t: 11.8, text: '너한테 딱 맞는 이야기, 내가 만들어 줄게.' },
      ],
      ask: n => n.name ? `지금 어떤 게 필요해, ${n.name}?` : '지금 어떤 게 필요해?',
      choices: [
        { label: '신나는 게 필요해', tag: '모험', tone: 'o', key: 'adventure', next: 'midA', via: 'fade' },
        { label: '조용히 쉬고 싶어', tag: '휴식', tone: 't', key: 'rest', next: 'midB', via: 'fade' },
      ],
    },
    midA: {
      src: 'assets/video/mid-a.mp4', step: 1, preload: ['endX', 'endY'],
      lines: [
        { t: 0.6, text: '좋아, 꽉 잡아!' },
        { t: 5.0, text: '이 하늘은 방금 너를 위해 만들어졌어. 세상에 하나뿐이야.' },
        { t: 11.5, text: '저 문 너머가 결말이야.' },
      ],
      ask: '어떻게 할래?',
      choices: 'ending',
    },
    midB: {
      src: 'assets/video/mid-b.mp4', step: 1, preload: ['endX', 'endY'],
      lines: [
        { t: 0.6, text: '그럼 천천히 가자.' },
        { t: 5.0, text: '이 호수는 네 숨소리에 맞춰 물결쳐. 너만의 속도로.' },
        { t: 11.5, text: '저 문 너머가 결말이야.' },
      ],
      ask: '어떻게 할래?',
      choices: 'ending',
    },
    endX: {
      src: 'assets/video/end-x.mp4', step: 2,
      lines: [
        { t: 1.0, text: '이제 넌 보는 사람이 아니야.' },
        { t: 7.5, text: '모든 이야기의 한가운데에 네 자리가 있어.' },
      ],
      tagline: '모든 영상의 주인공은, 당신.',
    },
    endY: {
      src: 'assets/video/end-y.mp4', step: 2,
      lines: [
        { t: 1.0, text: '문을 여는 대신, 새로 그리는구나.' },
        { t: 7.5, text: '네가 상상하면, 그게 곧 영상이 돼.' },
      ],
      tagline: '보는 사람이 만드는 사람이 되는 미래.',
    },
  };

  const ENDING_CHOICES = [
    { label: '이야기 속으로 들어간다', tag: '주인공', tone: 'y', key: 'hero', next: 'endX', via: 'flash' },
    { label: '내가 이야기를 만든다', tag: '창작자', tone: 'y', key: 'maker', next: 'endY', via: 'flash' },
  ];

  // 두 번의 선택 조합마다 다른 추천 목록
  const RECS = {
    'adventure-hero': { code: 'ah', genre: '모험', items: ['하늘섬 레이스: 너의 차례', '폭풍 속 비행선 탈출', '구름 고래를 타고'] },
    'adventure-maker': { code: 'am', genre: '모험', items: ['나만의 하늘섬 설계하기', '비행선을 직접 디자인한다면', '폭풍을 그리는 법'] },
    'rest-hero': { code: 'rh', genre: '휴식', items: ['별빛 호수에서의 하룻밤', '반딧불 숲 산책', '오두막의 비 오는 아침'] },
    'rest-maker': { code: 'rm', genre: '휴식', items: ['나만의 호수 만들기', '밤하늘에 별자리 그리기', '오늘의 날씨는 내가 정한다'] },
  };

  const SFX_VOLUME = 1;      // 영상에 들어 있는 효과음
  // 배경음악은 영상이 재생되지 않는 화면(시작·선택창·끝)에서만 나온다.
  // 음량은 파일 자체를 11dB 낮춰 맞췄다. 아이폰은 volume 설정을 무시하기 때문이다.
  const BGM_VOLUME = 1;

  // ───────────── 화면 요소 ─────────────
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app'), stage = $('.stage'), flash = $('.flash');
  const dialog = $('#dialog'), lineEl = $('#line'), live = $('#live');
  const choicesEl = $('#choices'), choiceRow = $('#choice-row');
  const segs = [...document.querySelectorAll('.seg')], nodes = [...document.querySelectorAll('.node')];
  const chip = $('#chip'), muteBtn = $('#mute'), bgm = $('#bgm');
  const notice = $('#notice'), tap = $('#tap');
  const pauseBtn = $('#pause'), pausedEl = $('#paused'), nameInput = $('#name');
  const endEl = $('#end'), pay = $('#pay');

  const state = { name: '', path: [], tags: [], clip: null, video: null, lineIdx: -1, asking: false, paused: false, muted: false, typing: 0, lastFocus: null };
  const videos = {};
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ───────────── 이름 ─────────────
  // 한글 이름은 받침에 따라 "지훈아 / 민지야", 그 밖의 이름은 그대로 부른다.
  function vocative(name) {
    const c = name.charCodeAt(name.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return name;
    return name + ((c - 0xAC00) % 28 ? '아' : '야');
  }
  const who = () => state.name ? `${state.name}님` : '당신';
  const resolve = t => typeof t === 'function' ? t(state) : t;

  // ───────────── 영상 ─────────────
  function getVideo(id) {
    if (videos[id]) return videos[id];
    const v = document.createElement('video');
    v.className = 'clip';
    v.preload = 'auto';
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.src = STORY[id].src;
    v.addEventListener('ended', () => { if (state.clip === id) onEnded(id); });
    v.addEventListener('waiting', () => { if (state.clip === id) showNotice('불러오는 중…'); });
    v.addEventListener('playing', () => { if (state.clip === id) showNotice(null); });
    v.addEventListener('error', () => { if (state.clip === id) showNotice('영상을 불러오지 못했습니다. 새로고침해 주세요.'); });
    stage.insertBefore(v, flash);
    videos[id] = v;
    return v;
  }

  function showNotice(text) {
    notice.hidden = !text;
    notice.textContent = text || '';
  }

  // via: 'fade'(앞 장면과 겹치며 전환) 또는 'flash'(빛이 번지며 전환).
  // play()는 클릭 처리 안에서 바로 불러야 브라우저가 소리 재생을 허용한다.
  function playClip(id, via) {
    const prev = state.video, v = getVideo(id), c = STORY[id];
    state.clip = id; state.video = v; state.lineIdx = -1; state.asking = false; state.paused = false;
    hideChoices(); say(null);
    setBgm(false);
    pauseBtn.hidden = false; showPauseUi();
    try { v.currentTime = 0; } catch (e) { /* 아직 불러오기 전 */ }
    v.muted = state.muted; v.volume = SFX_VOLUME;

    const started = v.play();
    if (started) started.catch(() => { tap.hidden = false; });

    const swap = () => {
      v.classList.add('on');
      if (prev && prev !== v) { prev.classList.remove('on'); prev.pause(); }
    };
    if (via === 'flash') {
      flash.classList.add('on');
      setTimeout(() => { swap(); flash.classList.remove('on'); }, 280);
    } else {
      swap();
    }

    (c.preload || []).forEach(getVideo);
    segs.forEach((s, i) => s.style.setProperty('--p', i < c.step ? 1 : 0));
    nodes.forEach((n, i) => { n.classList.toggle('done', i < c.step); n.classList.remove('now'); });
  }

  tap.addEventListener('click', () => { tap.hidden = true; state.video && state.video.play(); });

  // ───────────── 대사창 ─────────────
  function say(text) {
    clearInterval(state.typing);
    if (!text) { dialog.classList.remove('on'); return; }
    dialog.classList.add('on');
    live.textContent = text;
    let i = 0;
    lineEl.textContent = '';
    state.typing = setInterval(() => {
      i += 1;
      lineEl.textContent = text.slice(0, i);
      if (i >= text.length) clearInterval(state.typing);
    }, 30);
  }

  // 영상 시각에 맞춰 대사와 진행 막대를 갱신한다.
  function tick() {
    const v = state.video;
    if (v && app.dataset.screen === 'play' && !state.asking) {
      const c = STORY[state.clip], t = v.currentTime, d = v.duration || 15;
      segs[c.step].style.setProperty('--p', Math.min(1, t / d));
      let idx = -1;
      for (let i = 0; i < c.lines.length; i++) if (t >= c.lines[i].t) idx = i;
      if (idx !== state.lineIdx) {
        state.lineIdx = idx;
        say(idx < 0 ? null : resolve(c.lines[idx].text));
      }
    }
    requestAnimationFrame(tick);
  }

  // ───────────── 선택지 ─────────────
  function onEnded(id) {
    const c = STORY[id];
    segs[c.step].style.setProperty('--p', 1);
    pauseBtn.hidden = true;
    setBgm(true);   // 영상이 멈춘 화면에서는 음악이 흐른다
    if (!c.choices) { showEnd(c); return; }
    state.asking = true;
    nodes[c.step].classList.add('now');
    say(resolve(c.ask));
    showChoices(c.choices === 'ending' ? ENDING_CHOICES : c.choices);
  }

  function showChoices(list) {
    choiceRow.textContent = '';
    choiceRow.classList.remove('done');
    list.forEach((ch, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `choice ${ch.tone}`;
      const tag = document.createElement('small'); tag.textContent = ch.tag;
      b.append(tag, document.createTextNode(ch.label));
      b.addEventListener('click', () => choose(ch, b));
      b.dataset.index = i;
      choiceRow.append(b);
    });
    choicesEl.hidden = false;   // 자동으로 포커스를 주지 않는다: 스페이스를 눌렀다가 실수로 고르는 일을 막기 위해
  }

  function hideChoices() { choicesEl.hidden = true; choiceRow.textContent = ''; }

  function choose(ch, button) {
    if (choiceRow.classList.contains('done')) return;
    choiceRow.classList.add('done');
    button.classList.add('picked');
    state.path.push(ch.key);
    state.tags.push({ text: ch.tag, tone: ch.tone });
    nodes[STORY[state.clip].step].classList.replace('now', 'done');
    playClip(ch.next, ch.via);
  }

  // 숫자 키 1, 2로도 고를 수 있다.
  addEventListener('keydown', e => {
    if (!pay.hidden) { if (e.key === 'Escape') closePay(); return; }
    if (choicesEl.hidden || (e.key !== '1' && e.key !== '2')) return;
    const b = choiceRow.children[Number(e.key) - 1];
    if (b) b.click();
  });

  // ───────────── 끝 화면 ─────────────
  function showEnd(c) {
    say(null);
    const rec = RECS[state.path.join('-')];
    $('#last').textContent = state.name
      ? `"그렇게 해서 탄생한 게, ${vocative(state.name)}, 네가 지금 보고 있는 I-Tube야."`
      : '"그렇게 해서 탄생한 게, 네가 지금 보고 있는 I-Tube야."';
    $('#tagline').textContent = c.tagline;
    $('#recs-title').textContent = `${who()}의 선택으로 만든 다음 이야기`;

    const chips = $('#recs-chips');
    chips.textContent = '';
    state.tags.forEach(t => { const em = document.createElement('em'); em.className = t.tone; em.textContent = t.text; chips.append(em); });

    const cards = $('#cards');
    cards.textContent = '';
    rec.items.forEach((title, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'card';
      const th = document.createElement('span'); th.className = 'th';
      const img = new Image(); img.alt = ''; img.loading = 'eager'; img.src = `assets/img/thumbs/${rec.code}-${i + 1}.jpg`;
      img.addEventListener('error', () => img.remove());
      const lock = document.createElement('span'); lock.className = 'lock';
      lock.innerHTML = '<svg aria-hidden="true"><use href="#lock"/></svg>프리미엄';
      th.append(img, lock);
      const name = document.createElement('b'); name.textContent = title;
      const meta = document.createElement('span'); meta.className = 'm';
      meta.textContent = `${who()} 맞춤 · ${i === 0 ? '다음 화' : rec.genre}`;
      b.append(th, name, meta);
      b.addEventListener('click', () => openPay(title, b));
      cards.append(b);
    });

    app.dataset.screen = 'end';
    endEl.hidden = false;
    endEl.scrollTop = 0;
  }

  $('#again').addEventListener('click', () => {
    endEl.hidden = true;
    state.path = []; state.tags = [];
    app.dataset.screen = 'play';
    playClip('intro', 'flash');
  });

  // ───────────── 결제 안내 ─────────────
  function openPay(title, from) {
    state.lastFocus = from;
    $('#pay-name').textContent = `「${title}」`;
    pay.hidden = false;
    $('#pay-ok').focus();
  }
  function closePay() {
    pay.hidden = true;
    if (state.lastFocus) state.lastFocus.focus();
  }
  $('#pay-ok').addEventListener('click', closePay);
  pay.addEventListener('click', e => { if (e.target === pay) closePay(); });

  // ───────────── 소리 ─────────────
  let bgmFade = 0;
  bgm.volume = 0;
  // 켤 때는 이어서 재생하며 서서히 키우고, 끌 때는 빠르게 줄인 뒤 멈춘다.
  function setBgm(on) {
    clearInterval(bgmFade);
    const from = bgm.volume, to = on ? BGM_VOLUME : 0, ms = on ? 900 : 350, t0 = performance.now();
    if (on) { const p = bgm.play(); if (p) p.catch(() => { /* 아직 소리가 허용되지 않음 */ }); }
    bgmFade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      bgm.volume = from + (to - from) * k;
      if (k >= 1) { clearInterval(bgmFade); if (!on) bgm.pause(); }
    }, 40);
  }
  // 브라우저는 첫 클릭이나 키 입력 뒤에야 소리를 허용하므로, 시작 화면의 음악은 그때 켠다.
  const kick = () => { if (app.dataset.screen === 'start' && bgm.paused) setBgm(true); };
  ['pointerdown', 'pointerup', 'keydown', 'touchend'].forEach(t => addEventListener(t, kick, { capture: true, passive: true }));

  // ───────────── 일시정지 ─────────────
  const canPause = () => app.dataset.screen === 'play' && !state.asking && !!state.video;
  function showPauseUi() {
    pausedEl.hidden = !state.paused;
    pauseBtn.setAttribute('aria-label', state.paused ? '계속 재생' : '일시정지');
    pauseBtn.title = state.paused ? '계속 재생 (스페이스)' : '일시정지 (스페이스)';
    $('use', pauseBtn).setAttribute('href', state.paused ? '#ic-play' : '#ic-pause');
  }
  function setPaused(on) {
    if (!canPause()) return;
    state.paused = on;
    if (on) state.video.pause();
    else { const p = state.video.play(); if (p) p.catch(() => { tap.hidden = false; }); }
    showPauseUi();
  }
  const togglePause = () => setPaused(!state.paused);
  pauseBtn.addEventListener('click', togglePause);
  pausedEl.addEventListener('click', () => setPaused(false));
  stage.addEventListener('click', togglePause);   // 영상을 눌러도 멈추고 이어 본다
  addEventListener('keydown', e => {
    if (e.key !== ' ' && e.key.toLowerCase() !== 'k') return;
    if (e.ctrlKey || e.metaKey || e.altKey || !canPause() || !pay.hidden) return;
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'BUTTON') return;   // 버튼 위의 스페이스는 그 버튼을 누르는 키
    e.preventDefault();
    togglePause();
  });

  // ───────────── 전체화면 ─────────────
  const fsBtn = $('#fs'), root = document.documentElement;
  const fsEnter = root.requestFullscreen || root.webkitRequestFullscreen;
  const fsExit = document.exitFullscreen || document.webkitExitFullscreen;
  const fsActive = () => document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEnter && fsExit) {   // 아이폰 사파리처럼 지원하지 않는 곳에서는 버튼을 숨긴 채 둔다
    const fsStart = $('#fs-start');   // 시작 화면의 전체화면 권장 버튼
    fsBtn.hidden = false; fsStart.hidden = false;
    const toggle = () => {
      const p = fsActive() ? fsExit.call(document) : fsEnter.call(root);
      if (p && p.catch) p.catch(() => {});
    };
    const sync = () => {
      const on = !!fsActive();
      fsBtn.setAttribute('aria-label', on ? '전체화면 끄기' : '전체화면 켜기');
      fsBtn.title = on ? '전체화면 끄기 (F)' : '전체화면 (F)';
      $('use', fsBtn).setAttribute('href', on ? '#fs-off' : '#fs-on');
      fsStart.classList.toggle('on', on);
      $('span', fsStart).textContent = on ? '전체화면 켜짐' : '전체화면으로 보기';
    };
    fsBtn.addEventListener('click', toggle);
    fsStart.addEventListener('click', toggle);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    addEventListener('keydown', e => {
      if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
      toggle();
    });
  }

  muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    Object.values(videos).forEach(v => { v.muted = state.muted; });
    bgm.muted = state.muted;
    muteBtn.setAttribute('aria-label', state.muted ? '소리 켜기' : '소리 끄기');
    $('use', muteBtn).setAttribute('href', state.muted ? '#snd-off' : '#snd-on');
  });

  // ───────────── 시작 ─────────────
  // 이름은 반드시 받는다. 빈칸이면 안내하고 시작하지 않는다.
  const askName = () => nameInput.setCustomValidity('이름을 입력해 주세요.');
  nameInput.addEventListener('invalid', askName);
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  $('#start-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = nameInput.value.trim().slice(0, 10);
    if (!name) { askName(); nameInput.reportValidity(); nameInput.focus(); return; }
    state.name = name;
    $('span', chip).textContent = `${who()}만을 위한 재생`;
    chip.hidden = false; muteBtn.hidden = false;
    app.dataset.screen = 'play';
    playClip('intro', 'fade');
  });

  getVideo('intro');          // 첫 클립은 미리 불러 둔다
  requestAnimationFrame(tick);
})();
