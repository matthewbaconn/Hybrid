/* Founding ambassador application (Dec 3, 2026; Matthew: "add a form they can submit when you click apply to be an
   ambassador. These should be read whenever there are some submitted"). One form for the homepage (opens over the page
   when "Apply to be an ambassador" is tapped) and /ambassadors#apply (sits in the page). It posts to /api/apply, which
   saves the application for Matthew and his workers to read; a hidden field and the time spent on the form keep bots out.
   Loaded only when needed, so the homepage stays light. */
(function(){
  if (window.MilesetApply) return;
  var API = "https://hybrid-api.hybridapp.workers.dev/api/apply";
  var CSS = "dialog.apd,.ap-inline{--ap-bg:#1A1A1C;--ap-ink:#F5F6FA;--ap-line:rgba(255,255,255,.12);--ap-field:#242427;--ap-muted:#8E8E93;--ap-red:#E8545A}" +
    "@media (prefers-color-scheme:light){dialog.apd,.ap-inline{--ap-bg:#FFFFFF;--ap-ink:#1B1B1F;--ap-line:rgba(0,0,0,.14);--ap-field:#F3F3F5;--ap-muted:#5E5E63;--ap-red:#B02A30}}" +
    "dialog.apd{width:min(560px,100%);max-height:min(92svh,880px);margin:auto;padding:0;border:0;border-radius:20px;background:var(--ap-bg);color:var(--ap-ink);box-shadow:0 0 0 1px var(--ap-line),0 40px 100px -20px rgba(0,0,0,.6)}" +
    "dialog.apd::backdrop{background:rgba(10,11,15,.72)}" +
    ".ap{padding:28px clamp(20px,4vw,36px) 30px;font-family:'Instrument Sans',system-ui,-apple-system,'Segoe UI',sans-serif;text-align:left;color:var(--ap-ink)}" +
    ".ap-top{display:flex;justify-content:space-between;gap:16px;align-items:start}" +
    ".ap h2{font-weight:700;font-size:clamp(30px,5vw,42px);line-height:1;letter-spacing:-.035em;margin:0;text-wrap:balance}" +
    ".ap-x{flex:none;width:44px;height:44px;border-radius:999px;border:1.5px solid var(--ap-line);background:none;color:inherit;cursor:pointer;display:grid;place-items:center;padding:0}" +
    ".ap-x svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round}" +
    ".ap-inline .ap-x,.ap-inline form .ap-top{display:none}.ap-inline{background:var(--ap-bg);border-radius:14px;box-shadow:0 0 0 1px var(--ap-line);margin:22px 0 28px}.ap-inline>.ap{padding-top:24px}" +
    ".ap-sub{color:var(--ap-muted);margin:12px 0 22px}" +
    ".ap label{display:block;font-weight:600;font-size:15px;margin-bottom:16px}" +
    ".ap input,.ap select,.ap textarea{display:block;width:100%;box-sizing:border-box;margin-top:7px;padding:13px 14px;font:400 16px/1.4 'Instrument Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--ap-ink);background:var(--ap-field);border:1px solid var(--ap-line);border-radius:10px}" +
    ".ap textarea{resize:vertical;min-height:110px}" +
    ".ap input:focus-visible,.ap select:focus-visible,.ap textarea:focus-visible{outline:2px solid var(--ap-red);outline-offset:2px;border-color:var(--ap-red)}" +
    ".ap .hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}" +
    ".ap-err{color:var(--ap-red);font-weight:600;margin:-4px 0 14px}" +
    ".ap-go{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;border:0;border-radius:999px;background:linear-gradient(160deg,#BE383E,#800000);color:#fff;font:600 16px/1 'Instrument Sans',system-ui,-apple-system,'Segoe UI',sans-serif;text-decoration:none;cursor:pointer}" +
    ".ap-go:hover{background:linear-gradient(160deg,#CB4046,#8E0A0A)}.ap-go:disabled{opacity:.6;cursor:default}" +
    ".ap-fine{margin-top:14px;font-size:14px;color:var(--ap-muted)}.ap-fine a{color:inherit}" +
    "@media (max-width:600px){dialog.apd{max-height:100svh;height:100svh;max-width:100%;border-radius:0}}";
  var X = '<button class="ap-x" type="button" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  var HTML = '<form class="ap" novalidate>' +
    '<div class="ap-top"><h2>Apply to be a founding ambassador</h2>' + X + '</div>' +
    '<p class="ap-sub">Tell us about your training. Every application gets read, and we reply by email.</p>' +
    '<label>Your name<input name="name" autocomplete="name" maxlength="80" required></label>' +
    '<label>Email<input name="email" type="email" autocomplete="email" maxlength="160" required></label>' +
    '<label>Instagram or TikTok<input name="instagram" maxlength="60" placeholder="@yourname" autocapitalize="off"></label>' +
    '<label>Main sport<select name="sport" required><option value="">Pick one</option><option value="running">Running</option><option value="triathlon">Triathlon</option><option value="hyrox">HYROX</option><option value="hybrid">Hybrid (running and lifting)</option><option value="cycling">Cycling</option><option value="swimming">Swimming</option><option value="other">Something else</option></select></label>' +
    '<label>Your training right now<textarea name="about" rows="4" maxlength="1000" required placeholder="What you\'re training for, how often you post, and why Mileset"></textarea></label>' +
    '<label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>' +
    '<p class="ap-err" role="alert" hidden></p>' +
    '<button class="ap-go" type="submit">Send my application</button>' +
    '<p class="ap-fine">We only use this to reply about the ambassador program. <a href="/privacy.html">Privacy</a></p>' +
    '</form>' +
    '<div class="ap ap-done" hidden><div class="ap-top"><h2 tabindex="-1">Application sent.</h2>' + X + '</div>' +
    '<p class="ap-sub">Thanks for applying. Every application gets read, and we reply by email. While you wait, you can build your own plan.</p>' +
    '<a class="ap-go" href="https://app.milesetapp.com/?src=apply-done&amp;go=plan">Build my free plan</a></div>';

  function build(box, close){
    box.innerHTML = HTML;   // fixed markup above; nothing a visitor typed goes into HTML
    var f = box.querySelector("form"), err = box.querySelector(".ap-err"), done = box.querySelector(".ap-done"), started = Date.now();
    box.querySelectorAll("[data-close]").forEach(function(b){ b.addEventListener("click", close); });
    function say(m){ err.textContent = m; err.hidden = !m; }
    f.addEventListener("submit", function(e){
      e.preventDefault();
      var v = function(n){ return String(f.elements[n].value || "").trim(); }, btn = f.querySelector("[type=submit]");
      if (!v("name")) return say("Add your name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) return say("Add an email address we can reply to.");
      if (!v("sport")) return say("Pick your main sport.");
      if (v("about").length < 20) return say("Tell us a little more about your training.");
      say(""); btn.disabled = true; btn.textContent = "Sending…";
      var src = location.pathname.indexOf("ambassadors") >= 0 ? "ambassadors" : "home";
      try { src = localStorage.getItem("ms-src") || src; } catch(x){}
      fetch(API, {method: "POST", headers: {"content-type": "application/json"},
        body: JSON.stringify({name: v("name"), email: v("email"), instagram: v("instagram"), sport: v("sport"), about: v("about"), website: v("website"), src: src, t: Date.now() - started})})
        .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!(r.ok && j.ok)) throw {m: j.error}; }); })
        .then(function(){ f.hidden = true; done.hidden = false; done.querySelector("h2").focus(); })
        .catch(function(x){ btn.disabled = false; btn.textContent = "Send my application";
          say(x && typeof x.m === "string" && x.m.length < 140 ? x.m : "That didn't send. Check your connection and try again, or email milesetapp@gmail.com."); });
    });
  }
  var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  var dlg = null;
  window.MilesetApply = {
    open: function(){
      if (!dlg){ dlg = document.createElement("dialog"); dlg.className = "apd"; dlg.setAttribute("aria-label", "Apply to be a founding ambassador");
        document.body.appendChild(dlg); build(dlg, function(){ dlg.close(); });
        dlg.addEventListener("click", function(e){ if (e.target === dlg) dlg.close(); }); }
      dlg.showModal(); var first = dlg.querySelector("input:not([tabindex])"); if (first && !dlg.querySelector("form").hidden) first.focus();
    },
    mount: function(box){ box.classList.add("ap-inline"); build(box, function(){}); }
  };
  var inline = document.getElementById("applyform"); if (inline) window.MilesetApply.mount(inline);
})();
