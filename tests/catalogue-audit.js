import assert from "node:assert/strict";
import { run } from "../commerce.js";
import restaurants from "../data/twiggy_genie_v1/restaurants.json" with { type: "json" };
import dishes from "../data/twiggy_genie_v1/dishes.json" with { type: "json" };

const venues = new Map(restaurants.map((r) => [r.id, r]));
assert.equal(venues.size, 120);
assert.equal(new Set(dishes.map((d) => d.id)).size, 3000);
const counts = {
  examined: 0,
  allowed: 0,
  blocked: 0,
  closed: 0,
  diet: 0,
  allergy: 0,
  budget: 0,
  city: 0,
};
for (const d of dishes) {
  const venue = venues.get(d.restaurant_id);
  assert.ok(venue && d.price > 0);
  function check(profile, reason) {
    const u = {
      profile: { city: venue.city, diet: "nonveg", allergens: [], ...profile },
      cart: {},
      orders: [],
      memory: {},
    };
    const add = () =>
      run(u, "add_to_cart", { dish_id: d.id, quantity: 1, mode: "add" });
    counts.examined++;
    if (!reason) {
      const result = add();
      assert.equal(result.total, d.price);
      assert.equal(result.items[0].id, d.id);
      counts.allowed++;
    } else {
      assert.throws(
        add,
        reason === "city" || reason === "closed"
          ? /closed or outside/
          : reason === "budget"
            ? /saved budget/
            : /diet or allergies/,
      );
      assert.deepEqual(u.cart, {});
      counts[reason]++;
      counts.blocked++;
    }
  }
  if (!venue.is_open) {
    check({}, "closed");
    continue;
  }
  check({});
  check({ city: venue.city === "Delhi" ? "Pune" : "Delhi" }, "city");
  check({ budget: d.price - 1 }, "budget");
  for (const diet of ["veg", "jain", "eggetarian"]) {
    const fits =
      diet === "eggetarian"
        ? d.veg_type !== "nonveg"
        : d.veg_type === "veg" && (diet !== "jain" || d.jain_friendly);
    check({ diet }, fits ? null : "diet");
  }
  for (const allergen of d.allergens)
    check({ allergens: [allergen] }, "allergy");
}
console.log("Catalogue audit passed", counts);
