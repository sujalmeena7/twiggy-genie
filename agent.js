import { restaurants, allowed } from "./commerce.js";
import dishes from "./data/twiggy_genie_v1/dishes.json" with { type: "json" };
const names = [
  ...new Set(
    dishes.map((d) =>
      d.name
        .split(" (")[0]
        .toLowerCase()
        .replace(/^hyderabadi /, ""),
    ),
  ),
].sort((a, b) => b.length - a.length);
const answer = (text, kind, ...extra) => ({ text, kind, ...extra[0] });
const ask = (q) => answer(q, "clarify");
const words = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ten: 10,
  do: 2,
  teen: 3,
  ek: 1,
};
function constraints(t, prior) {
  const result = { ...prior };
  const budget =
    t.match(
      /(?:under|below|within|budget(?: of)?|up to|max|less than|₹|rs\.?)\s*₹?\s*(\d+)(?!\d|\s*min)/,
    ) || t.match(/(\d+)\s*(?:rupees|ke andar)/);
  if (budget)
    result.budget =
      Number(budget[1]) - (/under|below|less than/.test(budget[0]) ? 1 : 0);
  const eta = t.match(/(\d+)\s*min/);
  if (eta) result.max_eta = +eta[1];
  if (/\bjain\b/.test(t)) result.diet = "jain";
  else if (
    result.diet !== "jain" &&
    /\bveg(etarian)?\b/.test(t.replace(/non[ -]?veg/g, ""))
  )
    result.diet = "veg";
  const exclude = new Set(result.allergens || []);
  for (const m of t.matchAll(
    /\b(tree[ _-]?nuts?|peanuts?|nuts?|soy|soya|gluten|dairy|milk|egg[s]?|shellfish|wheat)\b/g,
  )) {
    if (
      /without|allerg|avoid|\bno\b|free|exclude|mat dal|bina/.test(
        t.slice(Math.max(0, m.index - 36), m.index + m[0].length + 10),
      )
    )
      exclude.add(m[0]);
  }
  result.allergens = [...exclude];
  return result;
}
export async function respond(input, u, call) {
  const t = input
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .trim()
    .replaceAll("biryanis", "biryani");
  const m = u.memory,
    p = u.profile;
  const pending = m.confirm;
  delete m.confirm;
  if (
    /^(yes|yes please|confirm|confirm order|yes place it|haan|ha|place it)$/.test(
      t,
    )
  ) {
    if (!pending || pending !== u.pending?.confirmation_id)
      return ask(
        "I need a current preview. Would you like to review your cart?",
      );
    const r = await call("place_order", { confirmation_id: pending });
    if (r.requires_second_confirmation) {
      m.confirm = r.confirmation_id;
      return answer(
        "This is above ₹2,000. Confirm again to place the ₹" +
          r.total +
          " order?",
        "confirm",
      );
    }
    u.memory = {};
    return answer("Order placed! I’ll track it here.", "placed", {
      order: r.order,
    });
  }
  if (/^(no|no thanks|stop|cancel|nahi)$/.test(t))
    return answer("Nothing placed. Your cart is unchanged.", "stopped");
  if (/^(track|where|cancel order|cancel my order|order status)/.test(t)) {
    const o = (await call("order_history")).orders[0];
    if (!o) return answer("No orders to track yet.", "empty");
    const order = await call(
      t.startsWith("cancel") ? "cancel_order" : "track_order",
      { order_id: o.order_id },
    );
    return answer(
      "Your latest order is " +
        order.status.toLowerCase().replaceAll("_", " ") +
        ".",
      "tracking",
      { order },
    );
  }
  const cart = await call("view_cart");
  const last = cart.items.at(-1);
  const preview = async () => {
    if (m.rules) {
      const current = await call("view_cart");
      if (
        current.items.some((d) => !allowed(d, m.rules)) ||
        current.total > m.rules.budget
      )
        return answer(
          "The cart conflicts with your current limits. Remove the conflicting items first.",
          "refuse",
        );
    }
    const r = await call("preview_order");
    m.confirm = r.confirmation_id;
    return answer(
      r.items
        .map((d) => d.quantity + " × " + d.name + " from " + d.restaurant_name)
        .join("\n") +
        "\n₹" +
        r.total +
        " total · " +
        r.eta_minutes +
        " min · " +
        (r.address ? r.address + ", " : "") +
        r.city +
        (r.requires_double_confirmation
          ? "\nAbove ₹2,000, so I’ll ask twice."
          : "") +
        "\nPlace this order?",
      "preview",
    );
  };
  if (
    /^(checkout|check out|place order|review|preview|view cart|show my cart)/.test(
      t,
    )
  )
    return last ? preview() : ask("Your cart is empty. What would you like?");
  if (/^(clear cart|empty cart|start over)/.test(t)) {
    for (const d of cart.items)
      await call("add_to_cart", { dish_id: d.id, quantity: 0 });
    u.memory = {};
    return answer("Your cart is clear.", "empty");
  }
  const rules = (m.rules = constraints(t, m.rules));
  const qty = t
    .replace(
      /\d(?:\.\d)?\+?\s*(stars?|rated)|(?:under|below|within|budget|₹|rs\.?)\s*\d+/g,
      "",
    )
    .match(
      /\b(\d{1,2}|two|three|four|five|one|ten|ek|teen|do)\b(?!\s*(?:min|rupees|ke andar))/,
    )?.[1];
  let quantity = Number(words[qty] || qty || 1);
  const add = async (d, n, replace_id, mode = "add") => {
    await call("add_to_cart", {
      dish_id: d.id,
      quantity: n,
      replace_id,
      mode,
      budget: rules.budget,
      diet: rules.diet,
      allergens: rules.allergens,
    });
    return preview();
  };
  const target =
    cart.items.find((d) =>
      d.name
        .toLowerCase()
        .split(" ")
        .some((w) => w.length > 3 && t.includes(w)),
    ) || last;
  if (/^(remove|delete)/.test(t)) {
    if (!target) return ask("Which dish would you like first?");
    await call("add_to_cart", { dish_id: target.id, quantity: 0 });
    return cart.items.length > 1
      ? preview()
      : answer("Removed " + target.name + ". Your cart is empty.", "empty");
  }
  if (
    /^(make (it|that)|change quantity|double it|just one|do kar do)/.test(t) &&
    !t.includes("spicy")
  ) {
    if (!last || (!qty && !t.includes("double")))
      return ask("Which dish and quantity would you like?");
    return add(
      last,
      t.includes("double") ? last.quantity * 2 : quantity,
      undefined,
      "set",
    );
  }
  if (/usual|reorder|last order|same again/.test(t)) {
    const o = (await call("order_history")).orders.find(
      (o) => o.status !== "CANCELLED",
    );
    if (!o) return ask("No previous order yet. Which dish sounds good?");
    if (last)
      return ask("You have items in your cart. Clear it before reordering?");
    if (o.items.length !== 1)
      return ask(
        "Your last order had several dishes. Which would you like again?",
      );
    return add(o.items[0], o.items[0].quantity);
  }
  if (
    m.options?.length &&
    /^(?:add |order |the )?(first|second|third|1|2|3)(?: one)?$/.test(t)
  ) {
    const i =
      { first: 0, second: 1, third: 2 }[t.match(/first|second|third/)?.[0]] ??
      quantity - 1;
    const d = m.options[i];
    return d ? add(d, 1) : ask("Which listed dish do you want?");
  }
  const swap = /swap|replace|less spicy|milder/.test(t) && target;
  if (swap) quantity = target.quantity;
  const phrase = swap ? t.split(/ for | with /).at(-1) : t;
  const restaurant = restaurants.find((r) => t.includes(r.name.toLowerCase()));
  if (/pizza|burger|sushi|pasta|momos?|vegan/.test(t))
    return answer(
      "I can’t verify that request on this menu. Would you like to browse other dishes?",
      "alternative",
    );
  const query =
    restaurant?.name ||
    names.find((n) => phrase.includes(n)) ||
    phrase.match(
      /\b(dosa|paneer|biryani|noodles|chicken|idli|rice|prawn|salad|chaat|paratha|mutton|brownie|fish|roll|dessert|chinese|street food|south indian|north indian|seafood|healthy|dal|khichdi|vada|pav|rasmalai|egg|puri|upma|custard|bhature)\b/,
    )?.[0];
  if (!restaurant && /\bfrom [a-z ]+ \d+/.test(t))
    return answer(
      "I couldn’t find that restaurant in the catalogue. Would you like nearby alternatives?",
      "alternative",
    );
  if (restaurant && !/\b(for|order|add) \d+ /.test(t)) quantity = 1;
  if (
    !query &&
    !swap &&
    !/spicy|teekha|tikha|light|lunch|dinner|breakfast|snack|meal|food|jain|vegetarian|surprise|quick|cheap|budget|kuch|under|sweet|recommend|popular|best rated|fastest/.test(
      t,
    )
  )
    return ask("What sounds good, a specific dish or a cuisine?");
  const max = Math.min(rules.budget ?? Infinity, p.budget ?? Infinity);
  if (
    quantity > 1 &&
    query &&
    !restaurant &&
    Math.min(
      ...dishes
        .filter((d) => d.name.toLowerCase().includes(query))
        .map((d) => d.price),
    ) *
      quantity >
      max &&
    dishes.some((d) => d.name.toLowerCase().includes(query))
  ) {
    const high = dishes.some(
      (d) => d.name.toLowerCase().includes(query) && d.price * quantity > 2000,
    );
    return answer(
      "That quantity exceeds ₹" +
        max +
        ". " +
        (high ? "Orders above ₹2,000 also need a second confirmation. " : "") +
        "Would you like fewer portions?",
      "budget",
    );
  }
  const filters = {
    query: query || (/sweet/.test(t) ? "dessert" : undefined),
    diet: rules.diet,
    allergens: rules.allergens,
    max_eta: rules.max_eta,
  };
  if (Number.isFinite(max))
    filters.max_price = Math.max(
      0,
      Math.floor(
        (max - cart.total + (swap ? target.price * quantity : 0)) / quantity,
      ),
    );
  if (/less spicy|milder/.test(t) && target) {
    if (target.spice_level === 1)
      return answer(
        "That dish is already at the mildest spice level.",
        "alternative",
      );
    filters.max_spice = target.spice_level - 1;
  } else if (/mild|not spicy|no spice|less spicy/.test(t))
    filters.max_spice = 2;
  else if (/spicy|teekha|tikha/.test(t)) filters.min_spice = 4;
  const rating = t.match(/(\d(?:\.\d)?)\+?\s*(?:stars?|rated)/);
  if (rating) filters.min_rating = Number(rating[1]);
  const { restaurants: rs } = await call("search_restaurants", filters);
  const options = [];
  for (const r of rs.slice(0, 5)) {
    const { dishes } = await call("get_menu", {
      ...filters,
      restaurant_id: r.id,
    });
    for (const d of dishes)
      if (!swap || d.id !== target.id)
        options.push({ ...d, restaurant_name: r.name });
  }
  if (!options.length) {
    m.options = [];
    const fallback = { ...filters };
    delete fallback.query;
    if (query && !swap) {
      const nearby = await call("search_restaurants", fallback);
      for (const r of nearby.restaurants.slice(0, 2)) {
        const menu = await call("get_menu", {
          ...fallback,
          restaurant_id: r.id,
        });
        if (menu.dishes[0])
          m.options.push({ ...menu.dishes[0], restaurant_name: r.name });
      }
    }
    return answer(
      "No matching " +
        (query || "dish") +
        " in " +
        p.city +
        " fits your limits at open restaurants. " +
        (m.options.length
          ? "Would you like one of these alternatives?"
          : "Which dish would you like to try next?"),
      "alternative",
      { options: m.options },
    );
  }
  options.sort((a, b) =>
    /cheap|budget/.test(t)
      ? a.price - b.price
      : /quick|fast/.test(t)
        ? a.eta_minutes - b.eta_minutes
        : /light/.test(t)
          ? a.spice_level - b.spice_level
          : b.rating - a.rating || a.price - b.price,
  );
  m.options = options.slice(0, 3);
  if (
    !swap &&
    /^(show|find|suggest|recommend|browse|what|surprise|explore|give me options)/.test(
      t,
    )
  )
    return answer(
      "Here are my picks in " + p.city + ". Which one would you like?",
      "options",
      { options: m.options },
    );
  return add(options[0], quantity, swap ? target.id : undefined);
}
