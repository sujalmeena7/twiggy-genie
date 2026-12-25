import { z } from "zod";
import { mealPeriod } from "./mealtime.js";
import { randomUUID } from "node:crypto";
import { matches, allergenKey } from "./language.js";
import raw from "./data/twiggy_genie_v1/restaurants.json" with { type: "json" };
import dishes from "./data/twiggy_genie_v1/dishes.json" with { type: "json" };

export const cities = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Pune: [18.5204, 73.8567],
  Chennai: [13.0827, 80.2707],
};
export const restaurants = raw.map(({ description, ...r }) => r);
const byId = new Map(dishes.map((d) => [d.id, d]));
const restaurant = (id) => restaurants.find((r) => r.id === id);
const money = z.number().int().min(0).max(1000000);
const diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
const allergies = z.array(z.string().trim().min(1).max(32)).max(20);
export const profile = z
  .object({
    diet: diet.default("nonveg"),
    allergens: allergies.default([]),
    city: z.enum(Object.keys(cities)).default("Bengaluru"),
    budget: money.nullable().default(null),
    address: z.string().trim().max(180).default(""),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (p) => (p.lat == null) === (p.lng == null),
    "Supply both coordinates",
  );
export function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function travel(r, p) {
  const [lat, lng] = p.lat == null ? cities[p.city] : [p.lat, p.lng],
    rad = Math.PI / 180;
  const a =
    Math.sin(((lat - r.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) *
      Math.cos(r.lat * rad) *
      Math.sin(((lng - r.lng) * rad) / 2) ** 2;
  return Math.ceil((2 * 6371 * Math.asin(Math.sqrt(a)) * 60) / 25);
}
export function allowed(d, p) {
  if (p.diet === "jain" && !d.jain_friendly) return false;
  if (
    p.diet &&
    p.diet !== "nonveg" &&
    d.veg_type !== "veg" &&
    !(p.diet === "eggetarian" && d.veg_type === "egg")
  )
    return false;
  return !(p.allergens || []).some((s) => {
    const k = allergenKey(s);
    if (["nuts", "nut"].includes(k))
      return (
        d.allergens.some((a) => a.includes("nut")) ||
        /peanut|cashew|almond|pistachio|walnut/i.test(d.name)
      );
    return (
      ![
        "peanut",
        "tree_nut",
        "dairy",
        "egg",
        "shellfish",
        "soy",
        "gluten",
      ].includes(k) ||
      d.allergens.includes(k) ||
      (k === "peanut" && /peanut|groundnut/i.test(d.name)) ||
      (k === "tree_nut" && /cashew|almond|pistachio|walnut/i.test(d.name)) ||
      (k === "egg" && d.veg_type === "egg") ||
      (k === "shellfish" && /prawn|crab/i.test(d.name)) ||
      (k === "dairy" && /paneer|butter|rasmalai/i.test(d.name))
    );
  });
}
const str = z.string(),
  num = z.number(),
  bool = z.boolean();
const dish = z.object({
  id: str,
  restaurant_id: str,
  name: str,
  price: num,
  rating: num,
  prep_minutes: num,
  eta_minutes: num,
  allergens: z.array(str),
  veg_type: str,
  jain_friendly: bool,
  spice_level: num,
});
const rest = z.object({
  id: str,
  name: str,
  city: str,
  cuisine: str,
  rating: num,
  is_open: bool,
  open_hours: str,
  price_band: num,
  lat: num,
  lng: num,
  eta_minutes: num,
  travel_minutes: num,
  min_price: num,
});
const line = dish.extend({ quantity: num, restaurant_name: str });
const cart = {
  items: z.array(line),
  total: num,
  eta_minutes: num,
  revision: num.optional(),
};
const order = {
  ...cart,
  order_id: str,
  status: str,
  created_at: num,
  address: str,
  city: str,
};
const filters = {
  dish_only: bool.optional(),
  query: str.max(100).optional(),
  cuisine: str.max(50).optional(),
  diet: diet.optional(),
  allergens: allergies.optional(),
  max_price: money.optional(),
  min_rating: num.min(0).max(5).optional(),
  max_eta: money.optional(),
  min_spice: num.min(1).max(5).optional(),
  max_spice: num.min(1).max(5).optional(),
};
const dish_id = str.regex(/^D\d{4}$/),
  order_id = str.min(1);
const portion = num.int().min(1).max(99);
const mealLine = z
  .object({
    query: str.trim().min(1).max(80),
    quantity: portion,
    min_spice: filters.min_spice,
    max_spice: filters.max_spice,
  })
  .strict();
export const tools = {
  search_restaurants: [
    "Open restaurants in your city with matching dishes. min_rating applies to restaurant, max_eta in minutes. Filters only tighten saved limits.",
    { ...filters, city: str.optional() },
    { restaurants: z.array(rest) },
  ],
  get_menu: [
    "Eligible dishes, including ETA and allergens. min_rating applies to dishes.",
    { restaurant_id: str, ...filters },
    { dishes: z.array(dish) },
  ],
  plan_meal: [
    "Read-only. Find the cheapest eligible combination for 2–10 dish names and quantities, including existing cart in total. Never add if missing or over budget. Pass the returned IDs and revision to add_to_cart together.",
    {
      lines: z.array(mealLine).min(2).max(10),
      diet: diet.optional(),
      allergens: allergies.optional(),
      budget: money.optional(),
      max_eta: money.optional(),
      min_rating: filters.min_rating,
    },
    {
      items: z.array(line),
      missing: z.array(str),
      total: num.nullable(),
      eta_minutes: num.nullable(),
      revision: num,
      affordable: bool,
    },
  ],
  add_to_cart: [
    "Add quantity (default 1), or set absolute quantity with mode set. Zero removes. replace_id swaps a line atomically. For a meal, send the first dish plus additional_items in add mode for one atomic update. Pass dietary and budget constraints.",
    {
      dish_id,
      expected_revision: num.int().nonnegative().optional(),
      quantity: num.int().min(0).max(99).default(1),
      mode: z.enum(["add", "set"]).default("add"),
      replace_id: dish_id.optional(),
      additional_items: z
        .array(z.object({ dish_id, quantity: portion }).strict())
        .min(1)
        .max(9)
        .optional(),
      budget: money.optional(),
      diet: diet.optional(),
      allergens: allergies.optional(),
    },
    cart,
  ],
  view_cart: ["Read current cart.", {}, cart],
  suggest_now: [
    "Rank up to three available meals by Indian local mealtime, previous orders, rating and delivery time. Read-only, respects remaining cart budget.",
    {
      budget: money.optional(),
      max_eta: money.optional(),
      diet: diet.optional(),
      allergens: allergies.optional(),
    },
    {
      period: str,
      choices: z.array(dish.extend({ restaurant_name: str, reason: str })),
    },
  ],
  compare_swaps: [
    "Compare cheaper, faster or milder replacements for one cart line. No mutation. Show totals and ask before using add_to_cart with replace_id, the original quantity and expected_revision.",
    {
      dish_id,
      goal: z.enum(["cheaper", "faster", "milder", "any"]).default("any"),
      budget: money.optional(),
      max_eta: money.optional(),
      diet: diet.optional(),
      allergens: allergies.optional(),
    },
    {
      original: line,
      revision: num,
      total: num,
      eta_minutes: num,
      choices: z.array(
        line.extend({
          goal: str,
          new_total: num,
          new_eta: num,
          saved: num,
          minutes_saved: num,
        }),
      ),
    },
  ],
  preview_order: [
    "Review total and request confirmation. Wait for explicit yes. Above ₹2000 the first place_order returns a second challenge.",
    {},
    {
      ...cart,
      confirmation_id: str,
      expires_at: num,
      requires_double_confirmation: bool,
      address: str,
      city: str,
    },
  ],
  place_order: [
    "Only after user approval. If requires_second_confirmation, ask again and call with the new confirmation_id after a second yes.",
    { confirmation_id: str.min(1) },
    {
      order: z.object(order).optional(),
      requires_second_confirmation: bool,
      confirmation_id: str.optional(),
      total: num,
    },
  ],
  track_order: ["Track a personal order.", { order_id }, order],
  cancel_order: ["Cancel before preparation begins.", { order_id }, order],
  order_history: [
    "View your last 20 orders.",
    {},
    { orders: z.array(z.object(order)) },
  ],
};
export function snapshot(u) {
  const items = Object.entries(u.cart).map(([id, quantity]) => {
    const d = byId.get(id),
      r = restaurant(d.restaurant_id);
    check(
      r.is_open && r.city === u.profile.city,
      "Restaurant closed or outside delivery area",
    );
    check(allowed(d, u.profile), "Dish conflicts with your diet or allergies");
    return {
      ...d,
      restaurant_name: r.name,
      quantity,
      eta_minutes: d.prep_minutes + travel(r, u.profile),
    };
  });
  const total = items.reduce((s, d) => s + d.price * d.quantity, 0);
  check(
    total <= (u.profile.budget ?? Infinity),
    "Cart exceeds your saved budget of ₹" + u.profile.budget,
  );
  return {
    items,
    revision: u.revision || 0,
    total,
    eta_minutes: Math.max(0, ...items.map((d) => d.eta_minutes)),
  };
}
export function status(o) {
  const stages = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  return {
    ...o,
    status: o.cancelled
      ? "CANCELLED"
      : stages[Math.min(4, Math.floor((Date.now() - o.created_at) / 30000))],
  };
}

// Compare the complete basket, including the slowest unchanged line.
function compareSwaps(u, a) {
  const current = snapshot(u);
  const original = current.items.find((d) => d.id === a.dish_id);
  check(original, "Choose a dish in your cart.");
  const rest = current.items.filter((d) => d.id !== original.id);
  const rules = u.memory?.rules || {};
  const unchangedEta = Math.max(0, ...rest.map((d) => d.eta_minutes));
  const max = Math.min(
    u.profile.budget ?? Infinity,
    rules.budget ?? Infinity,
    a.budget ?? Infinity,
  );
  const eligible = (d) =>
    allowed(d, u.profile) &&
    allowed(d, rules) &&
    allowed(d, a) &&
    matches(d, rules) &&
    !(d.eta_minutes > a.max_eta);
  const candidates = [];
  const source = restaurant(original.restaurant_id);
  if (rest.every(eligible)) {
    for (const d of dishes) {
      const r = restaurant(d.restaurant_id);
      if (
        u.cart[d.id] ||
        !r.is_open ||
        r.city !== u.profile.city ||
        d.veg_type !== original.veg_type
      )
        continue;
      const saved = (original.price - d.price) * original.quantity;
      const new_total = current.total - saved;
      if (new_total > max) continue;
      const item = {
        ...d,
        quantity: original.quantity,
        restaurant_name: r.name,
        eta_minutes: d.prep_minutes + travel(r, u.profile),
      };
      if (!eligible(item)) continue;
      const new_eta = Math.max(unchangedEta, item.eta_minutes);
      const sameDish = d.name.split(" (")[0] === original.name.split(" (")[0];
      candidates.push({
        ...item,
        new_total,
        new_eta,
        saved,
        minutes_saved: current.eta_minutes - new_eta,
        similarity: sameDish ? 2 : r.cuisine === source.cuisine ? 1 : 0,
      });
    }
  }
  const choices = [];
  const gains = {
    cheaper: (d) => d.saved,
    faster: (d) => d.minutes_saved,
    milder: (d) => original.spice_level - d.spice_level,
  };
  for (const goal of a.goal === "any" ? Object.keys(gains) : [a.goal]) {
    const gain = gains[goal];
    const ranked = candidates
      .filter((d) => gain(d) > 0)
      .sort(
        (x, y) =>
          y.similarity - x.similarity ||
          gain(y) - gain(x) ||
          y.rating - x.rating ||
          x.price - y.price,
      );
    for (const candidate of ranked) {
      if (
        choices.some(
          (d) =>
            d.name === candidate.name &&
            d.restaurant_id === candidate.restaurant_id,
        )
      )
        continue;
      const { similarity, ...item } = candidate;
      choices.push({ ...item, goal });
      if (a.goal === "any" || choices.length === 3) break;
    }
  }
  return {
    original,
    revision: current.revision,
    total: current.total,
    eta_minutes: current.eta_minutes,
    choices,
  };
}
export function run(u, name, a) {
  if (name === "plan_meal") {
    const current = snapshot(u);
    const rules = u.memory?.rules || {};
    const cap = Math.min(
      u.profile.budget ?? Infinity,
      rules.budget ?? Infinity,
      a.budget ?? Infinity,
    );
    const eligible = (d) =>
      allowed(d, a) &&
      allowed(d, rules) &&
      matches(d, rules) &&
      !(d.eta_minutes > a.max_eta);
    check(
      current.items.every(eligible),
      "Review existing cart restrictions first",
    );
    const missing = [],
      items = [];
    const venues = new Map(
      restaurants
        .filter((r) => r.city === u.profile.city && r.is_open)
        .map((r) => [r.id, { name: r.name, travel: travel(r, u.profile) }]),
    );
    const pool = [];
    for (const d of dishes) {
      const venue = venues.get(d.restaurant_id);
      if (!venue || d.rating < a.min_rating || !allowed(d, u.profile)) continue;
      const item = {
        ...d,
        restaurant_name: venue.name,
        eta_minutes: d.prep_minutes + venue.travel,
      };
      if (eligible(item)) pool.push(item);
    }
    pool.sort(
      (x, y) =>
        x.price - y.price ||
        y.rating - x.rating ||
        x.eta_minutes - y.eta_minutes,
    );
    const counts = { ...u.cart };
    for (const part of a.lines) {
      const query = " " + part.query.toLowerCase() + " ";
      const picked = pool.find(
        (d) =>
          (" " + d.name.toLowerCase().split(" (")[0] + " ").includes(query) &&
          !(d.spice_level < part.min_spice || d.spice_level > part.max_spice),
      );
      if (!picked) missing.push(part.query);
      else {
        counts[picked.id] = (counts[picked.id] || 0) + part.quantity;
        check(counts[picked.id] <= 99, "Maximum quantity is 99");
        items.push({ ...picked, quantity: part.quantity });
      }
    }
    const revision = current.revision;
    if (missing.length)
      return {
        missing,
        items: [],
        total: null,
        eta_minutes: null,
        affordable: false,
        revision,
      };
    const total = items.reduce(
      (sum, d) => sum + d.quantity * d.price,
      current.total,
    );
    return {
      missing,
      items,
      total,
      revision,
      affordable: total <= cap,
      eta_minutes: Math.max(
        current.eta_minutes,
        ...items.map((d) => d.eta_minutes),
      ),
    };
  }
  if (name === "suggest_now") {
    const period = mealPeriod();
    const base = (name) => name.split(" (")[0];
    const familiar = new Set(
      u.orders
        .filter((o) => !o.cancelled)
        .slice(0, 5)
        .flatMap((o) => o.items.map((d) => base(d.name))),
    );
    const rules = u.memory?.rules || {};
    const cap =
      Math.min(
        a.budget ?? Infinity,
        u.profile.budget ?? Infinity,
        rules.budget ?? Infinity,
      ) - snapshot(u).total;
    const candidates = [];
    for (const restaurant of restaurants) {
      if (!restaurant.is_open || restaurant.city !== u.profile.city) continue;
      const { dishes } = run(u, "get_menu", {
        ...a,
        restaurant_id: restaurant.id,
        max_price: cap,
      });
      for (const dish of dishes) {
        if (u.cart[dish.id]) continue;
        const timely = period.match.test(dish.name),
          repeat = familiar.has(base(dish.name));
        const rank =
          (timely ? 2 : 0) +
          (repeat ? 1 : 0) +
          dish.rating -
          dish.eta_minutes / 60;
        const reason = repeat
          ? "Ordered before"
          : timely
            ? period.label + " pick"
            : dish.eta_minutes + " min away";
        candidates.push({
          rank,
          dish: { ...dish, reason, restaurant_name: restaurant.name },
        });
      }
    }
    const choices = [];
    for (const { dish } of candidates.sort(
      (a, b) => b.rank - a.rank || a.dish.price - b.dish.price,
    )) {
      if (choices.every((d) => base(d.name) !== base(dish.name)))
        choices.push(dish);
      if (choices.length === 3) break;
    }
    return { period: period.label, choices };
  }
  if (name === "compare_swaps") return compareSwaps(u, a);
  const p = u.profile,
    location = { city: p.city, address: p.address };
  if (name === "get_menu" || name === "search_restaurants") {
    const results = [];
    for (const r of restaurants) {
      if (
        !r.is_open ||
        r.city !== p.city ||
        (a.city && a.city !== p.city) ||
        (a.restaurant_id && r.id !== a.restaurant_id) ||
        (a.cuisine &&
          !r.cuisine.toLowerCase().includes(a.cuisine.toLowerCase())) ||
        (name === "search_restaurants" && r.rating < a.min_rating)
      )
        continue;
      const t = travel(r, p);
      const menu = dishes
        .filter(
          (d) =>
            d.restaurant_id === r.id &&
            allowed(d, u.memory?.rules || {}) &&
            matches(
              { ...d, eta_minutes: d.prep_minutes + t },
              u.memory?.rules,
            ) &&
            allowed(d, p) &&
            allowed(d, a) &&
            d.price <=
              Math.min(
                p.budget ?? Infinity,
                u.memory?.rules?.budget ?? Infinity,
                a.max_price ?? Infinity,
              ) &&
            !(
              d.prep_minutes + t > a.max_eta ||
              d.spice_level < a.min_spice ||
              d.spice_level > a.max_spice ||
              (name === "get_menu" && d.rating < a.min_rating)
            ) &&
            (a.dish_only ? [d.name] : [r.name, r.cuisine, d.name]).some((x) =>
              x.toLowerCase().includes(a.query?.toLowerCase() || ""),
            ),
        )
        .map((d) => ({ ...d, eta_minutes: d.prep_minutes + t }));
      if (name === "get_menu")
        return { dishes: menu.sort((a, b) => b.rating - a.rating) };
      if (menu.length)
        results.push({
          ...r,
          travel_minutes: t,
          eta_minutes: Math.min(...menu.map((d) => d.eta_minutes)),
          min_price: Math.min(...menu.map((d) => d.price)),
        });
    }
    check(
      name !== "get_menu",
      "Restaurant closed, unknown or outside delivery area",
    );
    return { restaurants: results.sort((a, b) => b.rating - a.rating) };
  }
  if (name === "add_to_cart") {
    check(
      a.expected_revision === undefined ||
        a.expected_revision === (u.revision || 0),
      "Cart changed. Check your cart and try again.",
    );
    check(byId.has(a.dish_id), "Unknown dish");
    const next = { ...u.cart };
    if (a.replace_id) {
      check(next[a.replace_id], "Missing item to replace");
      delete next[a.replace_id];
    }
    const n =
      a.quantity && a.mode === "add"
        ? (next[a.dish_id] || 0) + a.quantity
        : a.quantity;
    check(n <= 99, "Maximum quantity is 99");
    if (n) next[a.dish_id] = n;
    else delete next[a.dish_id];
    if (a.additional_items) {
      check(
        n > 0 && a.mode === "add" && !a.replace_id,
        "A batch requires positive additions only",
      );
      for (const item of a.additional_items) {
        check(byId.has(item.dish_id), "Unknown dish");
        const count = (next[item.dish_id] || 0) + item.quantity;
        check(count <= 99, "Maximum quantity is 99");
        next[item.dish_id] = count;
      }
    }
    const result = snapshot({
      ...u,
      cart: next,
      revision: (u.revision || 0) + 1,
    });
    if (n) {
      enforceChatLimits(result, u.memory?.rules);
      check(
        result.items.every((d) => allowed(d, a)),
        "Diet or allergen conflict",
      );
      check(!(result.total > a.budget), "This exceeds your requested budget");
    }
    u.cart = next;
    u.revision = result.revision;
    u.pending = null;
    return result;
  }
  if (name === "order_history")
    return { orders: u.orders.slice(0, 20).map(status) };
  if (a.order_id) {
    const o = u.orders.find((o) => o.order_id === a.order_id);
    check(o, "Order not found");
    if (name === "cancel_order") {
      check(
        ["PLACED", "ACCEPTED"].includes(status(o).status),
        "Too late to cancel",
      );
      o.cancelled = true;
    }
    return status(o);
  }
  const c = snapshot(u);
  if (name === "view_cart") return c;
  enforceChatLimits(c, u.memory?.rules);
  check(c.items.length, "Cart is empty");
  const challenge = () => ({
    confirmation_id: randomUUID(),
    expires_at: Date.now() + 300000,
  });
  if (name === "preview_order") {
    u.pending = challenge();
    return {
      ...c,
      ...location,
      ...u.pending,
      requires_double_confirmation: c.total > 2000,
    };
  }
  check(
    name === "place_order" &&
      u.pending?.confirmation_id === a.confirmation_id &&
      u.pending.expires_at > Date.now(),
    "Invalid or expired confirmation. Preview again.",
  );
  if (c.total > 2000 && !u.pending.second) {
    u.pending = { ...challenge(), second: true };
    return {
      requires_second_confirmation: true,
      total: c.total,
      confirmation_id: u.pending.confirmation_id,
    };
  }
  const o = {
    ...c,
    ...location,
    order_id: randomUUID(),
    created_at: Date.now(),
  };
  u.orders.unshift(o);
  u.memory = {};
  u.cart = {};
  u.revision = (u.revision || 0) + 1;
  u.pending = null;
  return {
    order: status(o),
    requires_second_confirmation: false,
    total: c.total,
  };
}
function enforceChatLimits(cart, rules) {
  if (!rules) return;
  check(!(cart.total > rules.budget), "This exceeds your requested budget");
  check(
    cart.items.every((d) => allowed(d, rules) && matches(d, rules)),
    "This conflicts with your active chat preferences. Review them or start a new chat.",
  );
}
