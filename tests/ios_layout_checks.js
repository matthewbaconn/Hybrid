// This runs in the actual Mileset WKWebView. Only the API and fixture state are simulated.
(async () => {
  const result = {cases: [], errors: []};
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const tabBar = () => document.querySelector("#tabbar:not([hidden])");
  const view = () => document.querySelector("#app .view");
  const activeSheet = () => document.querySelector(".back:not(.out):not([data-gone]) .sheet");
  const box = element => {
    const r = element?.getBoundingClientRect();
    return r && {left: r.left, right: r.right, top: r.top, bottom: r.bottom};
  };

  async function capture(name, selector, options = {}) {
    await frame();
    await frame();
    const errors = [];
    const width = visualViewport.width;
    const before = box(tabBar());
    const panel = box(document.querySelector(selector));
    if (!panel || panel.right <= panel.left) errors.push("Expected surface did not render");
    if (Math.abs(width - screen.width) > 1 || visualViewport.scale !== 1) errors.push("Visible viewport differs from the device");
    if (document.documentElement.scrollWidth > width + 1) errors.push("Document is wider than the viewport");
    if (Math.abs(scrollX) > 1 || Math.abs(visualViewport.offsetLeft) > 1) errors.push("Root viewport moved sideways");
    if (panel && (panel.left < -1 || panel.right > width + 1)) errors.push("Surface extends beyond the viewport");
    if (before && (before.left < 0 || before.right > width || before.bottom > visualViewport.height - result.safeBottom + 1)) {
      errors.push("Tab bar extends outside the safe area");
    }
    if (!options.sheet && document.documentElement.scrollHeight > innerHeight + 100) {
      scrollTo(0, 100);
      await frame();
      await frame();
      const after = box(tabBar());
      if (scrollY < 90) errors.push("Page does not scroll vertically");
      if (before && after && Object.keys(before).some(edge => Math.abs(before[edge] - after[edge]) > 1)) {
        errors.push("Tab bar moved during vertical scrolling");
      }
      scrollTo(0, 0);
    }
    if (options.sheet && panel && panel.bottom > visualViewport.height + 1) errors.push("Sheet extends below the viewport");
    result.cases.push({name, errors});
  }

  try {
    for (let attempt = 0; attempt < 100 && !tabBar(); attempt++) await delay(50);
    if (!tabBar() || !view() || !Capacitor.isNativePlatform()) throw new Error("Native fixture did not load");
    await document.fonts.ready;
    await delay(600);
    const safe = document.createElement("div");
    safe.style.cssText = "position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom)";
    document.body.appendChild(safe);
    result.safeBottom = parseFloat(getComputedStyle(safe).paddingBottom);
    safe.remove();
    result.width = screen.width;
    result.height = screen.height;
    result.initialViewport = [visualViewport.width, visualViewport.height, visualViewport.scale];
    result.rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize);
    result.bodyFont = parseFloat(getComputedStyle(document.body).fontSize);

    for (const target of [...tabBar().querySelectorAll("[data-tab]")].map(button => button.dataset.tab)) {
      tabBar().querySelector('[data-tab="' + target + '"]').click();
      await delay(240);
      await capture("tab-" + target, "#app .view");
    }
    // Cover every registered screen through the same action used by real entry points.
    for (const screen of Object.keys(SCR_T)) {
      if (screen === "members") isOwner = true;
      const button = document.createElement("button");
      Object.assign(button.dataset, {act: "go", scr: screen});
      document.body.appendChild(button);
      button.click();
      button.remove();
      await delay(240);
      if (!document.querySelector("#app .scrbar h1")) throw new Error("Missing title at " + screen);
      await capture("screen-" + screen, "#app .view");
      if (screen === "members") {
        const rail = document.querySelector(".afilt");
        if (rail) rail.scrollLeft = rail.scrollWidth;
        await frame();
        result.cases.push({
          name: "members-nested-scroll",
          errors: rail?.scrollLeft > 0 && Math.abs(scrollX) < 1 ? [] : ["Member filter rail did not scroll independently"]
        });
        isOwner = false;
      }
    }

    scr = null;
    for (const [name, open] of [
      ["food-add", () => openFoodAdd()], ["paywall", () => openPaywall("plan")],
      ["notifications", () => iosNotifSheet()], ["delete-account", () => openDeleteSheet()]
    ]) {
      render();
      open();
      await delay(390);
      await capture("sheet-" + name, ".back:not(.out) .sheet", {sheet: true});
      if (!activeSheet()) result.errors.push("Missing sheet " + name);
      closeMenu();
      await delay(290);
    }

    // These layouts also render before an account exists. Use fixture state to reach each design branch.
    mode = "none";
    for (const state of ["login", "signup", "forgot", "2fa"]) {
      authv = {view: state, email: "runner@example.com"};
      render();
      scrollTo(0, 0);
      await capture("auth-" + state, "#app .view");
    }
    authv = null;
    const profile = window.milesetTestProfile;
    for (const [label, state] of [
      ...[-3, -2, -1, 0, 1, 2, 3, 4].map(step => [
        "setup-" + step, {step, p: {...profile, goal: "hyrox"}, d1: {goal: "hyrox", sport: "run", date: profile.raceDate}}
      ]),
      ...RUN_FLOW.map((name, rs) => ["setup-run-" + name, {rs, step: RUN_STEP[name], p: {...profile}}])
    ]) {
      setup = state;
      render();
      scrollTo(0, 0);
      await capture(label, "#app .view");
    }
    setup = null;
    mode = "account";
    tab = "today";
    render();
    scrollTo(0, 0);
  } catch (error) {
    result.errors.push(String(error) + "\n" + (error.stack || ""));
  }

  await Capacitor.Plugins.Filesystem.writeFile({
    path: "mileset-ios-layout-results.json", data: JSON.stringify(result), directory: "CACHE", encoding: "utf8"
  });
})();
