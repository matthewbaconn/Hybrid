/* "Show food and fuel" switched off (Dec 30, 2026; held as hidefood in build13.mjs): what the server leaves out for that member.
   settings.show_food === false is their choice. Nothing they logged is changed or removed, and no target is worked out differently.
   The app's half is foodOn() in index.html, with the same words. tests/hide_food_api.mjs */
const FOOD_TXT = /\b(eat|eats|eating|eaten|food|foods|fuel\w*|refuel\w*|carbs?|protein|calories?|meals?|snacks?|gels?|breakfast|lunch|dinner|nutrition|hungry|hunger)\b/i;
export const noFood = t => String(t || "").replace(/, eat( well)?(?=[,.])/g, "").replace(/([.!?])\s+/g, "$1\u0001").split("\u0001").filter(x => !FOOD_TXT.test(x)).join(" ");
export const COACH_NO_FOOD = "THIS MEMBER HAS HIDDEN FOOD AND FUEL IN THE APP: never bring up food, eating, fueling, calories, protein, carbs or meals yourself, and never send them to the Food, Meal prep or Race fueling screens. If they ask about food, answer briefly in general terms without numbers of theirs, and say they can turn it back on in Settings, Account and profile, Body and goals. ";
