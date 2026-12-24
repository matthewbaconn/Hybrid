# Build 11+: Liquid Glass tab bar (Step 1 preview, picked)

Matthew picked Option C, the iOS 26 Liquid Glass tab bar (Dec 19, 2026: "tab bar option I want Liquid Glass").
Options A (standard blurred bar) and B (floating red pill) were dropped, with their preview code and pictures.

The picked look is now built into the app itself (`index.html`, "Liquid Glass (Build 11)" CSS), together with the
same glass on the other surfaces that float over content. Current before/after pictures: `docs/build11-liquid-glass/`.

- Floating translucent glass capsule above the home indicator, thin light rim and soft top highlight.
- A Mileset-red-tinted glass lens sits behind the active tab; the active icon and label stay Mileset red.
- Shots of the original pick: `shots/option-c-today-dark.png`, `shots/option-c-today-light.png`, `shots/option-c-food-dark.png`

## Regenerate the original pick
```bash
node previews/b11-native-tabbar/generate.mjs
```
(Playwright WebKit at 393x852 @2x, mocked test member only, no live API calls.)
