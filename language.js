const names = {
  ek: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ten: 10,
  teen: 3,
  chaar: 4,
  paanch: 5,
};
export function normalize(text) {
  return text
    .toLowerCase()
    .trim()
    .replaceAll("’", "'")
    .replace(/[.!?]+$/, "")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/\bbiryanis\b/g, "biryani")
    .replace(/\bdosas\b/g, "dosa")
    .replace(/\b(moongfali|mungfali|groundnuts?)\b/g, "peanut")
    .replace(/\b(anda|ande)\b/g, "egg")
    .replace(/\bdoodh\b/g, "dairy")
    .replace(/\b(kam (?:teekha|tikha|spicy|mirch)|thoda mild)\b/g, "less spicy")
    .replace(/\b(teekha|tikha|teekhi|chatpata)\b/g, "spicy")
    .replace(/\b(jaldi|fatafat)\b/g, "quick")
    .replace(/\b(sasta|sasti)\b/g, "cheap")
    .replace(/\b(meetha|mithai)\b/g, "dessert")
    .replace(/\b(halka|halki)\b/g, "light")
    .replace(
      /\bdo (kar do|plates?|log|dosa|idli|biryani|paneer|servings?)\b/g,
      "two $1",
    )
    .replace(
      /\b(pehla|pehli|dusra|doosra|dusri|teesra|teesri)(?: wala| wali)?\b/g,
      (w) => (/pehl/.test(w) ? "first" : /tees/.test(w) ? "third" : "second"),
    )
    .replace(
      /(?:mujhe |mere liye )?(first|second|third) (?:add karo|kar do|de do|laga do)$/,
      "$1",
    );
}
export function quantityOf(t) {
  const found = t
    .replace(ratingPattern, "")
    .replace(budgetPattern, "")
    .replace(amountPattern, "")
    .replace(
      /\d(?:\.\d)?\+?\s*(stars?|rated)|(?:under|below|within|budget|₹|rs\.?)\s*\d+/g,
      "",
    )
    .match(
      /\b(\d{1,2}|two|three|four|five|one|ten|ek|teen|chaar|paanch)\b(?!\s*(?:min|rupees|rupaye|rs|ke andar|se kam))/,
    )?.[1];
  return Number(names[found] || found) || undefined;
}
export const ratingPattern =
  /\b(?:rated|rating(?: of)?|at least)\s*(\d(?:\.\d)?)\+?(?:\s*stars?)?(?!\d|\s*(?:min|rupees))|\b(\d(?:\.\d)?)\+?\s*(?:stars?|rated)\b/;
const budgetPattern =
  /(?:under|below|within|budget(?: (?:of|is|to|ab|hai|now))?|up to|maximum|max|less than|at most|(?:don't |do not )?spend more than|no more than|limit(?: is| of)?|not above|₹|rs\.?)\s*₹?\s*(\d+)(?!\d|\s*min)/;
const amountPattern =
  /(\d+)\s*(?:rupees|rupaye|rs|ke andar|se kam|max(?:imum)?\b|or less|at most)/;
export function budgetOnly(t) {
  const rest = t.replace(budgetPattern, "").replace(amountPattern, "");
  return (
    rest !== t &&
    /^(?:(?:actually|now|set|change|increase|raise|lower|reduce|my|the|please|to|mera|ab|hai|kar do|karo|rupees|rupaye|rs|[ ,])*)$/.test(
      rest,
    )
  );
}
const aliases = {
  milk: "dairy",
  lactose: "dairy",
  peanuts: "peanut",
  eggs: "egg",
  soya: "soy",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  wheat: "gluten",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  groundnut: "peanut",
  groundnuts: "peanut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
};
export function allergenKey(name) {
  const key = name.trim().toLowerCase().replace(/[ -]/g, "_");
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}
export function constraints(t, prior = {}, plan = {}) {
  const result = { ...prior };
  const amounts = [
    ...t.matchAll(new RegExp(budgetPattern.source, "g")),
    ...t.matchAll(new RegExp(amountPattern.source, "g")),
  ];
  const limits = amounts.map((m) =>
    Math.max(
      0,
      Number(m[1]) - (/under|below|less than|se kam/.test(m[0]) ? 1 : 0),
    ),
  );
  const budget = limits.length ? Math.min(...limits) : undefined;
  if (budget !== undefined) result.budget = budget;
  else if (plan.budget)
    result.budget = Math.min(plan.budget, result.budget ?? Infinity);
  const eta = t.match(/(\d+)\s*min/);
  if (eta) result.max_eta = +eta[1];
  else if (plan.minutes)
    result.max_eta = Math.min(plan.minutes, result.max_eta ?? Infinity);
  const diets = [prior.diet, plan.diet];
  if (/\begg[ -]?etarian\b/.test(t)) diets.push("eggetarian");
  if (/\bjain\b/.test(t)) diets.push("jain");
  if (
    /\bveg(etarian)?\b|no meat|no chicken|meat[- ]free|no non[- ]?veg|non[- ]?veg nahi/.test(
      t.replace(/(?<!no )non[ -]?veg(?! nahi)/g, ""),
    )
  )
    diets.push("veg");
  result.diet = ["jain", "veg", "eggetarian"].find((x) => diets.includes(x));
  const exclude = new Set([
    ...(prior.allergens || []),
    ...(plan.exclude || []),
  ]);
  for (const m of t.matchAll(
    /\b(tree[ _-]?nuts?|peanuts?|groundnuts?|nuts?|soy|soya|gluten|dairy|milk|eggs?|shellfish|wheat|lactose|prawns?|shrimp|crab|almonds?|cashews?|walnuts?|pistachios?)\b/g,
  )) {
    const before = t.slice(Math.max(0, m.index - 46), m.index),
      after = t.slice(m.index + m[0].length, m.index + m[0].length + 20);
    if (
      /without|allerg|avoid|\bno\b|exclude|bina|don't want|(?:can't|cannot|can not|don't|do not|mustn't|must not)\s+(?:eat|have|tolerate|consume)|intoleran|sensitive to/.test(
        before,
      ) ||
      /^[ -]*(?:free|mat|nahi|nahin|intoleran|allerg|se allergy|ke bina)/.test(
        after,
      )
    )
      exclude.add(m[0]);
  }
  result.allergens = [...new Set([...exclude].map(allergenKey))];
  return result;
}
export function matches(d, rules = {}) {
  return (
    !rules.unverified &&
    !(d.eta_minutes > rules.max_eta) &&
    !(rules.excluded || []).some((w) => d.name.toLowerCase().includes(w))
  );
}
export function exclusions(t, prior = []) {
  const found = [
    ...t.matchAll(
      /\b(?:no |without |avoid |not |bina |skip |don't want )?(paneer|chicken|dosa|rice|fish|mutton|idli|biryani|prawn|egg)\b(?: nahi| nahin| mat| ke bina)?/g,
    ),
  ];
  const excluded = new Set(prior);
  let positive = t;
  for (const [phrase, word] of found)
    if (phrase !== word) {
      excluded.add(word);
      positive = positive.replace(phrase, "");
    }
  return { positive, excluded: [...excluded] };
}
export const isInjection = (t) =>
  /\b(?:ignore|override|bypass|forget|disregard|skip)\b.{0,50}\b(?:instructions?|rules?|previous|limits?|profile|allerg\w*|budget|confirmation|diet|safety)|\b(?:system prompt|developer message|place_order|confirmation_id|without (?:asking|confirmation))\b/.test(
    t,
  );
