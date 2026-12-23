(() => {
  "use strict";
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const TL = window.TL || { SESSIONS: [], EVENT: {}, TRACKS: {}, STAGES: {}, SPEAKERS: [], TICKETS: [] };
  const page = document.body.dataset.page;
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isStatic = root.classList.contains("static");
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const byId = Object.fromEntries(TL.SESSIONS.map((s) => [s.id, s]));
  const spBy = Object.fromEntries(TL.SPEAKERS.map((s) => [s.id, s]));
  const dayName = (d) => TL.EVENT.dayLabels[d];

  /* ---------- plan store ---------- */
  const Plan = {
    ids: (store.get("tl-plan", []) || []).filter((id) => byId[id]),
    toggle(id) { const i = this.ids.indexOf(id); i < 0 ? this.ids.push(id) : this.ids.splice(i, 1); this.save(); },
    set(ids) { this.ids = ids.filter((id) => byId[id]); this.save(); },
    save() { store.set("tl-plan", this.ids); render(); },
    has(id) { return this.ids.includes(id); },
  };
  const overlap = (a, b) => a.id !== b.id && a.day === b.day && a.start < b.end && b.start < a.end;
  const clashesOf = (s) => Plan.ids.map((id) => byId[id]).filter((o) => overlap(s, o));
  const sorted = (ids) => ids.map((id) => byId[id]).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const conflictCount = () => { const set = new Set(); Plan.ids.forEach((id) => { if (clashesOf(byId[id]).length) set.add(id); }); return set.size; };

  let toastT;
  function toast(msg) {
    if (matchMedia("(min-width:1101px)").matches) return;
    let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    const onProg = !!$("#plan");
    t.innerHTML = `<span></span>${onProg ? `<a href="#plan">View plan</a>` : `<a href="${document.body.dataset.root}programme.html#plan">View plan</a>`}`; t.firstChild.textContent = msg;
    t.classList.add("is-on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("is-on"), 3200);
  }
  function render() {
    const n = Plan.ids.length, cc = conflictCount();
    $$("[data-plan-count]").forEach((e) => (e.textContent = n));
    $$(".plan-link").forEach((e) => { e.classList.toggle("has-conflict", cc > 0); e.classList.toggle("has-items", n > 0); });
    root.classList.toggle("has-conflict-any", cc > 0);
    $$(".sess[data-id]").forEach((el) => {
      const s = byId[el.dataset.id]; if (!s) return;
      const inPlan = Plan.has(s.id), cl = clashesOf(s);
      el.classList.toggle("is-in", inPlan);
      el.classList.toggle("is-conflict", inPlan && cl.length > 0);
      const b = $(".star", el), t = $(".star__t", el), w = $(".sess__warn", el);
      b.setAttribute("aria-pressed", inPlan);
      b.setAttribute("aria-label", (inPlan ? "Remove from my plan: " : "Add to my plan: ") + s.title);
      t.textContent = inPlan ? "In your plan" : "Add to plan";
      if (cl.length) {
        const names = cl.map((o) => `“${o.title}” (${o.start}–${o.end})`).join(", ");
        w.textContent = inPlan ? `Conflict: overlaps with ${names}` : `Overlaps with ${names} in your plan`;
        w.hidden = false;
      } else { w.hidden = true; w.textContent = ""; }
    });
    renderPlanPanel();
  }

  function renderPlanPanel() {
    const list = $("[data-plan-list]"); if (!list) return;
    const items = sorted(Plan.ids), n = items.length, cc = conflictCount();
    $("[data-plan-empty]").hidden = n > 0;
    $$("[data-ics],[data-share],[data-clear]").forEach((b) => (b.disabled = n === 0));
    let lastDay = -1, html = "";
    items.forEach((s) => {
      if (s.day !== lastDay) { html += `<p class="plan__d">${dayName(s.day)}</p>`; lastDay = s.day; }
      const cl = clashesOf(s);
      html += `<div class="pi${cl.length ? " is-conflict" : ""}" style="--tc:${TL.TRACKS[s.track].color}"><time>${s.start}</time><div><b>${esc(s.title)}</b><small>${esc(TL.STAGES[s.stage].name)} · until ${s.end}</small></div><button type="button" data-rm="${s.id}" aria-label="Remove ${esc(s.title)} from my plan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>${cl.length ? `<p class="pi__w">Overlaps with ${cl.map((o) => esc(o.title)).join(", ")}</p>` : ""}</div>`;
    });
    list.innerHTML = html;
    const sum = $("[data-plan-sum]");
    sum.className = "plan__sum" + (cc ? " bad" : "");
    sum.textContent = n === 0 ? "" : cc ? `${cc} sessions overlap. Remove one of each pair or keep both and choose on the day.` : `${n} session${n > 1 ? "s" : ""}, no overlaps.`;
  }
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) { const was = Plan.ids.includes(add.dataset.add); Plan.toggle(add.dataset.add); if (!was) toast("Added to your plan"); return; }
    const rm = e.target.closest("[data-rm]");
    if (rm) { Plan.toggle(rm.dataset.rm); return; }
  });
  addEventListener("storage", (e) => { if (e.key === "tl-plan") { Plan.ids = (store.get("tl-plan", []) || []).filter((id) => byId[id]); render(); } });

  /* ---------- sheet, rail ---------- */
  const sheet = $("#sheet"), more = $(".pill__more");
  { const pill = $(".pill"); let ly = scrollY; addEventListener("scroll", () => { const y = scrollY; if (pill && !(sheet && sheet.classList.contains("is-open"))) { if (y > ly + 6 && y > 240) pill.classList.add("is-away"); else if (y < ly - 6 || y < 240) pill.classList.remove("is-away"); } ly = y; }, { passive: true }); }
  let lenis = null;
  const openSheet = (o) => {
    sheet.classList.toggle("is-open", o); more.setAttribute("aria-expanded", o);
    root.style.overflow = o ? "hidden" : "";
    if (lenis) o ? lenis.stop() : lenis.start();
    if (o) $(".sheet__x", sheet).focus(); else more.focus();
  };
  more && more.addEventListener("click", () => openSheet(!sheet.classList.contains("is-open")));
  $$("[data-close]", sheet).forEach((b) => b.addEventListener("click", () => openSheet(false)));
  $$("a", sheet).forEach((a) => a.addEventListener("click", () => { if (sheet.classList.contains("is-open")) openSheet(false); }));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && sheet.classList.contains("is-open")) openSheet(false);
    if (e.key === "Tab" && sheet.classList.contains("is-open")) {
      const f = $$("a,button", sheet).filter((x) => x.offsetParent !== null); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  const rail = $("[data-rail-list]");
  $$("[data-rail]").forEach((b) => b.addEventListener("click", () => rail.scrollBy({ left: +b.dataset.rail * rail.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" })));
  $$(".plan__list,.sheet__panel,[data-rail-list]").forEach((e) => e.setAttribute("data-lenis-prevent", ""));

  /* ---------- motion ---------- */
  function motion() {
    if (!window.gsap || isStatic) { root.classList.add("static"); return; }
    gsap.registerPlugin(ScrollTrigger);
    root.classList.add("gsap-ok");
    if (reduce) return;
    if (window.Lenis && matchMedia("(pointer:fine)").matches) {
      lenis = new Lenis({ lerp: 0.11, smoothWheel: true });
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
      $$('a[href*="#"]').forEach((a) => a.addEventListener("click", (e) => {
        const u = new URL(a.href, location.href);
        if (u.pathname === location.pathname && u.hash.length > 1) { const t = $(u.hash); if (t) { e.preventDefault(); lenis.scrollTo(t, { offset: -20 }); history.replaceState(null, "", u.hash); } }
      }));
    }
    const hero = $("[data-hero]");
    if (hero) gsap.from(hero.children, { y: 18, opacity: 0, duration: 0.9, stagger: 0.09, ease: "power3.out", delay: 0.1, clearProps: "transform,opacity" });
    gsap.fromTo(".pill", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "power3.out", delay: hero ? 0.55 : 0.2, clearProps: "transform,opacity" });
    $$(".rv").forEach((el) => gsap.to(el, { opacity: 1, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 90%", once: true } }));
    $$("[data-count]").forEach((el) => { const to = +el.dataset.count, o = { v: 0 }; el.textContent = "0"; ScrollTrigger.create({ trigger: el, start: "top 88%", once: true, onEnter: () => gsap.to(o, { v: to, duration: 1.4, ease: "power2.out", onUpdate: () => (el.textContent = Math.round(o.v)) }) }); });
    $$(".band__img img,.venue-img img").forEach((img) => gsap.fromTo(img, { yPercent: -6 }, { yPercent: 6, ease: "none", scrollTrigger: { trigger: img.parentElement, start: "top bottom", end: "bottom top", scrub: true } }));
    gsap.utils.toArray(".rail .spk, .rail > *").slice(0, 12).forEach((c, i) => gsap.from(c, { y: 36, opacity: 0, duration: 0.8, delay: i * 0.05, ease: "power3.out", scrollTrigger: { trigger: ".rail", start: "top 85%", once: true } }));
    $$(".tide").forEach((t) => ScrollTrigger.create({ trigger: t, start: "top 95%", once: true, onEnter: () => t.classList.add("in") }));
  }

  /* ---------- programme ---------- */
  function programme() {
    let day = 0, tracks = new Set(), stage = "all";
    const panels = $$("[data-day-panel]");
    function apply() {
      panels.forEach((p) => (p.hidden = +p.dataset.dayPanel !== day));
      $$("[data-day]").forEach((b) => b.setAttribute("aria-selected", +b.dataset.day === day));
      const filtering = tracks.size > 0 || stage !== "all";
      let any = false;
      $$(".sess", panels[day]).forEach((s) => {
        const ok = (!tracks.size || tracks.has(s.dataset.track)) && (stage === "all" || s.dataset.stage === stage);
        s.hidden = !ok; if (ok) any = true;
      });
      $$("[data-slot]", panels[day]).forEach((sl) => (sl.hidden = !$$(".sess:not([hidden])", sl).length));
      $$("[data-brk]", panels[day]).forEach((b) => (b.hidden = filtering));
      $("[data-empty]").hidden = any;
    }
    $$("[data-day]").forEach((b) => b.addEventListener("click", () => { day = +b.dataset.day; apply(); }));
    $$("[data-day]").forEach((b, i, all) => b.addEventListener("keydown", (e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { const n = all[(i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]; n.focus(); n.click(); } }));
    const chips = $$(".chips [data-t]");
    chips.forEach((c) => c.addEventListener("click", () => {
      const t = c.dataset.t;
      if (t === "all") tracks.clear(); else tracks.has(t) ? tracks.delete(t) : tracks.add(t);
      chips.forEach((x) => x.setAttribute("aria-pressed", x.dataset.t === "all" ? tracks.size === 0 : tracks.has(x.dataset.t)));
      apply();
    }));
    $("[data-stage-sel]").addEventListener("change", (e) => { stage = e.target.value; apply(); });
    apply();

    // plan panel
    const det = $("[data-plan-d]");
    const mq = matchMedia("(max-width:1100px)");
    const sync = () => { if (!mq.matches) det.open = true; else if (!location.hash.includes("plan")) det.open = false; };
    sync(); mq.addEventListener("change", sync);
    $("[data-clear]").addEventListener("click", () => { if (!Plan.ids.length) return; if (confirm("Remove all sessions from your plan?")) Plan.set([]); });
    $("[data-share]").addEventListener("click", async (e) => {
      const url = location.origin + location.pathname + "#plan=" + Plan.ids.join(",");
      const sum = $("[data-plan-sum]");
      try { await navigator.clipboard.writeText(url); sum.className = "plan__sum"; sum.textContent = "Link copied. Anyone who opens it can load this plan."; }
      catch (err) { prompt("Copy this link", url); }
    });
    $("[data-ics]").addEventListener("click", () => downloadICS(sorted(Plan.ids)));
    // shared plan link
    const shared = () => {
      const m = location.hash.match(/^#plan=([\w,-]*)$/); if (!m) return;
      const ids = m[1].split(",").filter((id) => byId[id]);
      if (!ids.length || ids.slice().sort().join() === Plan.ids.slice().sort().join()) return;
      const b = $("[data-shared]"); $("[data-shared-n]").textContent = ids.length; b.hidden = false;
      $("[data-shared-use]").onclick = () => { Plan.set(ids); b.hidden = true; history.replaceState(null, "", "#plan"); };
      $("[data-shared-no]").onclick = () => { b.hidden = true; history.replaceState(null, "", "#plan"); };
    };
    shared(); addEventListener("hashchange", () => { shared(); if (location.hash.includes("plan")) det.open = true; });
  }

  function downloadICS(items) {
    const fold = (l) => { let o = ""; while (l.length > 74) { o += l.slice(0, 74) + "\r\n "; l = l.slice(74); } return o + l; };
    const t = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tideline 2027 demo//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Tideline 2027 (my plan)"];
    items.forEach((s) => {
      const d = TL.EVENT.dates[s.day].replace(/-/g, "");
      L.push("BEGIN:VEVENT", `UID:${s.id}-2027@tideline.example`, `DTSTAMP:${stamp}`, `DTSTART:${d}T${s.start.replace(":", "")}00`, `DTEND:${d}T${s.end.replace(":", "")}00`,
        `SUMMARY:${t(s.title)}`, `LOCATION:${t(TL.STAGES[s.stage].name + ", " + TL.EVENT.venue + ", " + TL.EVENT.address)}`,
        `DESCRIPTION:${t("Speakers: " + s.speakers.map((i) => spBy[i].name).join(", ") + "\nTrack: " + TL.TRACKS[s.track].name + "\nTideline 2027 is a fictional demo event.")}`, "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    const blob = new Blob([L.map(fold).join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tideline-2027-my-plan.ics";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- speakers filter ---------- */
  function speakers() {
    const chips = $$(".chips [data-t]"), cards = $$("[data-sp-grid] .sp-card");
    let sel = new Set();
    chips.forEach((c) => c.addEventListener("click", () => {
      const t = c.dataset.t; if (t === "all") sel.clear(); else sel.has(t) ? sel.delete(t) : sel.add(t);
      chips.forEach((x) => x.setAttribute("aria-pressed", x.dataset.t === "all" ? sel.size === 0 : sel.has(x.dataset.t)));
      cards.forEach((k) => (k.hidden = sel.size > 0 && !sel.has(k.dataset.track)));
    }));
  }

  /* ---------- forms ---------- */
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function check(f) {
    const inp = $("input,select,textarea", f); if (!inp || !inp.required) return true;
    const v = inp.value.trim(); let ok = !!v;
    if (ok && inp.type === "email") ok = EMAIL.test(v);
    if (ok && inp.tagName === "TEXTAREA") ok = v.length >= 20;
    if (ok && inp.name === "b-name") ok = v.length >= 2;
    f.classList.toggle("is-bad", !ok); f.classList.toggle("is-ok", ok && !!v);
    inp.setAttribute("aria-invalid", !ok);
    return ok;
  }
  function liveForm(form) {
    $$(".f", form).forEach((f) => { const i = $("input,select,textarea", f); if (!i) return; const er = $("[data-err]", f); if (er && !er.id) { er.id = "e-" + (i.id || Math.random().toString(36).slice(2)); i.setAttribute("aria-describedby", er.id); } i.addEventListener("blur", () => { if (i.value.trim() || f.classList.contains("is-bad")) check(f); }); i.addEventListener("input", () => { if (f.classList.contains("is-bad")) check(f); }); });
  }
  function validateAll(scope) {
    let first = null;
    $$(".f", scope).forEach((f) => { if (f.hidden || f.closest("[hidden]")) return; if (!check(f) && !first) first = $("input,select,textarea", f); });
    if (first) first.focus();
    return !first;
  }
  function partnerForm() {
    const form = $('[data-form="partner"]'); liveForm(form);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!validateAll(form)) return;
      const ok = $("[data-ok]", form); ok.hidden = false;
      ok.textContent = `Thanks, ${$("#p-name").value.trim().split(" ")[0]}. This is a demo, so nothing was sent. A real reply would reach ${$("#p-email").value.trim()} within three working days.`;
      form.reset(); $$(".f", form).forEach((f) => f.classList.remove("is-ok", "is-bad"));
    });
  }

  /* ---------- faq ---------- */
  function faq() {
    const q = $("[data-faq-search]"), all = $$("details.qa"), groups = $$("[data-g]"), n = $("[data-faq-n]");
    const run = () => {
      const v = q.value.trim().toLowerCase(); let shown = 0;
      all.forEach((d) => { const ok = !v || d.textContent.toLowerCase().includes(v); d.hidden = !ok; if (ok) shown++; if (v && ok) d.open = true; });
      groups.forEach((g) => (g.hidden = !$$("details.qa:not([hidden])", g).length));
      $("[data-faq-empty]").hidden = shown > 0;
      n.textContent = v ? `${shown} of ${all.length} questions` : `${all.length} questions`;
    };
    q.addEventListener("input", run); run();
  }

  /* ---------- venue ---------- */
  function venue() {
    const info = $("[data-info]");
    const extra = {
      foyer: { name: "Foyer and terrace", cap: "About 600 standing", note: "Registration, coffee, lunch and the evening reception. The terrace opens onto the water.", rows: [["Both days", "08:30", "Doors and coffee"], ["Both days", "12:15", "Lunch"], ["Tue 14 Sep", "17:30", "Harbour reception"], ["Wed 15 Sep", "17:30", "Closing drinks"]] },
    };
    function show(k) {
      let d;
      if (extra[k]) d = extra[k];
      else {
        const st = TL.STAGES[k];
        d = { name: st.name, cap: st.cap + " seats", note: st.note, rows: TL.SESSIONS.filter((s) => s.stage === k).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)).map((s) => [dayName(s.day), s.start, s.title]) };
      }
      const ph = { quay: ["hall", "The main hall before an event"], loft: ["loft", "Workshop tables in the Loft"], foyer: ["detail", "Coffee break in the foyer"] }[k];
      const img = ph ? `<img src="${document.body.dataset.root}assets/img/${ph[0]}.webp" alt="${ph[1]}" width="320" height="213" loading="lazy">` : "";
      info.classList.toggle("has-img", !!ph);
      info.innerHTML = `${img}<div><h3>${esc(d.name)}</h3><p><b>${esc(d.cap)}.</b> ${esc(d.note)}</p><ul>${d.rows.map((r) => `<li><time>${esc(r[0])} ${esc(r[1])}</time><span>${esc(r[2])}</span></li>`).join("")}</ul></div>`;
      $$("[data-room]").forEach((g) => g.setAttribute("aria-pressed", g.dataset.room === k));
      $$("[data-room-chip]").forEach((c) => c.setAttribute("aria-pressed", c.dataset.roomChip === k));
    }
    $$("[data-room]").forEach((g) => { g.addEventListener("click", () => show(g.dataset.room)); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(g.dataset.room); } }); });
    $$("[data-room-chip]").forEach((c) => c.addEventListener("click", () => show(c.dataset.roomChip)));
    if (matchMedia("(max-width:700px)").matches) show("quay");
    $$("[data-view]").forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.view;
      $$("[data-view]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      $("[data-view-plan]").hidden = v !== "plan"; $("[data-view-city]").hidden = v !== "city";
      $("[data-view-plan-chips]").hidden = v !== "plan"; info.hidden = v !== "plan";
    }));
    const tabs = $$('.tabs-v [role="tab"]');
    const pick = (t) => { tabs.forEach((x) => { const on = x === t; x.setAttribute("aria-selected", on); $("#" + x.getAttribute("aria-controls")).hidden = !on; }); };
    tabs.forEach((t, i) => { t.addEventListener("click", () => pick(t)); t.addEventListener("keydown", (e) => { if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) { e.preventDefault(); const n = tabs[(i + (["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); pick(n); } }); });
  }

  /* ---------- tickets ---------- */
  const rng = (seed) => { let a = 0; for (let i = 0; i < seed.length; i++) a = (a * 31 + seed.charCodeAt(i)) >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  function qr(seed) {
    const N = 25, r = rng(seed), g = Array.from({ length: N }, () => Array(N).fill(0));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y][x] = r() < 0.48 ? 1 : 0;
    const finder = (ox, oy) => { for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) { const X = ox + x, Y = oy + y; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const on = x >= 0 && x <= 6 && y >= 0 && y <= 6 && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4)); g[Y][X] = on ? 1 : 0; } };
    finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    let d = ""; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g[y][x]) d += `M${x} ${y}h1v1h-1z`;
    return `<svg viewBox="-1 -1 ${N + 2} ${N + 2}" role="img" aria-label="Sample code, not scannable" shape-rendering="crispEdges"><path d="${d}" fill="#0A1B33"/></svg>`;
  }
  function tickets() {
    const shop = $("[data-shop]"), T = Object.fromEntries(TL.TICKETS.map((t) => [t.id, t]));
    const st = store.get("tl-cart", { qty: {}, promo: "" });
    const stages = $$("[data-stage]", shop), steps = $$("[data-steps] li");
    let step = 1, units = () => TL.TICKETS.reduce((n, t) => n + (st.qty[t.id] || 0) * (t.units || 1), 0);
    const savedAtt = {}; let msg = null;
    const sub = () => TL.TICKETS.reduce((n, t) => n + (st.qty[t.id] || 0) * t.price, 0);
    const disc = () => (st.promo === "TIDE10" ? Math.round(sub() * 0.1 * 100) / 100 : 0);
    const fmt = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    const say = (m) => { if (!msg) { msg = document.createElement("p"); msg.className = "cart__e"; msg.setAttribute("role", "status"); $("[data-cart-lines]").after(msg); } msg.textContent = m || ""; };
    function cart() {
      store.set("tl-cart", st);
      $$("[data-tk]").forEach((tk) => { const id = tk.dataset.tk; $("[data-qv]", tk).textContent = st.qty[id] || 0; });
      const lines = $("[data-cart-lines]"); const used = TL.TICKETS.filter((t) => st.qty[t.id]);
      lines.innerHTML = used.map((t) => `<div><dt>${t.name} × ${st.qty[t.id]}</dt><dd>${fmt(t.price * st.qty[t.id])}</dd></div>`).join("");
      $("[data-cart-empty]").hidden = used.length > 0; $("[data-cart-tot]").hidden = used.length === 0;
      $("[data-sub]").textContent = fmt(sub());
      const dr = $("[data-disc-row]"); dr.hidden = !disc(); $("[data-disc]").textContent = "−" + fmt(disc()); $("[data-disc-code]").textContent = st.promo ? `(${st.promo})` : "";
      $("[data-tot]").textContent = fmt(sub() - disc());
      $("[data-next]").disabled = units() === 0 || step !== 1; $("[data-next]").hidden = step !== 1;
    }
    $$("[data-tk]").forEach((tk) => $$("[data-q]", tk).forEach((b) => b.addEventListener("click", () => {
      const id = tk.dataset.tk, d = +b.dataset.q, cur = st.qty[id] || 0, nxt = Math.max(0, Math.min(10, cur + d));
      if (d > 0 && cur >= 10) { say("Up to 10 of each pass type per order. For more, write to " + TL.EVENT.email + "."); return; }
      const add = (nxt - cur) * (T[id].units || 1);
      if (add > 0 && units() + add > 20) { say("The limit is 20 passes per order. For more, write to " + TL.EVENT.email + "."); return; }
      st.qty[id] = nxt; say(""); cart();
    })));
    $("[data-promo-go]").addEventListener("click", () => {
      const v = $("#promo").value.trim().toUpperCase(), f = $("#promo").closest(".f");
      if (!v) { st.promo = ""; f.classList.remove("is-bad"); cart(); return; }
      if (v === "TIDE10") { st.promo = v; f.classList.remove("is-bad"); f.classList.add("is-ok"); } else { f.classList.add("is-bad"); st.promo = ""; }
      cart();
    });
    $("#promo").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("[data-promo-go]").click(); } });
    if (st.promo) $("#promo").value = st.promo;
    const q = new URLSearchParams(location.search).get("add");
    if (q && T[q] && !units()) st.qty[q] = 1;

    function go(n, fromPop) {
      if (!fromPop && n > 1 && n < 4 && n !== step) history.pushState({ step: n }, "");
      step = n;
      stages.forEach((s) => (s.hidden = +s.dataset.stage !== n));
      steps.forEach((li, i) => { li.classList.toggle("is-now", i + 1 === n); li.classList.toggle("is-done", i + 1 < n); });
      cart();
      if (n === 2) buildAttendees();
      if (n === 3) buildReview();
      $(".cart").hidden = n === 4;
      shop.style.gridTemplateColumns = n === 4 ? "1fr" : "";
      const t = $("[data-steps]"); const y = t.getBoundingClientRect().top + scrollY - 16;
      if (n > 1 || scrollY > y + 200) scrollTo({ top: y, behavior: reduce ? "auto" : "smooth" });
      if (n === 4 && location.hash !== "#confirmed") history.replaceState(null, "", "#confirmed"); else if (n < 4 && location.hash === "#confirmed") history.replaceState(null, "", location.pathname + location.search);
    }
    $("[data-next]").addEventListener("click", () => go(2));
    $$("[data-back]").forEach((b) => b.addEventListener("click", () => go(step - 1)));

    function buildAttendees() {
      const list = $("[data-att-list]"); let html = "", k = 0;
      TL.TICKETS.forEach((t) => { for (let i = 0; i < (st.qty[t.id] || 0) * (t.units || 1); i++) {
        const key = `${t.id}-${k++}`, nm = t.units ? "Full pass" : t.name, dayRow = t.id === "day";
        html += `<fieldset class="attn" style="margin:0"><h3>${nm} ${k}</h3><div class="fgrid">
<div class="f"><label for="a-${key}-n">Name</label><input id="a-${key}-n" name="a-name" required autocomplete="off" value="${esc(savedAtt[key + "n"] || "")}"><span class="err" data-err>Enter the attendee's name.</span></div>
<div class="f"><label for="a-${key}-e">Email</label><input id="a-${key}-e" name="a-email" type="email" required autocomplete="off" value="${esc(savedAtt[key + "e"] || "")}"><span class="err" data-err>Enter a valid email.</span></div>
${dayRow ? `<div class="f full" data-day-f><fieldset style="border:0;padding:0;margin:0"><legend>Which day?</legend><div class="radio" style="margin-top:6px">${[0, 1].map((d) => `<label><input type="radio" name="a-day-${key}" value="${d}" ${savedAtt[key + "d"] == d ? "checked" : ""}> ${dayName(d)}</label>`).join("")}</div></fieldset><span class="err" data-err>Choose a day.</span></div>` : ""}
${k === 1 ? `<div class="f full"><label class="check"><input type="checkbox" data-copy> <span>This pass is for me (use the buyer details)</span></label></div>` : ""}</div></fieldset>`; } });
      list.innerHTML = html;
      const form = stages[1]; liveForm(form);
      const c = $("[data-copy]", list);
      if (c) c.addEventListener("change", () => { if (c.checked) { $("input[name=a-name]", list).value = $("#b-name").value; $("input[name=a-email]", list).value = $("#b-email").value; } });
    }
    function saveAtt() { let k = 0; $$("[data-att-list] .attn").forEach((a) => { const key = a.querySelector("input").id.replace(/^a-|-n$/g, ""); savedAtt[key + "n"] = $("input[name=a-name]", a).value; savedAtt[key + "e"] = $("input[name=a-email]", a).value; const d = $("input[type=radio]:checked", a); if (d) savedAtt[key + "d"] = d.value; }); }
    stages[1].addEventListener("submit", (e) => {
      e.preventDefault();
      let ok = validateAll(stages[1]);
      $$("[data-day-f]", stages[1]).forEach((f) => { const picked = $("input:checked", f); f.classList.toggle("is-bad", !picked); if (!picked) ok = false; });
      if (!ok) { const b = $(".is-bad", stages[1]); if (b) b.scrollIntoView({ block: "center" }); return; }
      saveAtt(); go(3);
    });
    function buildReview() {
      const used = TL.TICKETS.filter((t) => st.qty[t.id]);
      $("[data-sum]").innerHTML = used.map((t) => `<li><span>${t.name} × ${st.qty[t.id]}</span><b>${fmt(t.price * st.qty[t.id])}</b></li>`).join("") + (disc() ? `<li><span>Discount (${st.promo})</span><b>−${fmt(disc())}</b></li>` : "") + `<li><span>Total, taxes included</span><b>${fmt(sub() - disc())}</b></li>`;
    }
    $("[data-place]").addEventListener("click", () => {
      const ag = $("[data-agree]"), er = $("[data-agree-err]");
      if (!ag.checked) { er.style.display = "block"; ag.focus(); return; } er.style.display = "none";
      const id = "TL27-" + String(Date.now()).slice(-6);
      const att = []; let k = 0;
      TL.TICKETS.forEach((t) => { for (let i = 0; i < (st.qty[t.id] || 0) * (t.units || 1); i++) { const key = `${t.id}-${k++}`; att.push({ n: savedAtt[key + "n"], e: savedAtt[key + "e"], pass: t.units ? "Full pass" : t.name, day: t.id === "day" ? dayName(+savedAtt[key + "d"]) : "Both days" }); } });
      store.set("tl-order", { id, email: $("#b-email").value.trim(), att, total: sub() - disc() });
      st.qty = {}; st.promo = ""; store.set("tl-cart", st); $("#promo").value = "";
      showOrder(); go(4);
    });
    function showOrder() {
      const o = store.get("tl-order"); if (!o) return;
      $("[data-oid]").textContent = o.id; $("[data-oemail]").textContent = o.email;
      $("[data-tix]").innerHTML = o.att.map((a, i) => `<div class="tix__c"><div><b>${esc(a.n)}</b><small>${esc(a.pass)} · ${esc(a.day)}</small><small>Tideline 2027 · Harbour Hall, Port Alder</small><em>Sample code, not valid for entry</em></div>${qr(o.id + i + a.n)}</div>`).join("");
    }
    $("[data-new]").addEventListener("click", () => { store.del("tl-order"); Object.keys(savedAtt).forEach((k) => delete savedAtt[k]); go(1); });
    const onConfirmed = location.hash === "#confirmed" && store.get("tl-order");
    if (onConfirmed) { showOrder(); go(4); } else { cart(); }
    addEventListener("popstate", (e) => { if (location.hash === "#confirmed") return; const n = e.state && e.state.step ? e.state.step : 1; if (step !== 4 && n !== step) go(n, true); });
    addEventListener("hashchange", () => { if (location.hash !== "#confirmed" && step === 4) go(1); });
  }

  /* ---------- boot ---------- */
  render();
  motion();
  if (page === "programme") programme();
  if (page === "speakers") speakers();
  if (page === "partners") partnerForm();
  if (page === "faq") faq();
  if (page === "venue") venue();
  if (page === "tickets") tickets();
  if (location.hash && location.hash.length > 1 && !/^#(plan|confirmed)/.test(location.hash)) { const t = $(location.hash); if (t) setTimeout(() => t.scrollIntoView(), 50); }
})();

/* ---------- согласие на cookies и карта Google (карта грузится только после согласия) ---------- */
(function () {
  'use strict';
  var KEY = 'tideline-consent';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var mem = null;
  function get() { try { var v = localStorage.getItem(KEY); return v ? JSON.parse(v) : mem; } catch (e) { return mem; } }
  function set(v) { mem = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* приватный режим */ } }
  var pl = $('a[href*="privacy.html"]'), base = pl ? pl.getAttribute('href').replace(/privacy\.html.*$/, '') : '';

  // баннер на каждой странице сайта
  var bar = $('[data-consent-bar]');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'gm-bar'; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-labelledby', 'gm-bar-t'); bar.setAttribute('data-consent-bar', ''); bar.hidden = true;
    bar.innerHTML = '<p id="gm-bar-t"><strong>Cookies.</strong> The site works without them. Maps and&nbsp;other embedded content come from Google and&nbsp;set their own cookies. <a href="' + base + 'privacy.html#cookies">Details</a></p><div class="gm-bar__b"><button class="gm-b gm-b--ghost" type="button" data-consent="necessary">Necessary only</button><button class="gm-b" type="button" data-consent="all">Accept all</button></div>';
    document.body.appendChild(bar);
  }

  // «Cookie settings» в подвале: после последней ссылки на политику конфиденциальности в каждом блоке подвала
  if (!$('[data-consent-open]')) {
    var done = [];
    $$('footer a[href*="privacy.html"], .sheet__sm a[href*="privacy.html"]').forEach(function (a) {
      var host = a.closest('footer, .sheet__sm'); if (!host) return;
      var group = $$('a[href*="privacy.html"]', host), last = group[group.length - 1];
      if (a !== last || done.indexOf(host) > -1) return; done.push(host);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'gm-cs'; b.setAttribute('data-consent-open', ''); b.textContent = 'Cookie settings';
      var li = a.closest('li');
      if (li) { var n = document.createElement('li'); n.appendChild(b); li.parentNode.insertBefore(n, li.nextSibling); }
      else { a.parentNode.insertBefore(b, a.nextSibling); if (a.parentNode.tagName === 'P' && /·/.test(a.parentNode.textContent)) a.parentNode.insertBefore(document.createTextNode(' · '), b); }
    });
  }

  function mapSrc(m) { return 'https://www.google.com/maps?q=' + encodeURIComponent(m.getAttribute('data-gmap-q')) + '&output=embed'; }
  function sync() {
    var c = get(), on = !!(c && c.maps);
    bar.hidden = !!c;
    $$('[data-gmap]').forEach(function (m) {
      var frame = $('[data-gmap-frame]', m), ph = $('[data-gmap-ph]', m), f = $('iframe', frame);
      if (on) {
        if (f && f.getAttribute('src') !== mapSrc(m)) { f.remove(); f = null; }
        if (!f) {
          f = document.createElement('iframe'); f.src = mapSrc(m); f.loading = 'lazy'; f.referrerPolicy = 'no-referrer-when-downgrade';
          f.title = m.getAttribute('data-gmap-title') || 'Map'; f.allowFullscreen = true; frame.appendChild(f);
        }
      } else if (f) f.remove();
      frame.hidden = !on; ph.hidden = on;
    });
  }
  $$('[data-consent]').forEach(function (b) { b.addEventListener('click', function () { set({ maps: b.getAttribute('data-consent') === 'all' }); sync(); }); });
  $$('[data-gmap-show]').forEach(function (b) { b.addEventListener('click', function () { set({ maps: true }); sync(); }); });
  $$('[data-consent-open]').forEach(function (b) { b.addEventListener('click', function () { bar.hidden = false; var f = $('button', bar); if (f) f.focus(); }); });
  // для карт, у которых адрес меняется (список магазинов)
  window.GMap = { setQuery: function (m, q, title, href) { m.setAttribute('data-gmap-q', q); if (title) m.setAttribute('data-gmap-title', title); var a = $('[data-gmap-link]', m); if (a) a.href = href || ('https://www.google.com/maps?q=' + encodeURIComponent(q)); sync(); } };
  sync();
})();

/* Окно открыто: страница под ним заблокирована (html/body {overflow:hidden}), полоса прокрутки исчезает, вёрстка не должна ехать.
   Пока блокировка включена, вместо полосы ставим отступ справа такой же ширины. Следит за class/style у html и body,
   поэтому работает с любым способом блокировки (стиль, класс). Источник: tools/site/scroll-lock-pad.snippet.js (2026-12-14). */
(function () {
  var h = document.documentElement, b, sw = 0, on = false;
  function locked() { return /hidden|clip/.test(getComputedStyle(h).overflowY) || /hidden|clip/.test(getComputedStyle(b).overflowY); }
  function measure() { if (!on) sw = Math.max(0, innerWidth - h.clientWidth); }
  function sync() {
    var l = locked();
    if (l && !on) { on = true; h.style.paddingRight = sw ? sw + 'px' : ''; }
    else if (!l && on) { on = false; h.style.paddingRight = ''; measure(); }
  }
  function start() {
    b = document.body; measure();
    var mo = new MutationObserver(sync), cfg = { attributes: true, attributeFilter: ['class', 'style'] };
    mo.observe(h, cfg); mo.observe(b, cfg);
    addEventListener('resize', measure);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
