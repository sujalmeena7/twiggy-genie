import { budgetOnly, ratingPattern } from "./language.js";

const numbers = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
  paanch: 5,
};
const count =
  /(?:^|\s)(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|chaar|paanch)\s*(?:x|×)?\s*(?:(?:plates?|portions?|servings?) (?:of )?)?(?:spicy |mild |veg |jain )*$/;
const generic =
  /\b(?:dosa|idli|paneer|chicken|mutton|biryani|rice|noodles|vada|upma|pav|puri|dabeli|chaat|roll|salad|khichdi|rasmalai|custard|chikki|jamun|brownie|bhature|dal|paratha|thali|prawn|fish|crab|manchurian)\b/;
const unsupported =
  /\b(?:plain|cheese|butter dosa|pizza|burger|sushi|pasta|momos?|sandwich|coffee|tea|coke|naan|roti|samosa|fries|lassi|juice|soup|cake|vegan)\b/;
const separator = /\s*(?:[,;&+]|\b(?:and|aur|plus|with)\b)\s*/;
const issue = {
  question:
    "Which dishes and quantities should I use? Your cart hasn’t changed.",
};

export function parseMeal(text, names) {
  if (
    !separator.test(text) ||
    /^(?:swap|replace|remove|delete|make |change |compare |double )/.test(
      text,
    ) ||
    /\b(?:instead of|ki jagah)\b/.test(text)
  )
    return;
  const parts = text
    .replace(
      /\b(idli|vada|paratha|brownie|roll|jamun|salad|thali|puri|dosa|biryani)s\b/g,
      "$1",
    )
    .replace(/\b(\d+)[x×]\s*/g, "$1 ")
    .split(separator)
    .filter(Boolean);
  const lines = [];
  let unknown = false;
  for (const part of parts) {
    if (
      /^(?:no |without |avoid |exclude |bina |i am allergic|allergic |i can't have)/.test(
        part,
      )
    )
      continue;
    const exact = names.find((n) => (" " + part + " ").includes(" " + n + " "));
    const query = exact || part.match(generic)?.[0];
    if (!query) {
      if (budgetOnly(part.replace(/^spend at most /, "at most "))) continue;
      if (
        unsupported.test(part) ||
        !/^(?:please |order |add |get me |mujhe )?(?:budget|under|up to|less than|within|below|at most|in \d|₹|rs|no |without |veg|jain|eggetarian|i am |i'm |allerg|gluten|dairy|egg|milk|peanut|nuts?|soy|tree nut|shellfish|spicy|mild|please|\d+ (?:min|ke andar|se kam|max))/.test(
          part,
        )
      )
        unknown = true;
      continue;
    }
    const before = part.slice(0, part.indexOf(query));
    const after = part.slice(part.indexOf(query) + query.length);
    if (
      /\b(no|not|skip|without|avoid|bina|exclude)\s*$/.test(before) ||
      /^(?: nahi| mat)/.test(after)
    )
      continue;
    const token =
      before.match(count)?.[1] ?? after.match(/^\s*[x×]\s*(\d+)\b/)?.[1];
    const quantity =
      token === undefined ? 1 : (numbers[token] ?? Number(token));
    if (
      (token === undefined &&
        /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen|chaar|paanch)\b/.test(
          before,
        ) &&
        !budgetOnly(before.trim()) &&
        !ratingPattern.test(before)) ||
      quantity < 1 ||
      quantity > 99 ||
      /\b(?:zero|half|dozen|eleven|twelve|twenty)\b|-\d|\d\.\d+\s*$/.test(
        before,
      ) ||
      generic.test(after) ||
      unsupported.test(part)
    )
      unknown = true;
    const line = { query, quantity };
    if (/\b(?:mild|less spicy|not spicy)\b/.test(part)) line.max_spice = 2;
    else if (/\bspicy\b/.test(part)) line.min_spice = 4;
    lines.push(line);
  }
  if (!lines.length) return;
  if (lines.length === 1 && !unsupported.test(text) && !unknown) return;
  if (
    unknown ||
    lines.length < 2 ||
    lines.length > 10 ||
    /\b(?:or|either|except|from|instead|each|vegan)\b/.test(
      text.replace(/or less|or higher/g, ""),
    )
  )
    return issue;
  const rating = text.match(ratingPattern);
  const min_rating = rating ? Number(rating[1] || rating[2]) : undefined;
  if (min_rating > 5) return issue;
  return {
    lines,
    min_rating,
    browse:
      /^(?:do you have|do you serve|are |is |can i see|can you show|could i see|please show|price|check|show|find|suggest|recommend|what|how much|compare|browse)|\b(?:dikhao|batao|options|available|cost|quote|prices|milenge)\b/.test(
        text,
      ),
  };
}

// Removing the most expensive extras first minimizes portions lost.
// Never touch the existing cart or remove the last serving of a line.
export function fitPortions(lines, quote, cap) {
  let total = quote.total;
  const revised = lines.map((line) => ({ ...line }));
  const extras = quote.items
    .map((item, index) => ({ ...item, index }))
    .filter((d) => d.quantity > 1 && d.price > 0)
    .sort((a, b) => b.price - a.price);
  const changes = [];
  for (const d of extras) {
    if (total <= cap) break;
    const cut = Math.min(d.quantity - 1, Math.ceil((total - cap) / d.price));
    total -= cut * d.price;
    revised[d.index].quantity -= cut;
    changes.push(d.name + " from " + d.quantity + " to " + (d.quantity - cut));
  }
  if (total <= cap && changes.length) return { lines: revised, total, changes };
}
