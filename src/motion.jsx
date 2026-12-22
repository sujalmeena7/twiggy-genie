import React, { useState, useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Soup } from "lucide-react";

export const glide = { duration: 0.27, ease: [0.22, 1, 0.36, 1] };
export const rise = {
  initial: { opacity: 0, y: 9 },
  animate: { opacity: 1, y: 0 },
  transition: glide,
};

export function Button({ className, disabled, ...props }) {
  const reduced = useReducedMotion();
  const small = ["mic", "send", "avatar", "bag"].includes(className);
  return (
    <motion.button
      {...props}
      className={className}
      disabled={disabled}
      whileTap={
        disabled || reduced ? undefined : { scale: small ? 0.9 : 0.967 }
      }
      transition={{ duration: 0.14, ease: "easeOut" }}
    />
  );
}

const quotes = [
  "“A little extra chutney never hurt.”",
  "“The best plans start with a hungry friend.”",
  "“Life’s too short for soggy dosas.”",
  "“Every great biryani takes a little patience.”",
  "“Chai tastes better with a story.”",
  "“A warm roti is a hug you can eat.”",
  "“There’s always room for one more momo.”",
  "“Some days need a second gulab jamun.”",
];
function Thinking() {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(() =>
    Math.floor(Math.random() * quotes.length),
  );
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const delay = setTimeout(() => setVisible(true), 350);
    const timer = reduced
      ? null
      : setInterval(() => setIndex((i) => (i + 1) % quotes.length), 3000);
    return () => {
      clearTimeout(delay);
      clearInterval(timer);
    };
  }, [reduced]);
  return (
    <div role="status" className="thinking">
      <div className="thinking-label">
        <Soup /> Genie is thinking
        <span className="dots" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <motion.i
              key={i}
              animate={
                reduced
                  ? {}
                  : { y: [0, -3, 0, 0], opacity: [0.45, 1, 0.45, 0.45] }
              }
              transition={{ repeat: Infinity, duration: 1.15, delay: i * 0.13 }}
            />
          ))}
        </span>
      </div>
      <div aria-hidden="true" className="food-quote">
        <AnimatePresence mode="wait">
          {visible && (
            <motion.span
              key={index}
              {...rise}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
            >
              {quotes[index]}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function ReplyText({ message }) {
  return (
    <div className="reply-copy">
      <AnimatePresence initial={false}>
        {!message.text ? (
          <motion.div
            key="waiting"
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            <Thinking />
          </motion.div>
        ) : (
          <motion.div
            key="answer"
            aria-live="polite"
            aria-busy={!message.done && !message.error}
            {...rise}
          >
            {message.error || !message.parts?.length
              ? message.text
              : message.parts.map((part, i) => (
                  <motion.span
                    key={i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.15 }}
                  >
                    {part}
                  </motion.span>
                ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function RollingNumber({ value }) {
  return (
    <span className="rolling">
      <AnimatePresence initial={false}>
        <motion.span
          key={value}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.15 }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
