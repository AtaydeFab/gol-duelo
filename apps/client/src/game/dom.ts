/** Campo de texto HTML superpuesto al canvas (para escribir el código de sala). */
export function textInput(opts: { placeholder: string; maxLength: number; testId: string; onSubmit: (value: string) => void }): () => void {
  const wrap = document.createElement("div");
  wrap.style.cssText = "position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:10;";
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = opts.placeholder;
  input.maxLength = opts.maxLength;
  input.autocapitalize = "characters";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.dataset.testid = opts.testId;
  input.style.cssText =
    "font:700 36px 'Arial Black',Arial,sans-serif;text-align:center;letter-spacing:8px;text-transform:uppercase;width:min(70vw,360px);padding:12px;border-radius:14px;border:4px solid #ffd23f;background:#0b1d3a;color:#fff;outline:none;";
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") opts.onSubmit(input.value);
  });
  input.addEventListener("keyup", (e) => e.stopPropagation());
  wrap.appendChild(input);
  document.body.appendChild(wrap);
  setTimeout(() => input.focus(), 50);
  return () => wrap.remove();
}

export function readInput(testId: string): string {
  const el = document.querySelector<HTMLInputElement>(`input[data-testid="${testId}"]`);
  return el?.value ?? "";
}
