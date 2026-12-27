import React, { useState as state, useEffect as effect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  MapPin,
  ChevronDown,
  ShoppingBag,
  UserRound,
  Sparkles,
  Compass,
  ReceiptText,
  ArrowUp,
  ArrowUpRight,
  SlidersHorizontal,
  Mic,
  Bike,
  ChefHat,
  CircleCheck,
  PackageCheck,
  Store,
  CircleX,
  Plus,
  Minus,
  X,
  Check,
  Leaf,
  Clock3,
  Star,
  Volume2,
  RotateCcw,
  ChevronRight,
  Search,
  LogOut,
  LoaderCircle,
  Utensils,
  RefreshCw,
  Soup,
  Salad,
  Fish,
  CookingPot,
  CakeSlice,
  Wheat,
  Flame,
  Sandwich,
} from "lucide-react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
} from "framer-motion";
import { Button, ReplyText, RollingNumber, glide, rise } from "./motion.jsx";
import { SwapList, ReviewChecks } from "./comparison.jsx";
import { ArrowLeftRight } from "lucide-react";
import { mealPeriod } from "../mealtime.js";
import "./style.css";
const cities = ["Bengaluru", "Mumbai", "Delhi", "Pune", "Chennai", "Hyderabad"];
const diets = {
  nonveg: "All dishes",
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
};
const suggestions = [
  ["Something spicy", "Find something spicy"],
  ["South Indian", "Show South Indian dishes"],
  ["Light & fresh", "Suggest a light vegetarian meal"],
  ["Sweet treats", "Find a dessert under ₹200"],
  ["Quick bites", "Find food within 30 minutes"],
  ["Under ₹250", "Show meals under ₹250"],
  ["Veg favourites", "Find vegetarian food"],
  ["A little indulgence", "Show me desserts"],
];
let account = "";
async function request(path, body, method = body ? "POST" : "GET", signal) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Twiggy": "web",
      ...(account ? { "X-Account": account } : {}),
      ...(path === "migrate"
        ? { Authorization: "Bearer " + localStorage.twiggy }
        : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok)
    throw Object.assign(
      Error(
        (await r.json().catch(() => ({}))).error ||
          "Could not complete this request.",
      ),
      { status: r.status },
    );
  return r.body;
}
async function api(...args) {
  return new Response(await request(...args)).json();
}
async function stream(body, fn, heartbeat) {
  let buffer = "";
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    heartbeat?.();
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const l of lines)
      if (l && !l.startsWith(":")) fn(JSON.parse(l.replace(/^data: /, "")));
  }
}
const cuisines = {
  "South Indian": [Wheat, "gold"],
  "North Indian": [CookingPot, "coral"],
  Chinese: [Soup, "coral"],
  Biryani: [Flame, "gold"],
  "Street Food": [Sandwich, "gold"],
  Healthy: [Salad, "mint"],
  Desserts: [CakeSlice, "rose"],
  Seafood: [Fish, "blue"],
};
function WelcomeArt() {
  return (
    <div className="welcome-art" aria-hidden="true">
      <svg
        viewBox="0 0 620 112"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          className="trail"
          d="M18 86C70 107 89 15 55 35S85 97 144 54 M457 58C519 98 592 14 556 32S553 101 605 75"
        />
        <g className="chilli" transform="translate(121 26) rotate(-14 34 28)">
          <path
            fill="#ff9470"
            d="M4 34Q29 48 46 19C55 5 69 18 62 31Q40 63 4 34Z"
          />
          <path stroke="white" d="M31 43Q42 42 49 32" />
          <path
            fill="#95d282"
            d="M46 20Q52 7 62 16Q64 7 75 8L75 11Q66 11 65 20Q70 26 61 32L60 24L54 26L55 20Z"
          />
        </g>
        <g transform="translate(417 31) rotate(21 36 28)">
          <path d="M2 22C2 65 66 69 70 22Z" fill="#ffda65" />
          <path d="M9 22C10 57 59 57 63 22Z" fill="#fff9db" />
          <path
            d="M15 27Q20 52 34 27M39 27Q54 51 57 27"
            fill="#ffda65"
            stroke="none"
          />
          <path d="M36 23L19 41M36 23V47M36 23L53 42" />
        </g>
        <g fill="#bade93">
          <path d="M204 26Q214 4 232 9Q227 29 204 26ZM205 26L220 16M390 85Q391 66 411 65Q407 85 390 85ZM390 85L401 74" />
          <path d="M507 41Q491 33 497 18Q512 24 507 41ZM108 67Q117 85 98 93Q94 75 108 67Z" />
        </g>
        <path
          stroke="#e8ac3a"
          d="M209 79l2 10m-6-4 11-2M407 16l-2 10m-4-6 11 2M78 16l5 5m-6 1 6-7M532 90l2 9m-6-4 10-2"
        />
      </svg>
      <img className="mascot" alt="" src="/genie.svg" />
    </div>
  );
}
function Brand() {
  return (
    <div className="brand">
      <img src="/genie.svg" alt="" />
      Twiggy<span>Genie</span>
    </div>
  );
}
const stages = [
  ["PLACED", "Placed", PackageCheck],
  ["ACCEPTED", "Accepted", Store],
  ["PREPARING", "Cooking", ChefHat],
  ["OUT_FOR_DELIVERY", "On the way", Bike],
  ["DELIVERED", "Delivered", CircleCheck],
];
function Order({ o, send, offline }) {
  const step = stages.findIndex(([code]) => code === o.status);
  const active = step >= 0 && step < 4;
  const Icon = stages[step]?.[2] || CircleX;
  return (
    <section className="order" aria-label="Order tracking">
      <div className="tracking-title" role="status" aria-atomic="true">
        <Icon aria-hidden="true" />
        <strong>{o.status.replaceAll("_", " ")}</strong>
        {active && (
          <small>{offline ? "Reconnecting…" : "Live · Simulation"}</small>
        )}
      </div>
      {step >= 0 && (
        <ol className="journey" aria-label="Delivery progress">
          {stages.map(([code, label], i) => (
            <li
              key={code}
              aria-current={i === step ? "step" : undefined}
              className={i <= step ? "complete" : ""}
            >
              <span>{i < step ? <Check aria-hidden="true" /> : null}</span>
              {label}
            </li>
          ))}
        </ol>
      )}
      <p>{o.items.map((d) => d.quantity + " × " + d.name).join(", ")}</p>
      <small>
        {o.city} · ₹{o.total} · {new Date(o.created_at).toLocaleString("en-IN")}
      </small>
      {active && step < 2 && (
        <div className="cancel-row">
          <Button className="soft" onClick={() => send(o.order_id)}>
            Cancel order
          </Button>
          <small>Until cooking starts</small>
        </div>
      )}
    </section>
  );
}
function App() {
  const reduced = useReducedMotion();
  const [me, setMe] = state(),
    [page, setPage] = state("Ask Genie"),
    [panel, open] = state(""),
    [messages, chat] = state([]),
    [busy, wait] = state(false),
    [value, type] = state(""),
    [error, warn] = state(""),
    [rs, list] = state(null),
    [menu, show] = state(),
    [query, search] = state(""),
    [category, filterCuisine] = state(""),
    [sort, setSort] = state("rating"),
    [active, listen] = state(false),
    [offline, disconnect] = state(true),
    [offset, shuffle] = state(0);
  const area = useRef(),
    end = useRef(),
    dialog = useRef(),
    speech = useRef();
  const load = async () => {
    const data = await api("me");
    account = data.account;
    setMe(data);
  };
  const session = async () => {
    account = "";
    chat([]);
    show(null);
    search("");
    filterCuisine("");
    setSort("rating");
    type("");
    setPage("Ask Genie");
    open("");
    await load();
  };
  async function init() {
    if (localStorage.twiggy) {
      try {
        await api("migrate", {});
      } catch (e) {
        if (e.status !== 401) throw e;
      }
      localStorage.removeItem("twiggy");
    }
    try {
      await load();
    } catch (e) {
      if (e.status !== 401) throw e;
      await api("guest", {});
      await session();
    }
  }
  effect(() => {
    init().catch((e) => warn(e.message));
  }, []);
  effect(() => {
    if (!me) return;
    let controller,
      closed = false;
    const offline = () => controller?.abort();
    window.addEventListener("offline", offline);
    (async () => {
      while (!closed) {
        controller = new AbortController();
        let timer;
        const heartbeat = () => {
          clearTimeout(timer);
          timer = setTimeout(() => controller.abort(), 12000);
        };
        heartbeat();
        try {
          await stream(
            await request("events", undefined, "GET", controller.signal),
            (data) => {
              if (!controller.signal.aborted) {
                disconnect(false);
                setMe((old) => {
                  if (
                    old.account !== me.account ||
                    old.profile_revision > data.profile_revision ||
                    old.cart.revision > data.cart.revision
                  )
                    return old;
                  return {
                    ...old,
                    ...data,
                    profile:
                      old.profile_revision === data.profile_revision
                        ? old.profile
                        : data.profile,
                  };
                });
              }
            },
            heartbeat,
          );
        } catch (e) {
          if (!controller.signal.aborted && [401, 409].includes(e.status)) {
            window.location.reload();
            return;
          }
        } finally {
          clearTimeout(timer);
        }
        if (!closed) {
          disconnect(true);
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    })();
    return () => {
      closed = true;
      window.removeEventListener("offline", offline);
      controller.abort();
    };
  }, [me?.account]);
  effect(() => {
    chat([]);
    show(null);
  }, [me?.profile_revision]);
  effect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  effect(() => {
    const frame = requestAnimationFrame(() =>
      end.current?.scrollIntoView({
        block: "end",
        behavior: reduced ? "instant" : "smooth",
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [messages.length, busy, page, reduced]);
  const tool = (name, args = {}) => api("tools/" + name, args);
  effect(() => {
    if (page !== "Explore") return;
    let current = true;
    const timer = setTimeout(
      () =>
        tool("search_restaurants", { query: query.trim() })
          .then((r) => current && list(r.restaurants))
          .catch((e) => warn(e.message)),
      query ? 180 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [page, query, me?.profile]);
  const nav = (x) => {
    if (page !== x || menu) window.scrollTo(0, 0);
    setPage(x);
    open("");
    warn("");
    show(null);
  };
  async function action(fn) {
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(e.message);
    }
  }
  async function send(text, expected_revision) {
    if (busy || !text.trim()) return;
    nav("Ask Genie");
    type("");
    wait(true);
    const line = { text: "", trace: [], parts: [] };
    const base = [...messages, { user: true, text }];
    const update = () => chat([...base, { ...line }]);
    update();
    try {
      await stream(
        await request("chat", {
          text,
          expected_revision,
          turn: messages.at(-1)?.turn,
        }),
        (e) => {
          if (e.tool) line.trace.push(e);
          if (e.planner) line.planner = e.planner;
          if (e.delta) {
            line.text += e.delta;
            line.parts.push(e.delta);
          }
          if (e.error) {
            line.error = true;
            line.text = e.error;
          }
          if (e.done) Object.assign(line, e);
          update();
        },
      );
      if (!line.done && !line.error) throw Error("Incomplete reply");
      await load().catch(() =>
        warn("Couldn’t refresh your cart. Check Orders before retrying."),
      );
    } catch (e) {
      line.error = true;
      line.text = e.status
        ? e.message
        : "Connection interrupted. Check your cart and Orders before trying again.";
      update();
    } finally {
      wait(false);
    }
  }
  function abortVoice() {
    const r = speech.current;
    speech.current = null;
    listen(false);
    r?.abort();
  }
  effect(() => {
    if (panel || page !== "Ask Genie" || busy) abortVoice();
  }, [panel, page, busy, me?.account]);
  function voice() {
    if (speech.current) return abortVoice();
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const fail = (message) => {
      speech.current = null;
      listen(false);
      warn(message);
      area.current?.focus();
    };
    if (!Recognition)
      return fail(
        "Voice input is unavailable here. Type your request instead.",
      );
    warn("");
    try {
      const r = (speech.current = new Recognition());
      r.lang = "en-IN";
      r.onresult = (event) => {
        if (speech.current !== r) return;
        const words = event.results[0][0].transcript.trim();
        const draft = [area.current.value, words].filter(Boolean).join(" ");
        if (draft.length > 600)
          return fail(
            "That would exceed 600 characters. Your original draft is still here.",
          );
        speech.current = null;
        listen(false);
        type(draft);
        area.current?.focus();
      };
      r.onend = () => {
        if (speech.current === r)
          fail("No speech detected. Try again or type below.");
      };
      r.onerror = ({ error }) => {
        if (speech.current !== r) return;
        fail(
          {
            "not-allowed":
              "Microphone blocked. Allow access in site settings or keep typing.",
            "service-not-allowed":
              "Voice service blocked. You can still type here.",
            "audio-capture":
              "No microphone found. Check your input device or keep typing.",
            network:
              "Voice service unavailable. Check your connection or keep typing.",
          }[error] || "No speech detected. Try again or type below.",
        );
      };
      listen(true);
      r.start();
    } catch {
      fail("Couldn’t start the microphone. Try again or type below.");
    }
  }
  if (!me) return <main>{error || <LoaderCircle className="spin" />}</main>;
  const { cart, orders, profile: p } = me,
    count = cart.items.reduce((s, d) => s + d.quantity, 0);
  const venues = rs
    ?.filter((r) => !category || category === r.cuisine)
    .sort((a, b) =>
      sort === "price"
        ? a.min_price - b.min_price
        : sort === "eta"
          ? a.eta_minutes - b.eta_minutes
          : b.rating - a.rating,
    );
  const change = (d, n) =>
    action(async () => {
      try {
        await tool("add_to_cart", {
          dish_id: d.id,
          mode: "set",
          quantity: n,
          expected_revision: cart.revision,
        });
      } finally {
        await load();
      }
    });
  const cancel = (id) =>
    action(async () => {
      await tool("cancel_order", { order_id: id });
      await load();
    });
  const dish = (
    d,
    rank = null,
    servings = 1,
    cartIndex = null,
    historical = false,
  ) => {
    const n = cart.items.find((x) => x.id === d.id)?.quantity || 0;
    return (
      <motion.article
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...glide, delay: (rank ?? 0) * 0.045 }}
        key={d.id}
        className={rank !== null ? "pick" : ""}
      >
        {rank !== null && <span className="rank">{rank + 1}</span>}
        <div>
          <b className="dish-title">{d.name}</b>
          <small className="dish-source">
            <strong>₹{d.price}</strong> · {d.restaurant_name || menu?.name}
            {cartIndex === null && (
              <span className="dish-rating" aria-label={"Rating " + d.rating}>
                <Star />
                {d.rating.toFixed(1)}
              </span>
            )}
          </small>
          <div className="facts">
            <span className={"diet-mark " + d.veg_type}>
              {d.veg_type === "nonveg"
                ? "Non-veg"
                : d.veg_type === "egg"
                  ? "Egg"
                  : "Veg"}
            </span>
            <span>
              <Clock3 />
              {d.eta_minutes} min
            </span>
            <span>
              <Flame />
              Spice {d.spice_level}/5
            </span>
          </div>
          {!!d.allergens.length && (
            <small className="contains">
              Contains{" "}
              {d.allergens.map((a) => a.replaceAll("_", " ")).join(", ")}
            </small>
          )}
          {cartIndex !== null && (
            <Button
              className="compare-link"
              disabled={busy}
              onClick={() =>
                send("Compare swaps for item " + (cartIndex + 1), cart.revision)
              }
            >
              <ArrowLeftRight />
              Compare swaps
            </Button>
          )}
          {rank !== null &&
            (d.reason || (d.jain_friendly && d.veg_type === "veg")) && (
              <div className="rating">
                {d.reason && <span>{d.reason}</span>}
                {d.jain_friendly && d.veg_type === "veg" && (
                  <span>Jain-friendly</span>
                )}
              </div>
            )}
        </div>
        {historical ? null : n ? (
          <motion.div
            className="counter"
            initial={{ opacity: 0, scale: 0.86 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={glide}
          >
            <Button
              disabled={busy}
              aria-label="Remove one"
              onClick={() => change(d, n - 1)}
            >
              <Minus />
            </Button>
            <RollingNumber value={n} />
            <Button
              disabled={busy}
              aria-label="Add one"
              onClick={() => change(d, n + 1)}
            >
              <Plus />
            </Button>
          </motion.div>
        ) : (
          <Button
            disabled={busy}
            className="soft"
            onClick={() => change(d, servings)}
          >
            Add {servings > 1 ? servings : ""} <Plus />
          </Button>
        )}
      </motion.article>
    );
  };
  const basket = (
    <>
      <h2>My cart</h2>
      {cart.items.length ? (
        <>
          {cart.items.map((d, i) => dish(d, null, 1, i))}
          <h3>
            Total{" "}
            <span>
              ₹<RollingNumber value={cart.total} />
            </span>
          </h3>
          {p.budget > 0 && (
            <div className="spend">
              <progress
                aria-label="Saved budget used"
                value={cart.total}
                max={p.budget}
              />
              <small>
                ₹{p.budget - cart.total} left of your ₹{p.budget} saved budget
              </small>
            </div>
          )}
          <small className="arrival">
            <Bike /> Estimated delivery · {cart.eta_minutes} min
          </small>
          <Button
            className="primary"
            disabled={busy}
            onClick={() => send("Review my cart")}
          >
            Review order <ArrowUpRight />
          </Button>
        </>
      ) : (
        <>
          <div className="empty">
            <ShoppingBag />
            <p>Your cart is empty.</p>
          </div>
          <Button className="soft" onClick={() => nav("Explore")}>
            Explore restaurants
          </Button>
        </>
      )}
    </>
  );
  const home = page === "Ask Genie" && !messages.length;
  const composer = (
    <motion.form
      layoutId={reduced ? undefined : "composer"}
      transition={{ layout: { ...glide, duration: 0.38 } }}
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        send(value);
      }}
    >
      <div role="status" className="voice-status">
        {active ? "Listening… Tap the mic to stop." : ""}
      </div>
      <textarea
        ref={area}
        rows="2"
        aria-label="Ask Genie"
        maxLength={600}
        placeholder={
          active
            ? "Listening…"
            : home
              ? "Try “Something spicy under ₹300, no peanuts”"
              : "Ask for a dish or change your order…"
        }
        value={value}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && active) abortVoice();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(value);
          }
        }}
      />
      <div className="row">
        <Button
          type="button"
          className="prefs"
          onClick={() => open("Preferences")}
        >
          <SlidersHorizontal />
          {p.diet === "nonveg" ? "Preferences" : diets[p.diet]}
          {p.budget ? " · ₹" + p.budget : ""}
        </Button>
        <Button
          type="button"
          className={"mic " + (active ? "on" : "")}
          onClick={voice}
          disabled={busy}
          aria-pressed={active}
          aria-label={active ? "Stop listening" : "Voice input"}
        >
          <Mic />
        </Button>
        <Button className="send" disabled={busy} aria-label="Send message">
          {busy ? <LoaderCircle className="spin" /> : <ArrowUp />}
        </Button>
      </div>
    </motion.form>
  );
  const issue = error && (
    <Button className="error" onClick={() => warn("")}>
      <span role="alert">{error}</span>
      <X />
    </Button>
  );
  return (
    <>
      <header>
        <Button onClick={() => nav("Ask Genie")}>
          <Brand />
        </Button>
        <nav>
          {[
            ["Ask Genie", Sparkles],
            ["Explore", Compass],
            ["Orders", ReceiptText],
          ].map(([name, Icon]) => (
            <Button
              key={name}
              aria-current={page === name ? "page" : undefined}
              className={page === name ? "selected" : ""}
              onClick={() => nav(name)}
            >
              {page === name && (
                <motion.span
                  className="tab-fill"
                  layoutId={reduced ? undefined : "active-tab"}
                  transition={glide}
                />
              )}
              <Icon />
              {name}
            </Button>
          ))}
        </nav>
        <div className="account">
          <Button onClick={() => open("Delivery location")}>
            <MapPin />
            {p.city}
            <ChevronDown size={14} />
          </Button>
          <Button
            className="bag"
            aria-label={"Cart, " + count + (count === 1 ? " item" : " items")}
            onClick={() => open("Cart")}
          >
            <motion.span
              className="bag-icon"
              key={count}
              initial={{ scale: 0.85, rotate: -9 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={glide}
            >
              <ShoppingBag />
            </motion.span>
            <AnimatePresence initial={false}>
              {!!count && (
                <motion.sup
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={glide}
                >
                  <RollingNumber value={count} />
                </motion.sup>
              )}
            </AnimatePresence>
          </Button>
          <Button
            className="avatar"
            aria-label="Account"
            onClick={() => open("Account")}
          >
            {me.email ? me.email[0].toUpperCase() : <UserRound />}
          </Button>
        </div>
      </header>
      {!panel && issue}
      <div className="sr-only" role="status">
        {busy ? "Genie is working" : ""}
      </div>
      {home ? (
        <motion.main key="welcome" {...rise} className="home">
          <WelcomeArt />
          <h1>
            What are you{" "}
            <em>
              craving?
              <svg aria-hidden="true" viewBox="0 0 215 14" fill="none">
                <path
                  d="M4 10Q90 -1 211 6Q130 4 70 12"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </em>
          </h1>
          <p>
            Tell me your taste, budget and diet. I’ll find a match in {p.city}.
          </p>
          {composer}
          <div className="ideas">
            <Button
              className="now"
              onClick={() => send("Suggest a meal for now")}
            >
              <Clock3 />
              {mealPeriod().label} picks
              <ArrowUpRight />
            </Button>
            <Button onClick={() => shuffle((offset + 4) % 8)}>
              <RefreshCw />
              Shuffle
            </Button>
          </div>
          <div className="tiles">
            {suggestions.slice(offset, offset + 4).map(([label, text], i) => (
              <Button
                key={label}
                {...rise}
                whileHover={reduced ? undefined : { y: -4 }}
                onClick={() => send(text)}
              >
                <span>
                  {label}
                  <ArrowUpRight />
                </span>
                <i />
              </Button>
            ))}
          </div>
          {orders.some((o) => o.status !== "CANCELLED") && (
            <Button className="soft usual" onClick={() => send("My usual")}>
              <RotateCcw />
              Reorder my last meal
            </Button>
          )}
        </motion.main>
      ) : (
        <div
          className={
            "workspace " +
            (cart.items.length && page !== "Orders" ? "split" : "")
          }
        >
          <motion.main
            key={page + (menu?.id || "")}
            {...rise}
            layout="position"
            layoutDependency={!!cart.items.length}
          >
            {page === "Ask Genie" ? (
              <div className="thread">
                <Button
                  className="soft restart"
                  disabled={busy}
                  onClick={() =>
                    action(async () => {
                      await api("reset", {});
                      chat([]);
                    })
                  }
                >
                  <Plus />
                  New chat
                </Button>
                {messages.map((m, i) =>
                  m.user ? (
                    <motion.div key={i} {...rise} className="bubble">
                      {m.text}
                    </motion.div>
                  ) : (
                    <motion.div {...rise} key={i} className="reply">
                      <img src="/genie.svg" alt="Genie" />
                      <div>
                        {!!m.trace.length && (
                          <details>
                            <summary>
                              {m.trace.length}{" "}
                              {m.trace.length === 1
                                ? "tool call"
                                : "tool calls"}
                              {m.planner &&
                                " · " +
                                  (m.planner.source === "bedrock"
                                    ? "Amazon Bedrock"
                                    : "Local planner")}
                            </summary>
                            {m.planner?.reason && (
                              <small>
                                {m.planner.reason === "offline"
                                  ? "Offline mode"
                                  : "Using local matching · " +
                                    m.planner.reason}
                              </small>
                            )}
                            {m.trace.map((e, j) => (
                              <small key={j}>
                                <strong>{e.tool.replaceAll("_", " ")}</strong>{" "}
                                {Object.entries(e.args)
                                  .filter(
                                    ([, v]) => !Array.isArray(v) || v.length,
                                  )
                                  .map(
                                    ([k, v]) =>
                                      k.replaceAll("_", " ") +
                                      " " +
                                      (Array.isArray(v)
                                        ? v
                                            .map((x) =>
                                              typeof x === "string"
                                                ? x
                                                : x.quantity +
                                                  " × " +
                                                  (x.query || x.dish_id),
                                            )
                                            .join(", ")
                                        : v),
                                  )
                                  .join(" · ")}
                              </small>
                            ))}
                          </details>
                        )}
                        <ReplyText message={m} />
                        {m.comparison && (
                          <SwapList
                            data={m.comparison}
                            active={
                              i === messages.length - 1 &&
                              !busy &&
                              m.revision === cart.revision
                            }
                            send={send}
                          />
                        )}
                        {m.checks && m.revision === cart.revision && (
                          <ReviewChecks data={m.checks} />
                        )}
                        {i === messages.length - 1 &&
                          !busy &&
                          m.revision !== undefined &&
                          m.revision !== cart.revision && (
                            <div className="row" role="status">
                              <small>
                                {count
                                  ? "Your cart has changed."
                                  : "Your cart is now empty."}
                              </small>
                              {!!count && (
                                <Button
                                  className="soft"
                                  onClick={() =>
                                    send("Review my cart", cart.revision)
                                  }
                                >
                                  Review updated cart
                                </Button>
                              )}
                            </div>
                          )}
                        {!!m.reasons?.length && (
                          <div className="reasons">
                            {m.reasons.map((reason, j) => (
                              <span key={j}>
                                <Check />
                                {reason}
                              </span>
                            ))}
                          </div>
                        )}
                        {i === messages.length - 1 &&
                          !busy &&
                          m.revision === cart.revision &&
                          m.fitTotal != null && (
                            <div className="row">
                              <Button
                                className="soft"
                                onClick={() => send("Fit my budget")}
                              >
                                Review ₹{m.fitTotal} meal
                              </Button>
                            </div>
                          )}
                        {m.options?.map((d, j) =>
                          dish(
                            d,
                            j,
                            m.servings,
                            null,
                            i !== messages.length - 1,
                          ),
                        )}
                        {i === messages.length - 1 &&
                          !busy &&
                          m.kind === "budget" &&
                          m.remaining !== undefined && (
                            <div className="row">
                              {m.remaining > 0 && (
                                <Button
                                  className="soft"
                                  onClick={() => send("Show more options")}
                                >
                                  Show more options
                                </Button>
                              )}
                              {!!count && (
                                <Button onClick={() => open("Cart")}>
                                  View cart
                                </Button>
                              )}
                            </div>
                          )}
                        {i === messages.length - 1 &&
                          !busy &&
                          m.revision === cart.revision &&
                          m.kind === "meal" && (
                            <div className="row">
                              <Button
                                className="soft"
                                onClick={() => send("Add meal")}
                              >
                                <Plus />
                                Add meal
                              </Button>
                              <Button onClick={() => send("No")}>
                                No thanks
                              </Button>
                            </div>
                          )}
                        {m.order && (
                          <Order
                            offline={offline}
                            o={
                              orders.find(
                                (o) => o.order_id === m.order.order_id,
                              ) || m.order
                            }
                            send={cancel}
                          />
                        )}
                        {i === messages.length - 1 &&
                          !busy &&
                          m.revision === cart.revision &&
                          ["preview", "confirm"].includes(m.kind) && (
                            <div className="row">
                              <Button
                                className="soft"
                                onClick={() => send("Yes")}
                              >
                                <Check />
                                Yes,{" "}
                                {m.kind === "confirm"
                                  ? "confirm again"
                                  : "place order"}
                              </Button>
                              <Button onClick={() => send("No")}>
                                No thanks
                              </Button>
                            </div>
                          )}
                        {m.done && window.speechSynthesis && (
                          <Button
                            className="speak"
                            aria-label="Read reply"
                            onClick={() => {
                              speechSynthesis.cancel();
                              speechSynthesis.speak(
                                new SpeechSynthesisUtterance(m.text),
                              );
                            }}
                          >
                            <Volume2 />
                          </Button>
                        )}
                      </div>
                    </motion.div>
                  ),
                )}
                <div ref={end} className="anchor" />
                <div className="dock">{composer}</div>
              </div>
            ) : page === "Orders" ? (
              <>
                <h2>My orders</h2>
                {orders.length ? (
                  orders.map((o) => (
                    <Order
                      offline={offline}
                      key={o.order_id}
                      o={o}
                      send={cancel}
                    />
                  ))
                ) : (
                  <div className="empty orders-empty">
                    <WelcomeArt />
                    <h2>Nothing cooking yet</h2>
                    <p>Track your deliveries and revisit past meals here.</p>
                    <Button className="soft" onClick={() => nav("Ask Genie")}>
                      <Sparkles />
                      Ask Genie
                    </Button>
                  </div>
                )}
              </>
            ) : menu ? (
              <>
                <Button className="soft" onClick={() => show(null)}>
                  All restaurants
                </Button>
                <h2>{menu.name}</h2>
                <div className="menu-info">
                  <Star />
                  {menu.rating} · {menu.cuisine} · {menu.dishes.length} dishes
                </div>
                {menu.dishes.map((d) => dish(d))}
              </>
            ) : (
              <>
                <h2>Explore {p.city}</h2>
                <label className="search">
                  <Search />
                  <input
                    value={query}
                    aria-label="Search restaurants and dishes"
                    maxLength={100}
                    placeholder="Search dishes, cuisines or restaurants"
                    onChange={(e) => search(e.target.value)}
                  />
                  {query && (
                    <Button
                      aria-label="Clear search"
                      onClick={() => search("")}
                    >
                      <X />
                    </Button>
                  )}
                </label>
                <div className="explore-tools">
                  <select
                    aria-label="Cuisine"
                    value={category}
                    onChange={(e) => filterCuisine(e.target.value)}
                  >
                    <option value="">All cuisines</option>
                    {Object.keys(cuisines).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Sort restaurants"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="rating">Top rated</option>
                    <option value="eta">Fastest first</option>
                    <option value="price">Lowest price</option>
                  </select>
                </div>
                {venues?.map((r) => {
                  const [CuisineIcon, tint] = cuisines[r.cuisine] || [
                    Utensils,
                    "mint",
                  ];
                  return (
                    <Button
                      className="restaurant"
                      key={r.id}
                      onClick={() =>
                        action(async () =>
                          show({
                            ...r,
                            ...(await tool("get_menu", {
                              restaurant_id: r.id,
                              query: query.trim(),
                            })),
                          }),
                        )
                      }
                    >
                      <span className={"venue-icon " + tint}>
                        <CuisineIcon />
                      </span>
                      <div>
                        <b>{r.name}</b>
                        <small>
                          {r.cuisine} · From ₹{r.min_price}
                        </small>
                      </div>
                      <span className="venue-stats">
                        <span>
                          <Star />
                          {r.rating}
                        </span>
                        <span>
                          <Clock3 />
                          {r.eta_minutes} min
                        </span>
                      </span>
                      <ChevronRight />
                    </Button>
                  );
                })}
                {venues?.length === 0 && (
                  <div className="empty">
                    <Search />
                    <p>No matching restaurants in {p.city}.</p>
                    {(category || query) && (
                      <Button
                        className="soft"
                        onClick={() => {
                          filterCuisine("");
                          search("");
                        }}
                      >
                        Clear filters
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </motion.main>
          {cart.items.length > 0 && page !== "Orders" && (
            <motion.aside
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={glide}
            >
              {basket}
            </motion.aside>
          )}
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label={panel}
        onCancel={() => open("")}
        onClick={(e) => {
          if (e.target === dialog.current) open("");
        }}
      >
        <motion.div key={panel} {...rise}>
          <Button
            className="close"
            aria-label="Close"
            onClick={() => {
              open("");
              warn("");
            }}
          >
            <X />
          </Button>
          {panel === "Cart" ? (
            basket
          ) : panel === "Account" ? (
            <>
              <h2>{me.email || "Guest account"}</h2>
              <Button
                className="restaurant"
                onClick={() => open("Preferences")}
              >
                <Leaf />
                Food preferences
                <ChevronRight />
              </Button>
              {me.email ? (
                <Button
                  className="primary"
                  onClick={() =>
                    action(async () => {
                      await api("logout", {});
                      await api("guest", {});
                      await session();
                    })
                  }
                >
                  <LogOut />
                  Sign out
                </Button>
              ) : (
                <>
                  <p>
                    Sign in to access saved orders. Guest carts stay separate.
                  </p>
                  <Button className="primary" onClick={() => open("Sign in")}>
                    Sign in
                  </Button>
                  <Button className="soft" onClick={() => open("Sign up")}>
                    Create account
                  </Button>
                </>
              )}
            </>
          ) : panel.startsWith("Sign") ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const body = Object.fromEntries(new FormData(e.currentTarget));
                action(async () => {
                  await api(panel === "Sign in" ? "login" : "signup", {
                    ...body,
                    profile: p,
                  });
                  await session();
                });
              }}
            >
              <h2>{panel}</h2>
              <label>
                Email
                <input required name="email" type="email" />
              </label>
              <label>
                Password
                <input
                  type="password"
                  minLength={8}
                  name="password"
                  required
                  placeholder="At least 8 characters"
                />
              </label>
              <Button className="primary">{panel}</Button>
              <Button
                type="button"
                onClick={() =>
                  open(panel === "Sign in" ? "Sign up" : "Sign in")
                }
              >
                {panel === "Sign in" ? "Create account" : "Sign in"}
              </Button>
            </form>
          ) : (
            <form
              key={me.profile_revision}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                action(async () => {
                  await api(
                    "profile",
                    {
                      ...Object.fromEntries(data),
                      profile_revision: me.profile_revision,
                      budget: Number(data.get("budget")) || null,
                      allergens: data.getAll("allergens"),
                    },
                    "PUT",
                  ).catch(async (error) => {
                    if (error.status === 409) await load();
                    throw error;
                  });
                  await load();
                  show(null);
                  chat([]);
                  open("");
                });
              }}
            >
              <h2>{panel}</h2>
              <label>
                Delivery city
                <select name="city" defaultValue={p.city}>
                  {cities.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Address
                <input
                  name="address"
                  defaultValue={p.address}
                  placeholder="Flat, street and area"
                  maxLength={180}
                />
              </label>
              <label>
                Diet
                <select name="diet" defaultValue={p.diet}>
                  {Object.entries(diets).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Order budget (₹)
                <input
                  type="number"
                  min="1"
                  max="1000000"
                  name="budget"
                  defaultValue={p.budget || ""}
                  placeholder="No limit"
                />
              </label>
              <b>Exclude allergens</b>
              <div className="checks">
                {[
                  "dairy",
                  "egg",
                  "peanut",
                  "tree_nut",
                  "shellfish",
                  "gluten",
                  "soy",
                ].map((a) => (
                  <label key={a}>
                    <input
                      name="allergens"
                      type="checkbox"
                      value={a}
                      defaultChecked={p.allergens.includes(a)}
                    />
                    {a.replace("_", " ")}
                  </label>
                ))}
              </div>
              <small>
                Saving starts a new chat and clears an incompatible cart.
                Allergen filters use menu labels only.
              </small>
              <Button className="primary">Save preferences</Button>
            </form>
          )}
          {panel && issue}
        </motion.div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);
