import React from "react";
import {
  BadgeIndianRupee,
  Timer,
  Leaf,
  ArrowLeftRight,
  Check,
} from "lucide-react";
import { Button } from "./motion.jsx";

export function SwapList({ data, active, send }) {
  return (
    <section className="swaps" aria-label="Compare swaps">
      <div className="baseline">
        <strong>Current cart</strong>
        <span>
          ₹{data.total} · {data.eta_minutes} min · Spice{" "}
          {data.original.spice_level}/5
        </span>
      </div>
      {data.choices.map((d, i) => {
        const Icon = { cheaper: BadgeIndianRupee, faster: Timer, milder: Leaf }[
          d.goal
        ];
        const benefit =
          d.goal === "cheaper"
            ? "Save ₹" + d.saved
            : d.goal === "faster"
              ? d.minutes_saved + " min sooner"
              : "Milder · " + d.spice_level + "/5";
        return (
          <div key={d.id} className="swap-choice">
            <div>
              <strong>
                <Icon />
                {benefit}
              </strong>
              <b>
                {d.quantity} × {d.name}
              </b>
              <small>
                {d.restaurant_name} · {d.veg_type} · {d.rating} ★
              </small>
              <small>
                Spice {d.spice_level}/5 ·{" "}
                {d.allergens.length
                  ? "Contains " + d.allergens.join(", ").replaceAll("_", " ")
                  : "No allergens listed"}
              </small>
              <div className="projected">
                Cart ₹{d.new_total} · {d.new_eta} min
              </div>
            </div>
            {active && (
              <Button
                className="soft"
                aria-label={"Swap for " + d.name}
                onClick={() => send("Use swap " + (i + 1), data.revision)}
              >
                <ArrowLeftRight />
                Swap
              </Button>
            )}
          </div>
        );
      })}
    </section>
  );
}

export function ReviewChecks({ data }) {
  const rows = [
    data.budget != null &&
      "₹" + (data.budget - data.total) + " left of ₹" + data.budget,
    data.deadline != null &&
      data.minutes + " min within " + data.deadline + " min",
    ...new Set(
      data.diet.map(
        (d) =>
          ({ veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian" })[d],
      ),
    ),
    data.excluded.length > 0 &&
      "Checked menu labels for " +
        data.excluded.join(", ").replaceAll("_", " "),
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <div className="review-checks">
      {rows.map((row) => (
        <span key={row}>
          <Check />
          {row}
        </span>
      ))}
      {data.excluded.length > 0 && (
        <small>Cross-contact information isn’t available.</small>
      )}
    </div>
  );
}
