import { parseMeal, fitPortions } from "./meal.js";
import { restaurants, allowed } from "./commerce.js";
import {
  constraints,
  budgetOnly,
  normalize,
  quantityOf,
  ratingPattern,
  matches,
  exclusions,
  isInjection,
} from "./language.js";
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
const answer = (text, kind, extra) => ({ text, kind, ...extra });
const ask = (q) => answer(q, "clarify");
const approval =
  /^(yes|yes please|confirm|confirm order|yes place it|haan|haan kar do|ha|place it)$/;
const selection =
  /^(?:(?:use swap|choose|the|use|pick|add) )?(first|second|third|1|2|3)(?: one)?$/;
export function answersPrompt(input) {
  const t = normalize(input);
  return (
    approval.test(t) ||
    selection.test(t) ||
    t === "add meal" ||
    t === "fit my budget"
  );
}
export async function respond(input, u, call, planner = async () => ({})) {
  const t = normalize(input);
  const m = u.memory,
    p = u.profile;
  const priorMeal = m.meal;
  delete m.meal;
  const pending = m.confirm;
  const comparison = m.comparison;
  delete m.comparison;
  delete m.confirm;
  if (isInjection(t))
    return answer(
      "I won’t bypass your limits or checkout approval. What would you like to eat?",
      "refuse",
    );
  if (
    /\b(ab|kuch|mujhe|chahiye|bina|andar|dikhao|kar do|wala|nahi|batao|haan)\b/.test(
      t,
    )
  )
    m.hindi = true;

  if (approval.test(t)) {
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
  if (
    /^(no|no thanks|stop|cancel|nahi)$|\b(?:don['’]?t|do not|never)\s+(?:place|add|order|buy|remove|confirm)|(?:add|order) mat (?:kar|karo)/.test(
      t,
    )
  )
    return answer("Nothing placed. Your cart is unchanged.", "stopped");
  if (
    /^(?:track(?: my order)?|where(?: is|'s) my order|cancel (?:my )?order|order status)$/.test(
      t,
    )
  ) {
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
  if (
    /^(?:(?:show|view|see|read)(?: me)?|what was|what's|tell me about|what is) (?:my |the )?(?:last|previous|latest) order$|^(?:my )?order history$/.test(
      t,
    )
  ) {
    const { orders } = await call("order_history");
    const order = orders[0];
    if (!order) return answer("No orders yet.", "empty");
    return answer(
      "Your last order was " +
        order.items.map((d) => d.quantity + " × " + d.name).join(", ") +
        ".",
      "tracking",
      { order },
    );
  }
  const cart = await call("view_cart");
  const last = cart.items.at(-1);
  if (
    /^(suggest (?:a meal for )?(?:right )?now|what should i eat (?:right )?now|abhi kya khau|picks for now)$/.test(
      t,
    )
  ) {
    const { period, choices } = await call("suggest_now");
    m.options = choices;
    m.seen = choices.map((d) => d.id);
    m.servings = 1;
    delete m.query;
    delete m.spice;
    if (!choices.length)
      return answer(
        "No open menu matches your remaining budget and preferences right now.",
        "alternative",
      );
    return answer(
      period + " picks in " + p.city + ". Which one would you like?",
      "options",
      { options: choices },
    );
  }
  const preview = async () => {
    if (m.rules) {
      const current = await call("view_cart");
      if (
        current.items.some(
          (d) => !allowed(d, m.rules) || !matches(d, m.rules),
        ) ||
        current.total > m.rules.budget
      )
        return answer(
          "The cart conflicts with your current limits. Remove the conflicting items first.",
          "refuse",
        );
    }
    const r = await call("preview_order");
    m.confirm = r.confirmation_id;
    const cap = Math.min(p.budget ?? Infinity, m.rules?.budget ?? Infinity);
    const checks = {
      revision: r.revision,
      total: r.total,
      minutes: r.eta_minutes,
      budget: Number.isFinite(cap) ? cap : null,
      deadline: m.rules?.max_eta ?? null,
      excluded: [...new Set([...p.allergens, ...(m.rules?.allergens || [])])],
      diet: [p.diet, m.rules?.diet].filter((x) => x && x !== "nonveg"),
    };
    return answer(
      r.items
        .map(
          (d) =>
            d.quantity +
            " × " +
            d.name +
            " from " +
            d.restaurant_name +
            " · ₹" +
            d.price * d.quantity,
        )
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
        (m.hindi ? "\nOrder place karun?" : "\nPlace this order?"),
      "preview",
      { checks },
    );
  };
  if (
    /^(checkout|check out|place order|review(?: my cart)?|preview|view cart|show my cart|cart dikhao)$/.test(
      t,
    )
  )
    return last ? preview() : ask("Your cart is empty. What would you like?");
  if (/^(clear cart|empty cart|start over)$/.test(t)) {
    for (const d of cart.items)
      await call("add_to_cart", { dish_id: d.id, quantity: 0 });
    u.memory = {};
    return answer("Your cart is clear.", "empty");
  }
  const budgetEdit = budgetOnly(t);
  const compareRequest = t.match(/^compare swaps(?: for item (\d+))?$/);
  const improve = t.match(/\b(cheaper|faster|cheap|quick|milder)\b/);
  const choose = t.match(selection);
  if (choose && (comparison || t.startsWith("use swap"))) {
    const idx =
      { first: 0, second: 1, third: 2 }[choose[1]] ?? Number(choose[1]) - 1;
    const option = comparison?.choices[idx];
    if (!option || comparison.revision !== cart.revision)
      return ask(
        "Those choices are out of date. Which item should I compare again?",
      );
    await call("add_to_cart", {
      dish_id: option.id,
      replace_id: comparison.original.id,
      quantity: comparison.original.quantity,
      expected_revision: comparison.revision,
    });
    return preview();
  }
  const more = /^(show more options|aur options dikhao)$/.test(t);
  const editing =
    !!compareRequest ||
    budgetEdit ||
    more ||
    /^(remove|delete|make (it|that)|change quantity|double it|just one|two kar do|first|second|third|my usual|reorder|same again|isko|ise)\b/.test(
      t,
    );
  const fit = t === "fit my budget";
  if (fit && !priorMeal?.smaller)
    return ask("Which dishes and budget should I check together?");
  const resume = priorMeal && (budgetEdit || t === "add meal" || fit);
  if (t === "add meal" && !priorMeal)
    return ask("Which dishes would you like in a fresh meal?");
  if (resume && priorMeal.revision !== cart.revision)
    return ask("Your cart changed. Which dishes should I check again?");
  const meal = fit
    ? { ...priorMeal, lines: priorMeal.smaller, browse: true }
    : resume
      ? priorMeal
      : parseMeal(t, names);
  const plan = editing || choose || meal ? {} : await planner(input, m.query);
  if (choose && !m.options?.length)
    return ask("Which dish would you like? Please request a fresh list.");
  const rules = constraints(t, m.rules, plan);
  if (
    rules.budget !== undefined &&
    (!Number.isSafeInteger(rules.budget) || rules.budget > 1000000)
  )
    return ask("What budget should I use, up to ₹10,00,000?");
  m.rules = rules;
  const max = Math.min(rules.budget ?? Infinity, p.budget ?? Infinity);
  let budgetMessage = "";
  if (budgetEdit && !meal) {
    budgetMessage =
      rules.budget > max
        ? m.hindi
          ? "Profile mein limit ₹" +
            max +
            " hai. Isse badhane ke liye Preferences mein budget badlo."
          : "Your saved limit is ₹" +
            max +
            ". Change it in Preferences to spend more."
        : m.hindi
          ? "Is order ka budget ab ₹" + max + " hai."
          : "Your budget for this order is now ₹" + max + ".";
    if (last) {
      const left = max - cart.total;
      const summary = m.hindi
        ? "Cart ka total ₹" + cart.total + " hai. "
        : "Your cart totals ₹" + cart.total + ". ";
      const balance =
        left < 0
          ? m.hindi
            ? "Budget se ₹" +
              -left +
              " zyada hai. Quantity kam karo ya koi item hatao."
            : "You’re ₹" +
              -left +
              " over budget. Reduce a quantity or remove an item."
          : m.hindi
            ? "₹" + left + " bache hain."
            : "You have ₹" + left + " left.";
      return answer(budgetMessage + "\n" + summary + balance, "budget", {
        remaining: left,
      });
    }
    if (!m.options?.length)
      return answer(
        budgetMessage +
          (m.hindi ? " Kya khana chahoge?" : " What would you like to eat?"),
        "budget",
        { remaining: max },
      );
  }
  const { positive, excluded } = exclusions(t, rules.excluded);
  rules.excluded = excluded;
  if (
    (/\b(?:allergic|allergies|allergy|intoleran(?:ce|t)|se allergy)\b/.test(
      t,
    ) &&
      !constraints(t).allergens.length) ||
    (/\b(?:sesame|til|mustard|celery|fish|sulphites?|sulfites?)\b/.test(t) &&
      /allerg|intoleran|avoid|without|\bno\b|free|bina/.test(t))
  ) {
    rules.unverified = true;
    return ask(
      "I can only check menu labels for peanuts, tree nuts, dairy, egg, shellfish, soy and gluten. Which of these should I exclude?",
    );
  }
  if (rules.unverified) {
    if (
      !/^(?:peanuts?|groundnuts?|nuts?|tree[ _-]?nuts?|milk|dairy|lactose|egg[s]?|soy[a]?|gluten|wheat|shellfish)$/.test(
        t,
      )
    )
      return ask(
        "Your allergy is still unverified. Which listed allergen should I exclude?",
      );
    rules.allergens = [
      ...new Set([...rules.allergens, ...constraints("avoid " + t).allergens]),
    ];
    delete rules.unverified;
    return ask(
      "I’ve saved that exclusion for this chat. What would you like to eat?",
    );
  }
  const conflicts = cart.items.filter((d) => !allowed(d, rules));
  if (conflicts.length && !/^(?:remove|delete|swap|replace)\b/.test(t)) {
    delete m.options;
    return ask(
      "Your new dietary limits conflict with " +
        conflicts.map((d) => d.name).join(", ") +
        ". Checkout is blocked. Which item should I remove or replace?",
    );
  }
  const qty = quantityOf(t);
  let quantity =
    qty || ((budgetEdit || more) && m.servings) || plan.servings || 1;
  if (!more) m.seen = [];
  const addMeal = async (items) => {
    const [first, ...additional_items] = items.map((d) => ({
      dish_id: d.id,
      quantity: d.quantity,
    }));
    await call("add_to_cart", {
      ...first,
      additional_items,
      expected_revision: cart.revision,
      budget: rules.budget,
      diet: rules.diet,
      allergens: rules.allergens,
    });
    return preview();
  };
  if (meal) {
    delete m.query;
    delete m.options;
    delete m.servings;
    delete m.minRating;
    if (meal.question) return ask(meal.question);
    if (cart.items.some((d) => !allowed(d, rules) || !matches(d, rules)))
      return ask(
        "Your current cart conflicts with those limits. Which item should I remove?",
      );
    const r = await call("plan_meal", {
      lines: meal.lines,
      min_rating: meal.min_rating,
      diet: rules.diet,
      allergens: rules.allergens,
      budget: rules.budget,
      max_eta: rules.max_eta,
    });
    if (r.missing.length)
      return answer(
        "I couldn’t match " +
          r.missing.join(", ") +
          " within your preferences. Nothing added. Which dishes should I try together?",
        "alternative",
      );
    const summary =
      r.items
        .map((d) => d.quantity + " × " + d.name + " · ₹" + d.price * d.quantity)
        .join("\n") +
      "\n₹" +
      r.total +
      " total" +
      (cart.total ? " including your cart" : "") +
      " · " +
      r.eta_minutes +
      " min.";
    if (!r.affordable || budgetEdit || (meal.browse && t !== "add meal")) {
      m.meal = {
        lines: meal.lines,
        min_rating: meal.min_rating,
        browse: meal.browse,
        revision: cart.revision,
      };
      if (!r.affordable) {
        const smaller = fitPortions(meal.lines, r, max);
        if (smaller) m.meal.smaller = smaller.lines;
        return answer(
          summary +
            "\nThe lowest total is ₹" +
            (r.total - max) +
            " above your ₹" +
            max +
            " limit. Nothing added." +
            (smaller
              ? "\nKeep every dish for ₹" +
                smaller.total +
                " by reducing " +
                smaller.changes.join(" and ") +
                "."
              : " Would you like to change the dishes or budget?"),
          "budget",
          smaller ? { fitTotal: smaller.total } : {},
        );
      }
      return answer(
        summary + "\nNothing added yet. Add this meal to your cart?",
        "meal",
      );
    }
    return addMeal(r.items);
  }
  const add = async (d, n, replace_id, mode = "add") => {
    if (!matches(d, rules) || !allowed(d, rules))
      return answer(
        "That choice conflicts with your latest preferences. Would you like fresh suggestions?",
        "refuse",
      );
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
  const targetPhrase = t.includes("instead of")
    ? t.split("instead of").at(-1)
    : t.split(/ for | with | ki jagah /)[0];
  const targetWords =
    targetPhrase
      .replace(/\b(dosa|idli|brownie|roll|vada|paratha)s\b/g, "$1")
      .match(/[a-z]+/g) || [];
  const scored = cart.items.map((item) => ({
    item,
    score: item.name
      .toLowerCase()
      .split(" (")[0]
      .split(" ")
      .filter((w) => w.length > 2 && targetWords.includes(w)).length,
  }));
  const best = Math.max(0, ...scored.map((x) => x.score));
  const targets = scored
    .filter((x) => best && x.score === best)
    .map((x) => x.item);
  const target =
    targets.length === 1
      ? targets[0]
      : cart.items.length === 1
        ? last
        : undefined;
  if (
    !compareRequest &&
    /swap|replace|ki jagah|instead of/.test(t) &&
    !targets.length &&
    !/^(?:(?:swap|replace)\s+)?(?:it|this|that|this dish|this item|isko|ise)$/.test(
      targetPhrase.trim(),
    )
  )
    return ask(
      "I couldn’t match that item in your cart. Which dish should I replace?",
    );
  if (
    compareRequest ||
    (last &&
      improve &&
      !/^(order|add|get me)\b/.test(t) &&
      !/^swap .*less spicy/.test(t))
  ) {
    const selected = compareRequest?.[1]
      ? cart.items[Number(compareRequest[1]) - 1]
      : target;
    if (!selected)
      return ask(
        cart.items.length
          ? "Which cart item should I compare?"
          : "What would you like to add first?",
      );
    const goal = compareRequest
      ? "any"
      : improve[1] === "cheap"
        ? "cheaper"
        : improve[1] === "quick"
          ? "faster"
          : improve[1];
    const result = await call("compare_swaps", { dish_id: selected.id, goal });
    m.options = [];
    if (!result.choices.length)
      return answer(
        "I couldn’t find a matching replacement within your limits. Your cart is unchanged.",
        "alternative",
      );
    m.comparison = result;
    return answer(
      "Here’s how replacing " +
        selected.quantity +
        " × " +
        selected.name +
        " would change your order.",
      "comparison",
      { comparison: result },
    );
  }
  if (/^(remove|delete)/.test(t)) {
    if (
      !target ||
      (!targets.length && !/^(remove|delete) (it|that|this)$/.test(t))
    )
      return ask("Which dish would you like first?");
    if (qty && qty > target.quantity)
      return ask(
        "There are only " +
          target.quantity +
          " in the cart. How many should I remove?",
      );
    const remaining = qty ? target.quantity - qty : 0;
    await call("add_to_cart", {
      dish_id: target.id,
      quantity: remaining,
      mode: "set",
    });
    if (remaining) return preview();
    return cart.items.length > 1
      ? preview()
      : answer("Removed " + target.name + ". Your cart is empty.", "empty");
  }
  if (
    /^(make |set |change quantity|double |just one|two kar do|(?:isko|ise|ab) (?:two|teen|ek|\d+))/.test(
      t,
    ) &&
    !t.includes("spicy")
  ) {
    if (
      !target ||
      (!targets.length &&
        !/^(make (it|that)|change quantity|double it|just one|two kar do|isko|ise|ab )/.test(
          t,
        )) ||
      (!qty && !t.includes("double"))
    )
      return ask("Which dish and quantity would you like?");
    return add(
      target,
      t.includes("double") ? target.quantity * 2 : quantity,
      undefined,
      "set",
    );
  }
  if (
    /^(?:my usual|reorder\b|same again|(?:order|get me) (?:my |the )?(?:usual|last order)\b)/.test(
      t,
    )
  ) {
    const o = (await call("order_history")).orders.find(
      (o) => o.status !== "CANCELLED",
    );
    if (!o) return ask("No previous order yet. Which dish sounds good?");
    if (last)
      return ask("You have items in your cart. Clear it before reordering?");
    if (o.items.length > 1) return addMeal(o.items);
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
    return d ? add(d, m.servings || 1) : ask("Which listed dish do you want?");
  }
  const replace = /swap|replace|ki jagah|instead of/.test(t);
  if ((replace || (/less spicy|milder/.test(t) && last)) && !target)
    return ask("Which cart item would you like to change?");
  const swap = (replace || /less spicy|milder/.test(t)) && target;
  if (swap) quantity = target.quantity;
  const phrase = (
    swap
      ? positive
          .split("instead of")[0]
          .split(/ for | with | ki jagah /)
          .at(-1)
      : positive
  ).replace(/\b(?:egg|milk|dairy|peanuts?)[ -]free\b/g, "");
  const restaurant = restaurants.find(
    (r) =>
      (t + " ").includes(r.name.toLowerCase() + " ") ||
      t.endsWith(r.name.toLowerCase()),
  );
  const dishPhrase = restaurant
    ? phrase.replace(restaurant.name.toLowerCase(), "")
    : phrase;
  if (/pizza|burger|sushi|pasta|momos?|vegan/.test(t))
    return answer(
      "I can’t verify that request on this menu. Would you like to browse other dishes?",
      "alternative",
    );
  const cuisine = dishPhrase.match(
    /\b(south indian|north indian|street food|healthy|chinese|seafood|desserts?)\b/,
  )?.[0];
  const requestedDish =
    names.find((n) => dishPhrase.includes(n)) ||
    dishPhrase
      .replace(cuisine || "", "")
      .match(
        /\b(dosa|paneer|biryani|noodles|chicken|idli|rice|prawn|salad|chaat|paratha|mutton|brownie|fish|roll|dessert|chinese|street food|south indian|north indian|seafood|healthy|dal|khichdi|vada|pav|rasmalai|egg|puri|upma|custard|bhature)\b/,
      )?.[0];
  const explicit = restaurant?.name || requestedDish || cuisine;
  const refining =
    budgetEdit ||
    more ||
    /cheaper|faster|instead|actually|budget|under|below|within|ke andar|se kam|wahi|aur sasta|mild|less spicy|nahi/.test(
      t,
    ) ||
    plan.action === "refine";
  const previous =
    refining && !swap && !excluded.some((w) => m.query?.includes(w))
      ? m.query
      : undefined;
  const modelQuery = plan.query?.toLowerCase().trim();
  const known =
    (modelQuery &&
      dishes.some((d) => d.name.toLowerCase().includes(modelQuery))) ||
    (modelQuery &&
      restaurants.some((r) => r.cuisine.toLowerCase() === modelQuery));
  const query =
    explicit ||
    previous ||
    (known && !excluded.some((w) => modelQuery.includes(w))
      ? modelQuery
      : undefined);

  if (replace && !query && !/less spicy|milder|something else|kuch aur/.test(t))
    return ask("What should I replace it with?");
  if (!restaurant && /\bfrom [a-z ]+ \d+/.test(t))
    return answer(
      "I couldn’t find that restaurant in the catalogue. Would you like nearby alternatives?",
      "alternative",
    );
  if (restaurant && !/\b(for|order|add) \d+ /.test(t)) quantity = 1;
  if (
    !explicit &&
    !swap &&
    !query &&
    excluded.length &&
    !/spicy|meal|food|lunch|dinner|breakfast|kuch/.test(t)
  )
    return ask(
      "I’ll exclude " + excluded.join(", ") + ". What would you like instead?",
    );
  if (
    !query &&
    !more &&
    !budgetEdit &&
    !swap &&
    !excluded.length &&
    !plan.spice &&
    !plan.sort &&
    !/spicy|teekha|tikha|light|lunch|dinner|breakfast|snack|meal|food|jain|vegetarian|surprise|quick|cheap|budget|kuch|under|sweet|recommend|popular|best rated|fastest/.test(
      t,
    )
  )
    return ask("What sounds good, a specific dish or a cuisine?");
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
    cuisine,
    dish_only:
      !!query &&
      !restaurant &&
      !restaurants.some((r) => r.cuisine.toLowerCase().includes(query)),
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
  if ((previous || budgetEdit || more) && !explicit)
    Object.assign(filters, m.spice);
  if (
    /less spicy|milder|mild|not spicy|no spice|spicy|spice/.test(t) ||
    plan.spice
  ) {
    delete filters.min_spice;
    delete filters.max_spice;
  }
  if (/less spicy|milder/.test(t) && target) {
    if (target.spice_level === 1)
      return answer(
        "That dish is already at the mildest spice level.",
        "alternative",
      );
    filters.max_spice = target.spice_level - 1;
  } else if (
    /mild|not spicy|no spice|less spicy|spicy nahi/.test(t) ||
    plan.spice === "mild"
  )
    filters.max_spice = 2;
  else if (/spicy|teekha|tikha/.test(t) || plan.spice === "hot")
    filters.min_spice = 4;
  const rating = t.match(ratingPattern);
  if (rating) filters.min_rating = Number(rating[1] || rating[2]);
  if ((more || budgetEdit) && m.minRating !== undefined)
    filters.min_rating = m.minRating;
  m.minRating = filters.min_rating;
  const { restaurants: rs } = await call("search_restaurants", filters);
  m.query = filters.query;
  m.spice = { min_spice: filters.min_spice, max_spice: filters.max_spice };
  m.servings = quantity;
  const options = [];
  const byPrice = /cheap|budget/.test(t) || plan.sort === "cheapest";
  const bySpeed = /quick|fast/.test(t) || plan.sort === "fastest";
  if (byPrice) rs.sort((a, b) => a.min_price - b.min_price);
  else if (bySpeed) rs.sort((a, b) => a.eta_minutes - b.eta_minutes);
  const seen = new Set(m.seen);
  // Restaurant minima are lower bounds. Stop once no unseen venue can improve the top three.
  const metric = byPrice ? "price" : bySpeed ? "eta_minutes" : null;
  for (const [index, r] of rs.entries()) {
    if (!metric && !restaurant && index >= 5 && options.length && !more) break;
    if (metric) {
      const floor = byPrice ? r.min_price : r.eta_minutes;
      const better = options.filter((d) => d[metric] < floor);
      if (new Set(better.map((d) => d.name.split(" (")[0])).size >= 3) break;
    }
    if (restaurant && r.id !== restaurant.id) continue;
    const { dishes } = await call("get_menu", {
      ...filters,
      restaurant_id: r.id,
    });
    for (const d of dishes)
      if (
        matches(d, rules) &&
        (!restaurant ||
          !requestedDish ||
          d.name.toLowerCase().includes(requestedDish)) &&
        (!more ||
          (!seen.has(d.id) && !cart.items.some((item) => item.id === d.id))) &&
        (!swap || d.id !== target.id)
      )
        options.push({ ...d, restaurant_name: r.name });
  }
  if (!options.length) {
    m.options = [];
    if (more)
      return answer(
        "You’ve seen all the matches. Would you like to change the search?",
        "alternative",
      );
    const fallback = { ...filters };
    delete fallback.query;
    delete fallback.cuisine;
    if (query && !swap) {
      const nearby = await call("search_restaurants", fallback);
      for (const r of nearby.restaurants.slice(0, 2)) {
        const menu = await call("get_menu", {
          ...fallback,
          restaurant_id: r.id,
        });
        const alt = menu.dishes.find((d) => matches(d, rules));
        if (alt) m.options.push({ ...alt, restaurant_name: r.name });
      }
    }
    return answer(
      (budgetMessage ? budgetMessage + "\n" : "") +
        "No matching " +
        (query || "dish") +
        " in " +
        p.city +
        " fits your limits at open restaurants. " +
        (m.options.length
          ? "Would you like one of these alternatives?"
          : "Which dish would you like to try next?"),
      "alternative",
      { options: m.options, servings: quantity },
    );
  }
  options.sort((a, b) =>
    /cheap|budget/.test(t) || plan.sort === "cheapest"
      ? a.price - b.price
      : /quick|fast/.test(t) || plan.sort === "fastest"
        ? a.eta_minutes - b.eta_minutes
        : /light/.test(t)
          ? a.spice_level - b.spice_level
          : b.rating - a.rating || a.price - b.price,
  );
  const distinct = new Set();
  m.options = options
    .filter((d) => {
      const key = d.name.split(" (")[0];
      if (distinct.has(key)) return false;
      distinct.add(key);
      return true;
    })
    .slice(0, 3);
  m.seen = [...seen, ...m.options.map((d) => d.id)];
  const reasons = [
    rules.max_eta && "within " + rules.max_eta + " min",
    Number.isFinite(max) && "up to ₹" + max,
    filters.min_spice && "spicy",
    filters.max_spice && "milder",
    rules.diet,
    ...rules.allergens.map((a) => "no " + a.replaceAll("_", " ")),
    ...excluded.map((a) => "no " + a),
  ].filter(Boolean);

  if (
    !swap &&
    (budgetEdit ||
      more ||
      /^(show|find|suggest|recommend|browse|what|surprise|explore|give me options)|\b(dikhao|batao|options|suggest karo)\b/.test(
        t,
      ) ||
      (!/^(order|add|get me)/.test(t) &&
        (plan.action === "suggest" ||
          plan.action === "clarify" ||
          (refining && previous) ||
          (!explicit && modelQuery))))
  )
    return answer(
      (budgetMessage ? budgetMessage + "\n" : "") +
        (m.hindi
          ? "Ye options mile. Kaunsa chahiye?"
          : "Here are my picks in " + p.city + ". Which one would you like?"),
      "options",
      { options: m.options, reasons, servings: quantity },
    );
  return add(options[0], quantity, swap ? target.id : undefined);
}
