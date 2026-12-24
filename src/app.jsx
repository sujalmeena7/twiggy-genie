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
                setMe((old) =>
                  old.account === me.account ? { ...old, ...data } : old,
                );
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
        tool("search_restaurants", { query })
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
  const dish = (d, rank = null, servings = 1, cartIndex = null) => {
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
          <b>{d.name}</b>
          <small>
            {d.restaurant_name || menu?.name} · ₹{d.price}
          </small>
          <small>
            {d.veg_type} · {d.eta_minutes} min · Spice {d.spice_level}/5
            {d.allergens.length ? " · " + d.allergens.join(", ") : ""}
          </small>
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
          {rank !== null && (
            <div className="rating">
              <Star />
              {d.rating.toFixed(1)} {d.reason && <span>{d.reason}</span>}
              {d.jain_friendly && d.veg_type === "veg" && (
                <span>Jain-friendly</span>
              )}
            </div>
          )}
        </div>
        {n ? (
          <motion.div
            className="counter"
            initial={{ opacity: 0, scale: 0.86 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={glide}
          >
            <Button aria-label="Remove one" onClick={() => change(d, n - 1)}>
              <Minus />
            </Button>
            <RollingNumber value={n} />
            <Button aria-label="Add one" onClick={() => change(d, n + 1)}>
              <Plus />
            </Button>
          </motion.div>
        ) : (
          <Button className="soft" onClick={() => change(d, servings)}>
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
          <small>Estimated delivery · {cart.eta_minutes} min</small>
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
          <p>Your cart is empty.</p>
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
            : "Tell me what you’re craving, your budget, or any dietary needs…"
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
            aria-label={"Cart, " + count + " items"}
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
          <img className="mascot" alt="" src="/genie.svg" />
          <h1>
            What are you <em>craving?</em>
          </h1>
          <p>I’ll find the right meal for your taste, budget and diet.</p>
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
                                      k.replaceAll("_", " ") + " " + v,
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
                        {m.checks && <ReviewChecks data={m.checks} />}
                        {i === messages.length - 1 &&
                          !busy &&
                          m.revision !== undefined &&
                          m.revision !== cart.revision && (
                            <small>
                              Your cart has changed. Review it again before
                              ordering.
                            </small>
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
                        {m.options?.map((d, j) => dish(d, j, m.servings))}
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
                  <p>Your orders will appear here.</p>
                )}
              </>
            ) : menu ? (
              <>
                <Button className="soft" onClick={() => show(null)}>
                  All restaurants
                </Button>
                <h2>{menu.name}</h2>
                {menu.dishes.map((d) => dish(d))}
              </>
            ) : (
              <>
                <h2>Explore {p.city}</h2>
                <label className="search">
                  <Search />
                  <input
                    value={query}
                    placeholder="Search dishes, cuisines or restaurants"
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {rs?.map((r) => (
                  <Button
                    className="restaurant"
                    key={r.id}
                    onClick={() =>
                      action(async () =>
                        show({
                          ...r,
                          ...(await tool("get_menu", { restaurant_id: r.id })),
                        }),
                      )
                    }
                  >
                    <Utensils />
                    <div>
                      <b>{r.name}</b>
                      <small>
                        {r.cuisine} · From ₹{r.min_price}
                      </small>
                    </div>
                    <Star />
                    {r.rating}
                    <Clock3 />
                    {r.eta_minutes} min
                    <ChevronRight />
                  </Button>
                ))}
                {rs?.length === 0 && (
                  <p>No matches for your current preferences.</p>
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
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                action(async () => {
                  await api(
                    "profile",
                    {
                      ...Object.fromEntries(data),
                      budget: Number(data.get("budget")) || null,
                      allergens: data.getAll("allergens"),
                    },
                    "PUT",
                  );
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
