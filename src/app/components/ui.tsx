import { useEffect, useState } from "react";
import type { ReactNode, SelectHTMLAttributes, InputHTMLAttributes, ButtonHTMLAttributes } from "react";
import { clock } from "../lib/format";
import { parseTime } from "../lib/time";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-xl border border-ink-700 bg-ink-900/70 p-4", className)}>{children}</section>
  );
}

export function CardTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <header className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-semibold tracking-wide text-ink-100">{children}</h2>
      {hint ? <span className="text-xs text-ink-400">{hint}</span> : null}
    </header>
  );
}

/** "?" que explica a métrica ao passar o mouse, focar ou tocar. */
export function Help({ children }: { children: ReactNode }) {
  return (
    <span className="group relative inline-flex align-middle">
      <button
        type="button"
        aria-label="O que é isso?"
        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-ink-600 text-[10px] leading-none text-ink-400 hover:text-ink-100"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute top-full left-0 z-30 mt-1.5 w-56 -translate-x-16 rounded-lg max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4 max-sm:w-auto max-sm:translate-x-0 border border-ink-600 bg-ink-800 px-3 py-2 text-left text-xs leading-relaxed font-normal tracking-normal text-ink-100 normal-case opacity-0 shadow-xl transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        {children}
      </span>
    </span>
  );
}

export type DeltaValue = { text: string; direction: "up" | "down" | "flat" };

/** Número principal da tela, com a variação contra o período anterior. */
export function Metric({
  label,
  value,
  sub,
  help,
  delta,
}: {
  label: string;
  value: string;
  sub?: string;
  help?: ReactNode;
  delta?: DeltaValue | null;
}) {
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-900/70 px-4 py-3.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-ink-300">
        {label}
        {help ? <Help>{help}</Help> : null}
      </p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
        <span className="num text-3xl font-semibold text-ink-100">{value}</span>
        {delta ? (
          <span
            title="em relação ao período anterior de mesmo tamanho"
            className={cx(
              "num text-xs font-semibold",
              delta.direction === "up" ? "text-good" : delta.direction === "down" ? "text-bad" : "text-ink-400",
            )}
          >
            {delta.direction === "up" ? "▲ " : delta.direction === "down" ? "▼ " : ""}
            {delta.text}
          </span>
        ) : null}
      </p>
      {sub ? <p className="num mt-1 text-xs text-ink-400">{sub}</p> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ key: T; label: string; disabled?: boolean }>;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full overflow-x-auto rounded-lg border border-ink-600 p-0.5">
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={value === option.key}
          disabled={option.disabled}
          onClick={() => onChange(option.key)}
          className={cx(
            "shrink-0 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40",
            value === option.key ? "bg-brand-500 text-ink-950" : "text-ink-300 hover:text-ink-100",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Notice({ children, action, tone = "info" }: { children: ReactNode; action?: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm text-ink-100",
        tone === "warn" ? "border-warn/40 bg-warn/5" : "border-brand-600/50 bg-brand-500/5",
      )}
    >
      <p className="min-w-0 flex-1 leading-relaxed">{children}</p>
      {action}
    </div>
  );
}

export function Button({
  variant = "solid",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "solid" | "ghost" | "danger" }) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
  const variants = {
    solid: "bg-brand-500 text-ink-950 hover:bg-brand-400",
    ghost: "border border-ink-600 text-ink-100 hover:border-ink-400 hover:bg-ink-800",
    danger: "border border-bad/40 text-bad hover:bg-bad/10",
  } as const;
  return <button className={cx(base, variants[variant], className)} {...props} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-ink-300">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-ink-400">{hint}</span> : null}
    </label>
  );
}

const controlClass =
  "w-full rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-ink-100 outline-none placeholder:text-ink-400 focus:border-brand-500";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const isColor = props.type === "color";
  return <input {...props} className={cx(controlClass, isColor && "h-[38px] cursor-pointer p-1", props.className)} />;
}

/**
 * Campo de tempo do vídeo. Aceita "12:30" ou segundos puros — é como o tempo
 * aparece no player, então ninguém precisa fazer conta.
 */
export function TimeInput({
  value,
  onChange,
  optional = false,
  placeholder = "0:00",
}: {
  value: number | null;
  onChange: (seconds: number | null) => void;
  optional?: boolean;
  placeholder?: string;
}) {
  const shown = value === null ? "" : clock(value);
  const [text, setText] = useState(shown);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(shown);
    setInvalid(false);
  }, [shown]);

  function commit() {
    if (text.trim() === "") {
      onChange(optional ? null : 0);
      setText(optional ? "" : clock(0));
      setInvalid(false);
      return;
    }
    const seconds = parseTime(text);
    setInvalid(seconds === null);
    if (seconds === null) return;
    setText(clock(seconds));
    if (seconds !== value) onChange(seconds);
  }

  return (
    <>
      <Input
        value={text}
        inputMode="text"
        placeholder={placeholder}
        aria-invalid={invalid}
        className={cx("num", invalid && "border-bad")}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
      {invalid ? <span className="mt-1 block text-[11px] text-bad">Use minutos:segundos, como 12:30.</span> : null}
    </>
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(controlClass, props.className)} />;
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 text-left text-sm text-ink-100"
    >
      <span>{label}</span>
      <span
        className={cx(
          "relative h-5 w-9 shrink-0 rounded-full transition",
          checked ? "bg-brand-500" : "bg-ink-600",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-4 w-4 rounded-full bg-ink-950 transition",
            checked ? "left-[18px]" : "left-0.5",
          )}
        />
      </span>
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-ink-700 px-4 py-8 text-center text-sm text-ink-400">{children}</p>;
}

/** Segura o lugar do conteúdo para a tela não pular quando ele chega. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-ink-800/70", className)} />;
}

export function Spinner({ label = "Carregando…" }: { label?: string }) {
  return <p className="px-1 py-6 text-sm text-ink-400">{label}</p>;
}

export function ErrorNote({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <p className="rounded-xl border border-bad/40 bg-bad/5 px-4 py-3 text-sm text-bad">
      {message}
    </p>
  );
}
