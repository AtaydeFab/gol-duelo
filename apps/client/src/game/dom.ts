/** Controles HTML superpuestos al canvas (escribir texto y elegir país). */
const BASE_STYLE =
  "font:700 30px 'Arial Black',Arial,sans-serif;text-align:center;width:min(70vw,420px);padding:10px;border-radius:14px;border:4px solid #ffd23f;background:#0b1d3a;color:#fff;outline:none;";

function overlay(top = "42%"): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.style.cssText = `position:fixed;left:50%;top:${top};transform:translate(-50%,-50%);z-index:10;`;
  document.body.appendChild(wrap);
  return wrap;
}

export function textInput(opts: {
  placeholder: string;
  maxLength: number;
  testId: string;
  onSubmit: (value: string) => void;
  value?: string;
  top?: string;
  code?: boolean;
}): () => void {
  const wrap = overlay(opts.top);
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = opts.placeholder;
  input.maxLength = opts.maxLength;
  input.value = opts.value ?? "";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.dataset.testid = opts.testId;
  input.style.cssText = BASE_STYLE + (opts.code ? "letter-spacing:8px;text-transform:uppercase;font-size:36px;" : "");
  if (opts.code) input.autocapitalize = "characters";
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") opts.onSubmit(input.value);
  });
  input.addEventListener("keyup", (e) => e.stopPropagation());
  wrap.appendChild(input);
  setTimeout(() => input.focus(), 50);
  return () => wrap.remove();
}

export function selectInput(opts: { options: { value: string; label: string }[]; value: string; testId: string; top?: string; onChange: (v: string) => void }): () => void {
  const wrap = overlay(opts.top);
  const sel = document.createElement("select");
  sel.dataset.testid = opts.testId;
  sel.style.cssText = BASE_STYLE + "font-size:24px;";
  for (const o of opts.options) {
    const el = document.createElement("option");
    el.value = o.value;
    el.textContent = o.label;
    sel.appendChild(el);
  }
  sel.value = opts.value;
  sel.addEventListener("change", () => opts.onChange(sel.value));
  sel.addEventListener("keydown", (e) => e.stopPropagation());
  wrap.appendChild(sel);
  return () => wrap.remove();
}

export function readInput(testId: string): string {
  const el = document.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`);
  return el?.value ?? "";
}

/** Copia texto al portapapeles (si el navegador lo permite). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
