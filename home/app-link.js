/* On an iPhone, the buttons and links that open Mileset go to the App Store, like the homepage badge (Boss, Jan 1, 2027).
   Everywhere else they open the web app. Left alone: the race pace button (#handoff), which carries the result into the
   web app. The 5K page doesn't load this file: its test (src=5k-first4) counts web sign-ups. tests/app_link.mjs */
(function(){
  if (!/iPhone|iPod/.test(navigator.userAgent)) return;
  [].forEach.call(document.querySelectorAll('a[href^="https://app.milesetapp.com/"]:not(#handoff)'), function(a){
    a.href = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114"; a.classList.remove("goal-link");
  });
})();
