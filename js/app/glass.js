(() => {
  "use strict";

  const App = window.App;
  const tabBend = 10;
  const lensMaps = new Map();
  const isChromium = () => navigator.userAgentData?.brands.some(({ brand }) => brand === "Chromium") ||
    /\b(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent);

  function edgeOffsets(w, h, radius, bend, inwardRim = 0) {
    const shift = new Float32Array(w * h * 2);
    const amplitude = Math.min(bend, Math.min(w, h) * .32);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - radius), qy = Math.abs(py) - (h / 2 - radius);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), length = Math.hypot(ox, oy);
      const depth = radius - length - Math.min(Math.max(qx, qy), 0);
      if (depth < 0) continue;
      // An inward rim keeps samples inside the lens and curves lines that cross its edge.
      const strength = inwardRim ? -amplitude * Math.max(0, 1 - depth / inwardRim) ** 2
        : amplitude * Math.exp(-(((depth - 5) / 6) ** 2));
      const nx = length ? ox / length : Number(qx > qy);
      const ny = length ? oy / length : Number(qx <= qy);
      const i = (y * w + x) * 2;
      shift[i] = nx * Math.sign(px) * strength;
      shift[i + 1] = ny * Math.sign(py) * strength;
    }
    return shift;
  }

  App.bindHeaderGlass = () => {
    // Accepting url() syntax does not mean the browser applies SVG displacement to its backdrop.
    if (!isChromium() || !CSS.supports("backdrop-filter", "url(#header-refraction)")) return;
    const header = document.querySelector(".header-glass");
    const texture = document.getElementById("header-displacement-map");
    const filter = texture.parentElement;
    const bitmap = document.createElement("canvas"), ctx = bitmap.getContext("2d");
    if (!ctx) return;
    function mapURL(w, h, radius, bend, rim, scale) {
      bitmap.width = w; bitmap.height = h;
      const shift = edgeOffsets(w, h, radius, bend, rim);
      const map = ctx.createImageData(w, h);
      for (let i = 0, p = 0; i < shift.length; i += 2, p += 4) {
        map.data[p] = 127.5 + shift[i] * 255 / scale;
        map.data[p + 1] = 127.5 + shift[i + 1] * 255 / scale;
        map.data[p + 3] = 255;
      }
      ctx.putImageData(map, 0, 0);
      return bitmap.toDataURL();
    }

    let lastSize;

    function setMap() {
      const { width, height } = header.getBoundingClientRect();
      const w = Math.round(width), h = Math.round(height);
      if (!w || !h || lastSize === `${width}:${height}`) return;
      lastSize = `${width}:${height}`;
      const radius = parseFloat(getComputedStyle(header).borderTopLeftRadius) || 0;
      const scale = Number(texture.parentElement.lastElementChild.getAttribute("scale"));
      // Use the clipped glass layer’s bounds for both the filter region and its offset map.
      for (const node of [filter, texture]) {
        node.setAttribute("width", width);
        node.setAttribute("height", height);
      }
      texture.setAttribute("href", mapURL(w, h, Math.min(radius, h / 2), 14, 32, scale));
      header.classList.add("native-header-lens");
    }
    // The bitmap is only a map of offsets; the browser samples the live page on scroll.
    setMap();
    if (window.ResizeObserver) new ResizeObserver(setMap).observe(header);
    else window.addEventListener("resize", setMap);
  };

  function bindBackdropSurfaces(scene, ctx) {
    const selector = ".tile, .potile, .consensus-team, .match button[data-team], .endpoint[data-team], .bracket-known-team, .champion[data-bracket-reveal]";
    const pages = document.querySelectorAll("#tab-picks, #tab-bracket");
    const surfaces = new WeakMap();
    const header = document.querySelector(".header-glass");
    let source, generation = 0, frame, jobs = [];
    let dirty = true;

    function schedule() {
      dirty = true;
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function visibleJobs() {
      const base = scene.getBoundingClientRect();
      const candidates = [...pages].flatMap((page) => page.hidden ? [] : [...page.querySelectorAll(selector)]);
      if (header && !header.classList.contains("native-header-lens")) candidates.unshift(header);
      return candidates.flatMap((surface) => {
        const rect = surface.getBoundingClientRect(), isHeader = surface === header;
        const board = !isHeader && surface.closest(".bracket-scroll")?.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom <= base.top || rect.top >= base.bottom ||
            rect.right <= Math.max(base.left, board?.left ?? base.left) || rect.left >= Math.min(base.right, board?.right ?? base.right)) return [];
        const x = Math.round(rect.left - base.left + surface.clientLeft), y = Math.round(rect.top - base.top + surface.clientTop);
        const w = surface.clientWidth, h = surface.clientHeight;
        if (!w || !h) return [];
        const key = `${generation}:${x}:${y}:${w}:${h}`;
        const previous = surfaces.get(surface);
        return previous?.key === key && previous.lens.parentElement === surface ? [] : [{ surface, isHeader, x, y, w, h, key }];
      });
    }

    function paint() {
      frame = 0;
      if (!source) { jobs = []; return; }
      if (dirty) { jobs = visibleJobs(); dirty = false; }
      const until = performance.now() + 5;
      while (jobs.length) {
        const { surface, isHeader, x, y, w, h, key } = jobs.shift();
        if (!surface.isConnected) continue;
        let entry = surfaces.get(surface);
        if (!entry) {
          const lens = document.createElement("canvas"), out = lens.getContext("2d");
          if (!out) continue;
          lens.className = isHeader ? "header-art-lens" : "team-art-lens";
          lens.setAttribute("aria-hidden", "true");
          entry = { lens, out };
          surfaces.set(surface, entry);
        }
        const { lens, out } = entry;
        if (lens.parentElement !== surface) surface.append(lens);
        // Use half-resolution outputs to keep the full bracket and artwork-only header cheap.
        const width = Math.ceil(w / 2), height = Math.ceil(h / 2);
        if (lens.width !== width || lens.height !== height || !entry.image) {
          lens.width = width; lens.height = height;
          entry.image = out.createImageData(width, height);
          entry.pixels = new Uint32Array(entry.image.data.buffer);
        }
        const mapKey = `${isHeader ? "header" : "team"}:${width}:${height}`;
        if (!lensMaps.has(mapKey)) {
          if (lensMaps.size >= 24) lensMaps.delete(lensMaps.keys().next().value);
          lensMaps.set(mapKey, edgeOffsets(width, height, Math.min(isHeader ? 9 : 4, width / 2, height / 2),
            isHeader ? 7 : 11, isHeader ? 16 : 12.5));
        }
        const offsets = lensMaps.get(mapKey);
        const { pixels, image } = entry;
        const sw = scene.width, sh = scene.height;
        for (let row = 0, i = 0; row < height; row++) for (let col = 0; col < width; col++, i++) {
          const sx = Math.max(0, Math.min(sw - 1, Math.round(x + (col + offsets[i * 2]) * 2)));
          const sy = Math.max(0, Math.min(sh - 1, Math.round(y + (row + offsets[i * 2 + 1]) * 2)));
          pixels[i] = source[sy * sw + sx];
        }
        out.putImageData(image, 0, 0);
        entry.key = key;
        if (performance.now() >= until) break;
      }
      if (jobs.length) frame = requestAnimationFrame(paint);
    }

    const observer = new MutationObserver((changes) => {
      if (changes.some((change) => change.type === "attributes" || [...change.addedNodes, ...change.removedNodes]
        .some((node) => node.nodeType === 1 && !node.classList.contains("team-art-lens")))) schedule();
    });
    for (const page of pages) {
      observer.observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "open"] });
      page.addEventListener("animationend", schedule);
    }
    if (window.ResizeObserver) {
      const layout = new ResizeObserver(schedule);
      pages.forEach((page) => layout.observe(page));
      document.querySelectorAll(".topbar, .stagezone").forEach((el) => layout.observe(el));
    }
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.visualViewport?.addEventListener("scroll", schedule, { passive: true });
    return (ready) => {
      source = null;
      if (ready) {
        try {
          // Cache one readback per backdrop change, never one per surface or scroll frame.
          source = new Uint32Array(ctx.getImageData(0, 0, scene.width, scene.height).data.buffer);
        } catch { /* Keep static tile styling if the snapshot cannot be read. */ }
      }
      document.documentElement.classList.toggle("surface-art-ready", !!source);
      if (source) {
        generation++;
        schedule();
      }
    };
  }

  function paintArtLens(scene, ctx, lens, out, radius = 12, bend = tabBend, inwardRim = 0, sample) {
    const box = sample || lens.getBoundingClientRect(), base = sample ? { left: 0, top: 0 } : scene.getBoundingClientRect();
    const w = Math.round(box.width), h = Math.round(box.height);
    const left = box.left - base.left, top = box.top - base.top;
    if (!w || !h || left >= scene.width || top >= scene.height || left + w <= 0 || top + h <= 0) return false;
    const x0 = Math.max(0, Math.floor(left - bend - 1));
    const y0 = Math.max(0, Math.floor(top - bend - 1));
    const sw = Math.min(scene.width, Math.ceil(left + w + bend + 1)) - x0;
    const sh = Math.min(scene.height, Math.ceil(top + h + bend + 1)) - y0;
    if (sw < 2 || sh < 2) return false;
    const source = ctx.getImageData(x0, y0, sw, sh).data;
    if (lens.width !== w || lens.height !== h) { lens.width = w; lens.height = h; }
    const image = out.createImageData(w, h), dest = image.data;
    const key = `${w}:${h}:${radius}:${bend}:${inwardRim}`;
    if (!lensMaps.has(key)) {
      if (lensMaps.size >= 24) lensMaps.delete(lensMaps.keys().next().value);
      lensMaps.set(key, edgeOffsets(w, h, Math.min(radius, w / 2, h / 2), bend, inwardRim));
    }
    const shift = lensMaps.get(key);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const sx = Math.max(0, Math.min(sw - 1.001, left - x0 + x + shift[i * 2]));
      const sy = Math.max(0, Math.min(sh - 1.001, top - y0 + y + shift[i * 2 + 1]));
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
      const a = (iy * sw + ix) * 4, b = a + sw * 4;
      for (let c = 0; c < 3; c++) {
        const upper = source[a + c] * (1 - fx) + source[a + c + 4] * fx;
        const lower = source[b + c] * (1 - fx) + source[b + c + 4] * fx;
        dest[i * 4 + c] = upper * (1 - fy) + lower * fy;
      }
      dest[i * 4 + 3] = 255;
    }
    out.putImageData(image, 0, 0);
    return true;
  }

  function drawBackdropTracers(ctx, w, h, lightX) {
    // Keep the random-looking pattern stable when the backdrop is redrawn on resize.
    let seed = 62026;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const columns = Math.max(2, Math.min(7, Math.round(w / 210)));
    const rows = Math.max(3, Math.min(6, Math.round(h / 165)));
    // The long streaks run perpendicular to the gradient axis.
    const axisLength = Math.hypot(lightX, h);
    ctx.save();
    ctx.lineCap = "round";
    const scatteredCount = columns * rows;
    for (let i = 0; i < scatteredCount + columns * 2; i++) {
      const centered = i >= scatteredCount;
      const col = i % columns;
      const x = centered ? (.12 + (col + random()) * .76 / columns) * w : (col + .15 + .7 * random()) * w / columns;
      const y = centered ? (.34 + .34 * random()) * h : (Math.floor(i / columns) + .15 + .7 * random()) * h / rows;
      const halfLength = (22 + 52 * random()) * Math.min(1, w / 540);
      const dx = h * halfLength / axisLength, dy = -lightX * halfLength / axisLength;
      const brightness = .28 + .6 * random() ** 1.5;
      const tipX = x + dx, tipY = y + dy;
      const tail = ctx.createLinearGradient(x - dx, y - dy, tipX, tipY);
      tail.addColorStop(0, "rgba(255, 159, 52, 0)");
      tail.addColorStop(.62, `rgba(255, 181, 65, ${brightness * .33})`);
      tail.addColorStop(.91, `rgba(255, 221, 117, ${brightness * .8})`);
      tail.addColorStop(1, `rgba(255, 247, 193, ${brightness})`);
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(tipX, tipY);
      ctx.strokeStyle = tail;
      ctx.globalAlpha = .19;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1 + random() * .75;
      ctx.stroke();

      const glowRadius = 3 + brightness * 3;
      const glow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, glowRadius);
      glow.addColorStop(0, `rgba(255, 253, 230, ${brightness})`);
      glow.addColorStop(.3, `rgba(255, 207, 92, ${brightness * .5})`);
      glow.addColorStop(1, "rgba(255, 155, 43, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(tipX - glowRadius, tipY - glowRadius, glowRadius * 2, glowRadius * 2);
    }
    ctx.restore();
  }

  function drawBackdrop(canvas, ctx, { art, classic }, w = canvas.clientWidth, h = canvas.clientHeight) {
    if (!w || !h) return false;
    canvas.width = w; canvas.height = h;
    ctx.fillStyle = "#06080d";
    ctx.fillRect(0, 0, w, h);
    const bleed = classic ? 160 : 0;
    const scale = Math.max((w + bleed) / art.naturalWidth, (h + bleed) / art.naturalHeight);
    const aw = art.naturalWidth * scale, ah = art.naturalHeight * scale;
    if (classic) ctx.filter = "blur(18px) saturate(1.25) brightness(.57)";
    ctx.drawImage(art, (w - aw) / 2, (h - ah) / 2, aw, ah);
    // A local file or an unavailable drawing API can leave the bitmap unreadable.
    ctx.getImageData(0, 0, 1, 1);
    if (!classic) return true;
    ctx.filter = "none";
    for (const [x, y, rx, ry, color] of [
      [w * .08, -h * .10, 540, 312, "rgba(255, 140, 50, .26)"],
      [w, 0, 540, 372, "rgba(70, 120, 255, .20)"],
    ]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      glow.addColorStop(0, color);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "rgba(6, 8, 13, .15)");
    shade.addColorStop(1, "rgba(6, 8, 13, .68)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    const lightX = w * .36;
    const light = ctx.createLinearGradient(0, 0, lightX, h);
    for (const [at, color] of [
      [0, "transparent"], [.08, "transparent"], [.105, "rgba(255, 162, 87, .20)"], [.145, "transparent"],
      [.29, "transparent"], [.315, "rgba(119, 170, 244, .18)"], [.36, "transparent"],
      [.59, "transparent"], [.625, "rgba(119, 170, 244, .23)"], [.67, "transparent"],
    ]) light.addColorStop(at, color);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);

    // Paint narrow cores into the backdrop itself, not onto the lens, so they bend on contact.
    const lightLength = Math.hypot(lightX, h);
    const core = ctx.createLinearGradient(0, 0, lightX, h);
    for (const center of [.315, .465, .625, .79]) {
      for (const [distance, alpha] of [[-10, 0], [-3, .12], [0, .52], [3, .12], [10, 0]]) {
        const at = Math.max(0, Math.min(1, center + distance / lightLength));
        core.addColorStop(at, `rgba(222, 236, 255, ${alpha})`);
      }
    }
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, w, h);
    drawBackdropTracers(ctx, w, h, lightX);
    return true;
  }

  function bindGlassPill(bar, pill, selected, scene, ctx, isReady) {
    const lens = pill.querySelector("canvas"), out = lens.getContext("2d");
    let frame, target;
    const paint = () => { if (isReady() && pill.offsetWidth && out) paintArtLens(scene, ctx, lens, out); };
    const track = () => {
      cancelAnimationFrame(frame);
      const duration = parseFloat(getComputedStyle(pill).transitionDuration) * 1000 || 0;
      const end = performance.now() + duration + 50;
      function tick(now) {
        paint();
        if (isReady() && now < end) frame = requestAnimationFrame(tick);
      }
      if (isReady()) frame = requestAnimationFrame(tick);
    };
    function position(animate) {
      const tab = bar.querySelector(selected);
      if (!tab?.offsetWidth) return;
      const item = tab.getBoundingClientRect(), box = bar.getBoundingClientRect();
      const next = [item.left - box.left - bar.clientLeft, item.top - box.top - bar.clientTop, item.width, item.height];
      // The timeline can move the whole tab bar without changing the pill’s target inside it.
      if (target && next.every((value, i) => Math.abs(value - target[i]) < .5)) { paint(); return; }
      pill.classList.toggle("pill-slide", !!target && animate && !App.reducedMotion());
      target = next;
      ["left", "top", "width", "height"].forEach((prop, i) => { pill.style[prop] = `${next[i]}px`; });
      bar.classList.add("has-tab-pill");
      if (pill.classList.contains("pill-slide")) track();
      else {
        cancelAnimationFrame(frame);
        pill.getAnimations?.().forEach((transition) => transition.cancel());
        paint();
      }
    }
    return { position, paint, out };
  }

  App.bindTabGlass = () => {
    const bar = document.getElementById("pageTabs"), pill = document.getElementById("pageTabPill");
    const categories = document.getElementById("pickConsensusCategories"), consensusPill = document.getElementById("consensusTabPill");
    const scene = document.getElementById("glassBackdrop"), ctx = scene.getContext("2d", { willReadFrequently: true });
    const root = document.documentElement;
    let ready = false, updateSurfaces;
    const isReady = () => ready;
    const page = bindGlassPill(bar, pill, '[aria-selected="true"]', scene, ctx, isReady);
    const consensus = categories && consensusPill && bindGlassPill(categories, consensusPill, '[aria-pressed="true"]', scene, ctx, isReady);
    const paint = () => { page.paint(); consensus?.paint(); };
    const position = () => { page.position(false); consensus?.position(false); };
    App.positionTabGlass = page.position;
    App.positionConsensusGlass = consensus?.position;
    position();
    if (window.ResizeObserver) {
      const layout = new ResizeObserver(position);
      layout.observe(bar);
      if (categories) layout.observe(categories);
      document.querySelectorAll(".topbar, .stagezone, #pageTabs .tab-btn").forEach((el) => layout.observe(el));
    } else window.addEventListener("resize", position);

    const blur = CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)");
    if (!blur || !ctx || !page.out || !("filter" in ctx)) return;
    let backdrop;
    App.captureGlassBackdrop = async (w, h) => {
      const selected = backdrop;
      if (!selected) return null;
      const scale = Math.min(1, 8192 / Math.max(w, h), Math.sqrt(16_000_000 / (w * h)));
      const scene = document.createElement("canvas");
      const context = scene.getContext("2d", { willReadFrequently: true });
      try {
        if (!ready) await selected.art.decode();
        if (!drawBackdrop(scene, context, selected, Math.ceil(w * scale), Math.ceil(h * scale))) return null;
      } catch { return null; }
      const lens = document.createElement("canvas"), out = lens.getContext("2d");
      return { scene, tile: ({ left, top, width, height }, radius) => {
        const sample = { left: left * scale, top: top * scale, width: width * scale, height: height * scale };
        return paintArtLens(scene, context, lens, out, radius * scale, 22 * scale, 25 * scale, sample) ? lens.toDataURL() : "";
      } };
    };
    function refresh() {
      try { ready = !!backdrop?.art.naturalWidth && drawBackdrop(scene, ctx, backdrop); }
      catch { ready = false; }
      root.classList.toggle("canvas-backdrop", ready);
      paint();
      if (ready) updateSurfaces ||= bindBackdropSurfaces(scene, ctx);
      updateSurfaces?.(ready);
    }
    App.refreshGlassBackdrop = () => {
      const url = getComputedStyle(document.body, "::before").backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
      const art = url && new Image();
      backdrop = art ? { art, classic: (root.dataset.background || "classic") === "classic" } : null;
      refresh();
      if (!art) return;
      art.onload = () => { if (backdrop?.art === art) refresh(); };
      art.src = url;
    };
    (window.visualViewport || window).addEventListener("resize", refresh);
    window.addEventListener("scroll", paint, { passive: true });
    window.visualViewport?.addEventListener("scroll", paint, { passive: true });
    App.refreshGlassBackdrop();
  };
})();
