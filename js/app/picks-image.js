/* Offline PNG export of the live card layout, including cards below the fold. */
(() => {
  "use strict";
  const App = window.App;
  const { $, t, state } = App;
  const SVG = "http://www.w3.org/2000/svg";
  const MARGIN = 18, HEADER_HEIGHT = 70;
  const words = (value) => value?.replace(/\s+/g, " ").trim() || "";

  function caption() {
    const captured = new Intl.DateTimeFormat(App.I18N.getLocale(), {
      year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    }).format(new Date());
    const point = state.replay == null ? "" : words($("timeline").querySelector(".tl-view")?.textContent);
    return {
      title: `${state.event.name}  ·  ${state.stage.label}`,
      context: [point, t(state.replay == null ? "picks.imageSoFar" : "picks.imageCaptured", { time: captured })].filter(Boolean).join("  ·  "),
      filename: `${state.event.id}-${state.stage.id}-picks.png`,
    };
  }

  function snapshot() {
    const live = $("cards");
    const playoffs = state.stage.type === "playoffs";
    const cards = playoffs ? live.cloneNode(!App.isEditing()) : live;
    const staging = playoffs ? document.createElement("div") : null;
    if (staging) {
      cards.removeAttribute("id");
      if (App.isEditing()) cards.innerHTML = App.playoffImageCards();
      cards.classList.add("playoff-image-cards");
      staging.className = "playoff-image-staging";
      staging.append(cards);
      live.after(staging);
    }
    // Measure the export layout without interactive sections marked for exclusion, then restore before yielding.
    cards.classList.add("picks-image-layout");
    try {
      return snapshotLayout(cards);
    } finally {
      if (staging) staging.remove();
      else cards.classList.remove("picks-image-layout");
    }
  }

  function snapshotLayout(cards) {
    const bounds = cards.getBoundingClientRect();
    const width = Math.ceil(Math.max(bounds.width, cards.scrollWidth)) + 2 * MARGIN;
    const height = Math.ceil(Math.max(bounds.height, cards.scrollHeight)) + HEADER_HEIGHT + MARGIN;
    const styles = new Map(), lenses = [], logos = [];
    function freeze(style, pseudo = "") {
      const declarations = [];
      for (let i = 0; i < style.length; i++) {
        const name = style.item(i);
        if (/^(--|animation|transition)/.test(name)) continue;
        const value = style.getPropertyValue(name);
        if (value && !/url\(/i.test(value)) declarations.push(`${name}:${value}`);
      }
      const key = `${pseudo}{${declarations.join(";")}}`;
      if (!styles.has(key)) styles.set(key, `s${styles.size}`);
      return styles.get(key);
    }
    function clone(el, layout) {
      if (el.matches(".team-art-lens, [data-picks-image-exclude]")) return null;
      const style = getComputedStyle(el);
      if (style.display === "none" && !el.matches(".mono")) return null;
      const input = el instanceof HTMLInputElement;
      const copy = input ? document.createElement("span") : el.cloneNode(false);
      copy.removeAttribute("style");
      const classes = [freeze(style)];
      for (const pseudo of ["::before", "::after"]) {
        const generated = getComputedStyle(el, pseudo);
        if (generated.content !== "none" && generated.content !== "normal" && generated.content) classes.push(freeze(generated, pseudo));
      }
      copy.setAttribute("class", classes.join(" "));
      const contents = style.display === "contents";
      const htmlBox = el instanceof HTMLElement && !contents && style.display !== "none";
      const rect = htmlBox || (layout && el instanceof SVGSVGElement) ? el.getBoundingClientRect() : null;
      // Freeze flex/grid placement at the live subpixel coordinates. Re-running flex layout with
      // serialized, rounded computed widths can wrap a stat or a pick group onto the wrong row.
      if (layout && rect && !/^(absolute|fixed)$/.test(style.position)) {
        copy.setAttribute("style", `position:absolute;grid-area:auto;inset:auto;left:${rect.left - layout.left}px;top:${rect.top - layout.top}px;
          width:${rect.width}px;height:${rect.height}px;min-width:0;min-height:0;max-width:none;max-height:none;
          box-sizing:border-box;margin:0;transform:none;translate:none;scale:none;rotate:none;`);
      }
      let childLayout = contents ? layout : null;
      if (htmlBox && /(?:grid|flex)$/.test(style.display) && ![...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
        if (style.position === "static" && !copy.style.position) copy.style.position = "relative";
        childLayout = { left: rect.left + el.clientLeft, top: rect.top + el.clientTop };
      }
      if (input) {
        copy.style.whiteSpace = "pre";
        copy.style.overflow = "hidden";
        copy.textContent = el.value;
        return copy;
      }
      if (el instanceof HTMLImageElement) {
        copy.removeAttribute("srcset");
        copy.removeAttribute("src");
        logos.push({ copy, url: el.currentSrc || el.src, initials: el.nextElementSibling?.matches(".mono") });
      }
      for (const child of el.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const element = clone(child, childLayout);
          if (element) copy.append(element);
        } else if (child.nodeType === Node.TEXT_NODE) copy.append(child.cloneNode());
      }
      if (el.matches(".tile:not(.ghost, .dragging), .potile") && el.clientWidth && el.clientHeight) {
        lenses.push({ copy, rect: {
          left: Math.round(rect.left - bounds.left + el.clientLeft + MARGIN),
          top: Math.round(rect.top - bounds.top + el.clientTop + HEADER_HEIGHT),
          width: el.clientWidth, height: el.clientHeight,
        }, radius: parseFloat(style.borderTopLeftRadius) || 0 });
      }
      return copy;
    }
    const contents = clone(cards);
    if (!bounds.width || !contents) throw new Error(t("picks.imageError"));
    const css = [...styles].map(([rule, name]) => `.${name}${rule}`).join("\n");
    return { contents, css, width, height, logos, lenses };
  }

  function loadImage(url) {
    const img = new Image();
    img.src = url;
    return img.decode().then(() => img);
  }

  async function inlineLogos(logos) {
    const sources = new Map();
    for (const { url } of logos) {
      if (!sources.has(url)) sources.set(url, (async () => {
        if (url.startsWith("data:")) return url;
        // Re-encode readable logos so SVG image mode never requests external assets.
        const img = new Image();
        if (location.protocol !== "file:") img.crossOrigin = "anonymous";
        img.referrerPolicy = "no-referrer";
        img.src = url;
        await img.decode();
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 192 / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL();
      })().catch(() => ""));
    }
    await Promise.all(logos.map(async ({ copy, url, initials }) => {
      const data = await sources.get(url);
      if (data) copy.setAttribute("src", data);
      else {
        if (initials && copy.nextElementSibling) {
          const fallback = copy.nextElementSibling;
          fallback.style.cssText = copy.style.cssText;
          fallback.style.display = "inline-grid";
        }
        copy.remove();
      }
    }));
  }

  async function rasterize(view, pixelWidth, pixelHeight) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("width", pixelWidth);
    svg.setAttribute("height", pixelHeight);
    svg.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    const css = document.createElementNS(SVG, "style");
    css.textContent = `${view.css}
      .export-lens { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -2;
        border-radius: inherit; opacity: .84; mix-blend-mode: screen; filter: blur(.65px); pointer-events: none; }
      .export-tile::before { box-shadow: inset 0 1px 2px rgba(223, 239, 255, .62), inset 0 -1px 3px rgba(127, 178, 248, .38); }`;
    const foreign = document.createElementNS(SVG, "foreignObject");
    foreign.setAttribute("width", view.width);
    foreign.setAttribute("height", view.height);
    const inset = document.createElement("div");
    inset.style.cssText = `position:absolute;left:${MARGIN}px;top:${HEADER_HEIGHT}px`;
    inset.append(view.contents);
    foreign.append(inset);
    svg.append(css, foreign);
    // Firefox requires a self-contained data URL to keep the canvas origin-clean.
    const xml = new XMLSerializer().serializeToString(svg);
    return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
  }

  async function renderPNG(meta) {
    const view = snapshot();
    const { width, height } = view;
    const scale = Math.min(3, 8192 / Math.max(width, height), Math.sqrt(28_000_000 / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(width * scale));
    canvas.height = Math.max(1, Math.floor(height * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    const [art] = await Promise.all([App.captureGlassBackdrop?.(width, height), inlineLogos(view.logos)]);
    if (art) for (const { copy, rect, radius } of view.lenses) {
      const data = art.tile(rect, radius);
      if (!data) continue;
      const lens = document.createElement("img");
      lens.className = "export-lens";
      lens.setAttribute("src", data);
      copy.classList.add("export-tile");
      copy.append(lens);
    }
    const cards = await rasterize(view, canvas.width, canvas.height);
    ctx.fillStyle = "#06080d";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (art) ctx.drawImage(art.scene, 0, 0, canvas.width, canvas.height);
    ctx.drawImage(cards, 0, 0);
    ctx.scale(canvas.width / width, canvas.height / height);
    ctx.fillStyle = "#eef2f8";
    ctx.font = "700 21px system-ui, sans-serif";
    ctx.fillText(meta.title, MARGIN, 30, width - 2 * MARGIN);
    ctx.fillStyle = "#a3aec3";
    ctx.font = "500 13px system-ui, sans-serif";
    ctx.fillText(meta.context, MARGIN, 51, width - 2 * MARGIN);
    return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t("picks.imageError"))), "image/png"));
  }

  App.bindPicksImage = () => {
    const button = $("copyPicksImage"), status = $("picksImageStatus");
    let fallbackURL;
    button.addEventListener("click", async () => {
      if (fallbackURL) { URL.revokeObjectURL(fallbackURL); fallbackURL = null; }
      button.disabled = true;
      status.hidden = false;
      status.textContent = t("picks.imageBusy");
      try {
        const view = caption();
        const png = Promise.resolve().then(() => renderPNG(view));
        try {
          // Pass a promised image while the click still grants clipboard activation.
          await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
          status.textContent = t("picks.imageCopied");
        } catch {
          fallbackURL = URL.createObjectURL(await png);
          const link = Object.assign(document.createElement("a"), { href: fallbackURL, download: view.filename, textContent: t("picks.imageDownload") });
          status.replaceChildren(`${t("picks.imageClipboardBlocked")} `, link);
        }
      } catch (error) {
        console.error(error);
        status.textContent = t("picks.imageError");
      } finally { button.disabled = false; }
    });
  };
})();
