(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var dropzone = $('dropzone'), fileInput = $('fileInput'), errorEl = $('error');
  var workspace = $('workspace'), stage = $('stage'), canvas = $('cropCanvas');
  var ctx = canvas.getContext('2d');
  var presetWrap = $('presets');
  var cropDimsEl = $('cropDims'), origDimsEl = $('origDims'), ratioInfoEl = $('ratioInfo');
  var formatSel = $('format'), quality = $('quality'), qualityVal = $('qualityVal');
  var sliderWrap = $('sliderWrap'), qualityHint = $('qualityHint');
  var downloadBtn = $('downloadBtn'), resetBtn = $('resetBtn'), fileNameEl = $('fileName');

  var ALLOWED = ['image/png', 'image/jpeg', 'image/webp', 'image/bmp'];
  var EXT_BY_TYPE = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

  var state = {
    img: null, url: null, natW: 0, natH: 0, baseName: 'image',
    scale: 1, cssW: 0, cssH: 0, dpr: 1, base: null,
    crop: { x: 0, y: 0, w: 0, h: 0 },
    ratio: null, ratioLabel: 'Freeform', drag: null
  };

  /* ---------- Helpers ---------- */
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function showError(msg) { errorEl.textContent = msg; errorEl.classList.add('show'); }
  function clearError() { errorEl.textContent = ''; errorEl.classList.remove('show'); }
  function isAllowed(file) {
    if (ALLOWED.indexOf(file.type) !== -1) return true;
    return /\.(png|jpe?g|webp|bmp)$/i.test(file.name);
  }
  function minSize() {
    return Math.min(Math.max(1, 24 / state.scale), state.natW, state.natH);
  }

  /* ---------- File loading ---------- */
  dropzone.addEventListener('click', function () { fileInput.click(); });
  dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.add('drag'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.remove('drag'); });
  });
  dropzone.addEventListener('drop', function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
  });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  function handleFile(file) {
    clearError();
    if (!isAllowed(file)) {
      showError('Unsupported file type. Please upload a PNG, JPG, JPEG, WebP or BMP image.');
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      if (state.url) URL.revokeObjectURL(state.url);
      state.url = url;
      state.img = img;
      state.natW = img.naturalWidth;
      state.natH = img.naturalHeight;
      state.baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
      fileNameEl.textContent = 'File: ' + file.name;
      origDimsEl.textContent = state.natW + ' × ' + state.natH + ' px';
      dropzone.style.display = 'none';
      workspace.classList.add('show');
      setRatio('free', true);
      layout();
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      showError('This image could not be read. The file may be corrupted or unsupported by your browser.');
    };
    img.src = url;
  }

  /* ---------- Layout & drawing ---------- */
  function layout() {
    if (!state.img) return;
    var availW = Math.max(200, stage.clientWidth);
    var maxH = Math.max(260, Math.min(window.innerHeight * 0.7, 640));
    var s = Math.min(availW / state.natW, maxH / state.natH);
    var dpr = window.devicePixelRatio || 1;

    state.scale = s;
    state.dpr = dpr;
    state.cssW = Math.max(1, Math.round(state.natW * s));
    state.cssH = Math.max(1, Math.round(state.natH * s));

    canvas.width = Math.round(state.cssW * dpr);
    canvas.height = Math.round(state.cssH * dpr);
    canvas.style.width = state.cssW + 'px';
    canvas.style.height = state.cssH + 'px';

    // Pre-render the scaled image once so dragging stays fast
    var base = document.createElement('canvas');
    base.width = canvas.width;
    base.height = canvas.height;
    var bctx = base.getContext('2d');
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(state.img, 0, 0, base.width, base.height);
    state.base = base;

    draw();
  }

  function draw() {
    if (!state.img || !state.base) return;
    var w = state.cssW, h = state.cssH, s = state.scale, dpr = state.dpr;
    var c = state.crop;
    var rx = c.x * s, ry = c.y * s, rw = c.w * s, rh = c.h * s;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(state.base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Dim area outside the crop
    ctx.fillStyle = 'rgba(15,23,42,0.65)';
    ctx.fillRect(0, 0, w, ry);
    ctx.fillRect(0, ry + rh, w, h - ry - rh);
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, w - rx - rw, rh);

    // Rule-of-thirds grid
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var i = 1; i <= 2; i++) {
      var gx = rx + (rw * i) / 3, gy = ry + (rh * i) / 3;
      ctx.moveTo(gx, ry); ctx.lineTo(gx, ry + rh);
      ctx.moveTo(rx, gy); ctx.lineTo(rx + rw, gy);
    }
    ctx.stroke();

    // Border
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    // Handles
    var pts = [
      [rx, ry], [rx + rw / 2, ry], [rx + rw, ry],
      [rx + rw, ry + rh / 2], [rx + rw, ry + rh],
      [rx + rw / 2, ry + rh], [rx, ry + rh], [rx, ry + rh / 2]
    ];
    var hs = 10;
    ctx.fillStyle = '#3b82f6';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    for (var j = 0; j < pts.length; j++) {
      var hx = clamp(pts[j][0], hs / 2 + 1, w - hs / 2 - 1);
      var hy = clamp(pts[j][1], hs / 2 + 1, h - hs / 2 - 1);
      ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
    }
  }

  /* ---------- Crop maths ---------- */
  function cropInt() {
    var c = state.crop, W = state.natW, H = state.natH, r = state.ratio;
    var sx = Math.max(0, Math.round(c.x));
    var sy = Math.max(0, Math.round(c.y));
    var sw = Math.max(1, Math.round(c.w));
    var sh = Math.max(1, Math.round(c.h));
    if (r) {
      sh = Math.max(1, Math.round(sw / r));
      if (sh > H) { sh = H; sw = Math.max(1, Math.round(sh * r)); }
      if (sw > W) { sw = W; sh = Math.max(1, Math.round(sw / r)); }
    }
    sw = Math.min(sw, W);
    sh = Math.min(sh, H);
    sx = clamp(sx, 0, W - sw);
    sy = clamp(sy, 0, H - sh);
    return { x: sx, y: sy, w: sw, h: sh };
  }

  function updateInfo() {
    var c = cropInt();
    cropDimsEl.textContent = c.w + ' × ' + c.h + ' px';
    ratioInfoEl.textContent = state.ratio ? 'Locked ' + state.ratioLabel : 'Freeform';
  }

  function setCrop(x, y, w, h) {
    state.crop = { x: x, y: y, w: w, h: h };
    draw();
    updateInfo();
  }

  function fitRatioCrop() {
    var W = state.natW, H = state.natH, r = state.ratio, w, h;
    if (W / H > r) { h = H * 0.9; w = h * r; } else { w = W * 0.9; h = w / r; }
    setCrop((W - w) / 2, (H - h) / 2, w, h);
  }

  function setRatio(key, initial) {
    if (key === 'free') {
      state.ratio = null;
      state.ratioLabel = 'Freeform';
    } else {
      var parts = key.split(':');
      state.ratio = parseFloat(parts[0]) / parseFloat(parts[1]);
      state.ratioLabel = key;
    }
    var btns = presetWrap.querySelectorAll('.preset');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-ratio') === key;
      btns[i].classList.toggle('active', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (!state.img) return;
    if (state.ratio) {
      fitRatioCrop();
    } else if (initial) {
      setCrop(state.natW * 0.1, state.natH * 0.1, state.natW * 0.8, state.natH * 0.8);
    } else {
      updateInfo();
    }
  }

  presetWrap.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.preset') : null;
    if (!btn) return;
    setRatio(btn.getAttribute('data-ratio'), false);
  });

  /* ---------- Hit testing & dragging ---------- */
  function getPoint(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    var sx = rect.width ? state.cssW / rect.width : 1;
    var sy = rect.height ? state.cssH / rect.height : 1;
    return { x: (clientX - rect.left) * sx, y: (clientY - rect.top) * sy };
  }

  function hitTest(p, touch) {
    var c = state.crop, s = state.scale;
    var rx = c.x * s, ry = c.y * s, rw = c.w * s, rh = c.h * s;
    var t = Math.min(touch ? 26 : 16, Math.min(rw, rh) / 3);
    var l = Math.abs(p.x - rx) <= t;
    var r = Math.abs(p.x - (rx + rw)) <= t;
    var tp = Math.abs(p.y - ry) <= t;
    var b = Math.abs(p.y - (ry + rh)) <= t;
    if (tp && l) return 'nw';
    if (tp && r) return 'ne';
    if (b && l) return 'sw';
    if (b && r) return 'se';
    var inX = p.x > rx && p.x < rx + rw;
    var inY = p.y > ry && p.y < ry + rh;
    if (tp && inX) return 'n';
    if (b && inX) return 's';
    if (l && inY) return 'w';
    if (r && inY) return 'e';
    if (inX && inY) return 'move';
    return null;
  }

  function handlePoint(h, o) {
    var cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    switch (h) {
      case 'nw': return { x: o.x, y: o.y };
      case 'ne': return { x: o.x + o.w, y: o.y };
      case 'sw': return { x: o.x, y: o.y + o.h };
      case 'se': return { x: o.x + o.w, y: o.y + o.h };
      case 'n': return { x: cx, y: o.y };
      case 's': return { x: cx, y: o.y + o.h };
      case 'w': return { x: o.x, y: cy };
      case 'e': return { x: o.x + o.w, y: cy };
    }
    return { x: cx, y: cy };
  }

  var CURSORS = {
    nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
    n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', move: 'move'
  };

  function updateCursor(p) {
    var h = hitTest(p, false);
    canvas.style.cursor = h ? CURSORS[h] : 'default';
  }

  function startDrag(p, touch) {
    if (!state.img) return;
    var h = hitTest(p, touch);
    if (!h) return;
    var o = { x: state.crop.x, y: state.crop.y, w: state.crop.w, h: state.crop.h };
    var sImg = { x: p.x / state.scale, y: p.y / state.scale };
    var off = { x: 0, y: 0 };
    if (h !== 'move') {
      var hp = handlePoint(h, o);
      off = { x: sImg.x - hp.x, y: sImg.y - hp.y };
    }
    state.drag = { handle: h, start: sImg, orig: o, off: off };
  }

  function moveDrag(p) {
    var d = state.drag;
    if (!d) return;
    var W = state.natW, H = state.natH, o = d.orig;
    var ix = p.x / state.scale, iy = p.y / state.scale;

    if (d.handle === 'move') {
      var nx = clamp(o.x + (ix - d.start.x), 0, W - o.w);
      var ny = clamp(o.y + (iy - d.start.y), 0, H - o.h);
      setCrop(nx, ny, o.w, o.h);
      return;
    }

    var px = clamp(ix - d.off.x, 0, W);
    var py = clamp(iy - d.off.y, 0, H);
    var res = (d.handle.length === 2) ? resizeCorner(d.handle, px, py, o) : resizeEdge(d.handle, px, py, o);
    setCrop(res.x, res.y, res.w, res.h);
  }

  function endDrag() { state.drag = null; }

  function resizeCorner(hd, px, py, o) {
    var W = state.natW, H = state.natH, r = state.ratio, min = minSize();
    var east = (hd === 'ne' || hd === 'se');
    var south = (hd === 'sw' || hd === 'se');
    var ax = east ? o.x : o.x + o.w;
    var ay = south ? o.y : o.y + o.h;
    var maxW = east ? W - ax : ax;
    var maxH = south ? H - ay : ay;
    var w = Math.min(maxW, Math.max(min, east ? px - ax : ax - px));
    var h = Math.min(maxH, Math.max(min, south ? py - ay : ay - py));

    if (r) {
      if (w / h > r) { w = h * r; } else { h = w / r; }
      if (w < min) { w = min; h = w / r; }
      if (w > maxW) { w = maxW; h = w / r; }
      if (h > maxH) { h = maxH; w = h * r; }
    }
    return { x: east ? ax : ax - w, y: south ? ay : ay - h, w: w, h: h };
  }

  function resizeEdge(hd, px, py, o) {
    var W = state.natW, H = state.natH, r = state.ratio, min = minSize();
    var x = o.x, y = o.y, w = o.w, h = o.h;

    if (hd === 'e' || hd === 'w') {
      var maxW = (hd === 'e') ? W - o.x : o.x + o.w;
      var nw = (hd === 'e') ? px - o.x : (o.x + o.w) - px;
      w = Math.min(maxW, Math.max(min, nw));
      if (r) {
        h = w / r;
        if (h > H) { h = H; w = h * r; }
      }
      x = (hd === 'e') ? o.x : o.x + o.w - w;
      if (r) { y = clamp(o.y + o.h / 2 - h / 2, 0, H - h); }
    } else {
      var maxH = (hd === 's') ? H - o.y : o.y + o.h;
      var nh = (hd === 's') ? py - o.y : (o.y + o.h) - py;
      h = Math.min(maxH, Math.max(min, nh));
      if (r) {
        w = h * r;
        if (w > W) { w = W; h = w / r; }
      }
      y = (hd === 's') ? o.y : o.y + o.h - h;
      if (r) { x = clamp(o.x + o.w / 2 - w / 2, 0, W - w); }
    }
    return { x: x, y: y, w: w, h: h };
  }

  /* Mouse events */
  canvas.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    startDrag(getPoint(e.clientX, e.clientY), false);
    if (state.drag) e.preventDefault();
  });
  window.addEventListener('mousemove', function (e) {
    var p = getPoint(e.clientX, e.clientY);
    if (state.drag) { moveDrag(p); }
    else if (e.target === canvas) { updateCursor(p); }
  });
  window.addEventListener('mouseup', endDrag);

  /* Touch events */
  canvas.addEventListener('touchstart', function (e) {
    if (!e.touches.length) return;
    var t = e.touches[0];
    startDrag(getPoint(t.clientX, t.clientY), true);
    if (state.drag) e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', function (e) {
    if (!state.drag || !e.touches.length) return;
    e.preventDefault();
    var t = e.touches[0];
    moveDrag(getPoint(t.clientX, t.clientY));
  }, { passive: false });
  window.addEventListener('touchend', endDrag);
  window.addEventListener('touchcancel', endDrag);

  /* ---------- Export controls ---------- */
  function updateSlider() {
    var isPng = formatSel.value === 'image/png';
    quality.disabled = isPng;
    sliderWrap.classList.toggle('disabled', isPng);
    qualityHint.textContent = isPng ? 'PNG is lossless, so quality does not apply.' : 'Applies to JPG and WebP.';
    qualityVal.textContent = quality.value + '%';
  }
  formatSel.addEventListener('change', updateSlider);
  quality.addEventListener('input', function () { qualityVal.textContent = quality.value + '%'; });

  downloadBtn.addEventListener('click', function () {
    if (!state.img) return;
    clearError();
    var c = cropInt();
    var type = formatSel.value;
    var out = document.createElement('canvas');
    out.width = c.w;
    out.height = c.h;
    var octx = out.getContext('2d');
    if (type === 'image/jpeg') {
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, c.w, c.h);
    }
    // Crop from the original image at full native resolution
    octx.drawImage(state.img, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);

    var q = (type === 'image/png') ? undefined : parseInt(quality.value, 10) / 100;
    out.toBlob(function (blob) {
      if (!blob) {
        showError('Your browser could not export this image. It may be too large. Try a different format.');
        return;
      }
      if (blob.type && blob.type !== type) {
        showError('Your browser does not support exporting ' + type.replace('image/', '').toUpperCase() + ', so the file was saved as ' + blob.type.replace('image/', '').toUpperCase() + ' instead.');
      }
      var ext = EXT_BY_TYPE[blob.type] || EXT_BY_TYPE[type] || 'img';
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = state.baseName + '-cropped.' + ext;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }, type, q);
  });

  resetBtn.addEventListener('click', function () {
    if (state.url) URL.revokeObjectURL(state.url);
    state.url = null;
    state.img = null;
    state.base = null;
    state.drag = null;
    fileInput.value = '';
    clearError();
    cropDimsEl.textContent = '–';
    origDimsEl.textContent = '–';
    fileNameEl.textContent = '';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    workspace.classList.remove('show');
    dropzone.style.display = '';
    setRatio('free', false);
  });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 100);
  });
  window.addEventListener('beforeunload', function () {
    if (state.url) URL.revokeObjectURL(state.url);
  });

  updateSlider();
})();