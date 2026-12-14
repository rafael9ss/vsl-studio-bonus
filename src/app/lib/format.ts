const numberFormat = new Intl.NumberFormat("pt-BR");

export function n(value: number | null | undefined): string {
  return numberFormat.format(Math.round(Number(value ?? 0)));
}

export function pct(part: number, whole: number, digits = 1): string {
  if (!whole) return "0%";
  return `${((part / whole) * 100).toFixed(digits).replace(".", ",")}%`;
}

export function clock(totalSeconds: number | null | undefined): string {
  const s = Math.max(0, Math.floor(Number(totalSeconds ?? 0)));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (v: number) => String(v).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const columns = Object.keys(rows[0]!);
  const escape = (value: unknown) => {
    let text = value === null || value === undefined ? "" : String(value);
    // UTM vem da URL, que qualquer um escreve: "=…" viraria fórmula no Excel
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  // Ponto e vírgula: é o separador que o Excel em português abre sem
  // perguntar nada.
  return [columns.join(";"), ...rows.map((row) => columns.map((c) => escape(row[c])).join(";"))].join("\n");
}

export function downloadCsv(filename: string, csv: string) {
  // BOM na frente, senão o Excel come os acentos.
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const DOW_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
