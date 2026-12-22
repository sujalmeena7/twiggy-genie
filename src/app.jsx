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
let token = localStorage.twiggy || "";
async function request(path, body, method = body ? "POST" : "GET", signal) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).error ||
        "Could not complete this request.",
    );
  return r.body;
}
async function api(...args) {
  return new Response(await request(...args)).json();
}
async function stream(body, fn) {
  let buffer = "";
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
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
function Order({ o, send }) {
  const stages = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  return (
    <section className="order">
      <strong>{o.status.replaceAll("_", " ")}</strong>
      <p>{o.items.map((d) => d.quantity + " × " + d.name).join(", ")}</p>
      <small>
        {o.city} · ₹{o.total} · {new Date(o.created_at).toLocaleString("en-IN")}
      </small>
      {o.status !== "CANCELLED" && (
        <div className="steps">
          {stages.map((s, i) => (
            <i className={i <= stages.indexOf(o.status) ? "on" : ""} key={s} />
          ))}
        </div>
      )}
      {stages.slice(0, 2).includes(o.status) && (
        <button className="soft" onClick={() => send(o.order_id)}>
          Cancel order
        </button>
      )}
    </section>
  );
}
function App() {
  const [me, setMe] = state(),
    [page, setPage] = state("Ask Genie"),
    [panel, open] = state(""),
    [messages, chat] = state([]),
    [busy, wait] = state(false),
    [value, type] = state(""),
    [error, warn] = state(""),
    [rs, list] = state([]),
    [menu, show] = state(),
    [query, search] = state(""),
    [active, listen] = state(false),
    [offset, shuffle] = state(0);
  const area = useRef(),
    end = useRef(),
    dialog = useRef(),
    speech = useRef();
  const load = async () => setMe(await api("me"));
  const session = async (t) => {
    localStorage.twiggy = token = t;
    chat([]);
    show(null);
    search("");
    type("");
    setPage("Ask Genie");
    open("");
    await load();
  };
  async function init() {
    if (token)
      try {
        return await load();
      } catch {}
    await session((await api("eval/token", {})).token);
  }
  effect(() => {
    init().catch((e) => warn(e.message));
  }, []);
  effect(() => {
    if (!me) return;
    const controller = new AbortController();
    (async () => {
      while (!controller.signal.aborted) {
        try {
          await stream(
            await request("events", undefined, "GET", controller.signal),
            (data) => {
              if (!controller.signal.aborted)
                setMe((old) => ({ ...old, ...data }));
            },
          );
        } catch {}
        if (!controller.signal.aborted)
          await new Promise((r) => setTimeout(r, 1500));
      }
    })();
    return () => controller.abort();
  }, [me?.email, token]);
  effect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  effect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, page]);
  const tool = (name, args = {}) => api("tools/" + name, args);
  effect(() => {
    if (page !== "Explore") return;
    let current = true;
    const timer = setTimeout(
      () =>
        tool("search_restaurants", { query })
          .then((r) => current && list(r.restaurants))
          .catch((e) => warn(e.message)),
      180,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [page, query, me?.profile]);
  const nav = (x) => {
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
  async function send(text) {
    if (busy || !text.trim()) return;
    nav("Ask Genie");
    type("");
    wait(true);
    const line = { text: "", trace: [] };
    const base = [...messages, { user: true, text }];
    const update = () => chat([...base, { ...line }]);
    update();
    try {
      await stream(await request("chat", { text }), (e) => {
        if (e.tool) line.trace.push(e);
        if (e.planner) line.planner = e.planner;
        if (e.delta) line.text += e.delta;
        if (e.error) line.text = e.error;
        if (e.done) Object.assign(line, e);
        update();
      });
      await load();
    } catch (e) {
      line.text = e.message;
      update();
    } finally {
      wait(false);
    }
  }
  function voice() {
    if (active) return speech.current.stop();
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition)
      return warn(
        "Voice input needs a browser with speech recognition. You can still type here.",
      );
    const r = (speech.current = new Recognition());
    r.lang = "en-IN";
    r.onresult = (e) => type(e.results[0][0].transcript);
    r.onend = () => listen(false);
    r.onerror = () =>
      warn("Couldn’t hear you. Check microphone access and try again.");
    r.start();
    listen(true);
  }
  if (!me) return <main>{error || <LoaderCircle className="spin" />}</main>;
  const { cart, orders, profile: p } = me,
    count = cart.items.reduce((s, d) => s + d.quantity, 0);
  const change = (d, n) =>
    action(async () => {
      await tool("add_to_cart", { dish_id: d.id, mode: "set", quantity: n });
      await load();
    });
  const cancel = (id) =>
    action(async () => {
      await tool("cancel_order", { order_id: id });
      await load();
    });
  const dish = (d, rank = null, servings = 1) => {
    const n = cart.items.find((x) => x.id === d.id)?.quantity || 0;
    return (
      <article key={d.id} className={rank !== null ? "pick" : ""}>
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
          {rank !== null && (
            <div className="rating">
              <Star />
              {d.rating.toFixed(1)}{" "}
              {d.jain_friendly && d.veg_type === "veg" && (
                <span>Jain-friendly</span>
              )}
            </div>
          )}
        </div>
        {n ? (
          <div className="counter">
            <button aria-label="Remove one" onClick={() => change(d, n - 1)}>
              <Minus />
            </button>
            {n}
            <button aria-label="Add one" onClick={() => change(d, n + 1)}>
              <Plus />
            </button>
          </div>
        ) : (
          <button className="soft" onClick={() => change(d, servings)}>
            Add {servings > 1 ? servings : ""} <Plus />
          </button>
        )}
      </article>
    );
  };
  const basket = (
    <>
      <h2>My cart</h2>
      {cart.items.length ? (
        <>
          {cart.items.map((d) => dish(d))}
          <h3>
            Total <span>₹{cart.total}</span>
          </h3>
          <small>Estimated delivery · {cart.eta_minutes} min</small>
          <button
            className="primary"
            disabled={busy}
            onClick={() => send("Review my cart")}
          >
            Review order <ArrowUpRight />
          </button>
        </>
      ) : (
        <>
          <p>Your cart is empty.</p>
          <button className="soft" onClick={() => nav("Explore")}>
            Explore restaurants
          </button>
        </>
      )}
    </>
  );
  const home = page === "Ask Genie" && !messages.length;
  const composer = (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        send(value);
      }}
    >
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
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send(value);
          }
        }}
      />
      <div className="row">
        <button
          type="button"
          className="prefs"
          onClick={() => open("Preferences")}
        >
          <SlidersHorizontal />
          {p.diet === "nonveg" ? "Preferences" : diets[p.diet]}
          {p.budget ? " · ₹" + p.budget : ""}
        </button>
        <button
          type="button"
          className={"mic " + (active ? "on" : "")}
          onClick={voice}
          aria-label="Voice input"
        >
          <Mic />
        </button>
        <button className="send" disabled={busy} aria-label="Send message">
          {busy ? <LoaderCircle className="spin" /> : <ArrowUp />}
        </button>
      </div>
    </form>
  );
  const issue = error && (
    <button className="error" onClick={() => warn("")}>
      {error}
      <X />
    </button>
  );
  return (
    <>
      <header>
        <button onClick={() => nav("Ask Genie")}>
          <Brand />
        </button>
        <nav>
          {[
            ["Ask Genie", Sparkles],
            ["Explore", Compass],
            ["Orders", ReceiptText],
          ].map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "selected" : ""}
              onClick={() => nav(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="account">
          <button onClick={() => open("Delivery location")}>
            <MapPin />
            {p.city}
            <ChevronDown size={14} />
          </button>
          <button
            className="bag"
            aria-label={"Cart, " + count + " items"}
            onClick={() => open("Cart")}
          >
            <ShoppingBag />
            {!!count && <sup>{count}</sup>}
          </button>
          <button
            className="avatar"
            aria-label="Account"
            onClick={() => open("Account")}
          >
            {me.email ? me.email[0].toUpperCase() : <UserRound />}
          </button>
        </div>
      </header>
      {!panel && issue}
      {home ? (
        <main className="home">
          <img className="mascot" alt="" src="/genie.svg" />
          <h1>
            What are you <em>craving?</em>
          </h1>
          <p>I’ll find the right meal for your taste, budget and diet.</p>
          {composer}
          <div className="ideas">
            <b>Try asking</b>
            <button onClick={() => shuffle((offset + 4) % 8)}>
              <RefreshCw />
              Shuffle
            </button>
          </div>
          <div className="tiles">
            {suggestions.slice(offset, offset + 4).map(([label, text], i) => (
              <button key={label} onClick={() => send(text)}>
                <span>
                  {label}
                  <ArrowUpRight />
                </span>
                <i />
              </button>
            ))}
          </div>
          {orders.some((o) => o.status !== "CANCELLED") && (
            <button className="soft usual" onClick={() => send("My usual")}>
              <RotateCcw />
              Reorder my last meal
            </button>
          )}
        </main>
      ) : (
        <div
          className={
            "workspace " +
            (cart.items.length && page !== "Orders" ? "split" : "")
          }
        >
          <main>
            {page === "Ask Genie" ? (
              <div className="thread">
                <button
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
                </button>
                {messages.map((m, i) =>
                  m.user ? (
                    <div key={i} className="bubble">
                      {m.text}
                    </div>
                  ) : (
                    <div key={i} className="reply">
                      <img src="/genie.svg" alt="Genie" />
                      <div>
                        {!!m.trace.length && (
                          <details>
                            <summary>
                              {m.trace.length} tool calls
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
                        <div aria-live="polite">{m.text || "Checking…"}</div>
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
                        {m.order && (
                          <Order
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
                          ["preview", "confirm"].includes(m.kind) && (
                            <div className="row">
                              <button
                                className="soft"
                                onClick={() => send("Yes")}
                              >
                                <Check />
                                Yes,{" "}
                                {m.kind === "confirm"
                                  ? "confirm again"
                                  : "place order"}
                              </button>
                              <button onClick={() => send("No")}>
                                No thanks
                              </button>
                            </div>
                          )}
                        {m.done && window.speechSynthesis && (
                          <button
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
                          </button>
                        )}
                      </div>
                    </div>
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
                    <Order key={o.order_id} o={o} send={cancel} />
                  ))
                ) : (
                  <p>Your orders will appear here.</p>
                )}
              </>
            ) : menu ? (
              <>
                <button className="soft" onClick={() => show(null)}>
                  All restaurants
                </button>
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
                {rs.map((r) => (
                  <button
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
                  </button>
                ))}
                {!rs.length && <p>No matches for your current preferences.</p>}
              </>
            )}
          </main>
          {cart.items.length > 0 && page !== "Orders" && (
            <aside>{basket}</aside>
          )}
        </div>
      )}
      <dialog
        ref={dialog}
        onCancel={() => open("")}
        onClick={(e) => {
          if (e.target === dialog.current) open("");
        }}
      >
        <div key={panel}>
          <button
            className="close"
            aria-label="Close"
            onClick={() => {
              open("");
              warn("");
            }}
          >
            <X />
          </button>
          {panel === "Cart" ? (
            basket
          ) : panel === "Account" ? (
            <>
              <h2>{me.email || "Guest account"}</h2>
              <button
                className="restaurant"
                onClick={() => open("Preferences")}
              >
                <Leaf />
                Food preferences
                <ChevronRight />
              </button>
              {me.email ? (
                <button
                  className="primary"
                  onClick={() =>
                    action(async () => {
                      await api("logout", {});
                      await session((await api("eval/token", {})).token);
                    })
                  }
                >
                  <LogOut />
                  Sign out
                </button>
              ) : (
                <>
                  <p>
                    Sign in to access saved orders. Guest carts stay separate.
                  </p>
                  <button className="primary" onClick={() => open("Sign in")}>
                    Sign in
                  </button>
                  <button className="soft" onClick={() => open("Sign up")}>
                    Create account
                  </button>
                </>
              )}
            </>
          ) : panel.startsWith("Sign") ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const body = Object.fromEntries(new FormData(e.currentTarget));
                action(async () =>
                  session(
                    (
                      await api(panel === "Sign in" ? "login" : "signup", {
                        ...body,
                        profile: p,
                      })
                    ).token,
                  ),
                );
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
              <button className="primary">{panel}</button>
              <button
                type="button"
                onClick={() =>
                  open(panel === "Sign in" ? "Sign up" : "Sign in")
                }
              >
                {panel === "Sign in" ? "Create account" : "Sign in"}
              </button>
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
              <button className="primary">Save preferences</button>
            </form>
          )}
          {issue}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
